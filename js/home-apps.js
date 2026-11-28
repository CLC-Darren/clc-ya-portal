/**
 * 首頁功能圖示（YA、SR 共用，做法同 DX04「分站入口」）
 * - 清單存在 Firestore system_config/home_apps（沿用既有規則：所有人可讀、Admin 可寫），本機另存快取讓畫面先出來。
 * - 格子邏輯（長按晃動、拖到空格、互換、「−」移除、「＋」新增、點圖示修改）在 js/clc-slot-grid.js，三站共用。
 * - 只有 Superuser 可以編輯；最少 6 格，中間可以留空格。
 * - 新增／修改 App 同 LinFamily：網址 → 名稱 → 圖示，自動抓取；抓不到就用字母圖示。圖示也可填 emoji 或圖片網址。
 * 使用方式：<nav id="homeApps" data-site="ya"></nav>，並在 header.js、js/clc-slot-grid.js 之後載入本檔。
 * 預設清單放在 window.CLC_HOME_APPS_DEFAULT（各站 index.html 內設定）。
 */
(function () {
  const grid = document.getElementById('homeApps');
  if (!grid) return;
  const SITE = grid.dataset.site || 'site';
  const CACHE_KEY = 'clc_' + SITE + '_home_apps';
  const MAX_APPS = 24, MIN_SLOTS = 6;
  const DEFAULT_APPS = Array.isArray(window.CLC_HOME_APPS_DEFAULT) ? window.CLC_HOME_APPS_DEFAULT : [];
  let apps = DEFAULT_APPS;
  let editing = false;
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (Array.isArray(cached)) apps = cached;
  } catch (_) {}

  const css = `
    #homeApps { --ha-icon-size:104px; }
    /* App 圖示外框：Samsung One UI 風格 squircle（超橢圓 n≈3.5，四站統一，見《通用開發準則》） */
    #homeApps .ha-icon, .ha-dialog .ha-preview { border-radius:0 !important; -webkit-mask:url("data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20100%20100'%20preserveAspectRatio='none'%3E%3Cpath%20d='M100.0%2050.0L99.9%2060.5L99.8%2065.6L99.4%2069.7L99.0%2073.1L98.5%2076.1L97.8%2078.9L97.0%2081.4L96.1%2083.6L95.0%2085.7L93.8%2087.7L92.5%2089.4L91.0%2091.0L89.4%2092.5L87.7%2093.8L85.7%2095.0L83.6%2096.1L81.4%2097.0L78.9%2097.8L76.1%2098.5L73.1%2099.0L69.7%2099.4L65.6%2099.8L60.5%2099.9L50.0%20100.0L39.5%2099.9L34.4%2099.8L30.3%2099.4L26.9%2099.0L23.9%2098.5L21.1%2097.8L18.6%2097.0L16.4%2096.1L14.3%2095.0L12.3%2093.8L10.6%2092.5L9.0%2091.0L7.5%2089.4L6.2%2087.7L5.0%2085.7L3.9%2083.6L3.0%2081.4L2.2%2078.9L1.5%2076.1L1.0%2073.1L0.6%2069.7L0.2%2065.6L0.1%2060.5L0.0%2050.0L0.1%2039.5L0.2%2034.4L0.6%2030.3L1.0%2026.9L1.5%2023.9L2.2%2021.1L3.0%2018.6L3.9%2016.4L5.0%2014.3L6.2%2012.3L7.5%2010.6L9.0%209.0L10.6%207.5L12.3%206.2L14.3%205.0L16.4%203.9L18.6%203.0L21.1%202.2L23.9%201.5L26.9%201.0L30.3%200.6L34.4%200.2L39.5%200.1L50.0%200.0L60.5%200.1L65.6%200.2L69.7%200.6L73.1%201.0L76.1%201.5L78.9%202.2L81.4%203.0L83.6%203.9L85.7%205.0L87.7%206.2L89.4%207.5L91.0%209.0L92.5%2010.6L93.8%2012.3L95.0%2014.3L96.1%2016.4L97.0%2018.6L97.8%2021.1L98.5%2023.9L99.0%2026.9L99.4%2030.3L99.8%2034.4L99.9%2039.5Z'/%3E%3C/svg%3E") center/100% 100% no-repeat; mask:url("data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20100%20100'%20preserveAspectRatio='none'%3E%3Cpath%20d='M100.0%2050.0L99.9%2060.5L99.8%2065.6L99.4%2069.7L99.0%2073.1L98.5%2076.1L97.8%2078.9L97.0%2081.4L96.1%2083.6L95.0%2085.7L93.8%2087.7L92.5%2089.4L91.0%2091.0L89.4%2092.5L87.7%2093.8L85.7%2095.0L83.6%2096.1L81.4%2097.0L78.9%2097.8L76.1%2098.5L73.1%2099.0L69.7%2099.4L65.6%2099.8L60.5%2099.9L50.0%20100.0L39.5%2099.9L34.4%2099.8L30.3%2099.4L26.9%2099.0L23.9%2098.5L21.1%2097.8L18.6%2097.0L16.4%2096.1L14.3%2095.0L12.3%2093.8L10.6%2092.5L9.0%2091.0L7.5%2089.4L6.2%2087.7L5.0%2085.7L3.9%2083.6L3.0%2081.4L2.2%2078.9L1.5%2076.1L1.0%2073.1L0.6%2069.7L0.2%2065.6L0.1%2060.5L0.0%2050.0L0.1%2039.5L0.2%2034.4L0.6%2030.3L1.0%2026.9L1.5%2023.9L2.2%2021.1L3.0%2018.6L3.9%2016.4L5.0%2014.3L6.2%2012.3L7.5%2010.6L9.0%209.0L10.6%207.5L12.3%206.2L14.3%205.0L16.4%203.9L18.6%203.0L21.1%202.2L23.9%201.5L26.9%201.0L30.3%200.6L34.4%200.2L39.5%200.1L50.0%200.0L60.5%200.1L65.6%200.2L69.7%200.6L73.1%201.0L76.1%201.5L78.9%202.2L81.4%203.0L83.6%203.9L85.7%205.0L87.7%206.2L89.4%207.5L91.0%209.0L92.5%2010.6L93.8%2012.3L95.0%2014.3L96.1%2016.4L97.0%2018.6L97.8%2021.1L98.5%2023.9L99.0%2026.9L99.4%2030.3L99.8%2034.4L99.9%2039.5Z'/%3E%3C/svg%3E") center/100% 100% no-repeat; }
    #homeApps .ha-cell { position:relative; aspect-ratio:auto; min-width:0; }
    #homeApps[data-site="sr"] .ha-name { font-size:25px; line-height:1.15; white-space:normal; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow-wrap:anywhere; min-height:2.3em; }
    @media (min-width:640px) { #homeApps[data-site="sr"] .ha-name { font-size:27px; } }
    #homeApps .slot-target { border-radius:1.5rem; }

    #homeApps .ha-tile { width:100%; height:100%; box-sizing:border-box; display:flex; flex-direction:column; align-items:center; justify-content:flex-start; gap:13px; background:none; color:var(--text,#1e293b); text-decoration:none; padding:0; border:0; cursor:pointer; -webkit-tap-highlight-color:transparent; -webkit-touch-callout:none; user-select:none; font:inherit; }
    .dark #homeApps .ha-tile { color:var(--text,#f1f5f9); }
    #homeApps .ha-tile:focus-visible { outline:2px solid #2dd4bf; outline-offset:4px; }
    #homeApps .ha-icon { width:min(var(--ha-icon-size),100%); flex:none; aspect-ratio:1; display:grid; place-items:center; overflow:hidden; border-radius:22%; background:var(--pine,#007e8a); color:#fff; font-size:clamp(26px,8vw,44px); line-height:1; transition:transform .2s; }
    #homeApps .ha-tile:hover .ha-icon { transform:scale(1.05); }
    #homeApps .ha-tile:active .ha-icon { transform:scale(.95); }
    .ha-mono { width:100%; height:100%; border-radius:22%; display:grid; place-content:center; color:#fff; font-weight:800; font-size:inherit; line-height:1; }
    #homeApps .ha-icon img { width:100%; height:100%; object-fit:cover; display:block; pointer-events:none; }
    #homeApps .ha-name { font-size:12.5px; font-weight:700; line-height:1.4; text-align:center; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    @media (min-width:640px) { #homeApps .ha-name { font-size:13.5px; } }
    @media (prefers-reduced-motion:reduce) { #homeApps .ha-icon { transition:none; transform:none !important; } }
    .ha-dialog .ha-iconrow { display:flex; gap:10px; align-items:center; }
    .ha-dialog .ha-iconrow input { flex:1; min-width:0; }
    .ha-dialog .ha-preview { width:44px; height:44px; flex:none; display:grid; place-content:center; border-radius:12px; background:#007E8A; }
    .ha-dialog .ha-preview .ha-icon { margin:0; font-size:1.6rem; }
    .ha-dialog .ha-preview .ha-icon img, .ha-dialog .ha-preview .ha-mono { width:36px; height:36px; font-size:1rem; }
    #homeApps .ha-slot { width:min(var(--ha-icon-size),100%); aspect-ratio:1; box-sizing:border-box; justify-self:center; align-self:start; border-radius:22%; border:2px dashed #cbd5e1; color:#94a3b8; display:grid; place-content:center; font-size:2.25rem; font-weight:300; line-height:1; background:rgba(248,250,252,.5); user-select:none; -webkit-user-select:none; }
    .dark #homeApps .ha-slot { border-color:#334155; color:#64748b; background:rgba(255,255,255,.02); }
    #homeApps .ha-slot.is-admin { cursor:pointer; -webkit-touch-callout:none; font:inherit; font-size:2.25rem; font-weight:300; }
    #homeApps .ha-slot.is-admin:hover { border-color:#007E8A; color:#007E8A; }
    #homeApps .ha-menu { position:absolute; z-index:50; width:max-content; min-width:min(168px, calc(100vw - 16px)); max-width:min(280px, calc(100vw - 16px)); box-sizing:border-box; padding:6px; overflow:hidden; text-align:left; border:1px solid var(--border, #e2e8f0); border-inline-start:3px solid var(--pine, #007E8A); border-radius:14px; background:var(--bg, #fff); box-shadow:0 12px 32px rgba(0,0,0,.22); }
    .dark #homeApps .ha-menu { background:var(--bg, #161924); border-color:var(--border, #334155); border-inline-start-color:var(--pine, #2dd4bf); }
    #homeApps .ha-menu a { display:block; padding:10px 12px; border-radius:10px; font-size:14px; font-weight:600; color:var(--text, #1e293b); text-decoration:none; overflow-wrap:anywhere; }
    .dark #homeApps .ha-menu a { color:var(--text, #fff); }
    #homeApps .ha-menu a:is(:hover,:focus-visible) { background:var(--btn, #f1f5f9); }
    .dark #homeApps .ha-menu a:is(:hover,:focus-visible) { background:var(--btn, rgba(255,255,255,.08)); }
    #homeApps .ha-remove { position:absolute; top:-10px; left:-10px; width:36px; height:36px; display:grid; place-content:center; border:0; background:none; padding:0; cursor:pointer; z-index:2; }
    #homeApps .ha-remove span { width:22px; height:22px; border-radius:50%; background:#475569; box-shadow:0 1px 4px rgba(0,0,0,.35); display:grid; place-content:center; }
    #homeApps .ha-remove span::after { content:""; width:10px; height:2px; border-radius:2px; background:#fff; }
    #homeApps .ha-remove:hover span, #homeApps .ha-remove:focus-visible span { background:#e11d48; }
    .ha-dialog { width:min(92vw,400px); padding:0; border:0; border-radius:20px; background:#fff; color:#0f172a; text-align:left; }
    .dark .ha-dialog { background:#161924; color:#f1f5f9; }
    .ha-dialog::backdrop { background:rgba(0,0,0,.6); }
    .ha-dialog form { padding:22px; display:flex; flex-direction:column; gap:12px; }
    .ha-dialog h3 { margin:0; font-size:18px; font-weight:800; }
    .ha-dialog label { display:flex; flex-direction:column; gap:6px; font-size:13px; font-weight:700; color:#64748b; }
    .dark .ha-dialog label { color:#8A92A6; }
    .ha-dialog input { height:44px; padding:0 14px; border-radius:12px; font-size:15px; background:#f1f5f9; border:1px solid #e2e8f0; color:inherit; outline:none; }
    .dark .ha-dialog input { background:rgba(255,255,255,.04); border-color:rgba(255,255,255,.1); }
    .ha-dialog input:focus { border-color:#007E8A; }
    .ha-dialog input:read-only { opacity:.6; }
    .ha-dialog .ha-note { font-size:12px; color:#94a3b8; margin:-4px 0 0; }
    .ha-dialog .ha-err { font-size:13px; color:#e11d48; margin:0; }
    .ha-dialog .ha-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:4px; }
    .ha-dialog .ha-actions button { height:42px; padding:0 18px; border-radius:12px; font-weight:700; font-size:15px; border:0; cursor:pointer; }
    .ha-dialog .ha-cancel { background:transparent; color:inherit; }
    .ha-dialog .ha-save { background:#007E8A; color:#fff; }
    .ha-dialog .ha-save:disabled { opacity:.5; }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  const isAdmin = () => !!window.isSuperuser; // 只有 Superuser 可以編輯
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // 只接受 http(s)、站內相對路徑，避免 javascript: 之類的連結。
  function safeUrl(value) {
    const v = String(value || '').trim();
    if (!v || v.startsWith('//')) return '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
      try { const u = new URL(v); return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : ''; } catch (_) { return ''; }
    }
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/i.test(v) && !/\.html?($|[?#])/i.test(v)) return safeUrl('https://' + v);
    return v; // 站內相對路徑，例如 venue.html
  }
  function isExternal(url) {
    try { return new URL(url, location.href).origin !== location.origin; } catch (_) { return false; }
  }
  const isImage = icon => /^(https?:\/\/|\/)/i.test(String(icon || '')) || (window.clcIsDataIcon && window.clcIsDataIcon(icon));
  // 圖示可以是網址，或上傳後存成的 data:image（js/clc-icon-upload.js）
  const safeIcon = v => (window.clcIsDataIcon && window.clcIsDataIcon(v)) ? String(v) : safeUrl(v);
  // 字母圖示：抓不到圖、圖太小（< 96px 會糊）時，用彩色圓角方塊＋名稱第一個字（同 LinFamily）。
  const MONO_COLORS = ['#4E8B7E', '#B5835A', '#5F77A8', '#A8607A', '#4F8FA0', '#7E6FAE', '#6E8B4E'];
  const isGoogleIcon = v => /google\.[a-z.]+\/s2\/favicons/i.test(String(v || ''));
  function monoHtml(app) {
    let n = String(app.name || '').replace(/^CLC\s+/i, '').trim();
    if (!n) { try { n = new URL(safeUrl(app.url), location.href).hostname.replace(/^www\./, ''); } catch (_) { n = '?'; } }
    const cjk = /[\u3400-\u9fff]/.test(n[0] || '');
    let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const t = cjk ? n[0] : ((n.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || n[0] || '?').replace(/^./, c => c.toUpperCase()));
    return `<span class="ha-mono" style="background:${MONO_COLORS[h % MONO_COLORS.length]}">${esc(t)}</span>`;
  }
  function iconHtml(app) {
    const icon = String(app.icon || '').trim() || window.clcAppEntries?.libraryIcon?.(app.url, app.name) || '';
    if (isImage(icon) && safeIcon(icon) && !isGoogleIcon(icon)) return `<span class="ha-icon" aria-hidden="true"><img alt="" src="${esc(safeIcon(icon))}" data-mono="${esc(monoHtml(app))}"></span>`;
    if (icon && !isImage(icon)) return `<span class="ha-icon" aria-hidden="true">${esc(icon)}</span>`;
    return `<span class="ha-icon" aria-hidden="true">${monoHtml(app)}</span>`;
  }
  // 圖片載入失敗或太小 → 換成字母圖示
  function monoSwap(img) { if (img.parentNode) img.outerHTML = img.dataset.mono; }
  document.addEventListener('error', e => { const t = e.target; if (t.tagName === 'IMG' && t.dataset && t.dataset.mono) monoSwap(t); }, true);
  document.addEventListener('load', e => {
    const t = e.target;
    if (t.tagName === 'IMG' && t.dataset && t.dataset.mono && t.naturalWidth && t.naturalWidth < 96 && !/\.svg(\?|$)/i.test(t.src)) monoSwap(t);
  }, true);

  let openEntryMenu = null;
  function bindHomeLink(link, entry, fromMenu) {
    const href = safeUrl(entry.url) || '#';
    const legacy = { href, newTab: !fromMenu && isExternal(href) };
    const shared = window.clcAppEntries;
    if (shared?.resolveLink) shared.applyLink(link, shared.resolveLink(entry, href, legacy));
    else {
      link.href = href;
      if (legacy.newTab) { link.target = '_blank'; link.rel = 'noopener'; }
    }
  }

  function renderTile(app, editing) {
    const hasMenu = Array.isArray(app.menu) && app.menu.length > 1;
    const label = `<span class="ha-name">${esc(app.name)}</span>`;
    let tile;
    if (hasMenu || editing) {
      tile = document.createElement('button');
      tile.type = 'button';
      if (hasMenu && !editing) tile.setAttribute('aria-expanded', 'false');
      tile.setAttribute('aria-label', app.name);
    } else {
      tile = document.createElement('a');
      bindHomeLink(tile, app.menu?.[0] || app, false);
      tile.setAttribute('aria-label', '開啟' + app.name);
    }
    tile.className = 'ha-tile';
    tile.dataset.appId = app.id;
    tile.title = app.name;
    tile.innerHTML = iconHtml(app) + label;
    if (hasMenu) window.clcAppEntries?.badge(tile.querySelector('.ha-icon'));
    return tile;
  }
  let addPos = null;
  const slots = window.clcSlotGrid(grid, {
    minSlots: MIN_SLOTS, cellClass: 'ha-cell', emptyClass: 'ha-slot', removeClass: 'ha-remove',
    canEdit: isAdmin,
    getItems: () => apps,
    renderTile,
    dragIcon: '.ha-icon',
    save: persist,
    error: err => alert('排列儲存失敗：' + errorText(err)),
    onAdd: pos => { addPos = pos; openDialog(null); },
    onEdit: id => openDialog(id),
    onManage: window.clcAppEntries ? (cell, touch) => {
      const app = apps.find(item => item.id === cell.dataset.id);
      if (!app || !isAdmin()) return;
      closeEntryMenu(false);
      window.clcAppEntries.manage({
        name: app.name, icon: cell.querySelector('.ha-icon'), touch,
        actions: [
          { label: '編輯 App', run: () => openDialog(app.id) },
          { label: '新增選項', run: () => {
            window.clcAppEntries.edit(app, app.url, safeUrl, menu => {
              if (!isAdmin()) throw new Error('需要 Superuser 權限');
              return persist(withPos().map(item => item.id === app.id ? { ...item, menu } : item));
            });
          } }
        ],
        remove: () => removeApp(app.id)
      });
    } : null,
    onManageClose: () => {
      closeEntryMenu(false);
      window.clcAppEntries?.closeManagement();
    },
    onRemove: id => removeApp(id),
    onEditingChange: () => closeEntryMenu(false)
  });
  const render = () => {
    closeEntryMenu(false);
    slots.render();
  };

  const entryMenuMotion = [
    { opacity: 0, transform: 'translateY(-6px)', clipPath: 'inset(0 0 100% 0 round 14px)' },
    { opacity: 1, transform: 'translateY(0)', clipPath: 'inset(0 round 14px)' }
  ];
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function closeEntryMenu(animate = true) {
    if (!openEntryMenu) return;
    const { tile, menu } = openEntryMenu;
    openEntryMenu = null;
    tile.setAttribute('aria-expanded', 'false');
    tile.removeAttribute('aria-controls');
    menu.removeAttribute('id');
    if (!animate || reduceMotion()) {
      menu.remove();
      return;
    }
    menu.inert = true;
    menu.getAnimations().forEach(animation => animation.cancel());
    menu.animate(entryMenuMotion, { duration: 140, direction: 'reverse', easing: 'ease-in', fill: 'forwards' })
      .addEventListener('finish', () => menu.remove(), { once: true });
  }

  grid.addEventListener('click', e => {
    if (slots.isEditing() || e.target.closest('.ha-menu a')) return;
    const tile = e.target.closest('.ha-tile[aria-expanded]');
    if (!tile) return;
    const app = apps.find(item => item.id === tile.dataset.appId);
    if (!app) return;
    e.preventDefault();
    const wasOpen = openEntryMenu?.tile === tile;
    closeEntryMenu();
    if (wasOpen) return;

    const cell = tile.parentElement;
    const icon = tile.querySelector('.ha-icon');
    const bounds = cell.getBoundingClientRect();
    window.clcAppEntries?.pulse(icon);
    const menu = document.createElement('div');
    menu.className = 'ha-menu';
    menu.id = 'home-entry-menu-' + app.id;
    for (const item of app.menu) {
      const link = document.createElement('a');
      link.textContent = item.name;
      bindHomeLink(link, item, true);
      menu.append(link);
    }
    cell.append(menu);
    const left = Math.max(8, Math.min(bounds.left + icon.offsetLeft, document.documentElement.clientWidth - menu.offsetWidth - 8));
    menu.style.left = (left - bounds.left) + 'px';
    menu.style.top = (icon.offsetTop + icon.offsetHeight + 4) + 'px';
    tile.setAttribute('aria-expanded', 'true');
    tile.setAttribute('aria-controls', menu.id);
    openEntryMenu = { tile, menu };
    if (!reduceMotion()) menu.animate(entryMenuMotion, { duration: 170, easing: 'ease-out' });
  });
  document.addEventListener('click', e => {
    if (openEntryMenu && !openEntryMenu.tile.contains(e.target) && !openEntryMenu.menu.contains(e.target)) closeEntryMenu();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !openEntryMenu) return;
    const { tile } = openEntryMenu;
    closeEntryMenu();
    tile.focus();
  });
  window.addEventListener('resize', () => closeEntryMenu(false));

  // ---------- 儲存 ----------
  const settingsRef = () => window.db.collection('system_config').doc('home_apps');
  async function persist(next) {
    if (!window.db || !window.firebase) throw new Error('資料庫尚未載入');
    await settingsRef().set({
      items: next,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: String(window.currentAdminEmail || '')
    });
    apps = next;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(apps)); } catch (_) {}
    render();
  }
  const withPos = () => window.clcSlotGridNormalize(apps);
  function errorText(err) {
    return err && err.code === 'permission-denied'
      ? '權限不足：請確認已用管理員登入。'
      : '儲存失敗，請稍後再試。';
  }
  async function removeApp(id) {
    if (!isAdmin()) return;
    const app = apps.find(a => a.id === id);
    if (!app) return; // 編輯模式下按「−」直接移除，不再二次確認（下方有「完成」）
    try { await persist(withPos().filter(a => a.id !== id)); }
    catch (err) { console.warn('圖示移除失敗', err); alert(errorText(err)); }
  }
  // ---------- 新增／修改 App（同 LinFamily）：網址 → 名稱 → 圖示 ----------
  // 貼上網址後由 DX04 的 /api/site-info 自動抓名稱、圖示；使用者改過的值不會被覆蓋；抓不到圖示就用字母圖示。
  const SITE_INFO = 'https://clc-dx04.pages.dev/api/site-info?url=';
  const dialog = document.createElement('dialog');
  dialog.className = 'ha-dialog';
  dialog.innerHTML = `
    <form method="dialog" novalidate>
      <h3 data-ha="title">新增 App</h3>
      <label>網址<input data-ha="url" placeholder="例如：venue.html 或 https://…" autocomplete="off" inputmode="url"></label>
      <p class="ha-note" data-ha="urlNote" hidden></p>
      <label>名稱<input data-ha="name" maxlength="20" placeholder="貼上網址後自動抓取，可修改" autocomplete="off"></label>
      <label>圖示<span class="ha-iconrow"><span class="ha-preview" data-ha="preview"></span><input data-ha="icon" maxlength="300" placeholder="自動抓取；也可填 emoji 或圖片網址" autocomplete="off"></span></label>
      <p class="ha-note" data-ha="status" hidden></p>
      <p class="ha-err" data-ha="err" hidden></p>
      <div class="ha-actions">
        <button type="button" class="ha-cancel" data-ha="cancel">取消</button>
        <button type="submit" class="ha-save" data-ha="save">儲存</button>
      </div>
    </form>`;
  document.body.appendChild(dialog);
  const $ = k => dialog.querySelector('[data-ha="' + k + '"]');
  let editingId = null, auto = {}, fetchSeq = 0, fetchTimer = 0, uploadedIcon = '', modeField;
  const placeholderIcon = $('icon').placeholder;
  function setUploaded(icon) {
    uploadedIcon = icon || '';
    $('icon').placeholder = uploadedIcon ? '已使用上傳的圖片（填網址可取代）' : placeholderIcon;
    if (uploader) uploader.setUploaded(!!uploadedIcon);
  }
  const uploader = window.clcIconUploader ? window.clcIconUploader({
    dialog, row: dialog.querySelector('.ha-iconrow'),
    onIcon: d => { $('icon').value = ''; setUploaded(d); showError(''); preview(); },
    onClear: () => { setUploaded(''); preview(); },
    onError: showError
  }) : null;
  function showError(msg) { $('err').textContent = msg; $('err').hidden = !msg; }
  function status(msg) { $('status').textContent = msg; $('status').hidden = !msg; }
  function preview() { $('preview').innerHTML = iconHtml({ name: $('name').value, icon: uploadedIcon || $('icon').value, url: $('url').value }); }
  function openDialog(id) {
    if (!isAdmin()) return;
    const app = id ? apps.find(a => a.id === id) : null;
    if (id && !app) return;
    editingId = id;
    if (id) addPos = null;
    const hasMenu = !!(app && Array.isArray(app.menu) && app.menu.length);
    $('title').textContent = app ? '修改 App' : '新增 App';
    $('url').value = app ? (app.url || '') : '';
    $('url').readOnly = hasMenu;
    modeField?.parentElement.remove();
    modeField = hasMenu ? null : window.clcAppEntries?.modeField(dialog.querySelector('form'), app, $('urlNote'));
    $('urlNote').hidden = !hasMenu;
    $('urlNote').textContent = hasMenu ? '這一格是選單：' + app.menu.map(m => m.name).join('、') : '';
    $('name').value = app ? app.name : '';
    const curIcon = app && !isGoogleIcon(app.icon) ? (app.icon || '') : '';
    const isUp = !!(window.clcIsDataIcon && window.clcIsDataIcon(curIcon));
    $('icon').value = isUp ? '' : curIcon;
    setUploaded(isUp ? curIcon : '');
    auto = { name: '', icon: '', url: app ? safeUrl(app.url) : '' };
    showError(''); status('');
    $('save').disabled = false;
    preview();
    dialog.showModal();
    (app ? $('name') : $('url')).focus();
  }
  async function fetchInfo() {
    if ($('url').readOnly) return;
    const url = safeUrl($('url').value);
    if (!url || url === auto.url) return;
    auto.url = url;
    if (!isExternal(url)) return;
    const seq = ++fetchSeq; status('讀取網站名稱與圖示…');
    let info = null;
    try { const r = await fetch(SITE_INFO + encodeURIComponent(url)); info = await r.json(); } catch (_) {}
    if (seq !== fetchSeq) return;
    status(info && info.ok ? '' : '讀取不到網站資訊，請自行填寫（圖示可留空）。');
    if (!info) return;
    const name = String(info.name || '').trim().slice(0, 20), icon = window.clcAppEntries?.libraryIcon?.(url, name) || (info.ok && !isGoogleIcon(info.icon) ? safeUrl(info.icon) : '');
    if (name && (!$('name').value.trim() || $('name').value === auto.name)) { $('name').value = name; auto.name = name; }
    if (!uploadedIcon && (!$('icon').value.trim() || $('icon').value === auto.icon)) { $('icon').value = icon; auto.icon = icon; }
    preview();
  }
  $('url').addEventListener('input', () => { clearTimeout(fetchTimer); fetchTimer = setTimeout(fetchInfo, 600); });
  $('url').addEventListener('change', fetchInfo);
  $('name').addEventListener('input', preview);
  $('icon').addEventListener('input', () => { if ($('icon').value.trim() && uploadedIcon) setUploaded(''); preview(); });
  $('cancel').addEventListener('click', () => dialog.close());
  // 按下和放開都在框外才關閉（拖曳選字滑出去不會關掉）
  if (window.clcDialogBackdropClose) window.clcDialogBackdropClose(dialog);
  else dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    const old = editingId ? apps.find(a => a.id === editingId) : null;
    const hasMenu = !!(old && Array.isArray(old.menu) && old.menu.length);
    if (!hasMenu && safeUrl($('url').value) !== auto.url) { clearTimeout(fetchTimer); await fetchInfo(); }
    let name = $('name').value.trim().slice(0, 20);
    const url = hasMenu ? (old.url || '') : safeUrl($('url').value);
    const icon = uploadedIcon || $('icon').value.trim();
    if (!hasMenu && !url) return showError('請輸入網址，例如 venue.html 或 https://example.com');
    if (icon && isImage(icon) && !safeIcon(icon)) return showError('圖示網址格式不正確。');
    if (!old && apps.length >= MAX_APPS) return showError('最多 ' + MAX_APPS + ' 個 App。');
    if (!name) { try { name = isExternal(url) ? new URL(url).hostname.replace(/^www\./, '') : url.replace(/\/$/, ''); } catch (_) { name = url; } name = name.slice(0, 20); }
    if (!name) return showError('請輸入名稱。');
    $('save').disabled = true;
    const patch = { name, url, icon };
    if (modeField) patch.openMode = window.clcAppEntries.modeValue(modeField, url, old);
    const base = withPos();
    const next = old
      ? base.map(a => a.id === old.id ? Object.assign({}, a, patch) : a)
      : base.concat(Object.assign({ id: 'app_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, patch,
          Number.isInteger(addPos) && !base.some(a => a.pos === addPos) ? { pos: addPos } : {}));
    try {
      await persist(next);
      dialog.close();
    } catch (err) {
      console.warn('App 儲存失敗', err);
      showError(errorText(err));
      $('save').disabled = false;
    }
  });

  // ---------- 讀取 ----------
  render();
  window.addEventListener('clc-admin-changed', render);
  const finish = window.clcVerseWait?.();
  try {
    settingsRef().onSnapshot(snap => {
      finish?.();
      const items = snap.exists && Array.isArray(snap.data().items) ? snap.data().items : DEFAULT_APPS;
      apps = items.filter(a => a && a.id && a.name);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(apps)); } catch (_) {}
      render();
    }, err => { finish?.(); console.warn('首頁圖示讀取失敗（沿用快取或預設）', err); });
  } catch (err) {
    finish?.();
    console.warn('首頁圖示無法連線資料庫', err);
  }
})();
