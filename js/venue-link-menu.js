// 月份 tab：電腦按右鍵、手機長按，跳出「Copy link」選單，複製短網址。
// 短網址格式：/v/YYMM + 時段(n 晚上｜p 下午) + 地點(c 本堂｜a 副堂)，例如 /v/2701na＝1月晚上副堂。
// 由 _worker.js 轉成 /venue?m=2027-01&t=night&l=annex；venue-data.js 讀參數切到該頁。
(() => {
  const SITE = 'https://clc-ya-portal.pages.dev';
  let menu = null, suppressClickUntil = 0;

  function shortLink(month) {
    const [y, m] = month.split('-');
    return `${SITE}/v/${y.slice(2)}${m}${activeTimeSlot === 'afternoon' ? 'p' : 'n'}${activeLocation === 'annex' ? 'a' : 'c'}`;
  }
  function monthTab(target) {
    return target.closest?.('#monthSelectorContainer button[data-month]') || null;
  }
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }

  function showMenu(x, y, tab) {
    closeMenu();
    const link = shortLink(tab.dataset.month);
    menu = document.createElement('div');
    menu.className = 'clc-hmenu'; menu.setAttribute('role', 'menu');
    // 與 header 空白處右鍵選單同樣式：一列「Copy link＋灰色網址」、一列「Open in new window」。
    menu.style.width = '280px';
    menu.innerHTML = '<button type="button" role="menuitem" data-act="copy" style="display:flex;align-items:baseline;gap:12px;width:100%;overflow:hidden">'
      + '<span class="venue-link-label" style="flex:none">Copy link</span>'
      + '<span class="venue-link-url" style="flex:1;min-width:0;font-size:12px;opacity:.6;overflow:hidden;white-space:nowrap;text-overflow:ellipsis"></span></button>'
      + '<button type="button" role="menuitem" data-act="open" style="width:100%">Open in new window</button>';
    menu.querySelector('.venue-link-url').textContent = link.replace(/^https:\/\//, '');
    menu.querySelector('[data-act="copy"]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(link); }
      catch { const t = document.createElement('textarea'); t.value = link; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
      menu.querySelector('.venue-link-label').textContent = '✓ 已複製';
      setTimeout(closeMenu, 700);
    });
    menu.querySelector('[data-act="open"]').addEventListener('click', () => {
      closeMenu();
      const ua = navigator.userAgent;
      if (/Line\//i.test(ua)) location.href = link + '?openExternalBrowser=1';
      else if (/Android/i.test(ua) && /; wv\)|FBAN|FBAV|Instagram/i.test(ua)) location.href = `intent://${link.replace(/^https:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
      else window.open(link, '_blank', 'noopener');
    });
    document.body.appendChild(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    menu.querySelector('button').focus({ preventScroll: true });
    if (navigator.vibrate) navigator.vibrate(10);
  }

  // 電腦：右鍵
  // 掛在 window 捕獲階段（最先執行），header 的空白處選單就不會搶先或同時出現。
  window.addEventListener('contextmenu', (e) => {
    const tab = monthTab(e.target);
    if (!tab) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (Date.now() < suppressClickUntil) return; // 手機長按已開過選單
    showMenu(e.clientX, e.clientY, tab);
  }, true);

  // 手機：長按約 550ms，移動超過 10px 取消
  let press = null;
  const cancel = () => { if (press) { clearTimeout(press.timer); press = null; } };
  document.addEventListener('touchstart', (e) => {
    const tab = monthTab(e.target);
    if (!tab || e.touches.length !== 1) return;
    const t = e.touches[0];
    cancel();
    press = { x: t.clientX, y: t.clientY, timer: setTimeout(() => {
      if (!press) return;
      suppressClickUntil = Date.now() + 700;
      showMenu(press.x, press.y + 12, tab);
      press = null;
    }, 550) };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (press && Math.hypot(e.touches[0].clientX - press.x, e.touches[0].clientY - press.y) > 10) cancel();
  }, { passive: true });
  document.addEventListener('touchend', cancel);
  document.addEventListener('touchcancel', cancel);

  // 長按後放開不要同時切換月份
  document.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil && !(menu && menu.contains(e.target))) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('scroll', closeMenu, { passive: true });
  window.addEventListener('resize', closeMenu);
})();
