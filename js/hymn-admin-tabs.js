/* CLC YA 歌詞後台｜使用紀錄、分頁切換、回收桶、待審核、啟動（由 hymn-admin.js 拆出；各檔共用全域範圍，載入順序見 admin-hymns.html） */
'use strict';
const usage = { rows: null, request: 0 };
function setUsageDates() {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map(p => [p.type, Number(p.value)]));
  const today = new Date(Date.UTC(date.year, date.month - 1, date.day));
  const priorMonthDays = new Date(Date.UTC(date.year, date.month - 1, 0)).getUTCDate();
  const from = new Date(Date.UTC(date.year, date.month - 2, Math.min(date.day, priorMonthDays)));
  $('usageFrom').value = from.toISOString().slice(0, 10);
  $('usageTo').value = today.toISOString().slice(0, 10);
}

function renderUsage() {
  if (!usage.rows) return;
  const q = $('usageSearch').value.trim().normalize('NFKC').toLowerCase();
  const rows = usage.rows.filter(x => x.title.normalize('NFKC').toLowerCase().includes(q));
  $('usageSearchTotal').textContent = rows.reduce((sum, x) => sum + x.search, 0).toLocaleString('zh-TW');
  $('usageDownloadTotal').textContent = rows.reduce((sum, x) => sum + x.download, 0).toLocaleString('zh-TW');
  $('usageRows').innerHTML = rows.map(x => `<tr>
    <td>${esc(x.title)}${x.note ? ` <small>(${esc(x.note)})</small>` : ''}</td>
    <td style="text-align:right">${x.search}</td><td style="text-align:right">${x.download}</td></tr>`).join('');
  $('usageStatus').textContent = rows.some(row => row.search || row.download) ? '' : '這個範圍沒有符合的歌曲使用紀錄。';
  $('usageTotals').hidden = false;
  $('usageTable').hidden = !rows.length;
}

async function loadUsage() {
  const request = ++usage.request;
  usage.rows = null;
  $('usageTotals').hidden = true;
  $('usageTable').hidden = true;
  const from = new Date($('usageFrom').value + 'T00:00:00+08:00');
  const to = new Date($('usageTo').value + 'T00:00:00+08:00');
  if (!Number.isFinite(+from) || !Number.isFinite(+to) || from > to) {
    $('usageStatus').textContent = '請選擇有效的起始和結束日期。';
    return;
  }
  $('usageStatus').textContent = '讀取中…';
  try {
    const end = new Date(+to + 86400000);
    const query = window.db.collection('hymn_usage').where('createdAt', '>=', from).where('createdAt', '<', end).orderBy('createdAt').limit(500);
    const counts = new Map();
    let last = null;
    while (request === usage.request && S.canEdit) {
      const snap = await (last ? query.startAfter(last) : query).get();
      for (const doc of snap.docs) {
        const { songId, title, kind } = doc.data();
        if (!songId || !title || !['search', 'download'].includes(kind)) continue;
        if (!counts.has(songId)) counts.set(songId, { title, search: 0, download: 0 });
        const row = counts.get(songId);
        row.title = title;
        row[kind]++;
      }
      if (snap.size < 500) break;
      last = snap.docs.at(-1);
    }
    if (request !== usage.request || !S.canEdit) return;
    for (const [id, song] of S.fs) {
      const row = counts.get(id) || { search: 0, download: 0 };
      row.title = song.title || row.title;
      row.note = song.note;
      if (row.title) counts.set(id, row);
    }
    usage.rows = [...counts.values()].sort((a, b) => b.download - a.download || b.search - a.search || a.title.localeCompare(b.title, 'zh-TW'));
    renderUsage();
  } catch (err) {
    if (request === usage.request) $('usageStatus').textContent = err?.code === 'permission-denied'
      ? '目前無法讀取使用紀錄，請確認線上 Firestore 規則已開啟此功能。'
      : '讀取使用紀錄失敗：' + friendly(err);
  }
}

// 分頁：電腦左側分類＋右邊內容；手機先顯示分組清單（data-view=menu），點進去才顯示內容（data-view=detail）
const TABS = { songs: 'tabSongs', subs: 'tabSubs', usage: 'tabUsage', setlists: 'tabSetlists', trash: 'tabTrash', suggest: 'tabSuggest' };
function showTab(t) {
  if (['usage','setlists'].includes(t) && !S.canEdit) t = 'songs';
  if (!TABS[t]) t = 'songs';
  Object.entries(TABS).forEach(([k, id]) => $(id)?.classList.toggle('hidden', k !== t));
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('lfa-on', b.dataset.nav === t));
  $('tabBtnUsage')?.classList.toggle('hidden', !S.canEdit);
  const label = document.querySelector(`[data-nav="${t}"] .ha-nav-label`);
  if ($('haPageTitle')) $('haPageTitle').textContent = label ? label.textContent : '';
  if (t === 'usage') loadUsage(); else ++usage.request;
  if (t === 'setlists') loadSetlists();
  if (t === 'trash') loadTrash();
  if (t === 'subs') loadSubmissions();
  if (t === 'suggest') loadEditSuggestions();
}
function navTo(t) { showTab(t); $('haShell').dataset.view = 'detail'; window.scrollTo(0, 0); }
function navBack() { $('haShell').dataset.view = 'menu'; window.scrollTo(0, 0); }

// ------------------------------------------------------------------ 回收桶（hymn_trash，保留 30 天）
// 刪除時整首歌存進 hymn_trash/{歌曲ID}；超過 30 天在打開回收桶時清除。
// 回收桶上線前刪掉的歌：從修改紀錄（action=delete）找回 30 天內的。
const TRASH_DAYS = 30, DAY = 86400000;
S.trash = [];
const msOf = t => t?.toMillis?.() || 0;
async function loadTrash() {
  $('trashStatus').textContent = '讀取中…';
  const now = Date.now(), list = [], seen = new Set();
  try {
    const snap = await window.db.collection('hymn_trash').get();
    for (const d of snap.docs) {
      const x = d.data(), at = msOf(x.deletedAt) || now;
      if (now - at > TRASH_DAYS * DAY) { if (S.canEdit) d.ref.delete().catch(() => {}); continue; }
      seen.add(d.id); list.push({ id: d.id, data: x, at, by: x.deletedBy || '', from: 'trash' });
    }
  } catch (e) {
    $('trashStatus').textContent = e?.code === 'permission-denied' ? '讀取失敗：請確認 Firebase 線上規則已加入 hymn_trash 段落。' : '讀取失敗：' + friendly(e);
    $('trashList').innerHTML = ''; return;
  }
  try {
    const revs = await window.db.collectionGroup('revisions').get();
    const best = new Map();
    for (const d of revs.docs) {
      const x = d.data(), id = d.ref.parent.parent?.id;
      if (!id || x.action !== 'delete' || seen.has(id) || S.fs.has(id)) continue;
      const at = msOf(x.editedAt);
      if (!at || now - at > TRASH_DAYS * DAY) continue;
      if (!best.has(id) || best.get(id).at < at) best.set(id, { id, data: x, at, by: x.editedBy || '', from: 'revision' });
    }
    list.push(...best.values());
  } catch (_) { /* 修改紀錄的跨歌曲查詢需新版規則；沒有也不影響回收桶 */ }
  list.sort((a, b) => b.at - a.at);
  S.trash = list;
  $('trashStatus').textContent = list.length ? `共 ${list.length} 首，刪除超過 ${TRASH_DAYS} 天會自動清除。` : '回收桶是空的。';
  $('trashList').innerHTML = list.map((x, i) => {
    const left = Math.max(0, Math.ceil((x.at + TRASH_DAYS * DAY - now) / DAY));
    return `<details class="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-brand-card p-3 text-sm">
      <summary class="flex flex-wrap items-center gap-2 cursor-pointer">
        <b>${esc(x.data.title || '')}</b>${x.data.note ? `<span class="text-xs text-slate-500">｜${esc(x.data.note)}</span>` : ''}
        <span class="text-xs text-slate-500">${esc(new Date(x.at).toLocaleString('zh-TW'))} 由 ${esc(x.by)} 刪除</span>
        <span class="chip bg-amber-500/15 text-amber-600">剩 ${left} 天</span>
        <span class="ml-auto"><button type="button" class="btn btn-primary" data-trash-restore="${i}" ${S.canEdit ? '' : 'disabled'}>還原</button></span>
      </summary>
      <pre class="mt-2 whitespace-pre-wrap font-sans text-[13px] leading-relaxed">${esc(x.data.lyrics || '')}</pre>
    </details>`;
  }).join('');
  $('trashList').querySelectorAll('[data-trash-restore]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); restoreTrash(S.trash[Number(b.dataset.trashRestore)]); }));
}
async function restoreTrash(x) {
  if (!x || !S.canEdit || !confirm(`還原「${x.data.title}」到歌詞庫？`)) return;
  await guarded(async () => {
    const email = window.auth.currentUser.email, id = x.id;
    const songRef = window.db.collection('hymn_songs').doc(id), idxRef = window.db.collection('hymn_meta').doc('index');
    const p = x.data;
    await window.db.runTransaction(async tx => {
      const idxSnap = await tx.get(idxRef), cur = await tx.get(songRef);
      if (cur.exists) throw new Error('歌詞庫裡已經有這首歌（同一個 ID），不需要還原。');
      const version = (Number(p.version) || 0) + 1;
      const doc = { title: p.title, aliases: p.aliases || [], category: p.category || '', note: p.note || '', lyrics: p.lyrics,
        active: p.active !== false, origin: 'custom', version, updatedAt: ts(), updatedBy: email };
      if (p.createdAt) doc.createdAt = p.createdAt; if (p.createdBy) doc.createdBy = p.createdBy;
      tx.set(songRef, doc);
      tx.set(songRef.collection('revisions').doc(), { title: doc.title, aliases: doc.aliases, category: doc.category, note: doc.note, lyrics: doc.lyrics, active: doc.active, action: 'restore', version, editedAt: ts(), editedBy: email });
      const songs = ((idxSnap.exists && idxSnap.data().songs) || []).filter(e => e.i !== id);
      songs.push(indexEntry({ id, ...doc }));
      tx.set(idxRef, { songs, rev: Math.max(Date.now(), Number(idxSnap.data()?.rev || 0) + 1), count: songs.length, updatedAt: ts(), updatedBy: email });
      if (x.from === 'trash') tx.delete(window.db.collection('hymn_trash').doc(id));
    });
    await loadAll(); verifySync(); await loadTrash();
    alert(`已還原「${p.title}」。`);
  }, '還原');
}

// ------------------------------------------------------------------ 待審核（hymn_submissions）
S.subs = [];
// ------------------------------------------------------------------ 使用者修改建議（開關＋待處理清單）
async function loadEditSuggestions() {
  const tg = $('editSuggestToggle');
  if (!tg) return;
  try {
    const cfg = await window.db.collection('system_config').doc('hymn_edit_suggest').get();
    tg.checked = !!(cfg.exists && cfg.data().enabled === true);
    tg.disabled = !S.canEdit;
    const snap = await window.db.collection('hymn_edit_suggestions').where('status', '==', 'pending').get();
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    $('editSuggestStatus').textContent = (tg.checked ? '目前：收集中。' : '目前：已關閉。') + (list.length ? `待處理 ${list.length} 筆：` : '沒有待處理的修改建議。');
    $('editSuggestList').innerHTML = list.map(x => `
      <div class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-2">
        <b>${esc(String(x.title || '').replace(/^【|】$/g, ''))}</b>
        <span class="text-slate-500">${x.createdAt?.toDate ? esc(x.createdAt.toDate().toLocaleString('zh-TW')) : ''}</span>
        <span class="ml-auto flex gap-2">
          <a class="btn btn-primary" href="hymn-lyrics.html?review=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">到網站查看／採用</a>
          <button type="button" class="btn btn-danger" data-es-del="${esc(x.id)}" ${S.canEdit ? '' : 'disabled'}>不採用</button>
        </span>
      </div>`).join('');
    $('editSuggestList').querySelectorAll('[data-es-del]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('不採用這筆修改建議？')) return;
      try { await window.db.collection('hymn_edit_suggestions').doc(b.dataset.esDel).update({ status: 'rejected', reviewedAt: ts(), reviewedBy: window.auth.currentUser.email }); loadEditSuggestions(); }
      catch (e) { alert('操作失敗：' + friendly(e)); }
    }));
  } catch (e) {
    $('editSuggestStatus').textContent = e?.code === 'permission-denied' ? '讀取失敗：請確認 Firebase 線上規則已加入 hymn_edit_suggestions 段落。' : '讀取失敗：' + friendly(e);
  }
  if (!tg.dataset.ready) {
    tg.dataset.ready = '1';
    tg.addEventListener('change', async () => {
      if (!S.canEdit) return;
      try {
        await window.db.collection('system_config').doc('hymn_edit_suggest').set({ enabled: tg.checked, updatedAt: ts(), updatedBy: window.auth.currentUser.email });
        loadEditSuggestions();
      } catch (e) { tg.checked = !tg.checked; alert('儲存失敗：' + friendly(e)); }
    });
  }
}
async function loadSubmissions() {
  loadEditSuggestions();
  try {
    const snap = await window.db.collection('hymn_submissions').where('status', '==', 'pending').get();
    S.subs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    $('subsStatus').textContent = S.subs.length ? '' : '目前沒有待審核的歌詞。';
  } catch (e) {
    S.subs = [];
    $('subsStatus').textContent = e?.code === 'permission-denied'
      ? '讀取失敗：請確認 Firebase 線上規則已加入 hymn_submissions 段落。' : '讀取失敗：' + friendly(e);
  }
  const n = S.subs.length;
  $('subsCount').textContent = n; $('subsCount').classList.toggle('hidden', !n);
  $('subsList').innerHTML = S.subs.map((x, i) => {
    const dup = S.rows.some(r => H.normKey(r.title) === H.normKey(x.title));
    return `<details class="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-brand-card p-3 text-sm">
      <summary class="flex flex-wrap items-center gap-2 cursor-pointer">
        <b>${esc(x.title)}</b>
        ${dup ? '<span class="chip bg-amber-500/15 text-amber-600">歌詞庫已有同名歌</span>' : ''}
        <span class="text-xs text-slate-500">${x.createdAt?.toDate ? esc(x.createdAt.toDate().toLocaleString('zh-TW')) : ''}</span>
        <span class="ml-auto flex gap-2">
          <button type="button" class="btn btn-primary" data-sub-add="${i}" ${S.canEdit ? '' : 'disabled'}>加入歌詞庫</button>
          <button type="button" class="btn btn-danger" data-sub-del="${i}" ${S.canEdit ? '' : 'disabled'}>不採用</button>
        </span>
      </summary>
      <pre class="mt-2 whitespace-pre-wrap font-sans text-[13px] leading-relaxed">${esc(x.lyrics)}</pre>
    </details>`;
  }).join('');
  $('subsList').querySelectorAll('[data-sub-add]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); reviewSubmission(S.subs[Number(b.dataset.subAdd)]); }));
  $('subsList').querySelectorAll('[data-sub-del]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); rejectSubmission(S.subs[Number(b.dataset.subDel)]); }));
}
async function reviewSubmission(sub) {
  if (!S.canEdit || !sub) return;
  await openEditor(null);
  $('edName').value = sub.title;
  $('edLyrics').value = sub.lyrics;
  S.ed.submissionId = sub.id;
  refreshPreview();
}
async function rejectSubmission(sub) {
  if (!S.canEdit || !sub || !confirm(`不採用「${sub.title}」？這筆送審資料會被刪除。`)) return;
  try { await window.db.collection('hymn_submissions').doc(sub.id).delete(); }
  catch (e) { alert('刪除失敗：' + friendly(e)); }
  loadSubmissions();
}
function page(d) { S.f.page += d; renderList(); }

window.HymnAdmin = { navTo, navBack, restoreFirstPreview, restoreToggleAll, restoreClose, restoreApply, migrateStatic, dropExtraVersions, autoLabelPreview, autoLabelToggleAll, autoLabelClose, autoLabelApply, showTab, openEditor, closeEditor, setMode, save, tidy, dedupe, openHistory, closeHistory, page, rebuildIndex, addSource, restoreDefaultSources, saveSources, _state: S };

document.addEventListener('DOMContentLoaded', () => {
  initializeBulk();
  initializeSetlists();
  setUsageDates();
  $('usageSearch').addEventListener('input', renderUsage);
  $('usageFrom').addEventListener('change', loadUsage);
  $('usageTo').addEventListener('change', loadUsage);
  $('fSearch').addEventListener('input', () => { S.f.page = 0; renderList(); });
  $('fCategory').addEventListener('change', e => { S.f.cat = e.target.value; S.f.page = 0; renderList(); });
  $('fStatus').addEventListener('change', e => { S.f.status = e.target.value; S.f.page = 0; renderList(); });
  $('fLength').addEventListener('change', e => { S.f.len = e.target.value; S.f.page = 0; renderList(); });
  $('fContent')?.addEventListener('change', e => { S.f.content = e.target.value; S.f.page = 0; renderList(); });
  $('refreshCompleteness')?.addEventListener('click', () => loadAll(true));
  $('songList').addEventListener('change', ev => {
    const select = ev.target.closest('[data-category]'); if (!select) return;
    const row = rowByKey(select.dataset.category);
    if (row) quickCategory(row, select.value);
  });
  $('songList').addEventListener('click', ev => {
    const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return;
    const row = rowByKey(b.dataset.key); if (!row) return;
    ({ edit: openEditor, toggle: toggleRow, revert: revertRow, delete: deleteRow })[b.dataset.act](row);
  });
  ['edName', 'edAliases', 'edVersionNote', 'edLyrics', 'edActive'].forEach(id => $(id).addEventListener('input', refreshPreview));
  $('edCat').addEventListener('change', () => { $('edCatOther').classList.toggle('hidden', $('edCat').value !== '__other'); refreshPreview(); });
  $('wordFile').addEventListener('change', onWordFile);
  $('sourceRows')?.addEventListener('input', ev => {
    const t = ev.target, i = Number(t.dataset.i), f = t.dataset.f; if (!f || !S.sources[i]) return;
    S.sources[i][f] = f === 'enabled' ? t.checked : t.value;
  });
  $('sourceRows')?.addEventListener('click', ev => {
    const mv = ev.target.closest('[data-mv]'), rm = ev.target.closest('[data-rm]');
    if (mv && !mv.disabled) { const i = Number(mv.dataset.i), j = i + Number(mv.dataset.mv); [S.sources[i], S.sources[j]] = [S.sources[j], S.sources[i]]; renderSources(); }
    if (rm && !rm.disabled) {
      const i = Number(rm.dataset.rm), s = S.sources[i];
      if (!confirm(`確定刪除來源「${s.name || '（未命名）'}」？（按「儲存來源設定」後才會生效）`)) return;
      if (!s.isNew && !s.unsaved) S.removed.push(s.id);
      S.sources.splice(i, 1); renderSources();
    }
  });
  window.addEventListener('clc-admin-changed', onAdminState);
  if (window.canViewAdmin) onAdminState();
  setTimeout(() => { if (!S.entered && !window.canViewAdmin && !(window.auth && window.auth.currentUser)) onAdminState(); }, 3500);
});
