/* CLC YA 歌詞後台｜歌詞清單、同步狀態、寫入／刪除、清單操作（由 hymn-admin.js 拆出；各檔共用全域範圍，載入順序見 admin-hymns.html） */
'use strict';
// 字數：中文一字算 1，英文一個單字算 1（中英混合時兩者相加），例如 Amazing Grace＝2 字。
const FILTER_CATS = ['快歌', '慢歌', '英文歌', '台語歌'];
const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;
const isEnglishTitle = t => !CJK_RE.test(String(t || ''));
const titleLength = t => {
  const v = String(t || '').normalize('NFKC');
  const cjk = [...v].filter(c => CJK_RE.test(c)).length;
  const words = (v.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+(?:[,.'’][A-Za-z0-9]+)*/g) || []).length;
  return cjk + words;
};
const strokeOrder = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'base' });
const abcOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const defaultOrder = (a, b) => (b.isEn - a.isEn) ||
  (a.isEn ? abcOrder.compare(a.title, b.title) : (a.len - b.len) || strokeOrder.compare(a.title, b.title));
const KIND = { static: ['靜態原始', 'bg-slate-500/15 text-slate-600 dark:text-slate-300'], override: ['靜態＋已覆寫', 'bg-sky-500/15 text-sky-600 dark:text-sky-300'], custom: ['後台新增', 'bg-violet-500/15 text-violet-600 dark:text-violet-300'] };
function renderCompleteness() {
  const el = $('hymnCompleteness');
  if (!el) return;
  const active = S.rows.filter(r => r.active);
  const lyrics = active.filter(r => r.hasLyrics).length;
  const chords = active.filter(r => S.chordMap.get(r.id) === true).length;
  const missing = active.filter(r => S.chordMap.get(r.id) === false).length;
  const unknown = active.length - chords - missing;
  const both = active.filter(r => r.hasLyrics && S.chordMap.get(r.id) === true).length;
  el.textContent = '啟用歌曲 ' + active.length + '｜歌詞 ' + lyrics + '｜歌譜 ' + chords + '｜兩者皆有 ' + both + '｜缺歌譜 ' + missing
    + (unknown ? '｜' + (S.chordScanning ? '待讀取／未知 ' : '未知 ') + unknown : '') + (S.chordScanning ? '（讀取中…）' : '');
  const btn = $('refreshCompleteness');
  if (btn) btn.disabled = S.chordScanning;
}
function filtered() {
  const q = H.normKey($('fSearch').value), raw = $('fSearch').value.trim().toLowerCase();
  return S.rows.filter(r => {
    if (S.f.cat && r.category !== S.f.cat) return false;
    if (S.f.status && (S.f.status === 'on') !== r.active) return false;
    if (S.f.len && r.len !== Number(S.f.len)) return false;
    if (S.f.content === 'lyrics' && !r.hasLyrics) return false;
    if (S.f.content === 'chords' && S.chordMap.get(r.id) !== true) return false;
    if (!q && !raw) return true;
    return [r.title, r.note || '', ...r.aliases].some(n => (q && H.normKey(n).includes(q)) || String(n).toLowerCase().includes(raw));
  });
}
function renderList() {
  renderCompleteness();
  const rows = filtered();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  S.f.page = Math.min(S.f.page, pages - 1);
  const view = rows.slice(S.f.page * PAGE_SIZE, (S.f.page + 1) * PAGE_SIZE);
  $('songCount').textContent = `共 ${S.rows.length} 首（符合 ${rows.length}）｜靜態原始 ${S.rows.filter(r => r.kind === 'static').length}、已覆寫 ${S.rows.filter(r => r.kind === 'override').length}、後台新增 ${S.rows.filter(r => r.kind === 'custom').length}`;
  $('pgInfo').textContent = `第 ${S.f.page + 1} / ${pages} 頁`;
  $('pgPrev').disabled = S.f.page <= 0; $('pgNext').disabled = S.f.page >= pages - 1;
  if (!view.length) { $('songList').innerHTML = '<div class="lfa-empty-row">沒有符合的歌曲</div>'; return; }
  // 單列版面：分類下拉選單直接在歌名前，不再用第二行呈現分類或資訊。
  $('songList').innerHTML = view.map(r => {
    const [kindText, kindCls] = KIND[r.kind];
    const ed = S.canEdit ? '' : 'disabled';
    const categoryOptions = [...new Set([...CATS, r.category || '其他'])].map(c =>
      `<option value="${esc(c)}" ${r.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const note = r.note ? `<span class="chip bg-amber-500/10 text-amber-700 dark:text-amber-300 shrink-0">${esc(r.note)}</span>` : '';
    const full = [r.title, r.note, r.aliases.join('、'), kindText].filter(Boolean).join('｜');
    return `<div class="hymn-admin-one-row lfa-item ${r.active ? '' : 'lfa-off'}" title="${esc(full)}">
      <select class="field !w-[92px] !min-w-[92px] !px-1.5 !py-1 text-xs font-bold" data-category="${esc(r.key)}" aria-label="${esc(r.title)}分類" ${ed}>${categoryOptions}</select>
      <div class="hymn-row-title min-w-[110px] flex-1 font-extrabold text-sm truncate">${esc(r.title)}</div>
      ${note}
      <span class="chip ${kindCls} hidden md:inline shrink-0">${kindText}</span>
      <span class="chip ${r.active ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-500'} shrink-0">${r.active ? '啟用' : '停用'}</span>
      <button class="btn btn-primary shrink-0" data-act="edit" data-key="${esc(r.key)}">${S.canEdit ? '編輯' : '檢視'}</button>
      <button class="btn btn-ghost shrink-0" data-act="toggle" data-key="${esc(r.key)}" ${ed}>${r.active ? '停用' : '啟用'}</button>
      ${r.kind === 'override' ? `<button class="btn btn-ghost shrink-0" data-act="revert" data-key="${esc(r.key)}" ${ed}>還原原始</button>` : ''}
      ${r.kind === 'custom' ? `<button class="btn btn-danger shrink-0" data-act="delete" data-key="${esc(r.key)}" ${ed}>刪除</button>` : ''}
    </div>`;
  }).join('');
}

async function refreshHealth(expectCount) {
  const box = $('syncBox');
  try {
    const res = await fetch('api/hymn-health', { headers: { Accept: 'application/json' } });
    const h = await res.json();
    if (h.firestoreReady === undefined) { box.innerHTML = '<span class="text-amber-500 font-bold">⚠️ 前台 _worker.js 還是舊版，尚未讀取後台歌詞。</span> 請部署新版 _worker.js。'; return false; }
    const synced = h.firestoreReady && (expectCount === undefined || h.firestoreSongs === expectCount);
    box.innerHTML = h.firestoreReady
      ? `${synced ? '✅' : '⏳'} 前台搜尋已連線 Firestore：後台歌曲 ${h.firestoreSongs} 首（啟用 ${h.firestoreActive}）｜靜態庫 ${h.catalogCount} 筆${synced ? '' : '。尚未同步到最新，前台最多約 10 秒內生效'}`
      : `<span class="text-amber-500 font-bold">⚠️ 前台尚未讀到後台歌詞</span>：${esc(h.firestoreError || '請確認 Firestore Rules 已發布')}。儲存的資料目前不會出現在前台搜尋。`;
    return synced;
  } catch (e) { box.textContent = '無法檢查前台同步狀態：' + (e.message || e); return false; }
}
async function verifySync() {
  const expect = S.fs.size;
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, i ? 3000 : 1500));
    if (await refreshHealth(expect)) return;
  }
}

// ------------------------------------------------------------------ 寫入（歌曲 + 修訂 + 索引：同一個交易）
function indexEntry(d) {
  return { i: d.id, t: d.title, a: d.aliases, c: d.category, m: d.note || '', lc: H.charCount(d.lyrics || ''), on: d.active, b: d.baseId || '', bt: d.baseTitle || '', v: Date.now() };
}
async function writeSong(d) {
  if (d.origin === 'custom' && !S.staticOk) throw new Error('原始歌詞庫清單未完成載入，為避免重複歌曲，請重新整理後再上傳。');
  if ((d.note || '').length > 80) throw new Error('版本備註最多 80 字。');
  const email = window.auth.currentUser.email;
  const songRef = window.db.collection('hymn_songs').doc(d.id);
  const idxRef = window.db.collection('hymn_meta').doc('index');
  await window.db.runTransaction(async tx => {
    const songSnap = await tx.get(songRef);
    const idxSnap = await tx.get(idxRef);
    const prev = songSnap.exists ? songSnap.data() : null;
    if(d.expectedFill && (!prev||prev.origin!=='custom'||typeof prev.lyrics!=='string'||prev.lyrics.trim()||Number(prev.version||0)!==d.expectedVersion||H.normKey(prev.title)!==H.normKey(d.title)||H.normKey(prev.note||'')!==H.normKey(d.note||'')))throw new Error('待補歌詞資料已變更，請重新載入；不覆蓋現有歌詞。');
    // 批次覆蓋只可更新使用者剛剛指定的既有歌曲；若其他管理員已修改，停止覆蓋。
    if (d.expectedOverwrite) {
      if (d.origin === 'static-override' && !prev && d.expectedVersion === 0) {
        // 原始靜態歌：第一次覆寫是新增同 ID 的 Firestore 覆寫文件。
      } else if (!prev || H.normKey(prev.title) !== H.normKey(d.title) ||
                 H.normKey(prev.note || '') !== H.normKey(d.note || '') ||
                 Number(prev.version || 0) !== d.expectedVersion) {
        throw new Error('覆蓋目標已被其他管理員更新或變更；本首尚未覆蓋，請重新載入清單確認。');
      }
    }
    // 以同一筆 hymn_meta/index 交易檢查同名+備註，避免兩位管理員同時新增重複版本。
    const indexed = ((idxSnap.exists && idxSnap.data().songs) || []).filter(e => e.i !== d.id)
      .map(e => ({ id: e.i, title: e.t, note: e.m || '' }));
    const staticRows = S.staticSongs.filter(e => e.id !== d.id && !indexed.some(x => x.id === e.id));
    const versions = [...indexed, ...staticRows];
    const conflict = H.versionConflict(d.title, d.note || '', versions, d.id);
    const isGrandfathered = (prev && H.normKey(prev.title) === H.normKey(d.title) &&
      H.normKey(prev.note || '') === H.normKey(d.note || '')) ||
      (d.origin === 'static-override' && H.normKey(d.baseTitle) === H.normKey(d.title) && !d.note);
    if (d.expectedOverwrite) {
      // 覆蓋是沿用既有 ID，不允許在寫入途中冒出另一筆同名同備註歌曲。
      const othersWithSameVersion = versions.filter(r => H.normKey(r.title) === H.normKey(d.title) &&
        H.normKey(r.note || '') === H.normKey(d.note || ''));
      if (othersWithSameVersion.length) throw new Error('覆蓋時發現其他相同歌名＋備註的資料，已取消本首覆蓋，請重新檢查。');
    } else if (conflict.error && !isGrandfathered) throw new Error(conflict.error);
    const version = (prev ? prev.version || 0 : 0) + 1;
    const doc = { title: d.title, aliases: d.aliases, category: d.category, note: d.note || '', lyrics: d.lyrics, active: d.active, origin: d.origin, version,
      updatedAt: ts(), updatedBy: email, createdAt: prev ? prev.createdAt : ts(), createdBy: prev ? prev.createdBy : email };
    if (d.origin === 'static-override') { doc.baseId = d.baseId; doc.baseTitle = d.baseTitle; }
    if (prev && d.expectedOverwrite) {
      // 覆蓋前再保存完整歌詞快照，即使原曲是舊版手動匯入也可在修改紀錄找回。
      tx.set(songRef.collection('revisions').doc(), {
        title: prev.title, aliases: prev.aliases || [], category: prev.category || '', note: prev.note || '',
        lyrics: prev.lyrics, active: prev.active !== false, action: 'before-bulk-overwrite',
        version: prev.version || 0, editedAt: ts(), editedBy: email
      });
    }
    if (!prev && d.origin === 'static-override' && d.originalLyrics) {
      tx.set(songRef.collection('revisions').doc(), { title: d.baseTitle, aliases: [], category: '', note: '', lyrics: d.originalLyrics, active: true, action: 'original', version: 0, editedAt: ts(), editedBy: email });
    }
    tx.set(songRef, doc);
    tx.set(songRef.collection('revisions').doc(), { title: d.title, aliases: d.aliases, category: d.category, note: d.note || '', lyrics: d.lyrics, active: d.active, action: d.action, version, editedAt: ts(), editedBy: email });
    const songs = ((idxSnap.exists && idxSnap.data().songs) || []).filter(e => e.i !== d.id);
    songs.push(indexEntry(d));
    tx.set(idxRef, { songs, rev: Math.max(Date.now(), Number(idxSnap.data()?.rev || 0) + 1), count: songs.length, updatedAt: ts(), updatedBy: email });
  });
}
async function removeSong(id, action) {
  const email = window.auth.currentUser.email;
  const songRef = window.db.collection('hymn_songs').doc(id);
  const idxRef = window.db.collection('hymn_meta').doc('index');
  await window.db.runTransaction(async tx => {
    const songSnap = await tx.get(songRef);
    const idxSnap = await tx.get(idxRef);
    if (songSnap.exists) {
      const p = songSnap.data();
      tx.set(songRef.collection('revisions').doc(), { title: p.title, aliases: p.aliases || [], category: p.category || '', note: p.note || '', lyrics: p.lyrics, active: p.active, action, version: (p.version || 0) + 1, editedAt: ts(), editedBy: email });
      // 刪除的歌先放進回收桶保留 30 天，可還原
      if (action === 'delete') tx.set(window.db.collection('hymn_trash').doc(id), { ...p, deletedAt: ts(), deletedBy: email });
      tx.delete(songRef);
    }
    const songs = ((idxSnap.exists && idxSnap.data().songs) || []).filter(e => e.i !== id);
    tx.set(idxRef, { songs, rev: Math.max(Date.now(), Number(idxSnap.data()?.rev || 0) + 1), count: songs.length, updatedAt: ts(), updatedBy: email });
  });
}
async function fetchOriginalLyrics(id) {
  const res = await fetch(`api/hymn-search?source=1&id=${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
  if (!(res.headers.get('content-type') || '').includes('json')) throw new Error('找不到歌詞搜尋後端（/api/hymn-search）。');
  const d = await res.json();
  if (!d.found || !d.lyrics) throw new Error('靜態歌詞庫讀不到這首歌的原始歌詞。');
  return d.lyrics;
}
const rowByKey = k => S.rows.find(r => r.key === k);

async function guarded(fn, label) {
  if (S.busy) return;
  S.busy = true;
  try { await fn(); } catch (e) { console.error(label, e); alert(`${label}失敗：${friendly(e)}`); } finally { S.busy = false; }
}

async function toggleRow(row) {
  if (!S.canEdit) return;
  const next = !row.active;
  if (!confirm(`確定要${next ? '啟用' : '停用'}「${row.title}」？\n${next ? '' : '停用後前台搜尋不到這首歌；靜態原始歌詞不會被刪除，隨時可再啟用。'}`)) return;
  await guarded(async () => {
    let lyrics, origin, extra = {};
    const ov = S.fs.get(row.id);
    if (ov) { lyrics = ov.lyrics; origin = ov.origin; if (origin === 'static-override') extra = { baseId: ov.baseId, baseTitle: ov.baseTitle }; }
    else { lyrics = await fetchOriginalLyrics(row.id); origin = 'static-override'; extra = { baseId: row.id, baseTitle: row.title, originalLyrics: lyrics }; }
    await writeSong({ id: row.id, title: row.title, aliases: row.aliases, category: row.category, note: row.note || '', lyrics, active: next, origin, action: next ? 'enable' : 'disable', ...extra });
    await loadAll(); verifySync();
  }, next ? '啟用' : '停用');
}
async function quickCategory(row, category) {
  if (!S.canEdit || !category || row.category === category) return;
  await guarded(async () => {
    const existing = S.fs.get(row.id);
    const lyrics = existing ? existing.lyrics : await fetchOriginalLyrics(row.id);
    const origin = existing ? existing.origin : 'static-override';
    const extra = origin === 'static-override' ? { baseId: row.id, baseTitle: existing?.baseTitle || row.title,
      ...(!existing ? { originalLyrics: lyrics } : {}) } : {};
    await writeSong({ id: row.id, title: row.title, aliases: row.aliases, category, note: row.note || '',
      lyrics, active: row.active, origin, action: 'category', ...extra });
    await loadAll(); verifySync();
  }, '更新分類');
}

async function revertRow(row) {
  if (!S.canEdit || !confirm(`確定將「${row.title}」還原為靜態原始版本？\n後台覆寫版本（含停用狀態）會被移除；修改紀錄仍保留。`)) return;
  await guarded(async () => { await removeSong(row.id, 'revert-to-static'); await loadAll(); verifySync(); }, '還原');
}
async function deleteRow(row) {
  if (!S.canEdit || !confirm(`確定刪除「${row.title}」？\n刪除後會放在「🗑️ 回收桶」保留 30 天，期間可以還原。`)) return;
  await guarded(async () => { await removeSong(row.id, 'delete'); await loadAll(); verifySync(); }, '刪除');
}

// ------------------------------------------------------------------ 編輯器
function fillCategories(sel, current) {
  const cats = [...new Set([...CATS, ...S.rows.map(r => r.category).filter(Boolean), current].filter(Boolean))];
  $('edCat').innerHTML = cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('') + '<option value="__other">＋ 自訂分類…</option>';
  $('edCat').value = sel || '慢歌';
  $('edCatOther').classList.add('hidden');
}
