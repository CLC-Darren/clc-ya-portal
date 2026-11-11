/*
 * 歌詞段落自動標記（Verse / Chorus / Bridge / Pre-Chorus）
 * - 只處理「沒有任何段落標籤」的歌詞（整首只有一段 Verse 也算）。
 * - 有空行分段：依段落內容判斷；重複最多次的段落＝Chorus，第二次副歌之後才出現的新段落＝Bridge，
 *   每次都緊接在副歌前面的重複段落＝Pre-Chorus，其餘＝Verse。
 * - 沒有空行：先找重複出現的連續歌詞（≥2 行）當作副歌，其餘每 4 行左右切一段。
 * 整首幾乎都是同一段重複的歌不標記。
 * 結果只是建議，管理員確認後才寫入；之後可在後台或歌詞頁再調整。
 */
(function (root) {
  'use strict';
  const H = root.HymnCore || (typeof require === 'function' ? require('./hymn-core.js') : null);
  const key = line => String(line || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

  // 兩段相似：較短一段有 ≥60% 的行出現在另一段。
  function similar(a, b) {
    const A = a.map(key).filter(Boolean), B = new Set(b.map(key).filter(Boolean));
    if (!A.length || !B.size) return false;
    const hit = A.filter(x => B.has(x)).length;
    return hit / Math.min(A.length, B.size) >= 0.6;
  }

  function chunk(lines, size) {
    if (lines.length <= size + 2) return [lines];
    const n = Math.round(lines.length / size), out = [], per = Math.ceil(lines.length / n);
    for (let i = 0; i < lines.length; i += per) out.push(lines.slice(i, i + per));
    return out;
  }

  // 沒有空行時：找最長、至少出現兩次的連續重複行當副歌，其餘切段。
  function segmentUnstructured(lines) {
    const k = lines.map(key);
    let best = null;
    for (let len = Math.min(8, Math.floor(lines.length / 2)); len >= 2 && !best; len--) {
      const seen = new Map();
      for (let i = 0; i + len <= lines.length; i++) {
        const sig = k.slice(i, i + len).join('|');
        if (!seen.has(sig)) seen.set(sig, []);
        const arr = seen.get(sig);
        if (!arr.length || i >= arr[arr.length - 1] + len) arr.push(i);
      }
      for (const starts of seen.values()) if (starts.length >= 2 && (!best || starts.length > best.starts.length)) best = { len, starts };
    }
    const blocks = [];
    let i = 0;
    const marks = best ? best.starts : [];
    for (const s of marks) {
      if (s > i) blocks.push(...chunk(lines.slice(i, s), 4));
      blocks.push(lines.slice(s, s + best.len));
      i = s + best.len;
    }
    if (i < lines.length) blocks.push(...chunk(lines.slice(i), 4));
    return blocks.filter(b => b.length);
  }

  function autoLabel(blocks) {
    const n = blocks.length;
    const group = new Array(n).fill(-1);
    let g = 0;
    for (let i = 0; i < n; i++) {
      if (group[i] >= 0) continue;
      group[i] = g;
      for (let j = i + 1; j < n; j++) if (group[j] < 0 && similar(blocks[i], blocks[j])) group[j] = g;
      g++;
    }
    const count = new Map();
    group.forEach(x => count.set(x, (count.get(x) || 0) + 1));
    const repeated = [...count].filter(([, c]) => c >= 2).map(([x]) => x);
    const labels = new Array(n).fill('');
    let chorus = -1;
    if (repeated.length) {
      // 出現最多次者為副歌；同樣次數取段落較長、較早出現的。
      chorus = repeated.sort((a, b) => count.get(b) - count.get(a) ||
        blocks[group.indexOf(b)].length - blocks[group.indexOf(a)].length || group.indexOf(a) - group.indexOf(b))[0];
      for (const x of repeated) {
        if (x === chorus) continue;
        const idx = group.map((y, i) => y === x ? i : -1).filter(i => i >= 0);
        if (idx.every(i => group[i + 1] === chorus)) idx.forEach(i => { labels[i] = 'Pre-Chorus'; });
      }
    } else if (n >= 2) {
      // 沒有重複：第 2 段視為副歌（常見「主歌＋副歌」只寫一次的歌單）。
      chorus = group[1];
    }
    let chorusSeen = 0, verse = 0;
    const verseNo = new Map();
    for (let i = 0; i < n; i++) {
      if (group[i] === chorus) { labels[i] = 'Chorus'; chorusSeen++; continue; }
      if (labels[i]) continue;
      if (chorusSeen >= 2 || (chorusSeen >= 1 && i === n - 1 && blocks[i].length <= 2 && n > 3)) { labels[i] = 'Bridge'; continue; }
      if (!verseNo.has(group[i])) verseNo.set(group[i], ++verse);
      labels[i] = 'Verse#' + verseNo.get(group[i]);
    }
    return blocks.map((lines, i) => ({
      label: labels[i].startsWith('Verse#') ? (verse > 1 ? 'Verse ' + labels[i].slice(6) : 'Verse') : labels[i],
      lines
    }));
  }

  // 已有段落標籤（任一段不是 Verse，或超過一段）就不處理。
  function hasLabels(text, title) {
    const secs = H.parseLyrics(text, title).sections;
    return secs.length > 1 || secs.some(s => s.label !== 'Verse');
  }

  function propose(text, title) {
    if (!String(text || '').trim() || hasLabels(text, title)) return null;
    const raw = String(text).replace(/\r\n?/g, '\n').split(/\n\s*\n/);
    let blocks = raw.map(b => H.parseLyrics(b, title).sections.flatMap(s => s.lines)).filter(b => b.length);
    if (!blocks.length) return null;
    if (blocks.length === 1) blocks = segmentUnstructured(blocks[0]);
    const sections = autoLabel(blocks);
    // 整首幾乎都是同一段重複（例如 A＋A、A＋短句＋A）：不標記，維持原樣。
    const total = sections.reduce((n, x) => n + x.lines.length, 0);
    const chorusLines = sections.filter(x => x.label === 'Chorus').reduce((n, x) => n + x.lines.length, 0);
    const repeats = sections.filter(x => x.label === 'Chorus').length;
    if (repeats >= 2 && chorusLines / total >= 0.8) return null;
    return { sections, lyrics: H.serialize(sections), summary: sections.map(s => `${s.label}(${s.lines.length})`).join(' → ') };
  }

  // 與後台比對用：歌詞去空白後的雜湊。
  function basis(text) {
    const t = String(text || '').normalize('NFKC').replace(/\s+/g, '');
    let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return t.length + '-' + h.toString(16);
  }

  const api = { propose, autoLabel, segmentUnstructured, hasLabels, basis };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HymnAutoLabel = api;
})(typeof window !== 'undefined' ? window : globalThis);
