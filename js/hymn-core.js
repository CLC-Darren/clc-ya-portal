/**
 * CLC YA 歌詞管理：共用核心（歌詞解析 / .docx 讀取 / 重複偵測）
 * - 不依賴 DOM，瀏覽器掛在 window.HymnCore，Node 以 require 載入（供自動測試）。
 * - 段落標籤與 hymn-lyrics.html 的辨識規則保持一致：Verse / Chorus / Bridge / Pre-Chorus（可加數字）、含「主歌」「副歌」。
 */
(function (root) {
  'use strict';

  // 與 _worker.js / import_word_lyrics.py 的 VARIANTS 一致（用於比對歌名是否重複）。
  const VARIANTS = { '祢': '你', '袮': '你', '妳': '你', '祂': '他', '她': '他', '牠': '他', '臺': '台', '裏': '裡', '着': '著', '爲': '為' };
  const normKey = s => String(s || '').normalize('NFKC').toLowerCase()
    .replace(/[祢袮妳祂她牠臺裏着爲]/g, c => VARIANTS[c])
    .replace(/[^\p{L}\p{N}]+/gu, '');

  // 與 _worker.js 的 good() 完全相同：儲存前先確認前台一定搜尋得到。
  const good = s => typeof s === 'string' && s.trim().length >= 25 &&
    s.trim().split(/\r?\n/).filter(x => x.trim().length >= 3).length >= 2;

  const EN_LABEL = /^(verse|chorus|bridge|pre-?chorus)(\s*\d+)?$/i;
  // 中文標籤必須「整行就是標籤」（可加數字、括號、冒號）；歌詞行裡剛好有「副歌」二字不算。
  const CN_LABEL = /^(前副歌|副歌|主歌|橋段)\s*([0-9一二三四五六七八九十]+)?$/;
  // 前台不辨識的樂器 / 提示行：直接略過並提醒，避免被印成歌詞。
  const SKIP_LINE = /^(intro|outro|interlude|instrumental|ending|tag|間奏|前奏|尾奏|結尾|過門)\s*\d*\s*[:：]?$/i;
  const labelCore = line => String(line || '').trim()
    .replace(/^[\[\(（【<]\s*/, '').replace(/\s*[\]\)）】>]\s*$/, '')
    .replace(/\s*[:：]\s*$/, '').trim();

  function isLabelLine(line) {
    const t = labelCore(line);
    return !!t && (EN_LABEL.test(t) || CN_LABEL.test(t));
  }

  function canonicalLabel(line) {
    const t = labelCore(line);
    let m = /^(verse|chorus|bridge|pre-?chorus)(\s*(\d+))?$/i.exec(t);
    if (m) {
      const w = m[1].toLowerCase();
      const name = w === 'verse' ? 'Verse' : w === 'chorus' ? 'Chorus' : w === 'bridge' ? 'Bridge' : 'Pre-Chorus';
      return m[3] ? `${name} ${m[3]}` : name;
    }
    m = CN_LABEL.exec(t);
    if (m && m[1] === '橋段') return m[2] ? `Bridge ${/^\d+$/.test(m[2]) ? m[2] : ''}`.trim() : 'Bridge'; // 前台只認得 Bridge
    return t;
  }

  // 前台 hymn-lyrics.html 對「含主歌 / 副歌字樣的任何一行」都當成標籤；這種歌詞行要提醒管理員改寫。
  const frontendMisreads = line => !isLabelLine(line) && /(主歌|副歌)/.test(line);

  const stripBrackets = s => String(s || '').trim().replace(/^[【《〈<\[]\s*/, '').replace(/\s*[】》〉>\]]$/, '').trim();
  const isBracketed = s => /^[【《〈<\[].*[】》〉>\]]$/.test(String(s || '').trim());

  /** 將歌詞文字轉成段落。回傳 { sections:[{label,lines}], skipped:[行], removedTitleLines:n } */
  function parseLyrics(text, title) {
    const titleKey = normKey(stripBrackets(title));
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim());
    const sections = [];
    const skipped = [];
    let removedTitleLines = 0;
    let cur = null;
    let seenContent = false;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (!line) continue;
      // 開頭的【歌名】不當成歌詞。沒有括號、文字和歌名相同的那一行，只有在它像標題時才略過
      // （後面接空行、段落標籤、或下一行又重複歌名開頭）；直接接著歌詞時，它就是第一句歌詞，必須保留。
      if (!seenContent && isBracketed(line)) { removedTitleLines++; continue; }
      if (!seenContent && titleKey && normKey(line) === titleKey) {
        const next = lines[li + 1];
        if (next === undefined || !next || isLabelLine(next) || normKey(next).startsWith(titleKey)) { removedTitleLines++; continue; }
      }
      if (SKIP_LINE.test(line)) { skipped.push(line); continue; }
      if (isLabelLine(line)) {
        if (cur && cur.lines.length) sections.push(cur);
        cur = { label: canonicalLabel(line), lines: [] };
        seenContent = true;
        continue;
      }
      if (!cur) cur = { label: 'Verse', lines: [] };
      cur.lines.push(line);
      seenContent = true;
    }
    if (cur && cur.lines.length) sections.push(cur);
    return { sections, skipped, removedTitleLines };
  }

  const serialize = sections => sections.filter(s => s.lines.length)
    .map(s => `${s.label}\n${s.lines.join('\n')}`).join('\n\n');

  /** 整理成可儲存的標準格式（標籤獨立一行、段落間空一行、去除重複歌名）。 */
  function normalizeLyrics(text, title) {
    return serialize(parseLyrics(text, title).sections);
  }

  /** 移除內容完全相同的後續段落（保留第一次出現）。 */
  function dedupeSections(sections) {
    const seen = new Set();
    const out = [];
    for (const s of sections) {
      const key = s.lines.map(normKey).join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
    }
    return out;
  }

  /** 檢查歌詞，回傳 { errors:[], warnings:[], sections, normalized }。errors 不可儲存。 */
  function analyze(title, lyricsText, { aliases = [] } = {}) {
    const errors = [], warnings = [];
    const parsed = parseLyrics(lyricsText, title);
    const sections = parsed.sections;
    const normalized = serialize(sections);
    if (!stripBrackets(title)) errors.push('請輸入歌名。');
    if (stripBrackets(title).length > 100) errors.push('歌名太長（上限 100 字）。');
    if (!sections.length) errors.push('歌詞是空白的。');
    else if (!good(normalized)) errors.push('歌詞太短：至少需要 25 個字元且 2 行以上，否則前台搜尋系統會忽略這首歌。');
    if (normalized.length > 20000) errors.push('歌詞超過 20,000 字元。');
    if (aliases.length > 20) errors.push('別名最多 20 個。');
    if (parsed.removedTitleLines) warnings.push(`已略過開頭重複出現的歌名 ${parsed.removedTitleLines} 行。`);
    if (parsed.skipped.length) warnings.push(`已略過非歌詞提示行：${[...new Set(parsed.skipped)].join('、')}。`);
    // 重複段落
    const seen = new Map();
    const dup = [];
    sections.forEach((s, i) => {
      const key = s.lines.map(normKey).join('|');
      if (seen.has(key)) dup.push(`${s.label}（第 ${i + 1} 段）與「${seen.get(key)}」相同`);
      else seen.set(key, s.label);
    });
    if (dup.length) warnings.push(`偵測到重複段落：${dup.join('；')}。可按「移除重複段落」。`);
    // 連續重複行
    const repeatedLines = [];
    sections.forEach(s => s.lines.forEach((l, i) => { if (i && normKey(l) && normKey(l) === normKey(s.lines[i - 1])) repeatedLines.push(l); }));
    if (repeatedLines.length) warnings.push(`有連續重複的歌詞行：「${repeatedLines[0]}」${repeatedLines.length > 1 ? ` 等 ${repeatedLines.length} 行` : ''}。`);
    const risky = sections.flatMap(s => s.lines).filter(frontendMisreads);
    if (risky.length) warnings.push(`有歌詞行含「主歌」或「副歌」字樣（「${risky[0]}」），歌詞頁會把它誤認成段落標籤，請改寫或調整。`);
    const long = sections.flatMap(s => s.lines).filter(l => [...l].length > 60);
    if (long.length) warnings.push(`有 ${long.length} 行超過 60 字，列印與投影片會自動折行，建議手動拆成兩行。`);
    if (sections.length && sections.every(s => s.label === 'Verse') && sections.length === 1 && !/(verse|chorus|bridge|主歌|副歌)/i.test(String(lyricsText))) {
      warnings.push('沒有偵測到 Verse / Chorus / Bridge 標籤，整首會當成一段 Verse。');
    }
    return { errors, warnings, sections, normalized };
  }

  /** 別名輸入（逗號 / 頓號 / 換行分隔）→ 陣列。 */
  function parseAliases(text, title) {
    const t = normKey(title);
    const out = [];
    for (const a of String(text || '').split(/[,，、;；\n]+/).map(x => x.trim()).filter(Boolean)) {
      if (normKey(a) === t || out.some(o => normKey(o) === normKey(a))) continue;
      out.push(a);
    }
    return out;
  }

  /** 找出可能同名 / 相似的既有歌曲。rows: [{id,title,aliases}] */
  function findSimilar(title, aliases, rows, excludeId) {
    const names = [title, ...aliases].map(normKey).filter(Boolean);
    const exact = [], similar = [];
    for (const r of rows) {
      if (r.id === excludeId) continue;
      const theirs = [r.title, ...(r.aliases || [])].map(normKey).filter(Boolean);
      if (names.some(n => theirs.includes(n))) exact.push(r);
      else if (names.some(n => n.length >= 3 && theirs.some(t => t.length >= 3 && (t.includes(n) || n.includes(t))))) similar.push(r);
    }
    return { exact, similar };
  }

  // ---------------------------------------------------------------------------
  // .docx 讀取（不需 DOM；以 JSZip 解壓後用規則式解析 word/document.xml）
  // ---------------------------------------------------------------------------
  const decodeXml = s => String(s).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (all, c) => {
    const m = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (c[0] !== '#') return m[c.toLowerCase()];
    const n = c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });

  /** document.xml → 段落字串陣列（段落內的換行 <w:br/> 以 \n 表示）。 */
  function docxParagraphs(xml) {
    const out = [];
    for (const p of String(xml).matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
      let text = '';
      for (const t of p[1].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>|<w:cr\s*\/>/g)) {
        if (t[1] !== undefined) text += decodeXml(t[1]);
        else if (t[0].startsWith('<w:tab')) text += ' ';
        else text += '\n';
      }
      out.push(text);
    }
    return out;
  }

  /** 段落 → { title, lyrics, warnings }。第一個非標籤的非空行視為歌名，找不到時用檔名。 */
  function fromParagraphs(paragraphs, fileName) {
    const warnings = [];
    const lines = paragraphs.flatMap(p => String(p).split('\n')).map(l => l.replace(/\u00a0/g, ' ').trim());
    const base = String(fileName || '').replace(/\.[^.]+$/, '').trim();
    let title = '';
    let startIdx = 0;
    const first = lines.findIndex(l => l);
    if (first >= 0 && !isLabelLine(lines[first]) && [...lines[first]].length <= 60) {
      title = stripBrackets(lines[first]);
      startIdx = first + 1;
    } else {
      title = stripBrackets(base);
      warnings.push('找不到歌名行，已改用檔名當作歌名，請確認。');
    }
    const body = lines.slice(startIdx).join('\n');
    // 內文中和歌名相同的句子是真正的歌詞（很多歌第一句就是歌名、副歌也常重複），不再刪除；
    // 開頭若真的重複貼了一次歌名，normalizeLyrics → parseLyrics 會依「後面接空行／段落標籤」的規則略過。
    return { title, lyrics: normalizeLyrics(body, title), warnings };
  }

  /** 讀取 .docx（ArrayBuffer）。JSZip 由呼叫端傳入。舊版 .doc 明確拒絕並提示轉檔。 */
  async function readDocx(buffer, fileName, JSZipLib) {
    const u8 = new Uint8Array(buffer.slice ? buffer.slice(0, 8) : buffer);
    const isZip = u8[0] === 0x50 && u8[1] === 0x4b;
    const isOle = u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0;
    if (isOle || /\.doc$/i.test(fileName || '')) {
      throw new Error('這是舊版 Word（.doc）格式，瀏覽器無法安全解析。請用 Word 另存新檔為 .docx 後再上傳（檔案 → 另存新檔 → Word 文件 (*.docx)），或直接貼上歌詞文字。');
    }
    if (!isZip) throw new Error('檔案不是有效的 .docx（可能已損毀或有密碼保護）。');
    if (!JSZipLib) throw new Error('JSZip 尚未載入，請重新整理頁面。');
    let zip;
    try { zip = await JSZipLib.loadAsync(buffer); } catch (e) { throw new Error('無法開啟 .docx：' + (e.message || e)); }
    const entry = zip.file('word/document.xml');
    if (!entry) throw new Error('.docx 內找不到 word/document.xml，檔案可能不是 Word 文件。');
    const result = fromParagraphs(docxParagraphs(await entry.async('string')), fileName);
    if (!result.lyrics) throw new Error('.docx 內沒有讀到任何歌詞文字。若歌詞是圖片或文字方塊，請改為一般文字後重試。');
    return result;
  }

  /** 同名可以多版本，但新增同名時必須有不重複的備註；舊靜態無備註視為「原始版」。 */
  function versionConflict(title, note, rows, excludeId = '') {
    const t = normKey(title);
    const n = normKey(note);
    const matches = (rows || []).filter(r => r.id !== excludeId && normKey(r.title) === t);
    if (!matches.length) return { matches, error: '' };
    if (!n) return { matches, error: `「${title}」已有 ${matches.length} 個版本；請填寫「台語版」「CLC版」等不重複的備註。` };
    if (matches.some(r => normKey(r.note || '原始版') === n)) {
      return { matches, error: `「${title}」已有相同備註「${note}」的版本，請換一個備註。` };
    }
    return { matches, error: '' };
  }

  const charCount = s => [...String(s || '').replace(/\s/gu, '')].length;

  /** .doc 使用獨立的瀏覽器端 OLE 解析器；.docx 保持原有 JSZip 實作。 */
  async function readWord(buffer, fileName, JSZipLib, legacyDocReader) {
    if (/\.docx$/i.test(fileName || '')) return readDocx(buffer, fileName, JSZipLib);
    if (!/\.doc$/i.test(fileName || '')) throw new Error('只支援 .docx 或 .doc Word 檔。');
    if (typeof legacyDocReader !== 'function') throw new Error('傳統 Word .doc 解析器尚未載入，請檢查 js/docToText.js 來源或改用 .docx。');
    const content = legacyDocReader(buffer);
    if (!content || !content.trim()) throw new Error('此 .doc 無法讀出文字（可能加密、檔案太舊、只有圖片或已損毀），請轉為 .docx 或手動輸入。');
    const result = fromParagraphs(content.replace(/\r\n?/g, '\n').split('\n'), fileName);
    if (!good(result.lyrics)) throw new Error('這份 .doc 未取得足夠的有效歌詞，請確認預覽再輸入。');
    result.warnings.unshift('已由傳統 .doc 格式擷取文字，請特別確認繁體中文字與段落。');
    return result;
  }

  // 段落標準順序：有兩段以上 Verse 時，排成 Verse 1 → Verse 2 …（依編號）→ Pre-Chorus → Chorus → 其他 → Bridge（一定最後）。
  // 同類段落維持原本先後；只有一段 Verse 的歌不調整。歌詞頁（紙本與 PPT）與日後資料庫整理共用這個規則。
  function sectionKind(label) {
    const t = String(label || '').trim();
    if (/^pre-?\s*chorus/i.test(t) || /導歌/.test(t)) return 'pre';
    if (/^chorus/i.test(t) || /副歌/.test(t)) return 'chorus';
    if (/^bridge/i.test(t) || /橋段/.test(t)) return 'bridge';
    if (/^verse/i.test(t) || /主歌/.test(t)) return 'verse';
    return 'other';
  }
  function orderSections(sections) {
    const list = Array.isArray(sections) ? sections : [];
    const kinds = list.map(s => sectionKind(s && s.label));
    if (kinds.filter(k => k === 'verse').length < 2) return list;
    const rank = { verse: 0, pre: 1, chorus: 2, other: 3, bridge: 4 };
    const num = s => { const m = String(s.label || '').match(/(\d+)/); return m ? Number(m[1]) : null; };
    const verses = list.map((s, i) => ({ s, i, n: num(s) })).filter((x, i) => kinds[x.i] === 'verse');
    // Verse 依編號排序；沒有編號的維持原本位置順序（排在有編號的同號之後）。
    verses.sort((a, b) => (a.n ?? Infinity) - (b.n ?? Infinity) || a.i - b.i);
    const rest = list.map((s, i) => ({ s, i })).filter(x => kinds[x.i] !== 'verse')
      .sort((a, b) => rank[kinds[a.i]] - rank[kinds[b.i]] || a.i - b.i);
    // 重排後同類、內容完全相同的段落（例如寫了兩次的副歌）只保留第一個。
    const seen = new Set();
    return verses.map(x => x.s).concat(rest.map(x => x.s)).filter(sec => {
      const key = sectionKind(sec.label) + '|' + (sec.lines || []).map(normKey).join('|');
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
  }

  function hasChordSource(source){
 if(typeof source!=='string'||!source.trim())return false;
 let inGrid=false;
 for(const raw of source.split(/\r?\n/)){
  const line=raw.trim();
  if(/^\{(?:start_of_grid|sog)(?::[^}]*)?\}$/i.test(line)){inGrid=true;continue;}
  if(/^\{(?:end_of_grid|eog)\}$/i.test(line)){inGrid=false;continue;}
  if(!inGrid||!line.startsWith('|'))continue;
  const tokens=line.replace(/\[clc:[^\]]*\]/g,'').normalize('NFKC').replace(/♭/g,'b').replace(/♯/g,'#').replace(/♮/g,'').split(/[\s|:~]+/);
  if(tokens.some(t=>/^[A-G][#b]?(?:(?:maj|min|m|dim|aug|sus|add|no|alt|[0-9+#b°øΔ()-])*)(?:\/[A-G][#b]?)?$/i.test(t)))return true;
 }
 return false;
}

  const api = { hasChordSource, normKey, good, isLabelLine, frontendMisreads, canonicalLabel, stripBrackets, parseLyrics, serialize, normalizeLyrics,
    dedupeSections, analyze, parseAliases, findSimilar, versionConflict, charCount, docxParagraphs, fromParagraphs, readDocx, readWord, sectionKind, orderSections };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HymnCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
