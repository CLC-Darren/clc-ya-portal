/**
 * CLC YA 歌詞管理後台（admin-hymns.html）
 * - 登入與管理員狀態完全沿用 header.js（window.auth / canViewAdmin / isAdmin / isViewer、clc-admin-changed）。
 * - 前端的 isAdmin 只用來決定畫面；真正的寫入權限由 Firestore Security Rules 驗證（viewer 寫入一定失敗）。
 * - 資料：hymn_songs（歌曲 / 覆寫 / 停用）、hymn_songs/{id}/revisions（修改紀錄）、
 *        hymn_meta/index（前台搜尋索引，與歌曲同一個交易寫入）、hymn_sources（搜尋來源設定）。
 */
(function () {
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
    f: { q: '', cat: '', status: '', len: '', page: 0 }, ed: null, sources: [], removed: [], sourcesLoaded: false, busy: false, mode: 'text', bulk: [] };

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
      if (S.canEdit) { S.canEdit = false; showTab('songs'); }
      usage.rows = null;
      $('usageRows').replaceChildren();
      $('panel').classList.add('hidden'); $('viewerNote').classList.add('hidden');
      gate('請先使用已授權的 Google 管理員帳號登入後才能管理歌詞。<button class="btn btn-primary ml-2" onclick="triggerAdminLogin()">管理員登入</button>');
      return;
    }
    S.canEdit = !!window.isAdmin;
    $('tabBtnUsage').classList.toggle('hidden', !S.canEdit);
    if (!S.canEdit && !$('tabUsage').classList.contains('hidden')) {
      showTab('songs');
      usage.rows = null;
      $('usageRows').replaceChildren();
    }
    gate('', false);
    $('viewerNote').classList.toggle('hidden', S.canEdit);
    $('panel').classList.remove('hidden');
    ['btnNew', 'btnAddSource', 'btnRestoreSources', 'btnSaveSources', 'bulkSave', 'bulkFiles'].forEach(id => { if ($(id)) $(id).disabled = !S.canEdit; });
    if (!S.entered) { S.entered = true; loadAll(); if (S.canEdit) loadSubmissions(); }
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
  async function loadAll() {
    $('listStatus').textContent = '正在讀取歌詞資料…';
    try {
      await Promise.all([loadFs(), loadStatic()]);
      buildRows(); renderList();
      $('listStatus').innerHTML = S.staticMsg ? `<span class="text-amber-500 font-bold">${esc(S.staticMsg)}</span> 目前只顯示後台（Firestore）歌曲。` : '';
      refreshHealth();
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
    rows.forEach(r => { r.isEn = isEnglishTitle(r.title); r.len = titleLength(r.title); });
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
  function filtered() {
    const q = H.normKey($('fSearch').value), raw = $('fSearch').value.trim().toLowerCase();
    return S.rows.filter(r => {
      if (S.f.cat && r.category !== S.f.cat) return false;
      if (S.f.status && (S.f.status === 'on') !== r.active) return false;
      if (S.f.len && r.len !== Number(S.f.len)) return false;
      if (!q && !raw) return true;
      return [r.title, r.note || '', ...r.aliases].some(n => (q && H.normKey(n).includes(q)) || String(n).toLowerCase().includes(raw));
    });
  }
  function renderList() {
    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    S.f.page = Math.min(S.f.page, pages - 1);
    const view = rows.slice(S.f.page * PAGE_SIZE, (S.f.page + 1) * PAGE_SIZE);
    $('songCount').textContent = `共 ${S.rows.length} 首（符合 ${rows.length}）｜靜態原始 ${S.rows.filter(r => r.kind === 'static').length}、已覆寫 ${S.rows.filter(r => r.kind === 'override').length}、後台新增 ${S.rows.filter(r => r.kind === 'custom').length}`;
    $('pgInfo').textContent = `第 ${S.f.page + 1} / ${pages} 頁`;
    $('pgPrev').disabled = S.f.page <= 0; $('pgNext').disabled = S.f.page >= pages - 1;
    if (!view.length) { $('songList').innerHTML = '<div class="text-center text-sm text-slate-400 py-8">沒有符合的歌曲</div>'; return; }
    // 單列版面：分類下拉選單直接在歌名前，不再用第二行呈現分類或資訊。
    $('songList').innerHTML = view.map(r => {
      const [kindText, kindCls] = KIND[r.kind];
      const ed = S.canEdit ? '' : 'disabled';
      const categoryOptions = [...new Set([...CATS, r.category || '其他'])].map(c =>
        `<option value="${esc(c)}" ${r.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
      const note = r.note ? `<span class="chip bg-amber-500/10 text-amber-700 dark:text-amber-300 shrink-0">${esc(r.note)}</span>` : '';
      const full = [r.title, r.note, r.aliases.join('、'), kindText].filter(Boolean).join('｜');
      return `<div class="hymn-admin-one-row rounded-2xl border border-slate-200 dark:border-brand-border bg-white dark:bg-brand-card px-2.5 py-2 flex items-center gap-2 min-w-[600px] ${r.active ? '' : 'opacity-70'}" title="${esc(full)}">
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
  function setMode(m) {
    S.mode = m;
    $('modeText').className = 'btn ' + (m === 'text' ? 'tab-on' : 'btn-ghost');
    $('modeWord').className = 'btn ' + (m === 'word' ? 'tab-on' : 'btn-ghost');
    $('wordBox').classList.toggle('hidden', m !== 'word');
  }
  function showError(msg) { const e = $('edError'); e.textContent = msg || ''; e.classList.toggle('hidden', !msg); }

  async function openEditor(row) {
    showError('');
    const ed = { row, id: row ? row.id : randomId(), origin: 'custom', baseId: '', baseTitle: '', originalLyrics: '', existing: false };
    S.ed = ed;
    const ro = !S.canEdit;
    $('edTitle').textContent = row ? (ro ? `檢視歌詞：${row.title}` : `編輯歌詞：${row.title}`) : '新增歌詞';
    $('edModeBar').classList.toggle('hidden', ro);
    $('edSave').classList.toggle('hidden', ro);
    $('btnHistory').classList.toggle('hidden', !(row && row.kind !== 'static'));
    setMode('text');
    const note = $('edNote');
    note.classList.add('hidden');
    let lyrics = '', loadFailed = false;
    $('edSave').disabled = false;
    if (row) {
      const ov = S.fs.get(row.id);
      ed.existing = true;
      if (ov) { ed.origin = ov.origin; ed.baseId = ov.baseId || ''; ed.baseTitle = ov.baseTitle || ''; lyrics = ov.lyrics; }
      else {
        ed.origin = 'static-override'; ed.baseId = row.id; ed.baseTitle = row.title;
        note.textContent = '這是靜態歌詞庫的原始版本。儲存後會在 Firestore 建立「覆寫版本」，原始 Word / JSON 檔不會被修改，隨時可按「還原原始」。';
        note.classList.remove('hidden');
        $('edLyrics').value = '正在載入原始歌詞…';
        $('editorModal').classList.remove('hidden');
        try { lyrics = await fetchOriginalLyrics(row.id); ed.originalLyrics = lyrics; }
        catch (e) { showError('無法載入原始歌詞：' + (e.message || e) + '（為避免覆蓋成空白，已停用儲存）'); loadFailed = true; lyrics = ''; }
      }
    }
    $('edName').value = row ? row.title : '';
    $('edAliases').value = row ? row.aliases.join(', ') : '';
    $('edVersionNote').value = row ? row.note || '' : '';
    fillCategories(row ? row.category : '慢歌', row ? row.category : '');
    $('edActive').checked = row ? row.active : true;
    $('edLyrics').value = lyrics;
    ['edName', 'edAliases', 'edLyrics', 'edCat', 'edCatOther', 'edVersionNote', 'edActive'].forEach(id => { $(id).disabled = ro; });
    $('edSave').disabled = loadFailed;
    $('editorModal').classList.remove('hidden');
    refreshPreview();
  }
  function closeEditor() { $('editorModal').classList.add('hidden'); S.ed = null; }

  function currentForm() {
    const title = H.stripBrackets($('edName').value);
    const aliases = H.parseAliases($('edAliases').value, title);
    let category = $('edCat').value === '__other' ? $('edCatOther').value.trim() : $('edCat').value;
    return { title, aliases, category: (category || '其他').slice(0, 20), note: $('edVersionNote').value.trim(), lyricsRaw: $('edLyrics').value, active: $('edActive').checked };
  }
  function refreshPreview() {
    if (!S.ed) return;
    const f = currentForm();
    const a = H.analyze(f.title, f.lyricsRaw, { aliases: f.aliases });
    const sim = f.title ? H.findSimilar(f.title, f.aliases, S.rows.map(r => ({ id: r.id, title: r.title, aliases: r.aliases })), S.ed.id) : { exact: [], similar: [] };
    $('edPreview').innerHTML = a.sections.length
      ? `<div class="font-extrabold text-base">${esc(f.title || '（未命名）')}</div>` + a.sections.map(s => `<div><div class="text-[10px] font-bold text-[#007E8A] dark:text-teal-300 mb-0.5">${esc(s.label)}</div>${s.lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>`).join('')
      : '<div class="text-slate-400 text-xs">尚無歌詞</div>';
    const items = [];
    a.errors.forEach(t => items.push(`<div class="text-rose-500">⛔ ${esc(t)}</div>`));
    const exactTitle = H.versionConflict(f.title, f.note, S.rows, S.ed.id);
    const grandfathered = !!S.ed.row && H.normKey(S.ed.row.title) === H.normKey(f.title) &&
      H.normKey(S.ed.row.note || '') === H.normKey(f.note || '');
    if (exactTitle.matches.length) items.push(`<div class="text-amber-600 dark:text-amber-400">⚠️ 已有同名歌曲：${exactTitle.matches.map(x => esc(x.title + '（' + (x.note || '原始版') + '）')).join('、')}。</div>`);
    if (exactTitle.error && !grandfathered) items.push(`<div class="text-rose-600 font-bold">⛔ ${esc(exactTitle.error)}</div>`);
    sim.similar.slice(0, 3).forEach(r => items.push(`<div class="text-amber-600 dark:text-amber-400">ℹ️ 可能相似的歌名：「${esc(r.title)}」</div>`));
    a.warnings.forEach(t => items.push(`<div class="text-amber-600 dark:text-amber-400">⚠️ ${esc(t)}</div>`));
    if (!items.length && a.sections.length) items.push('<div class="text-emerald-600 dark:text-emerald-400">✅ 格式正常，可儲存。</div>');
    $('edIssues').innerHTML = items.join('');
  }
  function tidy() { const f = currentForm(); $('edLyrics').value = H.normalizeLyrics(f.lyricsRaw, f.title); refreshPreview(); }
  function dedupe() {
    const f = currentForm();
    const p = H.parseLyrics(f.lyricsRaw, f.title);
    $('edLyrics').value = H.serialize(H.dedupeSections(p.sections)); refreshPreview();
  }

  async function save() {
    if (!S.canEdit || !S.ed || S.busy) return;
    showError('');
    const f = currentForm(), ed = S.ed;
    const a = H.analyze(f.title, f.lyricsRaw, { aliases: f.aliases });
    if (a.errors.length) { showError(a.errors.join(' ')); return; }
    const conflict = H.versionConflict(f.title, f.note, S.rows, ed.id);
    const unchangedVersion = ed.row && H.normKey(ed.row.title) === H.normKey(f.title) &&
      H.normKey(ed.row.note || '') === H.normKey(f.note || '');
    if (conflict.error && !unchangedVersion) { showError(conflict.error); refreshPreview(); return; }
    if (conflict.matches.length && !unchangedVersion &&
        !confirm(`「${f.title}」已有其他版本，確定新增備註「${f.note}」的獨立版本？`)) return;
    S.busy = true; $('edSave').disabled = true; $('edSave').textContent = '儲存中…';
    try {
      await writeSong({ id: ed.id, title: f.title, aliases: f.aliases, category: f.category, lyrics: a.normalized, active: f.active,
        note: f.note, origin: ed.origin, baseId: ed.baseId, baseTitle: ed.baseTitle, originalLyrics: ed.originalLyrics, action: ed.existing ? 'update' : 'create' });
      const subId = ed.submissionId;
      closeEditor();
      S.busy = false;
      if (subId) {
        await window.db.collection('hymn_submissions').doc(subId)
          .update({ status: 'approved', reviewedBy: window.auth.currentUser.email, reviewedAt: ts() }).catch(e => console.warn(e));
        loadSubmissions();
      }
      await loadAll(); verifySync();
    } catch (e) { console.error(e); showError('儲存失敗：' + friendly(e)); }
    finally { S.busy = false; $('edSave').disabled = false; $('edSave').textContent = '💾 儲存'; }
  }

  async function onWordFile(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file || !S.ed) return;
    showError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('檔案超過 5 MB。');
      const r = await H.readWord(await file.arrayBuffer(), file.name, window.JSZip, window.docToText);
      if (!S.ed.existing || !$('edName').value.trim()) $('edName').value = r.title;
      $('edLyrics').value = r.lyrics;
      refreshPreview();
      const dup = H.versionConflict($('edName').value, $('edVersionNote').value, S.rows, S.ed.id);
      if (dup.matches.length && !S.ed.existing) {
        showError(dup.error || `「${r.title}」已有其他版本；請確認此歌的新版本備註。`);
        $('edVersionNote').focus();
      }
      if (r.warnings.length) $('edIssues').insertAdjacentHTML('beforeend', r.warnings.map(w => `<div class="text-amber-600 dark:text-amber-400">📄 ${esc(w)}</div>`).join(''));
      if (S.ed.existing && H.normKey(r.title) !== H.normKey($('edName').value)) $('edIssues').insertAdjacentHTML('beforeend', `<div class="text-amber-600 dark:text-amber-400">📄 Word 內的歌名是「${esc(r.title)}」，與目前歌名不同；已保留目前歌名。</div>`);
      setMode('text');
    } catch (e) { showError('Word 匯入失敗：' + (e.message || e)); }
  }

  // ------------------------------------------------------------------ 多個 Word 匯入：待匯入項目可略過或安全覆蓋同名同備註版本。
  const sameVersion = (a, b) => H.normKey(a.title) === H.normKey(b.title) &&
    H.normKey(a.note || '') === H.normKey(b.note || '');

  function bulkCheck(item) {
    if (item.done) return { error: '', mode: 'done' };
    if (item.error) return { error: item.error, mode: 'error' };
    const analyzed = H.analyze(item.title, item.lyrics, { aliases: [] });
    if (analyzed.errors.length) return { error: analyzed.errors[0], mode: 'error' };

    // 同批多個 Word 若歌名＋備註都一樣，先移除或重新命名，不能不明確地互相覆蓋。
    const queued = S.bulk.filter(x => x.id !== item.id && !x.done && !x.error && sameVersion(x, item));
    if (queued.length) return { error: '本次上傳清單內有相同「歌名＋備註」的另一份 Word；請按「✕ 不匯入」移除其一，或修改版本備註。', mode: 'error' };

    const exact = S.rows.filter(r => sameVersion(r, item));
    if (exact.length > 1) return { error: '資料庫中已有多筆相同歌名與備註，無法安全判定覆蓋對象；請先到歌曲清單整理。', mode: 'error' };
    if (exact.length === 1) {
      const target = exact[0];
      if (item.mode === 'overwrite') {
        if (item.overwriteId && item.overwriteId !== target.id) return { error: '原本指定的覆蓋對象已改變，請取消覆蓋後重新選擇。', mode: 'error' };
        return { error: '', mode: 'overwrite', target };
      }
      return {
        error: '已有完全相同的歌名＋版本備註。可選「✕ 不匯入」或「覆蓋現有版（需雙重確認）」。',
        mode: 'duplicate', target
      };
    }
    if (item.mode === 'overwrite') return { error: '找不到原本指定的覆蓋對象，已取消覆蓋資格，請重新檢查。', mode: 'error' };
    // 同歌名但不同備註，遵守既有新增版本規則（包括本批次的其他歌曲）。
    const others = [...S.rows, ...S.bulk.filter(x => x.id !== item.id && !x.done && !x.error)];
    const conflict = H.versionConflict(item.title, item.note, others);
    return { error: conflict.error || '', mode: conflict.error ? 'error' : 'create' };
  }

  // 「一次移除所有重複」：與資料庫同歌名＋同備註（且未選擇覆蓋），或本次清單內較晚出現的同名同備註。
  function bulkDuplicates() {
    return S.bulk.filter((item, i) => !item.done && item.title && item.mode !== 'overwrite' && (
      S.rows.some(r => sameVersion(r, item)) ||
      S.bulk.slice(0, i).some(x => !x.done && x.title && sameVersion(x, item))));
  }
  function dropBulkDuplicates() {
    if (!S.canEdit || S.busy) return;
    const dupes = bulkDuplicates();
    if (!dupes.length) { alert('目前沒有相同「歌名＋備註」的待匯入項目。'); return; }
    if (!confirm(`將從待匯入清單移除 ${dupes.length} 份重複的 Word（與資料庫相同，或本次清單內重複的）。\n只是不匯入，資料庫歌曲不會被刪除或更動。確定嗎？`)) return;
    const drop = new Set(dupes);
    S.bulk = S.bulk.filter(x => !drop.has(x));
    renderBulk();
  }

  function validateBulkItem(item) { return bulkCheck(item).error; }

  function renderBulk() {
    const panel = $('bulkPanel');
    panel.classList.toggle('hidden', !S.bulk.length);
    if (!S.bulk.length) {
      $('bulkRows').innerHTML = '';
      $('bulkStatus').textContent = '';
      $('bulkSave').disabled = true;
      return;
    }
    let create = 0, overwrite = 0, invalid = 0, done = 0;
    $('bulkRows').innerHTML = S.bulk.map((item, i) => {
      const check = bulkCheck(item);
      if (item.done) done++;
      else if (check.error) invalid++;
      else if (check.mode === 'overwrite') overwrite++;
      else create++;
      const status = item.done ? '✅ 已匯入' : check.mode === 'overwrite' && !check.error ? '🟠 待覆蓋' : check.error ? '⚠️ 需處理' : '✅ 可新增';
      const statusClass = item.done || (!check.error && check.mode === 'create') ? 'text-emerald-600' : check.mode === 'overwrite' && !check.error ? 'text-amber-600' : 'text-rose-600';
      const shownCategory = item.mode === 'overwrite' && check.target ? check.target.category : item.category;
      const categoriesForRow = [...new Set([...CATS, shownCategory].filter(Boolean))];
      const actions = !item.done ? `<button type="button" class="btn btn-danger shrink-0" data-remove-bulk="${i}" aria-label="不匯入 ${esc(item.fileName)}" title="只移除待匯入的這筆，不刪除資料庫歌曲">✕ 不匯入</button>
        ${check.mode === 'duplicate' && check.target ? `<button type="button" class="btn btn-ghost shrink-0 !border-amber-500 !text-amber-600" data-overwrite-bulk="${i}" title="保留原歌曲 ID、分類及修改紀錄，只取代歌詞，正式匯入前仍需雙重確認">覆蓋現有版</button>` : ''}
        ${item.mode === 'overwrite' ? `<button type="button" class="btn btn-ghost shrink-0" data-cancel-overwrite="${i}">取消覆蓋</button>` : ''}` : '';
      return `<div class="rounded-xl border border-slate-200 dark:border-white/10 p-2 space-y-1.5 text-xs" data-bulk-row="${i}">
        <div class="flex flex-wrap items-center justify-between gap-2"><b class="min-w-0 flex-1 truncate" title="${esc(item.fileName)}">${esc(item.fileName)}</b>
          <span class="shrink-0 ${statusClass}">${status}</span>${actions}</div>
        ${!item.done ? `<div class="grid grid-cols-1 sm:grid-cols-[1fr_150px_110px] gap-2">
          <input class="field" aria-label="歌名" data-bulk="${i}" data-field="title" maxlength="100" value="${esc(item.title)}" placeholder="歌名">
          <input class="field" aria-label="版本備註" data-bulk="${i}" data-field="note" maxlength="80" value="${esc(item.note || '')}" placeholder="台語版／CLC版">
          <select class="field" data-bulk="${i}" data-field="category" ${item.mode === 'overwrite' ? 'disabled title="覆蓋時保留原有分類"' : ''}>${categoriesForRow.map(c => `<option value="${esc(c)}" ${c === shownCategory ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          </div>` : ''}
        ${check.error && !item.done ? `<div class="text-rose-600">${esc(check.error)}</div>` : ''}
        ${item.mode === 'overwrite' && check.target && !check.error ? `<div class="text-amber-600">將覆蓋資料庫「${esc(check.target.title)}${check.target.note ? '｜' + esc(check.target.note) : ''}」的歌詞；保留原 ID、分類、別名、啟用狀態及修改紀錄。正式儲存前還會再確認。</div>` : ''}
        ${item.warnings?.length ? `<div class="text-amber-600">${esc(item.warnings.join('；'))}</div>` : ''}
      </div>`;
    }).join('');
    $('bulkStatus').textContent = `已解析 ${S.bulk.length} 份｜可新增 ${create}｜待覆蓋 ${overwrite}｜待處理／無法讀取 ${invalid}｜已匯入 ${done}。`;
    $('bulkSave').disabled = !S.canEdit || !(create + overwrite) || S.busy;
    const dupeCount = bulkDuplicates().length;
    $('bulkDropDupes').textContent = `✕ 移除所有重複（${dupeCount}）`;
    $('bulkDropDupes').disabled = !S.canEdit || S.busy || !dupeCount;
  }

  async function ingestBulk(files) {
    if (!S.canEdit || S.busy) return;
    const incoming = [...files].filter(f => /\.docx?$/i.test(f.name));
    if (!incoming.length) { alert('請選擇 .docx 或 .doc Word 檔案（不使用 ZIP）。'); return; }
    if (incoming.length + S.bulk.length > 100) { alert('每次最多 100 個 Word 檔，請分批操作。'); return; }
    $('bulkPanel').classList.remove('hidden');
    $('bulkStatus').textContent = '正在本機解析 Word 檔案…';
    for (const file of incoming) {
      const item = { id: randomId(), fileName: file.name, title: '', note: '', category: '慢歌', lyrics: '', warnings: [], error: '', done: false, mode: 'create', overwriteId: '' };
      try {
        if (file.size > 5 * 1024 * 1024) throw new Error('單一檔案不可超過 5 MB');
        const result = await H.readWord(await file.arrayBuffer(), file.name, window.JSZip, window.docToText);
        item.title = result.title; item.lyrics = result.lyrics; item.warnings = result.warnings || [];
      } catch (e) { item.error = e.message || String(e); }
      S.bulk.push(item); renderBulk();
    }
    const dup = S.bulk.filter(x => !x.error && !x.done && S.rows.some(r => sameVersion(x, r))).length;
    if (dup) alert(`發現 ${dup} 首與資料庫「歌名＋備註」完全相同的歌曲。每筆可按「✕ 不匯入」，或選擇「覆蓋現有版」，覆蓋前須經雙重確認。`);
    renderBulk();
  }

  async function overwriteBulkSong(item, target, a) {
    // 保留既有歌曲的所有辨識資訊及狀態，批次 Word 只替換歌詞。
    const prior = S.fs.get(target.id);
    const origin = prior?.origin || (target.kind === 'static' || target.kind === 'override' ? 'static-override' : 'custom');
    if (origin === 'custom' && !prior) throw new Error('找不到原來的後台歌曲，已停止覆蓋。');
    let originalLyrics = '';
    if (origin === 'static-override' && !prior) {
      // 靜態歌曲不修改原始檔，只寫同 ID 的覆寫文件；原歌詞另存為 v0 修改紀錄。
      originalLyrics = await fetchOriginalLyrics(target.id);
    }
    await writeSong({
      id: target.id, title: target.title, aliases: (prior?.aliases || target.aliases || []).slice(),
      category: prior?.category || target.category || '其他', note: prior?.note || target.note || '',
      lyrics: a.normalized, active: prior ? prior.active !== false : target.active !== false,
      origin, baseId: prior?.baseId || (origin === 'static-override' ? target.id : ''),
      baseTitle: prior?.baseTitle || (origin === 'static-override' ? target.baseTitle || target.title : ''),
      originalLyrics, action: 'bulk-overwrite', expectedOverwrite: true,
      expectedVersion: Number(target.version || 0)
    });
  }

  // 覆蓋二次確認：須在輸入框填入指定文字；可點指定文字（或📋）自動帶入並複製，免手打。
  function typeToConfirm(message, phrase) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.className = 'fixed inset-0 z-[90] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4';
      wrap.innerHTML = `<div role="dialog" aria-modal="true" class="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1A1D27] shadow-2xl p-5 space-y-3 text-sm">
        <h3 class="font-extrabold">【覆蓋二次確認】</h3>
        <p></p>
        <p class="text-xs">請在下方輸入 <button type="button" data-fill class="font-bold text-[#007E8A] dark:text-teal-300 underline underline-offset-2" title="點一下自動帶入"></button>
          <button type="button" data-fill title="複製並帶入" aria-label="複製並帶入">📋</button> 才會開始上傳。</p>
        <input class="field" autocomplete="off">
        <div class="flex justify-end gap-2"><button type="button" data-no class="btn btn-ghost">取消</button><button type="button" data-yes class="btn btn-danger" disabled>確認覆蓋</button></div>
      </div>`;
      wrap.querySelector('p').textContent = message;
      wrap.querySelector('[data-fill]').textContent = phrase;
      const input = wrap.querySelector('input'), yes = wrap.querySelector('[data-yes]');
      const sync = () => { yes.disabled = input.value.trim() !== phrase; };
      const done = v => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(v); };
      const onKey = e => { if (e.key === 'Escape') done(false); if (e.key === 'Enter' && !yes.disabled) done(true); };
      wrap.querySelectorAll('[data-fill]').forEach(b => b.addEventListener('click', () => {
        input.value = phrase; sync(); input.focus();
        try { navigator.clipboard && navigator.clipboard.writeText(phrase).catch(() => {}); } catch (e) {}
      }));
      input.addEventListener('input', sync);
      yes.addEventListener('click', () => done(true));
      wrap.querySelector('[data-no]').addEventListener('click', () => done(false));
      wrap.addEventListener('click', e => { if (e.target === wrap) done(false); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(wrap); input.focus();
    });
  }
  async function saveBulk() {
    if (!S.canEdit || S.busy) return;
    const ready = S.bulk.filter(x => !x.done && !validateBulkItem(x));
    if (!ready.length) { alert('沒有合格的歌曲可以匯入。請按「✕ 不匯入」移除重複歌曲，或選擇覆蓋／修改備註。'); return; }
    const toOverwrite = ready.filter(x => bulkCheck(x).mode === 'overwrite');
    const toCreate = ready.length - toOverwrite.length;
    const names = toOverwrite.slice(0, 12).map(x => `「${x.title}${x.note ? '｜' + x.note : ''}」`).join('、');
    // 第一次確認：清楚列出新歌與即將取代的既有歌詞。
    if (!confirm(`即將新增 ${toCreate} 首，覆蓋既有歌詞 ${toOverwrite.length} 首。\n${toOverwrite.length ? '覆蓋對象：' + names + (toOverwrite.length > 12 ? ' 等' : '') + '\n' : ''}\n覆蓋會取代原歌詞，保留原歌曲 ID、分類與修改紀錄。確定繼續？`)) return;
    // 第二次確認：有任何覆蓋時必須手動輸入指定文字；取消即整批不寫入。
    if (toOverwrite.length) {
      const ok = await typeToConfirm(`即將取代 ${toOverwrite.length} 首既有歌曲的歌詞。`, `覆蓋 ${toOverwrite.length}`);
      if (!ok) { alert('已取消本次匯入，原有資料沒有被更動。'); return; }
    }
    S.busy = true;
    let created = 0, replaced = 0;
    const failures = [];
    $('bulkSave').disabled = true;
    try {
      for (const item of ready) {
        try {
          const check = bulkCheck(item);
          if (check.error) throw new Error(check.error);
          const a = H.analyze(item.title, item.lyrics);
          if (a.errors.length) throw new Error(a.errors[0]);
          if (check.mode === 'overwrite') {
            await overwriteBulkSong(item, check.target, a);
            replaced++;
          } else {
            await writeSong({ id: item.id, title: item.title.trim(), aliases: [], category: item.category,
              note: item.note.trim(), lyrics: a.normalized, active: true, origin: 'custom', action: 'create' });
            created++;
          }
          item.done = true;
        } catch (e) { item.error = friendly(e); failures.push(item.fileName + '：' + item.error); }
        $('bulkStatus').textContent = `已儲存 ${created + replaced}/${ready.length} 首…`;
      }
      await loadAll(); verifySync();
      renderBulk();
      alert(`完成：新增 ${created} 首、覆蓋 ${replaced} 首。${failures.length ? '另有 ' + failures.length + ' 首未完成，仍留在清單。' : ''}`);
    } finally { S.busy = false; renderBulk(); }
  }

  function initializeBulk() {
    const input = $('bulkFiles'), drop = $('bulkDrop');
    drop.addEventListener('click', () => { if (S.canEdit) input.click(); });
    drop.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && S.canEdit) { e.preventDefault(); input.click(); } });
    input.addEventListener('change', e => { ingestBulk(e.target.files); e.target.value = ''; });
    for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, e => { e.preventDefault(); drop.classList.add('bg-teal-500/10'); });
    for (const type of ['dragleave', 'drop']) drop.addEventListener(type, e => { e.preventDefault(); drop.classList.remove('bg-teal-500/10'); });
    drop.addEventListener('drop', e => { if (S.canEdit) ingestBulk(e.dataTransfer.files); });
    $('bulkRows').addEventListener('input', e => {
      const target = e.target.closest('[data-field]'); if (!target) return;
      const item = S.bulk[Number(target.dataset.bulk)]; if (!item) return;
      item[target.dataset.field] = target.value; item.error = '';
      if (target.dataset.field === 'title' || target.dataset.field === 'note') { item.mode = 'create'; item.overwriteId = ''; }
      const status = bulkCheck(item);
      $('bulkStatus').textContent = status.error || '正在調整匯入資料；離開欄位後會更新檢查結果。';
    });
    $('bulkRows').addEventListener('change', () => renderBulk());
    $('bulkRows').addEventListener('click', e => {
      const rm = e.target.closest('[data-remove-bulk]');
      if (rm && S.canEdit && !S.busy) {
        const i = Number(rm.dataset.removeBulk);
        if (Number.isInteger(i) && i >= 0 && i < S.bulk.length && !S.bulk[i].done) { S.bulk.splice(i, 1); renderBulk(); }
        return;
      }
      const choose = e.target.closest('[data-overwrite-bulk]');
      if (choose && S.canEdit && !S.busy) {
        const item = S.bulk[Number(choose.dataset.overwriteBulk)];
        if (!item || item.done) return;
        const check = bulkCheck(item);
        if (check.mode !== 'duplicate' || !check.target) return;
        item.mode = 'overwrite'; item.overwriteId = check.target.id;
        renderBulk();
        return;
      }
      const cancel = e.target.closest('[data-cancel-overwrite]');
      if (cancel && S.canEdit && !S.busy) {
        const item = S.bulk[Number(cancel.dataset.cancelOverwrite)];
        if (!item || item.done) return;
        item.mode = 'create'; item.overwriteId = '';
        renderBulk();
      }
    });
    $('bulkSave').addEventListener('click', saveBulk);
    $('bulkDropDupes').addEventListener('click', dropBulkDuplicates);
    $('bulkClear').addEventListener('click', () => { if (!S.busy) { S.bulk = []; renderBulk(); } });
  }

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
    $('usageRows').innerHTML = rows.map(x => `<tr class="border-t border-slate-200 dark:border-brand-border">
      <td class="p-2">${esc(x.title)}${x.note ? ` <small>(${esc(x.note)})</small>` : ''}</td>
      <td class="p-2 text-right">${x.search}</td><td class="p-2 text-right">${x.download}</td></tr>`).join('');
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

  function showTab(t) {
    if (t === 'usage' && !S.canEdit) return;
    $('tabUsage').classList.toggle('hidden', t !== 'usage');
    $('tabBtnUsage').className = 'btn ' + (t === 'usage' ? 'tab-on' : 'btn-ghost');
    $('tabBtnUsage').classList.toggle('hidden', !S.canEdit);
    if (t === 'usage') loadUsage();
    else ++usage.request;
    $('tabSongs').classList.toggle('hidden', t !== 'songs'); $('tabSources')?.classList.toggle('hidden', t !== 'sources');
    $('tabSubs').classList.toggle('hidden', t !== 'subs');
    $('tabTrash')?.classList.toggle('hidden', t !== 'trash');
    if ($('tabBtnTrash')) $('tabBtnTrash').className = 'btn ' + (t === 'trash' ? 'tab-on' : 'btn-ghost');
    if (t === 'trash') loadTrash();
    $('tabBtnSongs').className = 'btn ' + (t === 'songs' ? 'tab-on' : 'btn-ghost');
    if ($('tabBtnSources')) $('tabBtnSources').className = 'btn ' + (t === 'sources' ? 'tab-on' : 'btn-ghost');
    $('tabBtnSubs').className = 'btn ' + (t === 'subs' ? 'tab-on' : 'btn-ghost');
    if (t === 'sources' && !S.sourcesLoaded) loadSources();
    if (t === 'subs') loadSubmissions();
  }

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

  window.HymnAdmin = { restoreFirstPreview, restoreToggleAll, restoreClose, restoreApply, migrateStatic, dropExtraVersions, autoLabelPreview, autoLabelToggleAll, autoLabelClose, autoLabelApply, showTab, openEditor, closeEditor, setMode, save, tidy, dedupe, openHistory, closeHistory, page, rebuildIndex, addSource, restoreDefaultSources, saveSources, _state: S };

  document.addEventListener('DOMContentLoaded', () => {
    initializeBulk();
    setUsageDates();
    $('usageSearch').addEventListener('input', renderUsage);
    $('usageFrom').addEventListener('change', loadUsage);
    $('usageTo').addEventListener('change', loadUsage);
    $('fSearch').addEventListener('input', () => { S.f.page = 0; renderList(); });
    $('fCategory').addEventListener('change', e => { S.f.cat = e.target.value; S.f.page = 0; renderList(); });
    $('fStatus').addEventListener('change', e => { S.f.status = e.target.value; S.f.page = 0; renderList(); });
    $('fLength').addEventListener('change', e => { S.f.len = e.target.value; S.f.page = 0; renderList(); });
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
})();
