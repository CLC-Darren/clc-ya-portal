/**
 * CLC YA 歌詞管理後台（admin-hymns.html）
 * - 登入與管理員狀態完全沿用 header.js（window.auth / canViewAdmin / isAdmin / isViewer、clc-admin-changed）。
 * - 前端的 isAdmin 只用來決定畫面；真正的寫入權限由 Firestore Security Rules 驗證（viewer 寫入一定失敗）。
 * - 資料：hymn_songs（歌曲 / 覆寫 / 停用）、hymn_songs/{id}/revisions（修改紀錄）、
 *        hymn_meta/index（前台搜尋索引，與歌曲同一個交易寫入）、hymn_sources（搜尋來源設定）。
 */
/* CLC YA 歌詞後台｜核心：共用工具、狀態、登入、資料載入（由 hymn-admin.js 拆出；各檔共用全域範圍，載入順序見 admin-hymns.html） */
'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const H = window.HymnCore;
const CATS = ['快歌', '慢歌', '英文歌', '台語歌', '敬拜', '其他'];
const BUILTIN = { taiwanbible: '台灣聖經網', sop: '讚美之泉' };
const DEFAULT_SOURCES = [
  { id: 'taiwanbible', name: '台灣聖經網', url: 'https://taiwanbible.com/web/lyrics/', enabled: true, parser: 'taiwanbible' },
  { id: 'sop', name: '讚美之泉', url: 'https://sop.org/songs/', enabled: true, parser: 'sop' }
];
const PAGE_SIZE = 40;
const S = { entered: false, canEdit: false, staticSongs: [], staticOk: false, staticMsg: '', fs: new Map(), rows: [],
  chordMap: new Map(), chordRequest: 0, chordScanning: false, f: { q: '', cat: '', status: '', len: '', content: '', page: 0 }, ed: null, sources: [], removed: [], sourcesLoaded: false, busy: false, mode: 'text', bulk: [] };

const ts = () => firebase.firestore.FieldValue.serverTimestamp();
const fmtTime = ms => ms ? new Date(ms).toLocaleString('zh-TW', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const millis = t => (t && typeof t.toMillis === 'function') ? t.toMillis() : 0;
const randomId = () => { const b = new Uint8Array(12); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
const friendly = e => {
  const code = e && (e.code || '');
  if (/permission-denied/.test(code)) return '權限不足（permission-denied）：請確認 Firestore Rules 已發布新版（含 hymn_songs / hymn_meta / hymn_sources），且此帳號是 admin（viewer 不能修改）。';
  if (/unavailable|network/.test(code)) return '網路或 Firestore 暫時無法連線，資料沒有儲存，請稍後重試。';
  return (e && e.message) || String(e);
};

// ------------------------------------------------------------------ 權限畫面
function gate(html, show = true) { const g = $('gate'); g.innerHTML = html; g.classList.toggle('hidden', !show); }
function onAdminState() {
  if (!window.canViewAdmin) {
    S.entered = false;
    ++S.chordRequest; S.chordMap.clear(); S.chordScanning = false;
    if (S.canEdit) { S.canEdit = false; showTab('songs'); }
    usage.rows = null;
    $('usageRows').replaceChildren();
    clearSetlists();
    $('panel').classList.add('hidden'); $('viewerNote').classList.add('hidden');
    gate('請先使用已授權的 Google 管理員帳號登入後才能管理歌詞。<button class="btn btn-primary ml-2" onclick="triggerAdminLogin()">管理員登入</button>');
    return;
  }
  S.canEdit = !!window.isAdmin;
  if (sl.uid && sl.uid !== window.auth?.currentUser?.uid) { clearSetlists(); if (S.canEdit && !$('tabSetlists').classList.contains('hidden')) loadSetlists(); }
  $('tabBtnUsage').classList.toggle('hidden', !S.canEdit);
  $('tabBtnSetlists').classList.toggle('hidden', !S.canEdit);
  if (!S.canEdit) { if (!$('tabSetlists').classList.contains('hidden')) showTab('songs'); clearSetlists(); }
  if (!S.canEdit && !$('tabUsage').classList.contains('hidden')) {
    showTab('songs');
    usage.rows = null;
    $('usageRows').replaceChildren();
  }
  gate('', false);
  $('viewerNote').classList.toggle('hidden', S.canEdit);
  $('panel').classList.remove('hidden');
  ['btnNew', 'btnAddSource', 'btnRestoreSources', 'btnSaveSources', 'bulkSave', 'bulkFiles'].forEach(id => { if ($(id)) $(id).disabled = !S.canEdit; });
  if (!S.entered) { S.entered = true; loadAll(); if (S.canEdit) { loadSubmissions(); if (location.hash === '#setlists') navTo('setlists'); } }
  else { renderList(); renderSources(); }
}

// ------------------------------------------------------------------ 讀取資料
async function loadFs() {
  const snap = await window.db.collection('hymn_songs').get();
  S.fs = new Map(snap.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
}
async function loadStatic() {
  S.staticSongs = []; S.staticOk = false; S.staticMsg = '';
  try {
    const token = await window.auth.currentUser.getIdToken();
    const res = await fetch('api/hymn-admin-list', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
    if (res.status === 404 || !(res.headers.get('content-type') || '').includes('json')) throw new Error('找不到 /api/hymn-admin-list：請確認已部署新版 _worker.js。');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    if (!data.available) throw new Error('靜態歌詞庫尚未部署（lyrics-db/catalog.json 讀不到）。');
    S.staticSongs = data.songs; S.staticOk = true;
  } catch (e) { S.staticMsg = '無法載入靜態歌詞庫清單：' + (e.message || e); }
}
async function loadAll(refreshChords = false) {
  $('listStatus').textContent = '正在讀取歌詞資料…';
  try {
    await Promise.all([loadFs(), loadStatic()]);
    buildRows(); renderList(); if (!$('tabSetlists')?.classList.contains('hidden')) renderSetlists();
    $('listStatus').innerHTML = S.staticMsg ? `<span class="text-amber-500 font-bold">${esc(S.staticMsg)}</span> 目前只顯示後台（Firestore）歌曲。` : '';
    refreshHealth();
    loadChordCompleteness(refreshChords);
  } catch (e) {
    $('listStatus').innerHTML = `<span class="text-rose-500 font-bold">讀取失敗：${esc(friendly(e))}</span>`;
  }
}
function buildRows() {
  const rows = [], used = new Set();
  const fsToRow = (d, kind, st) => ({ key: d.id, id: d.id, kind, title: d.title, aliases: d.aliases || [], category: d.category || '', note: d.note || '', active: d.active !== false,
    updatedAt: millis(d.updatedAt), updatedBy: d.updatedBy || '', version: d.version || 0, baseTitle: d.baseTitle || (st && st.title) || '', dupes: st ? st.dupes : 0 });
  for (const st of S.staticSongs) {
    const ov = S.fs.get(st.id);
    if (ov) { rows.push(fsToRow(ov, 'override', st)); used.add(ov.id); }
    else rows.push({ key: st.id, id: st.id, kind: 'static', title: st.title, aliases: st.aliases || [], category: st.category || '', note: st.note || '', active: true, updatedAt: 0, updatedBy: '', version: 0, baseTitle: st.title, dupes: st.dupes });
  }
  // 靜態歌詞庫停用後（清單為空），所有資料庫歌曲一律視為一般歌曲：只有編輯／停用／刪除。
  for (const d of S.fs.values()) if (!used.has(d.id)) rows.push(fsToRow(d, d.origin === 'static-override' && S.staticSongs.length ? 'override' : 'custom', null));
  rows.forEach(r => { r.isEn = isEnglishTitle(r.title); r.len = titleLength(r.title); r.hasLyrics = r.kind === 'static' || (typeof S.fs.get(r.id)?.lyrics === 'string' && !!S.fs.get(r.id).lyrics.trim()); });
  rows.sort(defaultOrder);
  S.rows = rows;
  $('btnMigrate').classList.toggle('hidden', !S.canEdit || !rows.some(r => r.kind === 'static'));
  $('btnDropVersions').classList.toggle('hidden', !S.canEdit || !extraVersions().length);
  // 只有「沒有段落標記、且判斷得出分段」的歌存在時才顯示；已標記或已編輯過標記的歌永遠不會被重新標記。
  refreshRestoreButton();
  const needLabel = !!window.HymnAutoLabel && [...S.fs.values()].some(d => d.lyrics && window.HymnAutoLabel.propose(d.lyrics, d.title));
  $('btnAutoLabel').classList.toggle('hidden', !S.canEdit || !needLabel);
  const sel = $('fCategory'), cur = sel.value;
  sel.innerHTML = '<option value="">全部分類</option>' + FILTER_CATS.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  sel.value = FILTER_CATS.includes(cur) ? cur : '';
  const lens = [...new Set(rows.map(r => r.len))].sort((a, b) => a - b);
  const lsel = $('fLength'), lcur = lsel.value;
  lsel.innerHTML = '<option value="">全部字數</option>' + lens.map(n => `<option value="${n}">${n} 字</option>`).join('');
  lsel.value = lens.includes(Number(lcur)) ? lcur : '';
}

// ------------------------------------------------------------------ 清單
// 預設排序：英文歌依 A→Z；中文歌依歌名字數少→多，字數相同再依筆畫。

/* Read-only completeness. Rules allow document get, not collection list.
   Cache per page session; manual refresh rechecks every song. */
async function loadChordCompleteness(force = false) {
  const uid = window.auth?.currentUser?.uid;
  if (!uid || !window.canViewAdmin || !S.entered) return;
  if (force) S.chordMap.clear();
  const ids = new Set(S.rows.map(r => r.id));
  for (const id of S.chordMap.keys()) if (!ids.has(id)) S.chordMap.delete(id);
  const pending = [...ids].filter(id => !S.chordMap.has(id));
  const run = ++S.chordRequest;
  const valid = () => run === S.chordRequest && window.canViewAdmin && window.auth?.currentUser?.uid === uid;
  S.chordScanning = pending.length > 0;
  renderCompleteness();
  for (let i = 0; i < pending.length; i += 16) {
    if (!valid()) return;
    const results = await Promise.all(pending.slice(i, i + 16).map(async id => {
      if (!/^[a-f0-9]{24}$/.test(id)) return [id, false];
      try {
        const snap = await window.db.collection('hymn_chord_layouts').doc(id).get({ source: 'server' });
        return [id, snap.exists && H.hasChordSource(snap.data()?.source)];
      } catch (_) { return [id, null]; }
    }));
    if (!valid()) return;
    for (const [id, value] of results) S.chordMap.set(id, value);
    renderCompleteness();
  }
  if (!valid()) return;
  S.chordScanning = false;
  renderList();
}
