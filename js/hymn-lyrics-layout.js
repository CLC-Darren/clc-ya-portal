/* 歌詞頁：分頁引擎與預覽縮放。一般 script（非 module），載入順序不能換。 */
    // 統一分頁引擎：A4 / A3 / A3 橫向多拼皆依實際高度連續新增頁面。
    // 長句可以自動折行；已佔用的頁面高度由 DOM 實際測量，不再只看 Verse 數目。
    // =========================================================================
    let effectivePrintedFontSize = null;
    // 列印／下載 PDF 時為 true：不畫段落工具、略過空白段落（不會多出空白區塊或空白頁）。
    let exportingPaper = false;
    const sectionIsEmpty = sec => !sec || !sec.lines.some(l => String(l).trim());
    let lastLayoutPageCount = 0;

    function makeEditableText(kind, text, fontPt, lineHeight, onChange, target) {
      // 歌名與段落標籤仍保持單行編輯；歌詞改由整段多行區塊處理。
      const el=document.createElement('div');
      el.className='editable-focus lyrics-'+kind;
      el.style.fontSize=fontPt+'pt';el.style.lineHeight=lineHeight;
      el.style.fontWeight='800';el.style.textAlign='center';
      el.style.whiteSpace='pre-wrap';el.style.overflowWrap='anywhere';
      el.style.wordBreak='break-word';el.textContent=text;
      if (onChange) {
        el.contentEditable='true';el.spellcheck=false;
        el.setAttribute('role','textbox');
        el.setAttribute('aria-label',kind==='title'?'編輯歌名':'編輯段落標籤');
        el.dataset.wysiwygKind=target.kind;
        el.dataset.section=target.sectionIndex;
        el.dataset.line=target.lineIndex;
        el.addEventListener('focus',()=>{selectedWysiwyg=target;});
        el.addEventListener('compositionstart',()=>{wysiwygComposition=true;});
        el.addEventListener('compositionend',()=>{wysiwygComposition=false;});
        el.addEventListener('keydown',e=>{
          if(e.key==='Enter'&&!e.isComposing&&!wysiwygComposition){e.preventDefault();el.blur();}
        });
        el.addEventListener('blur',()=>{
          if(!el.isConnected)return;
          const next=el.innerText.trim().replace(/\s*\n\s*/g,' ');
          if(next!==text) pushHistory();
          onChange(next);
          syncSongBadge();scheduleWysiwygRedraw();
        });
      }
      return el;
    }

    function pageClass() {
      if (currentFormat === 'A4') return 'sheet-a4-portrait';
      if (currentFormat === 'A3') return 'sheet-a3-portrait';
      return 'sheet-a3-landscape-split';
    }

    function paginatedLayout(canvas, fs) {
      // 重畫時舊的編輯區會被移除並觸發失焦；先標記，避免用舊畫面覆蓋剛改好的資料
      const oldHost = document.getElementById('printArea');
      if (oldHost) oldHost.dataset.skipBlur = '1';
      canvas.innerHTML = '';
      const printArea = document.createElement('div');
      printArea.id = 'printArea';
      printArea.style.width = 'max-content';
      printArea.style.maxWidth = 'none';
      printArea.style.margin = '0 auto';
      canvas.appendChild(printArea);
      const pages = [];
      const titleFs = Math.max(2, Math.round(fs * 1.15 / 2) * 2); // 歌名約為歌詞的 1.15 倍，取最接近的雙數
      const labelFs = Math.round(fs * (currentFormat === 'A4' ? 0.73 : currentFormat === 'A3' ? 0.71 : 0.70));
      const makePage = () => {
        const page = document.createElement('div');
        page.className = 'sheet-page ' + pageClass();
        page.style.display = 'block';
        page.style.margin = '0 auto 2rem auto';
        page.style.textAlign = 'center';
        const inner = document.createElement('div');
        inner.className = 'lyrics-page-inner';
        inner.style.width = '100%';
        inner.style.boxSizing = 'border-box';
        page.appendChild(inner);
        printArea.appendChild(page);
        pages.push(page);
        return page;
      };
      const innerOf = page => page.firstElementChild;
      const fits = page => {
        const style = getComputedStyle(page);
        const available = page.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 2;
        return innerOf(page).scrollHeight <= available;
      };
      let page = makePage();
      if (currentSong.title.trim()) {
        // 歌名在白紙上不可修改（可選取複製）；新增歌曲時由左側「歌名」欄位輸入。
        const title = makeEditableText('title', currentSong.title, titleFs, '1.17', null, editTarget('title'));
        title.style.userSelect = 'text'; title.style.cursor = 'text';
        title.contentEditable = 'false';
        title.style.marginBottom = '12px';
        innerOf(page).appendChild(title);
      }

      const lh = currentLineHeight();
      // 一行（標籤或歌詞）；空行放 <br> 才有高度、游標才放得進去
      const makeRow = (s, l, text) => {
        const el = document.createElement('div');
        el.className = l < 0 ? 'lyr-row lyr-label lyrics-label' : 'lyr-row lyr-line lyrics-line';
        el.dataset.s = String(s); el.dataset.l = String(l);
        el.style.fontSize = (l < 0 ? labelFs : fs) + 'pt';
        el.style.lineHeight = l < 0 ? '1.2' : String(lh);
        el.style.fontWeight = '800'; el.style.textAlign = 'center';
        el.style.whiteSpace = 'pre-wrap'; el.style.overflowWrap = 'anywhere'; el.style.wordBreak = 'break-word';
        if (l < 0) { el.style.fontWeight = '400'; el.style.color = '#1e293b'; el.style.marginBottom = '5px'; el.dataset.empty = text ? '' : '1'; } // 段落標籤不加粗
        if (text) el.textContent = text; else el.appendChild(document.createElement('br'));
        return el;
      };
      // 隱藏標籤時的段落分隔：半行高空白（不可編輯，保留原標籤文字）
      const makeGap = (s, label) => {
        const el = document.createElement('div');
        el.className = 'lyr-row lyr-gap';
        el.dataset.s = String(s); el.dataset.l = '-1'; el.dataset.label = label || '';
        el.contentEditable = 'false';
        el.style.height = (fs * lh * 0.5) + 'pt';
        return el;
      };
      let oversizeLine=false;
      const hasContent=p=>!!innerOf(p).querySelector('.lyrics-title, .lyr-row');
      const add=el=>{ innerOf(page).appendChild(el); return el; };
      for(let s=0;s<currentSong.sections.length;s++){
        const sec=currentSong.sections[s];
        if(!sec.lines.length)sec.lines=[''];
        if(exportingPaper && sectionIsEmpty(sec)) continue;
        const items=[];
        // 段首：標籤行（顯示時；輸出時沒有標籤就不印）或半行空白（隱藏時）
        if(hideSectionLabels) items.push(()=>makeGap(s,sec.label));
        else if(!(exportingPaper && !String(sec.label||'').trim())) items.push(()=>{ const el=makeRow(s,-1,sec.label); if(s>0) el.style.marginTop='12px'; return el; });
        sec.lines.forEach((t,l)=>items.push(()=>makeRow(s,l,t)));
        // 段落盡量維持在同一頁：本頁放不下時整段移到下一頁（下一頁也放不下才逐行分頁）
        // 只有歌名的第一頁不算「已有內容」，避免第一頁只印歌名
        if(keepSectionsTogether && innerOf(page).querySelector('.lyr-row')){
          const els=items.map(f=>add(f()));
          if(fits(page)) continue;
          els.forEach(x=>x.remove());
          const old=page, trial=makePage(); page=trial;
          const els2=items.map(f=>add(f()));
          if(fits(trial)) continue;
          els2.forEach(x=>x.remove()); trial.remove(); pages.pop(); page=old;
        }
        for(let k=0;k<items.length;k++){
          let el=add(items[k]());
          if(fits(page)) continue;
          if(hasContent(page) && innerOf(page).children.length>1){
            el.remove();
            // 段首（標籤／空白）不要單獨留在頁尾：一起移到下一頁
            const prev=innerOf(page).lastElementChild;
            const carry=(k===1 && prev && prev.classList.contains('lyr-row') && Number(prev.dataset.l)<0 && Number(prev.dataset.s)===s) ? prev : null;
            if(carry) carry.remove();
            page=makePage();
            if(carry) add(carry);
            el=add(items[k]());
          }
          if(!fits(page)) oversizeLine=true;
        }
      }
      // 每頁最上面的段首：空白不佔高度、標籤不留上邊距
      pages.forEach(p=>{
        const first=innerOf(p).firstElementChild;
        if(first && first.classList.contains('lyrics-title')){
          // 歌名下面的空行：一般段落空行的一半
          const g=first.nextElementSibling;
          if(g && g.classList.contains('lyr-gap')) g.style.height=(fs*lh*0.25)+'pt';
          return;
        }
        if(!first) return;
        if(first.classList.contains('lyr-gap')) first.style.height='0';
        else if(first.classList.contains('lyr-label')) first.style.marginTop='0';
      });
      if(!exportingPaper && !hideSectionLabels) addLabelMenus(printArea);
      if(!exportingPaper){
        printArea.contentEditable='true'; printArea.spellcheck=false;
        printArea.classList.add('paper-editor');
        printArea.setAttribute('role','textbox'); printArea.setAttribute('aria-multiline','true');
        printArea.setAttribute('aria-label','歌詞（整篇可直接編輯）');
        paperRowCount=rowEls(printArea).length;
      }
      return { pages, oversizeLine };
    }

    function renderPreview() {
      const canvas = document.getElementById('previewCanvas');
      // Hidden paper workspace has zero measurable height; defer until it is visible.
      if (!canvas || !canvas.getClientRects().length) return;
      const requested = currentFormat === 'A4' ? currentFontSizeA4 :
        currentFormat === 'A3' ? currentFontSizeA3 : currentFontSizeA2;
      let result;
      let actual = requested;
      // 三種尺寸均可連續新增第 3、4…頁；A3 多拼不再強制壓回兩頁或縮字。
      result = paginatedLayout(canvas, actual);
      effectivePrintedFontSize = actual;
      lastLayoutPageCount = result.pages.length;
      const notice = document.getElementById('paginationNotice');
      if (notice) {
        let message = '';
        if (result.oversizeLine) {
          message = '⚠️ 有單行歌詞超過整張紙的可用高度，請減少字級或手動拆成較短句子；其餘內容會繼續分頁。';
        }
        notice.textContent = message;
        notice.classList.toggle('hidden', !message);
      }
      const display = document.getElementById('fontSizeDisplay');
      if (display) display.textContent = actual < requested ? `${requested} pt → 實際 ${actual} pt` : `${requested} pt`;
      autoFitPreview();
    }

    function setKeepSectionsTogether(checked) {
      keepSectionsTogether = !!checked;
      if (isPaperEditorActive()) document.activeElement.blur();
      renderPreview();
    }

    function setLayoutFormat(format) {
      ensureFormatCopies(currentSong);
      if (isPaperEditorActive()) document.activeElement.blur();
      currentFormat = format;
      currentSong.sections = currentSong.byFormat[format];
      selectedWysiwyg = null;
      const btnA4 = document.getElementById('btnModeA4');
      const btnA3 = document.getElementById('btnModeA3');
      const btnA2 = document.getElementById('btnModeA2');
      const slider = document.getElementById('fontSizeSlider');
      const display = document.getElementById('fontSizeDisplay');

      const activeClass = "px-2 py-2.5 rounded-xl border border-teal-500 bg-[#007E8A] text-white font-extrabold flex flex-col items-center justify-center transition";
      const inactiveClass = "px-2 py-2.5 rounded-xl border border-slate-300 dark:border-brand-border bg-slate-50 dark:bg-[#11131B] text-slate-700 dark:text-slate-300 font-bold flex flex-col items-center justify-center hover:border-[#007E8A] transition";
      // 只調整「我要更大」配色：未選取深橄欖棕＋柔黃字，已選取亮黃底＋深可可棕字。
      const largeActiveClass = "px-2 py-3 rounded-xl border border-[#F2D75C] bg-[#F2D75C] text-[#4B3B30] font-extrabold flex flex-col items-center justify-center shadow-sm transition";
      const largeInactiveClass = "px-2 py-3 rounded-xl border border-[#9A873F] bg-[#2A291C] text-[#F2D75C] font-extrabold flex flex-col items-center justify-center hover:bg-[#38351F] transition";

      btnA4.className = (format === 'A4') ? activeClass : inactiveClass;
      btnA3.className = (format === 'A3') ? activeClass : inactiveClass;
      btnA2.className = (format === 'A2') ? largeActiveClass : largeInactiveClass;

      let currentVal = currentFontSizeA3;
      if (format === 'A4') currentVal = currentFontSizeA4;
      else if (format === 'A2') currentVal = currentFontSizeA2;

      slider.value = currentVal;
      display.innerText = `${currentVal} pt`;
      syncLineHeightControl();

      renderPreview();
      autoFitPreview();
    }

    function syncLineHeightControl() {
      const v = currentLineHeight(), sl = document.getElementById('lineHeightSlider'), d = document.getElementById('lineHeightDisplay');
      if (sl) sl.value = v;
      if (d) d.innerText = `${Number(v).toFixed(2)} 倍`;
    }
    function adjustLineHeight(val) {
      lineHeights[currentFormat] = Math.max(1, Math.min(2, Number(val) || DEFAULT_LINE_HEIGHT));
      syncLineHeightControl();
      renderPreview();
    }
    function adjustFontSize(val) {
      if (currentFormat === 'A4') currentFontSizeA4 = Number(val);
      else if (currentFormat === 'A3') currentFontSizeA3 = Number(val);
      else currentFontSizeA2 = Number(val);

      document.getElementById('fontSizeDisplay').innerText = `${val} pt`;
      renderPreview();
    }

    function changePreviewScale(scaleVal) { autoFitPreview(); }

    // 修正手機預覽縮小後留下大片黑色空白：讓容器實際高度跟著縮放。
    // 不改動 #printArea / .sheet-page 的實際尺寸，PDF 與列印仍使用原始紙張。
    function autoFitPreview() {
      const container = document.getElementById('previewViewport');
      const canvas = document.getElementById('previewCanvas');
      const stage = document.getElementById('previewStage');
      const print = document.getElementById('printArea');
      if (!container || !canvas || !stage || !print) return;
      const originalWidth = Math.max(1, print.offsetWidth);
      const originalHeight = Math.max(1, print.offsetHeight);
      const safeWidth = Math.max(120, container.clientWidth - 32);
      const chosen = document.getElementById('previewScaleSelect')?.value || 'auto';
      // 電腦（≥1024）：同時看寬和高，第一張紙整張放得下，最大 100%；手機維持原本最多 65%
      const firstPage = print.querySelector('.sheet-page') || print;
      const roomH = window.innerHeight - (container.getBoundingClientRect().top + window.scrollY) - 40;
      const fit = window.innerWidth >= 1024 ? Math.min(1, safeWidth / originalWidth, Math.max(200, roomH) / Math.max(1, firstPage.offsetHeight)) : Math.min(0.65, safeWidth / originalWidth);
      const ratio = chosen === 'auto' ? fit : Number(chosen);
      const scale = Number.isFinite(ratio) ? Math.max(0.1, ratio) : 0.3;
      // 當手機比例小時絕不強制保留 20%：避免 A2 橫式超出螢幕。
      const actualWidth = originalWidth * scale;
      const actualHeight = originalHeight * scale;
      stage.style.width = Math.ceil(actualWidth) + 'px';
      stage.style.height = Math.ceil(actualHeight) + 'px';
      canvas.style.width = originalWidth + 'px';
      canvas.style.transform = `scale(${scale})`;
    }

    // =========================================================================
