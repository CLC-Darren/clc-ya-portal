/* 歌詞頁：列印、PDF／JPG 匯出、PPT 預覽。一般 script（非 module），載入順序不能換。 */
    // 列印與 PDF 匯出 (對應 A4 直向 / A3 直向 / A3 橫向)
    // =========================================================================
    function triggerPrint() {
      if (isPaperEditorActive()) document.activeElement.blur();
      askRemoveEmptySections();
      submitSongForReview();
      submitEditSuggestion();
      clearTimeout(redrawAfterBlur);
      exportingPaper = true;
      try { renderPreview(); } finally { exportingPaper = false; }

      const printArea = document.getElementById('printArea');
      const usage = currentSong._usage;
      if (!printArea) {
        recordHymnUsage(usage, 'print');
        window.print();
        return;
      }

      // 決定目前尺寸對應的 @page 規則
      let pageSizeRule = 'A3 portrait';
      if (currentFormat === 'A4') pageSizeRule = 'A4 portrait';
      else if (currentFormat === 'A2') pageSizeRule = 'A3 landscape';

      // 建立隱藏 iframe 在背景進行列印，防止主畫面閃爍變白與多出尾頁空白
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>${escapeSongText(currentSong.title || '詩歌歌詞')}</title>
            <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
            
            <style>
              ${window.CLC_FONT_FACE_CSS || ''}
              @page {
                size: ${pageSizeRule};
                margin: 0;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                height: auto !important;
                overflow: visible !important;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .sheet-page {
                background: #ffffff !important;
                color: #000000 !important;
                box-shadow: none !important;
                position: relative !important;
                margin: 0 !important;
                page-break-after: always !important;
                break-after: page !important;
                box-sizing: border-box !important;
                font-family: "CLC Arial", Arial, "Microsoft JhengHei", sans-serif !important;
                text-align: center !important;
              }
              .sheet-page:last-child {
                page-break-after: avoid !important;
                break-after: avoid !important;
                margin-bottom: 0 !important;
              }
              .sheet-a4-portrait {
                width: 210mm !important;
                min-height: 297mm !important;
                max-height: 297mm !important;
                padding: 12.7mm !important;
                overflow: hidden !important;
              }
              .sheet-a3-portrait {
                width: 297mm !important;
                min-height: 420mm !important;
                max-height: 420mm !important;
                padding: 12.7mm !important;
                overflow: hidden !important;
              }
              .sheet-a3-landscape-split {
                width: 420mm !important;
                min-height: 297mm !important;
                max-height: 297mm !important;
                padding: 12.7mm 4.1mm 4.1mm 4.1mm !important;
                overflow: hidden !important;
              }
              .lyrics-line, .lyrics-label, .lyrics-title {
                display: block !important;
                width: 100% !important;
                max-width: 100% !important;
                min-width: 0 !important;
                box-sizing: border-box !important;
                white-space: pre-wrap !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
                text-align: center !important;
              }
              .lyrics-section {
                width: 100% !important;
                min-width: 0 !important;
              }
              .lyrics-block[data-trailing-break="1"]::after {
                content: "\\200B" !important;
              }
              .editable-focus {
                outline: none !important;
                background: transparent !important;
                box-shadow: none !important;
              }
            </style>
          </head>
          <body>
            ${printArea.innerHTML}
          </body>
        </html>
      `);
      doc.close();
      renderPreview(); // 列印內容已複製到 iframe，畫面恢復可編輯（含段落工具）

      iframe.contentWindow.focus();
      // 等列印視窗的字型就緒再列印
      const fontsReady = Promise.race([
        new Promise(ok => setTimeout(ok, 200)).then(() => iframe.contentDocument?.fonts?.ready),
        new Promise(ok => setTimeout(ok, 4000))
      ]).catch(() => {});
      fontsReady.then(() => setTimeout(() => {
        recordHymnUsage(usage, 'print');
        iframe.contentWindow.print();
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }, 100));
    }

    async function exportToPdfFile() {
      if (isPaperEditorActive()) document.activeElement.blur();
      askRemoveEmptySections();
      submitSongForReview();
      submitEditSuggestion();
      clearTimeout(redrawAfterBlur);
      try { await document.fonts?.ready; } catch (_) {} // 字型載入完再排版產生 PDF
      exportingPaper = true;
      try { renderPreview(); } finally { exportingPaper = false; }
      const element = document.getElementById('printArea');
      const btn = document.getElementById('btnDownloadPdf');
      if (!element) return;
      if (typeof html2pdf !== 'function') {
        alert('PDF 套件尚未載入，請改用「一鍵列印」並選擇另存為 PDF。');
        renderPreview();
        return;
      }
      const originalText = btn.innerText;
      btn.innerText = '⏳ 正在產生 PDF...';
      btn.disabled = true;
      const usage = currentSong._usage;
      const pageEls = Array.from(element.querySelectorAll('.sheet-page'));
      const size = currentFormat === 'A4' ? [210, 297] : currentFormat === 'A3' ? [297, 420] : [420, 297];
      const orientation = currentFormat === 'A2' ? 'landscape' : 'portrait';
      const opt = {
        margin: 0,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: size, orientation },
        pagebreak: { mode: [] }
      };
      try {
        // 只取實際紙張，不把兩張紙之間的預覽空隙一起輸出。
        const pdfPages = [];
        for (const original of pageEls) {
          const clone = original.cloneNode(true);
          clone.removeAttribute('id');
          clone.style.margin = '0';
          clone.style.boxShadow = 'none';
          clone.style.breakAfter = 'auto';
          clone.style.pageBreakAfter = 'auto';
          clone.querySelectorAll('.no-print').forEach(el => el.remove());
          pdfPages.push(clone);
        }
        renderPreview(); // 已複製輸出用的紙張，畫面恢復可編輯
        let pdf = null;
        for (let i = 0; i < pdfPages.length; i++) {
          const worker = html2pdf().set(opt).from(pdfPages[i]);
          if (i === 0) {
            pdf = await worker.toPdf().get('pdf');
            // CSS 的 subpixel rounding 偶爾會產生溢出的空白尾頁。
            while (pdf.getNumberOfPages() > 1) pdf.deletePage(pdf.getNumberOfPages());
          } else {
            const canvas = await worker.toCanvas().get('canvas');
            const img = canvas.toDataURL('image/jpeg', 0.98);
            pdf.addPage(size, orientation.charAt(0));
            pdf.addImage(img, 'JPEG', 0, 0, size[0], size[1]);
          }
        }
        pdf.save(`${currentSong.title.replace(/[【】\/:*?"<>|]/g, '').trim() || '歌詞'}_${currentFormat === 'A2' ? 'A3多拚' : currentFormat}.pdf`);
        recordHymnUsage(usage, 'pdf');
      } catch (err) {
        console.error('PDF 匯出錯誤：', err);
        alert('匯出失敗，請點選「一鍵列印」並於印表機選單選擇「另存為 PDF」。');
      } finally {
        btn.innerText = originalText;
        btn.disabled = false;
      }
    }

    // 下載 JPG：一律用 A3 直向排版輸出（多頁接成一張），完成後切回原本的紙張。
    async function exportToJpgFile() {
      if (isPaperEditorActive()) document.activeElement.blur();
      askRemoveEmptySections();
      submitSongForReview();
      submitEditSuggestion();
      clearTimeout(redrawAfterBlur);
      if (typeof html2pdf !== 'function') {
        alert('圖片套件尚未載入，請稍後再試或改用「一鍵列印」。');
        return;
      }
      const btn = document.getElementById('btnDownloadJpg');
      const originalText = btn.innerText;
      btn.innerText = '⏳ 正在產生 JPG...';
      btn.disabled = true;
      const prevFormat = currentFormat;
      try {
        try { await document.fonts?.ready; } catch (_) {}
        if (prevFormat !== 'A3') setLayoutFormat('A3');
        exportingPaper = true;
        try { renderPreview(); } finally { exportingPaper = false; }
        const pages = Array.from(document.querySelectorAll('#printArea .sheet-page')).map(original => {
          const clone = original.cloneNode(true);
          clone.removeAttribute('id');
          clone.style.margin = '0';
          clone.style.boxShadow = 'none';
          clone.querySelectorAll('.no-print').forEach(el => el.remove());
          return clone;
        });
        if (prevFormat !== 'A3') setLayoutFormat(prevFormat); else renderPreview();
        const opt = {
          margin: 0,
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 },
          jsPDF: { unit: 'mm', format: [297, 420], orientation: 'portrait' },
          pagebreak: { mode: [] }
        };
        const usage = currentSong._usage;
        const name = currentSong.title.replace(/[【】\/:*?"<>|]/g, '').trim() || '歌詞';
        // 多頁時由上到下接成一張圖，只下載一個檔案。
        // 頁面往下捲時截圖會整張往下偏、底部被切掉 → 截圖期間先捲回頂端，截完再捲回原位。
        const canvases = [];
        const sx = window.scrollX, sy = window.scrollY;
        window.scrollTo(0, 0);
        try {
          for (const page of pages) canvases.push(await html2pdf().set(opt).from(page).toCanvas().get('canvas'));
        } finally { window.scrollTo(sx, sy); }
        const out = document.createElement('canvas');
        out.width = Math.max(...canvases.map(c => c.width));
        out.height = canvases.reduce((h, c) => h + c.height, 0);
        const ctx = out.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, out.width, out.height);
        let y = 0;
        for (const c of canvases) { ctx.drawImage(c, 0, y); y += c.height; }
        const a = document.createElement('a');
        a.href = out.toDataURL('image/jpeg', 0.95);
        a.download = `${name}_A3.jpg`;
        document.body.appendChild(a); a.click(); a.remove();
        recordHymnUsage(usage, 'jpg');
      } catch (err) {
        console.error('JPG 匯出錯誤：', err);
        alert('JPG 匯出失敗，請稍後再試。');
        if (currentFormat !== prevFormat) setLayoutFormat(prevFormat);
      } finally {
        btn.innerText = originalText;
        btn.disabled = false;
      }
    }

    function renderAll() {
      selectedWysiwyg = null;
      ensureFormatCopies(currentSong);
      syncSongBadge();
      const name=document.getElementById('quickSongTitle');
      if(name){
        name.dataset.manual='0';
        name.value=String(currentSong.title||'').replace(/^[【《〈\[\s]+|[】》〉\]\s]+$/g,'').trim();
      }
      renderPreview();
      if (!document.getElementById('pptWorkspace')?.classList.contains('hidden')) renderPptPreview();
      updateLayoutSaveUi();
    }

    // ====== 歌詞列印／PPT 製作兩個頁籤：不改 WYSIWYG 與紙張分頁 ======
    const pptState = {
      mode: 'light', backgroundData: '', overlay: 0.12, autoFont: true, fontPt: 52, lineSpacing: 1.15,
      textColor: '#111111', titleColor: '#43834f', page: 0, imageBrightness: null,
      plan: null,
      bgSource: 'upload', bgCache: { upload: null, preset: null }, presets: null, presetIndex: -1
    };
    function switchLyricsTab(which) {
      const isPpt = which === 'ppt';
      if (isPaperEditorActive()) document.activeElement.blur();
      const pw = document.getElementById('printWorkspace');
      const sw = document.getElementById('pptWorkspace');
      pw.classList.toggle('hidden', isPpt);
      sw.classList.toggle('hidden', !isPpt);
      document.getElementById('printPreview').classList.toggle('hidden', isPpt);
      document.getElementById('pptPreview').classList.toggle('hidden', !isPpt);
      document.getElementById('tabPrint').setAttribute('aria-selected', String(!isPpt));
      document.getElementById('tabPpt').setAttribute('aria-selected', String(isPpt));
      document.getElementById('pptExtraSongs').classList.toggle('hidden', !isPpt);
      // PPT 頁籤不顯示新增歌曲（表單收起、按鈕隱藏），避免畫面太亂。
      if (addSongMode) exitAddSongMode(); // 在新增歌曲時按「紙本歌詞」或「PPT 製作」都回到搜尋頁
      updateQuickAdminVisibility();
      if (isPpt) { pptState.page = 0; seedSetlist(); renderPptPreview(); initPptPresets(); }
      else { renderSetlist(); requestAnimationFrame(() => { if (!isPaperEditorActive()) renderPreview(); }); }
    }
    function pptSongSnapshot() {
      return { title: currentSong.title, sections: currentSong.sections.map(sec=>({ label:sec.label,lines:sec.lines.slice() })) };
    }
    function pptSongSnapshotOf(song) {
      return { title: song.title, sections: song.sections.map(sec => ({ label: sec.label, lines: sec.lines.slice() })) };
    }
    function pptSongList() {
      return setlist.length ? setlist.map(pptSongSnapshotOf) : [pptSongSnapshot()];
    }
    function pptOptions() {
      return { mode: pptState.mode,
        backgroundData: pptState.mode === 'image' ? pptState.backgroundData : '',
        fontPt: pptState.fontPt, autoFont: pptState.autoFont, lineSpacing: pptState.lineSpacing,
        textColor: pptState.textColor, titleColor: pptState.titleColor,
        overlay: pptState.mode === 'image' ? pptState.overlay : 0 };
    }
    function setPptStatus(msg) { const el = document.getElementById('pptStatus'); if (el) el.textContent = msg; }
    function setPptTheme(value) {
      const isBg = value === 'image' || value === 'preset';
      pptState.mode = isBg ? 'image' : value; // 「其他背景」與「自行上傳」輸出方式相同，只是圖片來源不同
      if (isBg) {
        pptState.bgSource = value === 'preset' ? 'preset' : 'upload';
        const cached = pptState.bgCache[pptState.bgSource];
        pptState.backgroundData = cached ? cached.data : '';
        pptState.imageBrightness = cached ? cached.brightness : null;
      }
      document.getElementById('pptImageOptions').classList.toggle('hidden', !isBg);
      document.getElementById('pptImageDrop').classList.toggle('hidden', value !== 'image');
      document.getElementById('pptImageStatus').classList.toggle('hidden', value !== 'image');
      if (value === 'preset') initPptPresets(true); else markPptPreset();
      if (value !== 'preset') document.getElementById('pptPresetStatus').textContent =
        value === 'light' ? '已套用：白底黑字' : value === 'dark' ? '已套用：黑底白字' : pptState.backgroundData ? '已套用：其他背景（自行上傳）' : '已選：其他背景（請上傳圖片）';
      autoPptColors();
      renderPptPreview();
    }
    function setPptColor(which, value) {
      if (which === 'title') pptState.titleColor = value;
      else pptState.textColor = value;
      renderPptPreview();
    }
    function autoPptColors() {
      const bright = pptState.mode === 'light' ||
        (pptState.mode === 'image' && pptState.imageBrightness !== null && pptState.imageBrightness >= 150);
      pptState.textColor = bright ? '#111111' : '#ffffff';
      pptState.titleColor = bright ? '#43834f' : '#7fd6df';
      document.getElementById('pptTextColor').value = pptState.textColor;
      document.getElementById('pptTitleColor').value = pptState.titleColor;
      renderPptPreview();
    }
    function togglePptFontAuto() {
      pptState.autoFont = document.getElementById('pptAutoFont').checked;
      renderPptPreview();
    }
    function setPptFont(value) {
      pptState.fontPt = Number(value);
      pptState.autoFont = false;
      document.getElementById('pptAutoFont').checked = false;
      renderPptPreview();
    }
    function setPptLineSpacing(value) {
      pptState.lineSpacing = Math.max(0.9, Math.min(2.2, Number(value) || 1.15));
      document.getElementById('pptLineSpacingLabel').textContent = pptState.lineSpacing.toFixed(2) + ' 倍';
      renderPptPreview();
    }
    function updatePptOverlay(value) {
      pptState.overlay = Number(value)/100;
      document.getElementById('pptOverlayLabel').textContent = `${value}%`;
      renderPptPreview();
    }
    function updatePptThumbArrows() {
      const strip = document.getElementById('pptThumbs');
      if (!strip) return;
      const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      document.getElementById('pptThumbLeft').disabled = strip.scrollLeft <= 1;
      document.getElementById('pptThumbRight').disabled = strip.scrollLeft >= max - 1;
    }
    function scrollPptThumbs(dir) {
      const strip = document.getElementById('pptThumbs');
      if (strip) strip.scrollBy({left:dir * Math.max(100, strip.clientWidth * 0.8), behavior:'smooth'});
    }
    function initPptThumbDrag() {
      const strip = document.getElementById('pptThumbs');
      if (!strip) return;
      let pointerId = null, startX = 0, startScroll = 0, dragged = false;
      strip.addEventListener('pointerdown', e => {
        dragged = false;
        if (e.pointerType !== 'mouse' || e.button !== 0) return; // 手機使用原生觸控滑動
        if (e.target.closest('.ppt-thumb')) return; // 拖曳縮圖＝調整投影片順序
        pointerId = e.pointerId; startX = e.clientX; startScroll = strip.scrollLeft;
      });
      strip.addEventListener('pointermove', e => {
        if (pointerId !== e.pointerId) return;
        const dx = e.clientX - startX;
        if (Math.abs(dx) <= 4 && !dragged) return;
        if (!dragged) { dragged = true; strip.setPointerCapture(e.pointerId); strip.classList.add('dragging'); }
        strip.scrollLeft = startScroll - dx;
        e.preventDefault();
      });
      const finish = e => {
        if (pointerId !== e.pointerId) return;
        pointerId = null; strip.classList.remove('dragging');
        if (strip.hasPointerCapture(e.pointerId)) strip.releasePointerCapture(e.pointerId);
      };
      strip.addEventListener('pointerup', finish);
      strip.addEventListener('pointercancel', finish);
      strip.addEventListener('click', e => {
        if (!dragged) return;
        e.preventDefault(); e.stopImmediatePropagation(); dragged = false;
      }, true);
      strip.addEventListener('scroll', updatePptThumbArrows, {passive:true});
      initPptThumbReorder(strip);
    }
    function movePptPage(delta) {
      const n = pptState.plan?.slides.length || 0;
      if (!n) return;
      pptState.page = Math.max(0, Math.min(n-1, pptState.page+delta));
      paintPptPage();
    }
    function setPptPage(index) { pptState.page = Number(index); paintPptPage(); }

    // ====== PPT 投影片順序：縮圖拖曳調整；每首歌各自記住自己投影片的順序 ======
    function pptSongObjects() { return setlist.length ? setlist : [currentSong]; }
    const isPptPerm = (a, n) => Array.isArray(a) && a.length === n && new Set(a).size === n && a.every(x => Number.isInteger(x) && x >= 0 && x < n);
    let pptOrderSig = '';
    function pptSongCounts() {
      const counts = pptSongObjects().map(() => 0);
      (pptState.plan?.slides || []).forEach(sl => { const k = sl.song || 0; counts[k] = (counts[k] || 0) + 1; });
      return counts;
    }
    // 歌單或投影片張數改變時，依各首記住的順序重新排；沒變就保留目前（含跨首）的順序。
    function pptSyncOrder() {
      const n = pptState.plan.slides.length, counts = pptSongCounts(), songs = pptSongObjects();
      const sig = songs.map((s, k) => (s._id || s.title || '') + ':' + counts[k] + ':' + (s._pptOrder || []).join(',')).join('|');
      if (sig === pptOrderSig && isPptPerm(pptState.order, n)) return;
      pptOrderSig = sig;
      const order = []; let off = 0;
      songs.forEach((song, k) => {
        const c = counts[k] || 0;
        const own = isPptPerm(song._pptOrder, c) ? song._pptOrder : [...Array(c).keys()];
        own.forEach(x => order.push(off + x)); off += c;
      });
      pptState.order = order;
    }
    function pptViewSlides() {
      const slides = pptState.plan?.slides || [];
      return isPptPerm(pptState.order, slides.length) ? pptState.order.map(x => slides[x]) : slides;
    }
    // 每首歌在目前順序中的相對順序（存預設、換字級後保留用）。
    function pptRelOrders() {
      const counts = pptSongCounts(), starts = []; let off = 0;
      counts.forEach((c, k) => { starts[k] = off; off += c; });
      const songOf = x => { let k = 0; while (k + 1 < starts.length && x >= starts[k + 1]) k++; return k; };
      const rel = counts.map(() => []);
      (pptState.order || []).forEach(x => { const k = songOf(x); rel[k].push(x - starts[k]); });
      return rel;
    }
    function movePptSlide(from, to) {
      const order = pptState.order.slice();
      const [x] = order.splice(from, 1);
      order.splice(to, 0, x);
      pptState.order = order;
      pptRelOrders().forEach((rel, k) => { const song = pptSongObjects()[k]; if (song) song._pptOrder = rel; });
      pptOrderSig = pptSongObjects().map((s, k) => (s._id || s.title || '') + ':' + pptSongCounts()[k] + ':' + (s._pptOrder || []).join(',')).join('|');
      pptState.page = to;
      paintPptPage();
    }
    function initPptThumbReorder(strip) {
      let from = -1;
      const clear = () => strip.querySelectorAll('.ppt-thumb').forEach(b => { b.style.boxShadow = ''; b.style.opacity = ''; });
      const target = e => {
        const btn = e.target.closest('.ppt-thumb');
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { btn, j: Number(btn.dataset.j), after: e.clientX > r.left + r.width / 2 };
      };
      strip.addEventListener('dragstart', e => {
        const btn = e.target.closest('.ppt-thumb');
        if (!btn) return;
        from = Number(btn.dataset.j);
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', String(from)); } catch (_) {}
        btn.style.opacity = '.4';
      });
      strip.addEventListener('dragover', e => {
        if (from < 0) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const r = strip.getBoundingClientRect();
        if (e.clientX < r.left + 40) strip.scrollLeft -= 12;
        else if (e.clientX > r.right - 40) strip.scrollLeft += 12;
        const t = target(e);
        strip.querySelectorAll('.ppt-thumb').forEach(b => { if (b !== t?.btn) b.style.boxShadow = ''; });
        if (t) t.btn.style.boxShadow = t.after ? 'inset -4px 0 0 #14b8a6' : 'inset 4px 0 0 #14b8a6';
      });
      strip.addEventListener('drop', e => {
        if (from < 0) return;
        e.preventDefault();
        const t = target(e);
        const src = from; from = -1; clear();
        if (!t) return;
        let to = t.j + (t.after ? 1 : 0);
        if (to > src) to--;
        if (to !== src) movePptSlide(src, to);
      });
      strip.addEventListener('dragend', () => { from = -1; clear(); });
    }

    // ====== 管理員：存為 PPT 預設（hymn_ppt_layouts/{歌曲ID}；與歌詞列印的 hymn_layouts 分開）======
    function setPptSaveStatus(msg, error = false) {
      const el = document.getElementById('pptSaveStatus');
      if (!el) return;
      el.textContent = msg || '';
      el.className = 'text-[11px] ' + (error ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400');
    }
    function updatePptSaveUi() {
      const box = document.getElementById('pptSaveBox'), btn = document.getElementById('btnSavePpt');
      if (!box || !btn) return;
      const admin = !!(window.isAdmin && window.auth?.currentUser);
      const any = pptSongObjects().some(s => s && s._id);
      const multi = setlist.length > 1;
      box.classList.toggle('hidden', !admin);
      btn.disabled = !any || multi;
      btn.title = multi ? '歌單只有 1 首時才能存 PPT 預設' : any ? '' : '只有從教會歌詞庫載入的歌曲可以存 PPT 預設';
      if (admin && multi) setPptSaveStatus('⚠️ 一次只能存 1 首：歌單超過 1 首時不能存 PPT 預設，請只留下要存的那首再存。', true);
      else if (admin && document.getElementById('pptSaveStatus').textContent.startsWith('⚠️ 一次只能存')) setPptSaveStatus('');
    }
    window.addEventListener('clc-admin-changed', updatePptSaveUi);
    async function loadPptLayout(song) {
      if (!song?._id || !window.db) return;
      try {
        const snap = await window.db.collection('hymn_ppt_layouts').doc(song._id).get();
        if (!snap.exists) return;
        const d = snap.data() || {};
        if (d.basis === song._basis && Array.isArray(d.order)) song._pptOrder = d.order.map(Number);
        const ls = Number(d.lineSpacing);
        if (ls >= 0.9 && ls <= 2.2) { pptState.lineSpacing = ls; document.getElementById('pptLineSpacing').value = ls; document.getElementById('pptLineSpacingLabel').textContent = ls.toFixed(2) + ' 倍'; }
        if (typeof d.autoFont === 'boolean') { pptState.autoFont = d.autoFont; document.getElementById('pptAutoFont').checked = d.autoFont; }
        const fp = Number(d.fontPt);
        if (!d.autoFont && fp >= 30 && fp <= 80) pptState.fontPt = fp;
        pptOrderSig = '';
        if (isPptTab()) renderPptPreview();
      } catch (err) { console.warn('PPT 預設讀取失敗：', err); }
    }
    async function savePptDefault() {
      if (!window.isAdmin || !window.auth?.currentUser || !window.db) { setPptSaveStatus('請先以管理員登入。', true); return; }
      if (setlist.length > 1) { setPptSaveStatus('⚠️ 一次只能存 1 首：歌單超過 1 首時不能存 PPT 預設，請只留下要存的那首再存。', true); return; }
      const songs = pptSongObjects(), rel = pptRelOrders();
      const targets = songs.map((song, k) => ({ song, order: rel[k] || [] })).filter(x => x.song?._id && x.order.length);
      if (!targets.length) { setPptSaveStatus('只有從教會歌詞庫載入的歌曲可以存 PPT 預設。', true); return; }
      const names = targets.map(x => `《${x.song.title}》`).join('、');
      if (!confirm(`將 ${names} 目前 PPT 的投影片順序、字級與行距存為預設（不影響歌詞列印的排版），確定嗎？`)) return;
      const btn = document.getElementById('btnSavePpt');
      btn.disabled = true; setPptSaveStatus('⏳ 儲存中…');
      try {
        for (const { song, order } of targets) {
          await window.db.collection('hymn_ppt_layouts').doc(song._id).set({
            title: String(song.title || '').slice(0, 120), order, fontPt: Number(pptState.plan?.fontPt || pptState.fontPt),
            autoFont: !!pptState.autoFont, lineSpacing: Number(pptState.lineSpacing), basis: song._basis || '',
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: window.auth.currentUser.email
          });
          song._pptOrder = order;
        }
        setPptSaveStatus(`✅ 已存為 PPT 預設（${targets.length} 首）。`);
      } catch (err) {
        setPptSaveStatus(err?.code === 'permission-denied'
          ? '權限不足：請確認 Firebase 線上規則已加入 hymn_ppt_layouts 段落。' : '儲存失敗：' + (err.message || err), true);
      } finally { updatePptSaveUi(); }
    }
    function renderPptPreview() {
      if (!window.HymnPptx) { setPptStatus('無法載入 PPTX 模組，請確認 js/hymn-pptx.js 已部署。'); return; }
      const songs = pptSongList();
      const suggestion = window.HymnPptx.recommendFontSet(songs);
      if (pptState.autoFont) pptState.fontPt = suggestion;
      document.getElementById('pptFontRange').value = Math.max(30, Math.min(80, pptState.fontPt));
      document.getElementById('pptFontLabel').textContent = pptState.fontPt+' pt'+(pptState.autoFont?'（自動）':'（手動）');
      pptState.plan = window.HymnPptx.planSet(songs, pptOptions());
      pptSyncOrder();
      pptState.page = Math.max(0,Math.min(pptState.page,pptState.plan.slides.length-1));
      paintPptPage();
      updatePptSaveUi();
    }
    function paintPptPage() {
      const panel=document.getElementById('pptSlideVisual');
      const info=document.getElementById('pptPageInfo');
      const plan=pptState.plan;
      if(!panel || !plan || !plan.slides.length){
        if(panel)panel.textContent='請先選擇或新增有歌詞的歌曲。';
        if(info)info.textContent='0 / 0 頁';
        return;
      }
      const view=pptViewSlides();
      const i=pptState.page, slide=view[i];
      const light=pptState.mode==='light';
      panel.style.backgroundColor=light?'#ffffff':'#0a0c10';
      panel.style.backgroundImage=pptState.mode==='image'&&pptState.backgroundData?`url("${pptState.backgroundData}")`:'none';
      panel.style.backgroundSize='cover'; panel.style.backgroundPosition='center';
      const bgmask = pptState.mode==='image'&&pptState.backgroundData&&pptState.overlay>0
        ? `<div style="position:absolute;inset:0;background:${pptState.textColor.toLowerCase()==='#111111'?'white':'black'};opacity:${pptState.overlay};pointer-events:none"></div>` : '';
      const title = slide.showTitle
        ? `<div id="pptTitleMock" class="ppt-text" style="color:${pptState.titleColor};top:${(0.60/7.5*100).toFixed(2)}%;">${escapeSongText(slide.title||plan.title)}</div>` : '';
      const rowStep = plan.fontPt * plan.lineSpacing / 72;
      const lines = slide.lines.map((line,idx) => `<div class="ppt-text ppt-lyric-row" style="color:${pptState.textColor};top:${((slide.y + idx*rowStep)/7.5*100).toFixed(3)}%;">${escapeSongText(line)}</div>`).join('');
      panel.innerHTML=bgmask+title+lines;
      const viewWidth=panel.clientWidth||600;
      const scale=viewWidth/(13.333*72);
      if(slide.showTitle)document.getElementById('pptTitleMock').style.fontSize=plan.fontPt*scale+'px';
      panel.querySelectorAll('.ppt-lyric-row').forEach(el=>{el.style.fontSize=plan.fontPt*scale+'px';});
      info.textContent=`第 ${i+1} / ${view.length} 頁｜全份 ${plan.fontPt} pt、行距 ${plan.lineSpacing.toFixed(2)} 倍`;

      const thumbBg=pptState.mode==='light'?'#ffffff':'#0a0c10';
      const thumbImage=pptState.mode==='image'&&pptState.backgroundData?`background-image:url('${pptState.backgroundData}');background-size:cover;background-position:center;`:'';
      const strip = document.getElementById('pptThumbs'), oldScroll = strip.scrollLeft;
      strip.innerHTML=view.map((s,j)=>
        `<button type="button" draggable="true" data-j="${j}" onclick="setPptPage(${j})" aria-label="預覽第 ${j+1} 頁（可拖曳調整順序）" class="ppt-thumb shrink-0 rounded-lg border ${i===j?'border-teal-500 border-2':'border-slate-400/30'} p-0.5" title="第 ${j+1} 頁（拖曳可調整順序）"><span style="width:78px;height:44px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding:4px;gap:3px;border-radius:3px;overflow:hidden;background:${thumbBg};${thumbImage}"><span style="font-size:6px;font-weight:bold;color:${pptState.titleColor};white-space:nowrap">${s.showTitle?escapeSongText(s.title||plan.title):''}</span><span style="font-size:6px;font-weight:800;color:${pptState.textColor};text-align:center;line-height:1.1;overflow:hidden">${escapeSongText((s.lines||[]).slice(0,3).join(' '))}</span></span><span class="block text-[10px] text-slate-500">${j+1}</span></button>`).join('');
      strip.scrollTo({left:oldScroll, behavior:'instant'});
      const selected = strip.children[i];
      if (selected) {
        const left = selected.offsetLeft, right = left + selected.offsetWidth;
        if (left < strip.scrollLeft) strip.scrollTo({left:left - 4, behavior:'instant'});
        else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollTo({left:right - strip.clientWidth + 4, behavior:'instant'});
      }
      updatePptThumbArrows();
    }
    function initPptBackgroundUpload() {
      const drop=document.getElementById('pptImageDrop'), input=document.getElementById('pptImageFile');
      drop.addEventListener('click',()=>input.click());
      drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click();}});
      input.addEventListener('change',e=>{if(e.target.files[0])setPptBackgroundImage(e.target.files[0]);e.target.value='';});
      for(const name of ['dragenter','dragover'])drop.addEventListener(name,e=>{e.preventDefault();drop.classList.add('dragging');});
      for(const name of ['dragleave','drop'])drop.addEventListener(name,e=>{e.preventDefault();drop.classList.remove('dragging');});
      drop.addEventListener('drop',e=>{if(e.dataTransfer?.files?.[0])setPptBackgroundImage(e.dataTransfer.files[0]);});
    }
    async function setPptBackgroundImage(file, source='upload', label='') {
      const status=document.getElementById(source==='preset'?'pptPresetStatus':'pptImageStatus');
      if(source==='upload') closeUploadModal('pptBgModal');
      if(!/^image\/(png|jpeg|webp)$/.test(file.type)) {status.textContent='請選 JPG、PNG 或 WebP 背景。';return;}
      if(file.size>15*1024*1024){status.textContent='圖片不可超過 15 MB。';return;}
      const url=URL.createObjectURL(file);
      try{
        const img=new Image();
        await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
        const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=900;
        const ctx=canvas.getContext('2d');
        const scale=Math.max(1600/img.naturalWidth,900/img.naturalHeight);
        const sw=1600/scale,sh=900/scale;
        ctx.drawImage(img,(img.naturalWidth-sw)/2,(img.naturalHeight-sh)/2,sw,sh,0,0,1600,900);
        const {data}=ctx.getImageData(350,95,900,480);
        let luminance=0,n=0;
        for(let idx=0;idx<data.length;idx+=32){
          const lum=.2126*data[idx]+.7152*data[idx+1]+.0722*data[idx+2];
          luminance+=lum;n++;
        }
        pptState.imageBrightness=luminance/Math.max(1,n);
        pptState.backgroundData=canvas.toDataURL('image/jpeg',.89);
        pptState.bgCache[source]={data:pptState.backgroundData,brightness:pptState.imageBrightness};
        pptState.mode='image'; pptState.bgSource=source;
        document.getElementById('pptImageOptions').classList.remove('hidden');
        document.getElementById('pptImageDrop').classList.toggle('hidden', source!=='upload');
        document.getElementById('pptImageStatus').classList.toggle('hidden', source!=='upload');
        markPptPreset();
        autoPptColors();
        status.textContent=source==='preset'?`已套用：${label}`:`已載入：${file.name}（依 16:9 自動裁切，僅本次輸出）`;
        if(source!=='preset')document.getElementById('pptPresetStatus').textContent='已套用：其他背景（自行上傳）';
      }catch(e){status.textContent='背景讀取失敗，請改用其他圖片。';}
      finally{URL.revokeObjectURL(url);}
    }

    // ====== PPT「其他背景」：ppt-backgrounds/index.json 列出的背景，縮圖可左右滑動／箭頭切換 ======
    async function initPptPresets(autoApply=false) {
      const strip=document.getElementById('pptPresetStrip'), status=document.getElementById('pptPresetStatus');
      if(!pptState.presets){
        try{
          const res=await fetch('ppt-backgrounds/index.json',{cache:'no-cache'});
          if(!res.ok)throw new Error('HTTP '+res.status);
          const list=await res.json();
          pptState.presets=(Array.isArray(list)?list:[]).filter(x=>x&&typeof x.file==='string'&&/^[\w.-]+\.(jpe?g|png|webp)$/i.test(x.file));
        }catch(e){ status.textContent='背景清單讀取失敗，請重新整理。'; }
        const tile=(key,click,title,inner)=>`<button type="button" data-k="${key}" onclick="${click}" title="${title}" aria-label="${title}" class="ppt-preset shrink-0 rounded-lg border-2 border-transparent p-0.5">${inner}</button>`;
        const box='width:96px;height:54px;border-radius:4px;display:flex;align-items:center;justify-content:center;text-align:center;font-weight:400;font-size:10pt;line-height:1.2';
        strip.innerHTML=
          tile('upload',"setPptTheme('image');openUploadModal('pptBgModal')",'其他背景（自行上傳）',`<span style="${box};border:2px dashed rgba(13,148,136,.6);color:#0d9488">＋ 其他背景</span>`)+
          (pptState.presets||[]).map((x,i)=>tile('p'+i,`applyPptPreset(${i})`,escapeSongText(x.name||x.file),
            `<img src="ppt-backgrounds/thumbs/${escapeSongText(x.file)}" alt="${escapeSongText(x.name||x.file)}" loading="lazy" style="width:96px;height:54px;object-fit:cover;border-radius:4px;display:block">`)).join('')+
          tile('light',"setPptTheme('light')",'白底黑字',`<span style="${box};background:#fff;color:#111;border:1px solid #cbd5e1">白底黑字</span>`)+
          tile('dark',"setPptTheme('dark')",'黑底白字',`<span style="${box};background:#0a0c10;color:#fff">黑底白字</span>`);
        if(!strip.dataset.ready){
          strip.dataset.ready='1';
          strip.addEventListener('scroll',updatePptPresetArrows,{passive:true});
          window.addEventListener('resize',updatePptPresetArrows);
          enableDragScroll(strip);
        }
      }
      markPptPreset();
      requestAnimationFrame(updatePptPresetArrows);
      if(autoApply&&!pptState.bgCache.preset&&pptState.presets?.length)applyPptPreset(0);
    }
    // 縮圖列：滑鼠按住左右拖曳、滑鼠滾輪也能左右捲動；手機用手指滑（瀏覽器原生）。拖曳時不會誤點縮圖。
    function enableDragScroll(strip){
      let id=null, x0=0, s0=0, moved=false;
      strip.addEventListener('pointerdown',e=>{
        moved=false;
        if(e.pointerType!=='mouse'||e.button!==0)return;
        id=e.pointerId; x0=e.clientX; s0=strip.scrollLeft;
      });
      strip.addEventListener('pointermove',e=>{
        if(id!==e.pointerId)return;
        const dx=e.clientX-x0;
        if(!moved&&Math.abs(dx)<=4)return;
        if(!moved){ moved=true; strip.setPointerCapture(e.pointerId); strip.classList.add('dragging'); strip.style.scrollBehavior='auto'; }
        strip.scrollLeft=s0-dx; e.preventDefault();
      });
      const end=e=>{
        if(id!==e.pointerId)return;
        id=null; strip.classList.remove('dragging'); strip.style.scrollBehavior='';
        if(strip.hasPointerCapture(e.pointerId))strip.releasePointerCapture(e.pointerId);
      };
      strip.addEventListener('pointerup',end); strip.addEventListener('pointercancel',end);
      strip.addEventListener('click',e=>{ if(moved){ e.preventDefault(); e.stopImmediatePropagation(); moved=false; } },true);
      strip.addEventListener('dragstart',e=>e.preventDefault());
      strip.addEventListener('wheel',e=>{
        if(Math.abs(e.deltaY)<=Math.abs(e.deltaX))return; // 觸控板左右滑動交給瀏覽器
        const max=strip.scrollWidth-strip.clientWidth;
        if(max<=0)return;
        strip.style.scrollBehavior='auto'; strip.scrollLeft+=e.deltaY; strip.style.scrollBehavior='';
        e.preventDefault();
      },{passive:false});
    }
    function markPptPreset(){
      document.querySelectorAll('#pptPresetStrip .ppt-preset').forEach(el=>{
        const cur=pptState.mode!=='image'?pptState.mode:pptState.bgSource==='preset'?'p'+pptState.presetIndex:'upload';
        const on=el.dataset.k===cur;
        el.classList.toggle('border-teal-500',on); el.classList.toggle('border-transparent',!on);
      });
    }
    function updatePptPresetArrows(){
      const strip=document.getElementById('pptPresetStrip');
      if(!strip)return;
      const max=strip.scrollWidth-strip.clientWidth;
      document.getElementById('pptPresetPrev').disabled=strip.scrollLeft<=2;
      document.getElementById('pptPresetNext').disabled=strip.scrollLeft>=max-2;
    }
    function scrollPptPresets(dir){
      const strip=document.getElementById('pptPresetStrip');
      strip.scrollBy({left:dir*Math.max(100,strip.clientWidth*0.8),behavior:'smooth'});
    }
    async function applyPptPreset(i){
      const item=pptState.presets?.[i], status=document.getElementById('pptPresetStatus');
      if(!item)return;
      status.textContent=`⏳ 載入背景：${item.name||item.file}…`;
      try{
        const res=await fetch('ppt-backgrounds/'+item.file);
        if(!res.ok)throw new Error('HTTP '+res.status);
        const blob=await res.blob();
        const type=/^image\/(png|jpeg|webp)$/.test(blob.type)?blob.type:'image/jpeg';
        pptState.presetIndex=i; markPptPreset();
        await setPptBackgroundImage(new File([blob],item.file,{type}),'preset',item.name||item.file);
      }catch(e){ status.textContent='背景載入失敗，請重試或改選其他背景。'; }
    }

    // ====== 管理員：存為預設排版（hymn_layouts/{歌曲ID}）======
    function isValidSections(secs) {
      return Array.isArray(secs) && secs.length && secs.every(x => x && typeof x.label === 'string' && Array.isArray(x.lines) && x.lines.every(l => typeof l === 'string'));
    }
    async function applySavedLayout(song) {
      updateLayoutSaveUi();
      if (!song?._id) return 'missing';
      if (!window.db) return 'unknown';
      const { _id: id, _basis: basis, _usage: usage } = song;
      try {
        const snap = await window.db.collection('hymn_layouts').doc(id).get();
        if (song !== currentSong || song._id !== id || song._basis !== basis || song._usage !== usage) return 'unknown';
        if (!snap.exists) return 'missing';
        const d = snap.data() || {}, f = d.formats || {};
        const sameLyrics = d.basis === song._basis;
        // 三種紙張的分段一律以 A3 為準（A3 沒存時用任一種有存的），只有字級、行距各自保留
        const master = [f.A3, f.A4, f.A2].find(x => isValidSections(x?.sections));
        if (sameLyrics && master) for (const k of LAYOUT_FORMATS) song.byFormat[k] = cloneSections(master.sections);
        song.sections = song.byFormat[currentFormat];
        if (Number(f.A4?.fontSize) >= 20) currentFontSizeA4 = Number(f.A4.fontSize);
        if (Number(f.A3?.fontSize) >= 20) currentFontSizeA3 = Number(f.A3.fontSize);
        if (Number(f.A2?.fontSize) >= 20) currentFontSizeA2 = Number(f.A2.fontSize);
        for (const k of LAYOUT_FORMATS) { const lh = Number(f[k]?.lineHeight); if (lh >= 1 && lh <= 2) lineHeights[k] = lh; }
        if (typeof d.keepTogether === 'boolean') keepSectionsTogether = d.keepTogether;
        syncLayoutControls();
        rememberInitialLayout(song);
        renderAll();
        setLayoutSaveStatus(sameLyrics ? '已套用管理員儲存的預設排版。' : '歌詞已在後台修改過，只套用預設字級；段落請重新排好再存一次。');
        return sameLyrics && master ? 'saved' : 'missing';
      } catch (err) { console.warn('預設排版讀取失敗：', err); return 'unknown'; }
    }
    // =========================================================================
