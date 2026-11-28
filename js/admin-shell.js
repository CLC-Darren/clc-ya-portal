// YA/SR 後台共用外框切換（搭配 js/admin-shell.css）
// HTML：#haShell 內，nav 按鈕 data-nav="x"（文字放 .ha-nav-label），內容區 data-pane="x"，標題 #haPageTitle。
// AdminShell.navTo('x')：電腦切換右邊內容；手機進入該頁（data-view=detail）。AdminShell.navBack()：手機回分組清單。
// AdminShell.onShow = function (x) {}：切換後各頁自己要做的事（例如重畫表格）。
(function () {
  const $ = (id) => document.getElementById(id);
  function show(t) {
    document.querySelectorAll('#haShell [data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t));
    let label = null;
    document.querySelectorAll('#haShell [data-nav]').forEach(b => {
      const on = b.dataset.nav === t;
      b.classList.toggle('lfa-on', on);
      if (on) label = b.querySelector('.ha-nav-label');
    });
    if ($('haPageTitle')) $('haPageTitle').textContent = label ? label.textContent : '';
    if (typeof AdminShell.onShow === 'function') AdminShell.onShow(t);
  }
  function navTo(t) { show(t); $('haShell').dataset.view = 'detail'; window.scrollTo(0, 0); }
  function navBack() { $('haShell').dataset.view = 'menu'; window.scrollTo(0, 0); }
  // 面板內單行欄位按 Enter＝按 [data-enter-save] 按鈕（選字中不觸發）；Esc 關閉 [data-esc-close]
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('#haShell li.lfa-nav-item')) { e.target.click(); return; }
    const sheet = e.target.closest && e.target.closest('.ha-overlay:not(.hidden)');
    if (!sheet) return;
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) {
      e.preventDefault(); sheet.querySelector('[data-enter-save]')?.click();
    } else if (e.key === 'Escape') {
      sheet.querySelector('[data-esc-close]')?.click();
    }
  });
  window.AdminShell = { show, navTo, navBack, onShow: null };
})();
