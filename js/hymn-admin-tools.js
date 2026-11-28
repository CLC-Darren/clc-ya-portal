/* CLC YA 歌詞後台｜修改紀錄、修復工具（搬移、版本、自動標記、補第一句、索引、來源）（由 hymn-admin.js 拆出；各檔共用全域範圍，載入順序見 admin-hymns.html） */
'use strict';
// ------------------------------------------------------------------ 修改紀錄
const ACTION = { category: '調整分類', create: '新增', update: '修改', enable: '啟用', disable: '停用', original: '原始版本（覆寫前）', 'revert-to-static': '還原為靜態原始', 'bulk-overwrite': '批次覆蓋歌詞', 'before-bulk-overwrite': '覆蓋前備份', delete: '刪除' };
async function openHistory() {
  if (!S.ed || !S.ed.existing) return;
  $('historyModal').classList.remove('hidden');
  $('historyBody').textContent = '讀取中…';
  try {
    const snap = await window.db.collection('hymn_songs').doc(S.ed.id).collection('revisions').orderBy('editedAt', 'desc').limit(30).get();
    if (snap.empty) { $('historyBody').textContent = '沒有修改紀錄。'; return; }
    $('historyBody').innerHTML = snap.docs.map((d, i) => {
      const r = d.data();
      return `<div class="rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2"><div><b>${esc(ACTION[r.action] || r.action)}</b>${r.note ? `｜${esc(r.note)}` : ''} ｜ ${fmtTime(millis(r.editedAt))} ｜ ${esc(r.editedBy)} ｜ v${r.version}</div>
        ${S.canEdit ? `<button class="btn btn-ghost" data-rev="${i}">載入到編輯器</button>` : ''}</div>
        <details class="mt-1"><summary class="cursor-pointer text-slate-500">${esc(r.title)}（${r.active ? '啟用' : '停用'}）— 檢視歌詞</summary><pre class="whitespace-pre-wrap mt-1 text-[11px]">${esc(r.lyrics)}</pre></details></div>`;
    }).join('');
    $('historyBody').onclick = ev => {
      const b = ev.target.closest('[data-rev]'); if (!b) return;
      const r = snap.docs[Number(b.dataset.rev)].data();
      $('edName').value = r.title; $('edAliases').value = (r.aliases || []).join(', '); $('edVersionNote').value = r.note || '';
      fillCategories(r.category, r.category); $('edLyrics').value = r.lyrics; $('edActive').checked = r.active !== false;
      refreshPreview(); closeHistory();
    };
  } catch (e) { $('historyBody').innerHTML = `<span class="text-rose-500">讀取失敗：${esc(friendly(e))}</span>`; }
}
function closeHistory() { $('historyModal').classList.add('hidden'); }

// ------------------------------------------------------------------ 一次性：靜態歌詞庫 → Firestore
// 沿用靜態歌曲原 ID（前台自動以資料庫版本取代，不會重複）。同名多份 Word：歌詞內容相同只留一份；
// 內容不同全部保留，主要版備註空白，其餘加「版本 2、版本 3…」。已在資料庫的歌與同名同備註的後台歌曲跳過。
const MIGRATE_CATEGORY = { '英文詩歌': '英文歌' };
function planStaticMigration(all) {
  const groups = new Map();
  for (const x of all) { const k = H.normKey(x.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const fsVersions = [...S.fs.values()].map(d => ({ title: d.title, note: d.note || '' }));
  const plan = { write: [], identical: 0, already: 0, conflict: [] };
  for (const list of groups.values()) {
    list.sort((a, b) => Number(b.preferred) - Number(a.preferred) || b.priority - a.priority);
    const seen = new Set(); let n = 0;
    for (const x of list) {
      const key = H.normKey(x.lyrics);
      if (seen.has(key)) { plan.identical++; continue; }
      seen.add(key); n++;
      if (S.fs.has(x.id)) { plan.already++; continue; }
      const note = n === 1 ? '' : `版本 ${n}`;
      if (fsVersions.some(v => sameVersion(v, { title: x.title, note }))) { plan.conflict.push(x.title + (note ? '｜' + note : '')); continue; }
      const a = H.analyze(x.title, x.lyrics, { aliases: x.aliases });
      plan.write.push({ id: x.id, title: x.title.trim().slice(0, 100), aliases: (x.aliases || []).slice(0, 20),
        category: MIGRATE_CATEGORY[x.category] || x.category || '其他', note,
        lyrics: a.normalized || x.lyrics, active: true, origin: 'custom' });
    }
  }
  return plan;
}
async function migrateStatic() {
  if (!S.canEdit || S.busy) return;
  await guarded(async () => {
    $('listStatus').textContent = '正在讀取完整靜態歌詞庫…';
    const token = await window.auth.currentUser.getIdToken();
    const res = await fetch('api/hymn-admin-export', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
    if (!(res.headers.get('content-type') || '').includes('json')) throw new Error('找不到 /api/hymn-admin-export，請確認新版 _worker.js 已部署。');
    const data = await res.json();
    if (!res.ok || !data.available) throw new Error(data.error || '靜態歌詞庫讀不到。');
    await loadFs();
    const plan = planStaticMigration(data.songs);
    $('listStatus').textContent = '';
    if (!plan.write.length) { alert(`沒有需要搬移的歌曲。（已在資料庫 ${plan.already}、內容重複略過 ${plan.identical}${plan.conflict.length ? '、同名同備註衝突 ' + plan.conflict.length : ''}）`); return; }
    const versions = plan.write.filter(x => x.note).length;
    if (!confirm(`將把靜態歌詞庫寫入資料庫：\n\n・新增 ${plan.write.length} 首（其中 ${versions} 首是同名不同內容的其他版本，備註「版本 2」等）\n・歌詞內容重複、不搬：${plan.identical} 份\n・已在資料庫、跳過：${plan.already} 首` +
      (plan.conflict.length ? `\n・已有同名同備註的後台歌曲、跳過：${plan.conflict.length} 首（${plan.conflict.slice(0, 5).join('、')}${plan.conflict.length > 5 ? ' 等' : ''}）` : '') +
      `\n\n沿用原歌曲 ID，前台搜尋結果不變。確定開始？`)) return;
    const email = window.auth.currentUser.email, idxRef = window.db.collection('hymn_meta').doc('index');
    let done = 0;
    for (let i = 0; i < plan.write.length; i += 100) {
      const chunk = plan.write.slice(i, i + 100);
      await window.db.runTransaction(async tx => {
        const idxSnap = await tx.get(idxRef);
        const ids = new Set(chunk.map(d => d.id));
        const songs = ((idxSnap.exists && idxSnap.data().songs) || []).filter(e => !ids.has(e.i));
        for (const d of chunk) {
          const ref = window.db.collection('hymn_songs').doc(d.id);
          tx.set(ref, { title: d.title, aliases: d.aliases, category: d.category, note: d.note, lyrics: d.lyrics, active: true, origin: 'custom',
            version: 1, createdAt: ts(), createdBy: email, updatedAt: ts(), updatedBy: email });
          tx.set(ref.collection('revisions').doc(), { title: d.title, aliases: d.aliases, category: d.category, note: d.note, lyrics: d.lyrics,
            active: true, action: 'migrate-static', version: 1, editedAt: ts(), editedBy: email });
          songs.push(indexEntry(d));
        }
        tx.set(idxRef, { songs, rev: Math.max(Date.now(), Number(idxSnap.data()?.rev || 0) + 1), count: songs.length, updatedAt: ts(), updatedBy: email });
      });
      done += chunk.length;
      $('listStatus').textContent = `已搬移 ${done}/${plan.write.length} 首…`;
    }
    await loadAll(); verifySync();
    alert(`完成：已搬移 ${done} 首到資料庫。`);
  }, '搬移靜態歌詞');
}

// 搬移時自動產生的「版本 2、版本 3…」：一次刪除，每首只保留主要版本。
const extraVersions = () => S.rows.filter(r => /^版本 \d+$/.test(r.note || '') &&
  S.rows.some(o => o !== r && H.normKey(o.title) === H.normKey(r.title) && !o.note));
async function dropExtraVersions() {
  if (!S.canEdit || S.busy) return;
  const list = extraVersions();
  if (!list.length) { alert('沒有需要刪除的「版本 2、版本 3…」。'); return; }
  if (!confirm(`將永久刪除 ${list.length} 首搬移時產生的其他版本（每首保留備註空白的主要版本）：\n\n${list.map(r => `${r.title}｜${r.note}`).join('\n')}\n\n修改紀錄會保留。確定刪除？`)) return;
  await guarded(async () => {
    let n = 0;
    for (const r of list) { await removeSong(r.id, 'delete-extra-version'); n++; $('listStatus').textContent = `已刪除 ${n}/${list.length}…`; }
    await loadAll(); verifySync();
    alert(`完成：已刪除 ${n} 首其他版本。`);
  }, '刪除其他版本');
}

// ------------------------------------------------------------------ 段落自動標記
// 搬自 Word 的歌：用原始空行分段算好的建議（歌詞未再修改時才用）；其他歌：直接分析目前歌詞。
S.autoLabel = [];
async function autoLabelPreview() {
  if (!S.canEdit || S.busy) return;
  await guarded(async () => {
    $('listStatus').textContent = '正在分析歌詞段落…';
    await loadFs();
    let pre = {};
    try {
      const token = await window.auth.currentUser.getIdToken();
      const res = await fetch('api/hymn-admin-labels', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
      if ((res.headers.get('content-type') || '').includes('json')) pre = (await res.json()).songs || {};
    } catch (_) {}
    const A = window.HymnAutoLabel, list = [];
    for (const d of S.fs.values()) {
      if (!d.lyrics || A.hasLabels(d.lyrics, d.title)) continue;
      const p = pre[d.id];
      let prop = null;
      if (p && p.basis === A.basis(d.lyrics)) {
        const secs = H.parseLyrics(p.lyrics, d.title).sections;
        prop = { lyrics: p.lyrics, sections: secs, summary: secs.map(x => `${x.label}(${x.lines.length})`).join(' → '), from: 'Word 原始分段' };
      } else {
        const q = A.propose(d.lyrics, d.title);
        if (q) prop = { ...q, from: '依歌詞重複判斷' };
      }
      if (prop && prop.sections.length) list.push({ id: d.id, title: d.title, note: d.note || '', on: true, ...prop });
    }
    list.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hant'));
    S.autoLabel = list;
    $('listStatus').textContent = '';
    renderAutoLabel();
    $('autoLabelPanel').classList.remove('hidden');
    $('autoLabelPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, '分析段落');
  renderAutoLabel(); // 分析期間按鈕是忙碌狀態，結束後重畫才能按「寫入」
}
function renderAutoLabel() {
  const list = S.autoLabel, on = list.filter(x => x.on).length;
  $('autoLabelTitle').textContent = `段落自動標記建議：${list.length} 首（已勾選 ${on}）`;
  $('autoLabelApply').disabled = !on || S.busy;
  $('autoLabelList').innerHTML = list.length ? list.map((x, i) => `
    <details class="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1.5 text-xs">
      <summary class="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" data-al="${i}" ${x.on ? 'checked' : ''} onclick="event.stopPropagation()" class="accent-[#007E8A]">
        <b class="min-w-0 truncate">${esc(x.title)}${x.note ? '｜' + esc(x.note) : ''}</b>
        <span class="text-slate-500 truncate">${esc(x.summary)}</span>
        <span class="ml-auto shrink-0 text-[10px] text-slate-400">${esc(x.from)}</span>
      </summary>
      <pre class="mt-2 whitespace-pre-wrap font-sans text-[12px] leading-relaxed">${esc(x.lyrics)}</pre>
    </details>`).join('') : '<p class="text-xs text-slate-500">所有歌曲都已有段落標記。</p>';
  $('autoLabelList').querySelectorAll('input[data-al]').forEach(el => el.addEventListener('change', () => {
    S.autoLabel[Number(el.dataset.al)].on = el.checked; renderAutoLabel();
  }));
}
function autoLabelToggleAll() {
  const all = S.autoLabel.every(x => x.on);
  S.autoLabel.forEach(x => { x.on = !all; }); renderAutoLabel();
}
function autoLabelClose() { $('autoLabelPanel').classList.add('hidden'); }
async function autoLabelApply() {
  const picked = S.autoLabel.filter(x => x.on);
  if (!picked.length || !S.canEdit || S.busy) return;
  if (!confirm(`將替 ${picked.length} 首歌寫入段落標記（Verse／Chorus／Bridge）。\n只加上標記與分段，歌詞文字不變；修改紀錄會保留原版本。確定？`)) return;
  await guarded(async () => {
    const email = window.auth.currentUser.email, idxRef = window.db.collection('hymn_meta').doc('index');
    let done = 0, skipped = 0;
    for (let i = 0; i < picked.length; i += 100) {
      const chunk = picked.slice(i, i + 100);
      await window.db.runTransaction(async tx => {
        const idxSnap = await tx.get(idxRef);
        const snaps = await Promise.all(chunk.map(x => tx.get(window.db.collection('hymn_songs').doc(x.id))));
        const songs = (idxSnap.exists && idxSnap.data().songs) || [];
        snaps.forEach((snap, k) => {
          const x = chunk[k], p = snap.exists ? snap.data() : null;
          // 別人剛改過（已經有標記）就跳過，不覆蓋。
          if (!p || window.HymnAutoLabel.hasLabels(p.lyrics, p.title)) { skipped++; return; }
          const ref = snap.ref, version = (p.version || 0) + 1;
          const doc = { ...p, lyrics: x.lyrics, version, updatedAt: ts(), updatedBy: email };
          tx.set(ref, doc);
          tx.set(ref.collection('revisions').doc(), { title: p.title, aliases: p.aliases || [], category: p.category || '', note: p.note || '',
            lyrics: x.lyrics, active: p.active, action: 'auto-label', version, editedAt: ts(), editedBy: email });
          const at = songs.findIndex(e => e.i === x.id);
          const entry = indexEntry({ id: x.id, ...p, lyrics: x.lyrics });
          if (at >= 0) songs[at] = entry; else songs.push(entry);
          done++;
        });
        tx.set(idxRef, { songs, rev: Math.max(Date.now(), Number(idxSnap.data()?.rev || 0) + 1), count: songs.length, updatedAt: ts(), updatedBy: email });
      });
      $('listStatus').textContent = `已寫入 ${done}/${picked.length}…`;
    }
    autoLabelClose();
    await loadAll(); verifySync();
    alert(`完成：已替 ${done} 首加上段落標記${skipped ? `，${skipped} 首已有標記而略過` : ''}。`);
  }, '寫入段落標記');
}

// ------------------------------------------------------------------ 修復第一句
// 靜態歌詞庫搬入時，第一句歌詞和歌名相同的歌被誤當成「重複的歌名」刪掉。
// 清單（lyrics-db/title-line-restore.json）由原始靜態歌詞庫比對產生；只有目前第一句正好是「被刪那句的下一句」才判定為需要修復。
S.restore = []; S.restoreSrc = null;
const firstLyric = (lyrics, title) => { const sec = H.parseLyrics(lyrics, title).sections[0]; return sec ? sec.lines[0] || '' : ''; };
function restoreCandidates() {
  const out = [];
  for (const c of (S.restoreSrc || [])) {
    const d = S.fs.get(c.id) || [...S.fs.values()].find(x => H.normKey(x.title) === H.normKey(c.title) && !x.note);
    if (!d || !d.lyrics) continue;
    const first = H.normKey(firstLyric(d.lyrics, d.title));
    if (first === H.normKey(c.line) || first !== H.normKey(c.next)) continue;
    out.push({ id: d.id, title: d.title, note: d.note || '', line: c.line, next: c.next, on: true });
  }
  return out;
}
async function refreshRestoreButton() {
  const btn = $('btnRestoreFirst');
  if (!btn) return;
  if (!S.restoreSrc) {
    try {
      const token = await window.auth.currentUser.getIdToken();
      const r = await fetch('api/hymn-admin-restore', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
      S.restoreSrc = r.ok && (r.headers.get('content-type') || '').includes('json') ? ((await r.json()).songs || []) : [];
    } catch (_) { S.restoreSrc = []; }
  }
  const n = restoreCandidates().length;
  btn.textContent = `🩹 修復第一句（${n} 首）`;
  btn.classList.toggle('hidden', !S.canEdit || !n);
}
// 在歌詞第一句之前補回被刪的那句（第一個段落標籤之後、原第一句之前）。
function insertFirstLine(lyrics, title, line) {
  const rows = String(lyrics || '').replace(/\r\n?/g, '\n').split('\n');
  const target = H.normKey(firstLyric(lyrics, title));
  const at = rows.findIndex(r => r.trim() && H.normKey(r) === target);
  if (at < 0) return null;
  rows.splice(at, 0, line);
  return rows.join('\n');
}
async function restoreFirstPreview() {
  if (!S.canEdit || S.busy) return;
  await guarded(async () => {
    await loadFs();
    S.restore = restoreCandidates();
    renderRestore();
    $('restorePanel').classList.remove('hidden');
    $('restorePanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, '檢查第一句');
  renderRestore();
}
function renderRestore() {
  const list = S.restore, on = list.filter(x => x.on).length;
  $('restoreTitle').textContent = `修復被誤刪的第一句：${list.length} 首（已勾選 ${on}）`;
  $('restoreApply').disabled = !on || S.busy;
  $('restoreList').innerHTML = list.length ? list.map((x, i) => `
    <label class="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1.5 text-xs">
      <input type="checkbox" data-rs="${i}" ${x.on ? 'checked' : ''} class="mt-0.5 accent-[#007E8A]">
      <span class="min-w-0"><b>${esc(x.title)}${x.note ? '｜' + esc(x.note) : ''}</b><br>
        <span class="text-emerald-600 dark:text-emerald-400">＋ ${esc(x.line)}</span><br>
        <span class="text-slate-500">　 ${esc(x.next)} …</span></span>
    </label>`).join('') : '<p class="text-xs text-slate-500">沒有需要修復的歌。</p>';
  $('restoreList').querySelectorAll('input[data-rs]').forEach(el => el.addEventListener('change', () => { S.restore[Number(el.dataset.rs)].on = el.checked; renderRestore(); }));
}
function restoreToggleAll() { const all = S.restore.every(x => x.on); S.restore.forEach(x => { x.on = !all; }); renderRestore(); }
function restoreClose() { $('restorePanel').classList.add('hidden'); }
async function restoreApply() {
  const picked = S.restore.filter(x => x.on);
  if (!picked.length || !S.canEdit || S.busy) return;
  if (!confirm(`將替 ${picked.length} 首歌補回第一句歌詞，修改紀錄會保留目前版本，可還原。確定？`)) return;
  await guarded(async () => {
    const email = window.auth.currentUser.email, idxRef = window.db.collection('hymn_meta').doc('index');
    let done = 0, skipped = 0;
    await window.db.runTransaction(async tx => {
      const idxSnap = await tx.get(idxRef);
      const snaps = await Promise.all(picked.map(x => tx.get(window.db.collection('hymn_songs').doc(x.id))));
      const songs = (idxSnap.exists && idxSnap.data().songs) || [];
      snaps.forEach((snap, k) => {
        const x = picked[k], p = snap.exists ? snap.data() : null;
        const lyrics = p && H.normKey(firstLyric(p.lyrics, p.title)) === H.normKey(x.next) ? insertFirstLine(p.lyrics, p.title, x.line) : null;
        if (!lyrics) { skipped++; return; } // 別人剛改過就跳過
        const ref = snap.ref, version = (p.version || 0) + 1;
        tx.set(ref, { ...p, lyrics, version, updatedAt: ts(), updatedBy: email });
        tx.set(ref.collection('revisions').doc(), { title: p.title, aliases: p.aliases || [], category: p.category || '', note: p.note || '',
          lyrics, active: p.active, action: 'restore-first-line', version, editedAt: ts(), editedBy: email });
        const at = songs.findIndex(e => e.i === x.id), entry = indexEntry({ id: x.id, ...p, lyrics });
        if (at >= 0) songs[at] = entry; else songs.push(entry);
        done++;
      });
      tx.set(idxRef, { songs, rev: Math.max(Date.now(), Number(idxSnap.data()?.rev || 0) + 1), count: songs.length, updatedAt: ts(), updatedBy: email });
    });
    restoreClose();
    await loadAll(); verifySync();
    alert(`完成：已替 ${done} 首補回第一句${skipped ? `，${skipped} 首內容已變動而略過` : ''}。`);
  }, '修復第一句');
}

async function rebuildIndex() {
  // 只依現有歌曲重新產生搜尋索引，歌曲資料本身不會被修改或刪除，因此不需確認。
  if (!S.canEdit) return;
  await guarded(async () => {
    await loadFs();
    const songs = [...S.fs.values()].map(d => indexEntry({ id: d.id, title: d.title, aliases: d.aliases || [], category: d.category || '', active: d.active !== false, baseId: d.baseId, baseTitle: d.baseTitle, note: d.note || '', lyrics: d.lyrics }));
    await window.db.collection('hymn_meta').doc('index').set({ songs, rev: Date.now(), count: songs.length, updatedAt: ts(), updatedBy: window.auth.currentUser.email });
    await loadAll(); verifySync();
    alert(`已重建索引：${songs.length} 首。`);
  }, '重建索引');
}

// ------------------------------------------------------------------ 搜尋來源設定
const isAuto = s => !!BUILTIN[s.id] && s.parser === s.id;
function validUrl(u) {
  if (typeof u !== 'string' || u.length > 300 || /\s/.test(u)) return false;
  try { const x = new URL(u.split('{q}').join('x')); return x.protocol === 'https:' && !x.username && !x.password && x.hostname.includes('.'); } catch (_) { return false; }
}
async function loadSources() {
  $('sourceStatus').textContent = '讀取中…';
  try {
    const snap = await window.db.collection('hymn_sources').get();
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 999) - (b.order || 999));
    S.removed = [];
    if (rows.length) { S.sources = rows.map(r => ({ ...r, savedUrl: r.url })); $('sourceStatus').textContent = ''; }
    else { S.sources = DEFAULT_SOURCES.map(x => ({ ...x, unsaved: true })); $('sourceStatus').textContent = '尚未儲存過來源設定：歌詞頁目前使用內建預設（台灣聖經網 → 讚美之泉）。按「儲存」後才會存入 Firestore。'; }
    S.sourcesLoaded = true; renderSources();
  } catch (e) { $('sourceStatus').innerHTML = `<span class="text-rose-500">讀取失敗：${esc(friendly(e))}</span>`; }
}
function renderSources() {
  if (!$('sourceRows')) return; // 搜尋來源設定已移除
  const ro = !S.canEdit;
  $('sourceRows').innerHTML = S.sources.map((s, i) => `<div class="rounded-xl border border-slate-200 dark:border-white/10 p-2.5 space-y-2">
    <div class="flex items-center gap-2">
      <span class="text-xs font-extrabold text-slate-400 w-10 shrink-0">第 ${i + 2} 順</span>
      <input class="field" data-i="${i}" data-f="name" value="${esc(s.name)}" placeholder="網站名稱" maxlength="40" ${ro ? 'disabled' : ''}>
      <span class="chip shrink-0 ${isAuto(s) ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}">${isAuto(s) ? '🟢 自動搜尋（內建解析器）' : '🟠 連結搜尋（僅開啟網頁）'}</span>
    </div>
    <input class="field" data-i="${i}" data-f="url" value="${esc(s.url)}" placeholder="https://…（可用 {q} 代表歌名）" ${ro ? 'disabled' : ''}>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <label class="flex items-center gap-1.5 text-xs font-bold"><input type="checkbox" class="accent-[#007E8A]" data-i="${i}" data-f="enabled" ${s.enabled !== false ? 'checked' : ''} ${ro ? 'disabled' : ''}>啟用</label>
      <div class="flex gap-1.5">
        <button class="btn btn-ghost" data-mv="-1" data-i="${i}" ${ro || i === 0 ? 'disabled' : ''} aria-label="上移">▲</button>
        <button class="btn btn-ghost" data-mv="1" data-i="${i}" ${ro || i === S.sources.length - 1 ? 'disabled' : ''} aria-label="下移">▼</button>
        <button class="btn btn-danger" data-rm="${i}" ${ro ? 'disabled' : ''}>刪除</button>
      </div>
    </div></div>`).join('') || '<div class="text-xs text-slate-400 text-center py-3">目前沒有第 2 順位以後的來源。可按「還原內建來源」或「新增來源」。</div>';
}
function addSource() {
  if (S.sources.length >= 30) { alert('最多 30 個來源。'); return; }
  S.sources.push({ id: 'src-' + randomId().slice(0, 8), name: '', url: 'https://', enabled: true, parser: 'none', isNew: true });
  renderSources();
}
function restoreDefaultSources() {
  DEFAULT_SOURCES.forEach(d => { if (!S.sources.some(s => s.id === d.id)) { S.sources.push({ ...d }); S.removed = S.removed.filter(x => x !== d.id); } });
  renderSources();
}
async function saveSources() {
  if (!S.canEdit || S.busy) return;
  for (const [i, s] of S.sources.entries()) {
    if (!s.name || !s.name.trim()) { alert(`第 ${i + 2} 順位：請輸入網站名稱。`); return; }
    if (!validUrl(s.url)) { alert(`第 ${i + 2} 順位「${s.name}」：網址必須是 https:// 開頭、不可含帳號密碼或空白，且長度不超過 300。`); return; }
  }
  S.busy = true; $('btnSaveSources').disabled = true;
  try {
    // 新增或改過網址的連結型來源：先由伺服器實際測試；有問題就跳出提醒，由管理員決定是否仍要儲存。
    const toCheck = S.sources.filter(s => !isAuto(s) && s.enabled !== false && s.url !== s.savedUrl);
    if (toCheck.length) {
      $('sourceStatus').textContent = `正在檢查 ${toCheck.length} 個來源能否連線…`;
      const token = await window.auth.currentUser.getIdToken();
      const results = await Promise.all(toCheck.map(async s => {
        try {
          const r = await fetch('api/hymn-source-check?url=' + encodeURIComponent(s.url), { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
          if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('檢查服務尚未部署');
          return { s, ...(await r.json()) };
        } catch (e) { return { s, reachable: false, message: '無法執行檢查：' + (e.message || e) }; }
      }));
      const bad = results.filter(r => !(r.reachable && r.foundTitle && r.hasQ));
      const lines = results.map(r => `${bad.includes(r) ? '⚠️' : '✅'} ${r.s.name || '（未命名）'}：${r.message || r.error || '未知結果'}`);
      if (bad.length) {
        $('sourceStatus').innerHTML = '<span class="text-amber-600 dark:text-amber-400 font-bold">' + lines.map(esc).join('<br>') + '</span>';
        if (!confirm('以下來源可能無法正常搜尋：\n\n' + lines.join('\n') +
          '\n\n提醒：新增的來源都只會「開啟網頁讓你搜尋」，不會自動抓取歌詞。\n\n仍要儲存嗎？')) return;
      } else {
        alert('來源檢查通過：\n\n' + lines.join('\n') + '\n\n提醒：新增的來源只會「開啟網頁讓你搜尋」，不會自動抓取歌詞。');
      }
    }
    const email = window.auth.currentUser.email, batch = window.db.batch();
    S.sources.forEach((s, i) => batch.set(window.db.collection('hymn_sources').doc(s.id), {
      name: s.name.trim().slice(0, 40), url: s.url, enabled: s.enabled !== false, order: i + 2,
      parser: isAuto(s) ? s.id : 'none', updatedAt: ts(), updatedBy: email }));
    S.removed.forEach(id => batch.delete(window.db.collection('hymn_sources').doc(id)));
    await batch.commit();
    await loadSources();
    $('sourceStatus').innerHTML = '<span class="text-emerald-600 dark:text-emerald-400 font-bold">✅ 已儲存。歌詞頁下一次搜尋就會採用新順序，不需要重新部署。</span>';
  } catch (e) { $('sourceStatus').innerHTML = `<span class="text-rose-500 font-bold">儲存失敗：${esc(friendly(e))}</span>`; }
  finally { S.busy = false; $('btnSaveSources').disabled = !S.canEdit; }
}

