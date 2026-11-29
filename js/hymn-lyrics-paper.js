/* 歌詞頁：白紙所見即所得編輯。一般 script（非 module），載入順序不能換。 */
    // 所見即所得：白紙是唯一歌詞編輯區，不再與另一個文字框雙向同步。
    // =========================================================================
    function syncSongBadge() {
      const el = document.getElementById('currentSongTitleBadge');
      if (el) el.textContent = currentSong.title || '（無歌名）';
      const quickName=document.getElementById('quickSongTitle');
      if(quickName && quickName.dataset.manual !== '1')
        quickName.value=String(currentSong.title||'').replace(/^[【《〈\[\s]+|[】》〉\]\s]+$/g,'').trim();
      for (const id of ['restoreSongTitle', 'restoreSongTitleMobile']) {
        const restore = document.getElementById(id);
        if (restore) restore.classList.toggle('hidden', !!currentSong.title.trim());
      }
    }

    // =========================================================================
    // 白紙整篇編輯（2026-11-12）：所有頁的歌詞是同一個編輯區（#printArea），每一行是一個 .lyr-row：
    //   段落標籤行 .lyr-label、歌詞行 .lyr-line；隱藏標籤時，標籤行變成半行高的空白 .lyr-gap（不可編輯）。
    // 行內打字交給瀏覽器；換行、跨行刪除、貼上、剪下由程式改 sections 後重畫並放回游標。
    // =========================================================================
    let selectedWysiwyg = null;
    let wysiwygComposition = false;
    let redrawAfterBlur = null;
    let blockReflowTimer = null;
    // 每次進網站都是隱藏段落標籤（按「顯示標籤」只在這次瀏覽有效）
    let hideSectionLabels = true;
    const paperHost = () => document.getElementById('printArea');

    function isPaperEditorActive() {
      const h = paperHost();
      return !!(h && document.activeElement === h && h.isContentEditable);
    }
    function editTarget(kind, sectionIndex = -1, lineIndex = -1) {
      return { kind, sectionIndex, lineIndex };
    }
    function syncActiveBlock() { syncPaperFromDom(); }
    function leaveEditor() {
      const h = paperHost();
      if (h && document.activeElement === h) { syncPaperFromDom(); h.dataset.skipBlur = '1'; h.blur(); h.dataset.skipBlur = ''; }
      selectedWysiwyg = null; clearTimeout(redrawAfterBlur); clearTimeout(blockReflowTimer);
    }
    // 隱藏／顯示段落標籤（只改顯示，歌詞資料不變；記在這個瀏覽器）
    function syncLabelToggle() {
      const b = document.getElementById('btnToggleLabels');
      if (!b) return;
      b.textContent = hideSectionLabels ? '🏷️ 顯示標籤' : '🏷️ 隱藏標籤';
      b.setAttribute('aria-pressed', String(hideSectionLabels));
    }
    function toggleSectionLabels() {
      leaveEditor();
      hideSectionLabels = !hideSectionLabels;
      syncLabelToggle();
      renderPreview();
    }

    // ====== 復原／重做／回復預設值 ======
    // 記錄「目前紙張格式」的歌名與段落；打字時每一段連續輸入算一步。
    let paperHistory = [], paperFuture = [], typingOpen = false, typingTimer = null;
    const snapshotLayoutControls = () => ({
      fonts: { A4: currentFontSizeA4, A3: currentFontSizeA3, A2: currentFontSizeA2 },
      lineHeights: { ...lineHeights }, keepTogether: keepSectionsTogether
    });
    function applyLayoutControls({ fonts, lineHeights: heights, keepTogether }) {
      currentFontSizeA4 = fonts.A4;
      currentFontSizeA3 = fonts.A3;
      currentFontSizeA2 = fonts.A2;
      Object.assign(lineHeights, heights);
      keepSectionsTogether = keepTogether;
      syncLayoutControls();
    }
    const snapshotPaper = (includeLayout = false) => ({
      layout: includeLayout ? snapshotLayoutControls() : null, format: currentFormat, title: currentSong.title, sections: cloneSections(currentSong.sections),
      all: currentSong.byFormat ? Object.fromEntries(LAYOUT_FORMATS.map(f => [f, cloneSections(currentSong.byFormat[f])])) : null });
    function pushHistory(includeLayout = false) {
      paperHistory.push(snapshotPaper(includeLayout));
      if (paperHistory.length > 100) paperHistory.shift();
      paperFuture = [];
      updateHistoryButtons();
    }
    function noteTyping() {
      if (!typingOpen) { pushHistory(); typingOpen = true; }
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => { typingOpen = false; }, 1200);
    }
    function resetPaperHistory() { paperHistory = []; paperFuture = []; typingOpen = false; updateHistoryButtons(); }
    function updateHistoryButtons() {
      const u = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
      if (u) u.disabled = !paperHistory.length;
      if (r) r.disabled = !paperFuture.length;
    }
    function applySnapshot(snap) {
      ensureFormatCopies(currentSong);
      currentSong.byFormat[snap.format] = cloneSections(snap.sections);
      if (snap.all) for (const f of LAYOUT_FORMATS) if (f !== snap.format && snap.all[f]) currentSong.byFormat[f] = cloneSections(snap.all[f]);
      currentSong.title = snap.title;
      if (snap.layout) applyLayoutControls(snap.layout);
      if (snap.format !== currentFormat) { setLayoutFormat(snap.format); }
      currentSong.sections = currentSong.byFormat[currentFormat];
      syncSongBadge(); renderPreview();
    }
    function undoPaper() {
      syncActiveBlock();
      if (!paperHistory.length) return;
      leaveEditor(); typingOpen = false;
      const snap = paperHistory.pop();
      paperFuture.push(snapshotPaper(!!snap.layout));
      applySnapshot(snap);
      updateHistoryButtons();
    }
    function redoPaper() {
      syncActiveBlock();
      if (!paperFuture.length) return;
      leaveEditor(); typingOpen = false;
      const snap = paperFuture.pop();
      paperHistory.push(snapshotPaper(!!snap.layout));
      applySnapshot(snap);
      updateHistoryButtons();
    }
    // 載入歌曲（或套用管理員預設排版）時記下初始狀態，「回復預設值」回到這裡
    function rememberInitialLayout(song) {
      ensureFormatCopies(song);
      song._initial = { title: song.title, byFormat: Object.fromEntries(LAYOUT_FORMATS.map(f => [f, cloneSections(song.byFormat[f])])),
        ...snapshotLayoutControls() };
    }
    function resetPaperToDefault() {
      syncActiveBlock();
      const init = currentSong._initial;
      if (!init) return;
      if (!confirm('回復成剛載入時的排版？目前在白紙上的修改會被取代（可按 ↶ 復原）。')) return;
      pushHistory(true); leaveEditor(); typingOpen = false;
      currentSong.title = init.title;
      for (const f of LAYOUT_FORMATS) currentSong.byFormat[f] = cloneSections(init.byFormat[f]);
      currentSong.sections = currentSong.byFormat[currentFormat];
      applyLayoutControls(init);
      syncSongBadge(); renderPreview();
    }
    document.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      const t = e.target;
      // 搜尋框、表單等一般輸入框維持瀏覽器自己的復原
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') ) return;
      if (t && t.isContentEditable && !t.closest('#previewCanvas')) return;
      if (document.getElementById('printWorkspace')?.classList.contains('hidden')) return;
      e.preventDefault();
      if (k === 'y' || e.shiftKey) redoPaper(); else undoPaper();
    });
    // 列印／下載前：有空白段落時詢問是否刪除
    function askRemoveEmptySections() {
      const empties = currentSong.sections.filter(sectionIsEmpty).length;
      if (!empties || currentSong.sections.length === empties) return;
      if (!confirm(`有 ${empties} 個空白段落，要先刪除再輸出嗎？\n（選「取消」也不會印出空白段落）`)) return;
      pushHistory();
      currentSong.sections.splice(0, currentSong.sections.length, ...currentSong.sections.filter(x => !sectionIsEmpty(x)));
      leaveEditor(); renderPreview();
    }

    // ====== 整篇編輯：資料（每段＝標籤行＋歌詞行）與畫面上的行互相轉換 ======
    const rowEls = host => [...(host || paperHost())?.querySelectorAll('.lyr-row') || []];
    const rowTextOf = el => String(el.textContent || '').replace(/[​\n\r]/g, '').replace(/ /g, ' ');
    // 畫面上的行（依出現順序）→ 行清單；隱藏標籤時，空白行帶著原本的標籤文字
    function rowsFromDom() {
      return rowEls().map(el => el.classList.contains('lyr-gap')
        ? { label: true, text: el.dataset.label || '' }
        : { label: el.classList.contains('lyr-label'), text: rowTextOf(el) });
    }
    // 行清單 → sections（標籤行開始新的一段）；回傳每一行對應的 {s, l}
    function commitRows(rows) {
      const out = [], map = [];
      rows.forEach((r, i) => {
        if (r.label || !out.length) out.push({ label: r.label ? r.text : '', lines: [] });
        const s = out.length - 1;
        if (r.label) map[i] = { s, l: -1 };
        else { out[s].lines.push(r.text); map[i] = { s, l: out[s].lines.length - 1 }; }
      });
      if (!out.length) out.push({ label: 'Verse', lines: [] });
      out.forEach(x => { if (!x.lines.length) x.lines.push(''); });
      // 三種紙張（A4／A3／A3 多拼）的歌詞與分段永遠一致：在哪一張編輯都一起更新
      currentSong.sections.splice(0, currentSong.sections.length, ...out); // 保持與 byFormat 同一個陣列
      if (currentSong.byFormat) for (const f of LAYOUT_FORMATS) {
        const other = currentSong.byFormat[f];
        if (other && other !== currentSong.sections) other.splice(0, other.length, ...cloneSections(currentSong.sections));
      }
      return map;
    }
    function syncPaperFromDom() {
      const host = paperHost();
      if (!host || exportingPaper || !host.isContentEditable || !rowEls(host).length) return;
      commitRows(rowsFromDom());
    }
    // DOM 位置 → {i: 第幾行, o: 第幾個字}；落在歌名或紙張空白處時取後面最近一行的開頭
    function rowPos(node, offset) {
      const host = paperHost();
      if (!host || !node) return null;
      const els = rowEls(host);
      const el = (node.nodeType === 1 ? node : node.parentElement)?.closest?.('.lyr-row');
      if (el && host.contains(el)) {
        const i = els.indexOf(el);
        if (el.classList.contains('lyr-gap')) return { i, o: 0 };
        const r = document.createRange(); r.selectNodeContents(el);
        try { r.setEnd(node, offset); } catch (_) { return { i, o: 0 }; }
        return { i, o: r.toString().replace(/[​\n\r]/g, '').length };
      }
      const p = document.createRange();
      try { p.setStart(node, offset); } catch (_) { return null; }
      const next = els.findIndex(x => p.comparePoint(x, 0) >= 0);
      if (next >= 0) return { i: next, o: 0 };
      return els.length ? { i: els.length - 1, o: rowTextOf(els[els.length - 1]).length } : null;
    }
    function selRange() {
      const host = paperHost(), sel = getSelection();
      if (!host || !sel || !sel.rangeCount) return null;
      const r = sel.getRangeAt(0);
      if (!host.contains(r.startContainer) && r.startContainer !== host) return null;
      const a = rowPos(r.startContainer, r.startOffset), b = rowPos(r.endContainer, r.endOffset);
      if (!a || !b) return null;
      const swap = a.i > b.i || (a.i === b.i && a.o > b.o);
      const [x, y] = swap ? [b, a] : [a, b];
      return { ia: x.i, oa: x.o, ib: y.i, ob: y.o, collapsed: x.i === y.i && x.o === y.o };
    }
    function placePaperCaret(pos) {
      const host = paperHost();
      if (!host || !pos) return;
      let el = host.querySelector(`.lyr-row[data-s="${pos.s}"][data-l="${pos.l}"]`);
      let o = pos.o;
      if (!el || el.classList.contains('lyr-gap')) { el = host.querySelector(`.lyr-row[data-s="${pos.s}"][data-l="0"]`) || host.querySelector('.lyr-line'); o = 0; }
      if (!el) return;
      host.focus({ preventScroll: true });
      const range = document.createRange(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n, rest = o, ok = false, last = null;
      while ((n = w.nextNode())) { last = n; if (rest <= n.textContent.length) { range.setStart(n, rest); ok = true; break; } rest -= n.textContent.length; }
      if (!ok) { if (last) range.setStart(last, last.textContent.length); else range.setStart(el, 0); }
      range.collapse(true);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    // 改資料 → 存復原點 → 重畫 → 放回游標
    function paperEdit(fn) {
      const r = selRange();
      if (!r) return;
      clearTimeout(blockReflowTimer);
      const rows = rowsFromDom();
      const res = fn(rows, r);
      if (!res) return;
      commitRows(rows);
      pushHistory(); typingOpen = false;
      const map = commitRows(res.rows);
      renderPreview();
      const c = map[Math.max(0, Math.min(res.i, map.length - 1))] || { s: 0, l: 0 };
      placePaperCaret({ s: c.s, l: c.l, o: res.o });
    }
    // 刪除 ia:oa ～ ib:ob（跨行時：前一行保留開頭、接上最後一行的結尾，中間的行與標籤移除）
    function deleteRows(rows, ia, oa, ib, ob) {
      const A = rows[ia], B = rows[ib];
      const head = A.text.slice(0, oa), tail = B.text.slice(ob);
      const n = rows.slice(0, ia);
      if (ia !== ib && A.label && !B.label) { n.push({ ...A, text: head }, { label: false, text: tail }); }
      else if (ia !== ib && !A.label && B.label && tail.trim()) { n.push({ ...A, text: head }, { ...B, text: tail }); }
      else n.push({ ...A, text: head + tail });
      n.push(...rows.slice(ib + 1));
      return { rows: n, i: ia, o: oa };
    }
    // Backspace 在一行開頭：和上一行接起來；在段落開頭：和上一段合併（這段的標籤刪除）
    function joinBackward(rows, i) {
      const row = rows[i], prev = rows[i - 1];
      if (!prev) return null;
      const n = rows.slice();
      if (row.label) { n.splice(i, 1); return { rows: n, i: i - 1, o: prev.label ? 0 : prev.text.length }; }
      if (prev.label) { if (i - 1 === 0) return null; n.splice(i - 1, 1); return { rows: n, i: i - 1, o: 0 }; }
      n.splice(i - 1, 2, { ...prev, text: prev.text + row.text });
      return { rows: n, i: i - 1, o: prev.text.length };
    }
    // Delete 在一行結尾：接下一行；在段落最後：把下一段併進來
    function joinForward(rows, i) {
      const row = rows[i], next = rows[i + 1];
      if (!next || row.label) return null;
      const n = rows.slice();
      if (next.label) { n.splice(i + 1, 1); return { rows: n, i, o: row.text.length }; }
      n.splice(i, 2, { ...row, text: row.text + next.text });
      return { rows: n, i, o: row.text.length };
    }
    // Enter：切成兩行；在空白行再按 Enter → 從這裡開始新的一段（預設 Verse）
    function enterAt(rows, r) {
      const d = r.collapsed ? { rows, i: r.ia, o: r.oa } : deleteRows(rows, r.ia, r.oa, r.ib, r.ob);
      const R = d.rows, row = R[d.i], n = R.slice();
      if (row.label) return { rows: n, i: d.i + 1, o: 0 };
      const prevIsLabel = d.i > 0 && R[d.i - 1].label;
      if (!row.text.trim() && !prevIsLabel) {
        if (R[d.i + 1] && !R[d.i + 1].label) { n.splice(d.i, 1, { label: true, text: 'Verse' }); return { rows: n, i: d.i + 1, o: 0 }; }
        n.splice(d.i, 1, { label: true, text: 'Verse' }, { label: false, text: '' });
        return { rows: n, i: d.i + 1, o: 0 };
      }
      n.splice(d.i, 1, { ...row, text: row.text.slice(0, d.o) }, { label: false, text: row.text.slice(d.o) });
      return { rows: n, i: d.i + 1, o: 0 };
    }
    // 貼上：空行＝新段落（預設 Verse），Verse／Chorus 這類行＝段落標籤
    function pasteAt(rows, r, text) {
      let d = r.collapsed ? { rows, i: r.ia, o: r.oa } : deleteRows(rows, r.ia, r.oa, r.ib, r.ob);
      let R = d.rows, i = d.i, o = d.o;
      if (R[i].label) { i = i + 1; o = 0; if (!R[i]) { R = R.concat([{ label: false, text: '' }]); } }
      const tokens = []; let blank = false;
      for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
        const t = raw.replace(/ /g, ' ').trim();
        if (!t) { blank = true; continue; }
        if (isSectionLabel(t)) { tokens.push({ label: true, text: t }); blank = false; continue; }
        if (blank && tokens.length) tokens.push({ label: true, text: 'Verse' });
        blank = false;
        tokens.push({ label: false, text: t });
      }
      if (!tokens.length) return d.rows === rows && r.collapsed ? null : { rows: R, i, o };
      const cur = R[i], head = cur.text.slice(0, o), tail = cur.text.slice(o);
      const out = [];
      let k = 0;
      if (!tokens[0].label) { out.push({ ...cur, text: head + tokens[0].text }); k = 1; }
      else if (head) out.push({ ...cur, text: head });
      for (; k < tokens.length; k++) out.push({ label: tokens[k].label, text: tokens[k].text });
      let ci, co;
      const last = out[out.length - 1];
      if (last && !last.label) { co = last.text.length; last.text += tail; ci = i + out.length - 1; }
      else { out.push({ label: false, text: tail }); ci = i + out.length - 1; co = 0; }
      return { rows: R.slice(0, i).concat(out, R.slice(i + 1)), i: ci, o: co };
    }
    function insertTextAt(rows, i, o, text) {
      const n = rows.slice();
      if (n[i].label && hideSectionLabels) { i++; o = 0; }
      if (!n[i]) return null;
      n[i] = { ...n[i], text: n[i].text.slice(0, o) + text + n[i].text.slice(o) };
      return { rows: n, i, o: o + text.length };
    }
    // 複製多行：顯示標籤時連標籤一起；隱藏時段落之間空一行
    function paperCopyText(r) {
      const rows = rowsFromDom(), out = [];
      for (let k = r.ia; k <= r.ib; k++) {
        const row = rows[k];
        const t = row.text.slice(k === r.ia ? r.oa : 0, k === r.ib ? r.ob : row.text.length);
        if (row.label) {
          if (k !== r.ia && out.length) out.push('');
          if (!hideSectionLabels && t.trim()) out.push(t);
          continue;
        }
        out.push(t);
      }
      return out.join('\n');
    }
    const inPaper = e => { const h = paperHost(); return !!(h && h.isContentEditable && (e.target === h || h.contains(e.target))); };

    document.addEventListener('beforeinput', e => {
      if (!inPaper(e)) return;
      const t = e.inputType || '';
      if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); if (t === 'historyUndo') undoPaper(); else redoPaper(); return; }
      if (t.startsWith('format')) { e.preventDefault(); return; }
      const r = selRange();
      if (!r) return;
      const rows = rowsFromDom(), multi = r.ia !== r.ib;
      if (!rows[r.ia] || !rows[r.ib]) { e.preventDefault(); return; }
      if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); paperEdit((rs, rr) => enterAt(rs, rr)); return; }
      if (t === 'insertFromPaste' || t === 'insertFromDrop' || t === 'insertFromYank' || t === 'insertFromPasteAsQuotation') {
        const text = e.dataTransfer?.getData('text/plain') ?? e.data ?? '';
        e.preventDefault(); paperEdit((rs, rr) => pasteAt(rs, rr, text)); return;
      }
      if (t.startsWith('delete')) {
        const len = rows[r.ia].text.length;
        if (multi || t === 'deleteByCut' || t === 'deleteByDrag') {
          e.preventDefault();
          if (!r.collapsed) paperEdit((rs, rr) => deleteRows(rs, rr.ia, rr.oa, rr.ib, rr.ob));
          return;
        }
        const back = /Backward/.test(t);
        if (r.collapsed && back && r.oa === 0) { e.preventDefault(); paperEdit((rs, rr) => joinBackward(rs, rr.ia)); return; }
        if (r.collapsed && !back && r.oa >= len) { e.preventDefault(); paperEdit((rs, rr) => joinForward(rs, rr.ia)); return; }
        // 這一行會被刪成空白時也由程式處理（避免瀏覽器把整行移除）
        const lastChar = r.collapsed && len <= 1;
        if (lastChar || (!r.collapsed && r.ob - r.oa >= len)) {
          e.preventDefault();
          paperEdit((rs, rr) => rr.collapsed ? deleteRows(rs, rr.ia, back ? rr.oa - 1 : rr.oa, rr.ia, back ? rr.oa : rr.oa + 1) : deleteRows(rs, rr.ia, rr.oa, rr.ib, rr.ob));
          return;
        }
        noteTyping(); return;
      }
      if (t.startsWith('insert')) {
        if (multi) {
          if (!e.cancelable) return;
          e.preventDefault();
          paperEdit((rs, rr) => { const d = deleteRows(rs, rr.ia, rr.oa, rr.ib, rr.ob); return e.data ? insertTextAt(d.rows, d.i, d.o, e.data) : d; });
          return;
        }
        if (rows[r.ia].label && hideSectionLabels) { e.preventDefault(); return; }
        noteTyping();
      }
    });
    // 中文輸入法開始前，若選取跨行，先刪除選取的範圍
    document.addEventListener('keydown', e => {
      if (!inPaper(e) || !(e.key === 'Process' || e.keyCode === 229)) return;
      const r = selRange();
      if (r && r.ia !== r.ib) paperEdit((rs, rr) => deleteRows(rs, rr.ia, rr.oa, rr.ib, rr.ob));
    }, true);
    document.addEventListener('compositionstart', e => { if (inPaper(e)) { wysiwygComposition = true; clearTimeout(blockReflowTimer); } });
    document.addEventListener('compositionend', e => { if (!inPaper(e)) return; wysiwygComposition = false; afterPaperInput(); });
    document.addEventListener('input', e => { if (inPaper(e) && !wysiwygComposition) afterPaperInput(); });
    let paperRowCount = 0;
    function afterPaperInput() {
      const host = paperHost();
      if (!host) return;
      rowEls(host).forEach(el => { if (el.classList.contains('lyr-label')) el.dataset.empty = rowTextOf(el) ? '' : '1'; });
      placeLabelMenus();
      syncPaperFromDom();
      clearTimeout(blockReflowTimer);
      blockReflowTimer = setTimeout(() => {
        if (wysiwygComposition || !isPaperEditorActive()) return;
        // 超出紙張高度，或瀏覽器自己增減了行時，重新排版並放回游標
        const overflow = [...host.querySelectorAll('.sheet-page')].some(p => {
          const st = getComputedStyle(p);
          return p.firstElementChild.scrollHeight > p.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom) - 2;
        });
        if (!overflow && rowEls(host).length === paperRowCount) return;
        const r = selRange(), map = commitRows(rowsFromDom());
        renderPreview();
        const c = r && map[Math.min(r.ia, map.length - 1)];
        if (c) placePaperCaret({ s: c.s, l: c.l, o: r.oa });
      }, 220);
    }
    document.addEventListener('focusout', e => {
      const host = paperHost();
      if (!host || e.target !== host) return;
      if (host.dataset.skipBlur === '1') return;
      syncPaperFromDom();
      scheduleWysiwygRedraw();
    });
    document.addEventListener('copy', e => {
      if (!inPaper(e)) return;
      const r = selRange();
      if (!r || r.ia === r.ib) return; // 同一行：瀏覽器原本的複製
      e.preventDefault(); e.clipboardData.setData('text/plain', paperCopyText(r));
    });
    document.addEventListener('cut', e => {
      if (!inPaper(e)) return;
      const r = selRange();
      if (!r || r.collapsed) return;
      e.preventDefault(); e.clipboardData.setData('text/plain', paperCopyText(r));
      paperEdit((rs, rr) => deleteRows(rs, rr.ia, rr.oa, rr.ib, rr.ob));
    });
    document.addEventListener('dragstart', e => { if (inPaper(e)) e.preventDefault(); }, true);
    // 顯示標籤時：每個標籤旁的 ▾ 下拉（Verse／Chorus／Bridge／自行編輯），標籤文字也可以直接改
    const LABEL_CHOICES = ['Verse', 'Chorus', 'Bridge'];
    function addLabelMenus(host) {
      host.querySelectorAll('.lyr-label').forEach(row => {
        const inner = row.parentElement;
        inner.style.position = 'relative';
        const box = document.createElement('span');
        box.className = 'lyr-type no-print'; box.contentEditable = 'false';
        box.dataset.for = row.dataset.s;
        const btn = document.createElement('button');
        btn.type = 'button'; btn.textContent = '▾'; btn.title = '段落類型';
        btn.setAttribute('aria-label', '段落類型'); btn.setAttribute('aria-haspopup', 'menu');
        btn.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
        btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openLabelMenu(btn, Number(row.dataset.s)); });
        box.appendChild(btn);
        inner.appendChild(box);
      });
      requestAnimationFrame(placeLabelMenus);
    }
    // ▾ 放在標籤文字右邊（白紙預覽有縮放，用實際尺寸換算）
    function placeLabelMenus() {
      const host = paperHost();
      if (!host) return;
      host.querySelectorAll('.lyr-type').forEach(box => {
        const row = host.querySelector(`.lyr-label[data-s="${box.dataset.for}"]`);
        if (!row) { box.remove(); return; }
        const inner = row.parentElement, ir = inner.getBoundingClientRect();
        const scale = ir.width / (inner.offsetWidth || ir.width) || 1;
        const r = document.createRange(); r.selectNodeContents(row);
        let tr = r.getBoundingClientRect();
        if (!tr.width) tr = row.getBoundingClientRect();
        const rr = row.getBoundingClientRect();
        const left = rowTextOf(row) ? (tr.right - ir.left) / scale + 4 : (rr.left + rr.width / 2 - ir.left) / scale + 4;
        box.style.left = left + 'px';
        box.style.top = ((rr.top - ir.top) / scale + (rr.height / scale - box.offsetHeight) / 2) + 'px';
        box.style.fontSize = Math.max(8, parseFloat(row.style.fontSize) * 0.45) + 'pt';
      });
    }
    // 段落類型選單：圓角、半透明底、靠左對齊（放在 body，不在編輯區內）
    function closeLabelMenu() { document.getElementById('labelMenu')?.remove(); }
    function openLabelMenu(btn, s) {
      closeLabelMenu();
      const menu = document.createElement('div');
      menu.id = 'labelMenu'; menu.setAttribute('role', 'menu');
      const items = [...LABEL_CHOICES.map(t => [t, t]), ['__custom', '自行編輯…']];
      items.forEach(([value, text]) => {
        const it = document.createElement('button');
        it.type = 'button'; it.setAttribute('role', 'menuitem'); it.textContent = text;
        if (currentSong.sections[s]?.label === value) it.classList.add('on');
        it.addEventListener('mousedown', e => e.preventDefault());
        it.addEventListener('click', () => { closeLabelMenu(); setLabelChoice(s, value); });
        menu.appendChild(it);
      });
      document.body.appendChild(menu);
      const r = btn.getBoundingClientRect();
      const left = Math.min(window.innerWidth - menu.offsetWidth - 8, Math.max(8, r.left));
      const top = r.bottom + 4 + menu.offsetHeight > window.innerHeight ? r.top - menu.offsetHeight - 4 : r.bottom + 4;
      menu.style.left = left + 'px'; menu.style.top = Math.max(8, top) + 'px';
      menu.querySelector('button')?.focus({ preventScroll: true });
    }
    document.addEventListener('mousedown', e => { if (!e.target.closest?.('#labelMenu')) closeLabelMenu(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLabelMenu(); });
    window.addEventListener('scroll', closeLabelMenu, true);
    window.addEventListener('resize', closeLabelMenu);

    function setLabelChoice(s, value) {
      const host = paperHost();
      if (!host || !currentSong.sections[s]) return;
      if (value === '__custom') {
        // 自行編輯：選取標籤文字，直接輸入
        const row = host.querySelector(`.lyr-label[data-s="${s}"]`);
        if (!row) return;
        host.focus({ preventScroll: true });
        const r = document.createRange(); r.selectNodeContents(row);
        const ss = getSelection(); ss.removeAllRanges(); ss.addRange(r);
        return;
      }
      syncPaperFromDom();
      if (currentSong.sections[s].label === value) return;
      pushHistory(); typingOpen = false;
      const rows = rowsFromDom();
      let k = -1, seen = -1;
      rows.forEach((x, i) => { if (x.label) { seen++; if (seen === s) k = i; } });
      if (k < 0) return;
      rows[k] = { label: true, text: value };
      commitRows(rows);
      renderPreview();
      placePaperCaret({ s, l: 0, o: 0 });
    }

    function scheduleWysiwygRedraw() {
      clearTimeout(redrawAfterBlur);
      redrawAfterBlur = setTimeout(() => {
        if (!isPaperEditorActive()) renderPreview();
      }, 75);
    }

    function escapeSongText(text) {
      return String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    // =========================================================================
