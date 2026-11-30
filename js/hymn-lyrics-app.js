/* 歌詞頁：修改建議、歌單、自行新增歌曲、頁面初始化。一般 script（非 module），載入順序不能換。 */
    // 使用者修改建議（後台「📥 待審核」可開關）：一般使用者改過歌詞庫歌曲的排版並列印／下載 PDF 時，
    // 暫存一份到 hymn_edit_suggestions（不影響歌詞庫）；每週二 09:00 寄信給管理員審核。
    // 管理員點信裡的「到網站調整」→ hymn-lyrics.html?review=ID，載入建議後按「存為預設排版」即採用。
    // =========================================================================
    const sentSuggestions = new Set();
    async function submitEditSuggestion() {
      try {
        const song = currentSong;
        if (addSongMode || !window.db || !song?._id || !song._initial) return;
        if (window.isAdmin && window.auth?.currentUser) return;
        const cfg = await window.db.collection('system_config').doc('hymn_edit_suggest').get();
        if (!(cfg.exists && cfg.data().enabled === true)) return;
        ensureFormatCopies(song);
        const num = o => ({ A4: Number(o?.A4) || 0, A3: Number(o?.A3) || 0, A2: Number(o?.A2) || 0 });
        const now = { sections: cloneSections(song.byFormat.A3), fonts: num({ A4: currentFontSizeA4, A3: currentFontSizeA3, A2: currentFontSizeA2 }), lh: num(lineHeights), keep: !!keepSectionsTogether };
        const init = song._initial;
        const before = { sections: cloneSections(init.byFormat?.A3), fonts: num(init.fonts), lh: num(init.lineHeights), keep: !!init.keepTogether };
        if (JSON.stringify(now) === JSON.stringify(before)) return; // 沒改就不送
        if (now.sections.length > 60) return;
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(song._id + '|' + JSON.stringify(now)));
        const id = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
        if (sentSuggestions.has(id)) return;
        sentSuggestions.add(id);
        await window.db.collection('hymn_edit_suggestions').doc(id).set({
          songId: song._id, title: String(song.title || '').slice(0, 120), basis: song._basis || '',
          before: before.sections.slice(0, 60), sections: now.sections, fonts: now.fonts, lineHeights: now.lh, keepTogether: now.keep,
          status: 'pending', createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => {}); // 同一份已送過時規則會擋下，不需提示
      } catch (err) { console.warn('修改建議送出失敗：', err); }
    }
    let reviewSuggestionId = null;
    async function openSuggestionReview() {
      const id = new URLSearchParams(location.search).get('review');
      if (!id || reviewSuggestionId) return;
      if (!(window.isAdmin && window.auth?.currentUser && window.db)) { showStatus('🔒 請先以管理員登入，才能審核使用者的修改建議。', 'amber'); return; }
      reviewSuggestionId = id;
      try {
        const snap = await window.db.collection('hymn_edit_suggestions').doc(id).get();
        if (!snap.exists) throw new Error('找不到這筆修改建議（可能已經處理過）');
        const x = snap.data();
        if (document.getElementById('pptWorkspace') && !document.getElementById('pptWorkspace').classList.contains('hidden')) switchLyricsTab('print');
        await loadLibrarySong({ id: x.songId, title: String(x.title || '').replace(/^【|】$/g, '') }, false);
        if (!isValidSections(x.sections)) throw new Error('修改建議的內容不完整');
        ensureFormatCopies(currentSong);
        for (const f of LAYOUT_FORMATS) currentSong.byFormat[f] = cloneSections(x.sections);
        currentSong.sections = currentSong.byFormat[currentFormat];
        if (x.fonts) { if (x.fonts.A4 >= 20) currentFontSizeA4 = x.fonts.A4; if (x.fonts.A3 >= 20) currentFontSizeA3 = x.fonts.A3; if (x.fonts.A2 >= 20) currentFontSizeA2 = x.fonts.A2; }
        if (x.lineHeights) for (const f of LAYOUT_FORMATS) { const v = Number(x.lineHeights[f]); if (v >= 1 && v <= 2) lineHeights[f] = v; }
        if (typeof x.keepTogether === 'boolean') keepSectionsTogether = x.keepTogether;
        currentSong._reviewId = id;
        resetPaperHistory();
        syncLayoutControls(); renderAll();
        setLayoutSaveStatus('📝 目前顯示的是使用者的修改建議。確認或調整後按「存為預設排版」即採用；按「回復預設值」可看原本的排版。');
        showStatus(x.status === 'pending' ? '📝 已載入使用者的修改建議，請確認後存為預設排版。' : `📝 這筆修改建議先前已${x.status === 'approved' ? '採用' : '不採用'}。`, 'amber');
      } catch (err) { showStatus('⚠️ ' + (err.message || err), 'rose'); }
    }
    window.addEventListener('clc-admin-changed', openSuggestionReview);
    function markSuggestionReviewed(song, status) {
      if (!song?._reviewId || !window.db) return;
      window.db.collection('hymn_edit_suggestions').doc(song._reviewId).update({ status, reviewedAt: firebase.firestore.FieldValue.serverTimestamp(), reviewedBy: window.auth.currentUser.email }).catch(() => {});
      song._reviewId = null;
    }

    function setLayoutSaveStatus(msg, error = false) {
      const el = document.getElementById('layoutSaveStatus');
      if (!el) return;
      el.textContent = msg || '';
      el.className = 'text-[11px] ' + (error ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400');
    }
    function updateLayoutSaveUi() {
      const box = document.getElementById('layoutSaveBox'), btn = document.getElementById('btnSaveLayout');
      if (!box || !btn) return;
      const admin = !!(window.isAdmin && window.auth?.currentUser);
      // 新增歌曲模式：由下方「確認新增至歌詞資料庫」一併存排版，這裡不顯示。
      box.classList.toggle('hidden', !admin || addSongMode);
      btn.disabled = !currentSong._id;
      btn.title = currentSong._id ? '' : '只有從教會歌詞庫載入的歌曲可以存預設排版';
      if (admin && !currentSong._id) setLayoutSaveStatus('只有從教會歌詞庫載入的歌曲可以存預設排版。');
    }
    window.addEventListener('clc-admin-changed', updateLayoutSaveUi);
    async function saveLayoutDefault(silent = false) {
      const song = currentSong;
      if (!window.isAdmin || !window.auth?.currentUser || !window.db) { setLayoutSaveStatus('請先以管理員登入。', true); return; }
      if (!song._id) { setLayoutSaveStatus('只有從教會歌詞庫載入的歌曲可以存預設排版。', true); return; }
      if (isPaperEditorActive()) document.activeElement.blur();
      ensureFormatCopies(song);
      if (!silent && !confirm(`將《${song.title}》目前 A4、A3、A3 多拼的排版（段落、字級與行距）存為預設，之後所有人搜尋這首歌都會看到這個排版，確定嗎？`)) return;
      const btn = document.getElementById('btnSaveLayout');
      btn.disabled = true; setLayoutSaveStatus('⏳ 儲存中…');
      try {
        const size = { A4: currentFontSizeA4, A3: currentFontSizeA3, A2: currentFontSizeA2 };
        const formats = {};
        for (const k of LAYOUT_FORMATS) formats[k] = { fontSize: Number(size[k]), lineHeight: Number(lineHeights[k]) || DEFAULT_LINE_HEIGHT, sections: cloneSections(song.byFormat[k]) };
        await window.db.collection('hymn_layouts').doc(song._id).set({
          title: String(song.title || '').slice(0, 120), formats, keepTogether: !!keepSectionsTogether, basis: song._basis || '',
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: window.auth.currentUser.email
        });
        rememberInitialLayout(song); // 「回復預設值」從此回到剛存的這份
        markSuggestionReviewed(song, 'approved');
        setLayoutSaveStatus('✅ 已存為預設排版，所有人之後搜尋這首歌都會套用。');
        // 目前顯示的 YouTube 影片是搜尋結果（還沒選定）的話，一起存成主要推薦
        window.HymnYouTube?.pinCurrent().then(ok => { if (ok) setLayoutSaveStatus('✅ 已存為預設排版，也把目前的 YouTube 影片設為主要推薦。'); }).catch(() => {});
        return true;
      } catch (err) {
        setLayoutSaveStatus(err?.code === 'permission-denied'
          ? '權限不足：請確認 Firebase 線上規則已加入 hymn_layouts 段落。' : '儲存失敗：' + (err.message || err), true);
      } finally { btn.disabled = !currentSong._id; }
    }

    // ====== PPT 歌單（最多 5 首）======
    // 歌單裡每首都是獨立的歌曲物件；currentSong 永遠指向「目前選中」那首，白紙編輯的就是它。
    // 在 PPT 頁籤抓到新歌時加入歌單（不覆蓋上一首）；歌詞列印頁籤維持只處理目前選中的那首。
    const SETLIST_MAX = 5;
    const setlist = [];
    let setlistActive = -1;
    const isPptTab = () => !document.getElementById('pptWorkspace')?.classList.contains('hidden');
    function setlistFull() { return isPptTab() && setlist.length >= SETLIST_MAX; }
    function warnSetlistFull() {
      showStatus(`歌單已滿 ${SETLIST_MAX} 首，請先按 ✕ 移除一首再加入。`, 'amber');
    }
    // 進入 PPT 頁籤時：若目前白紙上的歌是使用者抓取／新增的，就當作歌單第 1 首（範例歌不放入）。
    function seedSetlist() {
      if (!setlist.length && currentSong._loaded) { setlist.push(currentSong); setlistActive = 0; }
      renderSetlist();
    }
    // parseRawLyricsIntoSong 呼叫：PPT 頁籤時改為「新增一首」並切換過去。
    function prepareSongSlot() {
      if (!isPptTab()) return;
      const song = { title: '', sections: [], _loaded: true };
      setlist.push(song); setlistActive = setlist.length - 1; currentSong = song;
    }
    function selectSetlist(i) {
      if (!setlist[i] || i === setlistActive) return;
      setlistActive = i; currentSong = setlist[i];
      resetPaperHistory();
      renderAll(); renderSetlist(); updateLayoutSaveUi();
      // 預覽跳到這首的第一頁（每首第一頁帶歌名）。
      const start = pptViewSlides().findIndex(sl => (sl.song || 0) === i);
      if (start >= 0) { pptState.page = start; renderPptPreview(); }
    }
    function moveSetlist(i, d) {
      const j = i + d;
      if (!setlist[i] || !setlist[j]) return;
      [setlist[i], setlist[j]] = [setlist[j], setlist[i]];
      setlistActive = setlist.indexOf(currentSong);
      renderSetlist(); renderPptPreview();
    }
    function removeSetlist(i) {
      const song = setlist[i];
      if (!song) return;
      if (!confirm(`從歌單移除「${song.title || '（無歌名）'}」？`)) return;
      setlist.splice(i, 1);
      if (song === currentSong) {
        if (setlist.length) { setlistActive = Math.min(i, setlist.length - 1); currentSong = setlist[setlistActive]; }
        else { setlistActive = -1; }
        renderAll();
      } else setlistActive = setlist.indexOf(currentSong);
      renderSetlist(); renderPptPreview();
    }
    function renderSetlist() {
      const box = document.getElementById('setlistItems');
      if (!box) return;
      document.getElementById('setlistCount').textContent = `${setlist.length}／${SETLIST_MAX}`;
      box.innerHTML = setlist.map((song, i) => `
        <li class="flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${i === setlistActive ? 'border-teal-500 bg-teal-500/10' : 'border-slate-200 dark:border-white/10'}">
          <span class="shrink-0 w-5 text-center font-bold text-slate-500">${i + 1}</span>
          <button type="button" onclick="selectSetlist(${i})" class="flex-1 min-w-0 text-left truncate font-bold ${i === setlistActive ? 'text-teal-600 dark:text-teal-400' : ''}" title="切換到這首編輯">${escapeSongText(song.title || '（無歌名）')}</button>
          <button type="button" onclick="moveSetlist(${i},-1)" ${i === 0 ? 'disabled' : ''} aria-label="上移" class="shrink-0 w-6 h-6 rounded hover:bg-slate-500/10 disabled:opacity-25">↑</button>
          <button type="button" onclick="moveSetlist(${i},1)" ${i === setlist.length - 1 ? 'disabled' : ''} aria-label="下移" class="shrink-0 w-6 h-6 rounded hover:bg-slate-500/10 disabled:opacity-25">↓</button>
          <button type="button" onclick="removeSetlist(${i})" aria-label="移除" class="shrink-0 w-6 h-6 rounded text-rose-500 hover:bg-rose-500/10">✕</button>
        </li>`).join('');
      const full = setlist.length >= SETLIST_MAX;
      const hint = document.getElementById('setlistHint');
      // 平常不顯示說明，只在歌單滿了時提醒。
      hint.textContent = full ? `歌單已滿 ${SETLIST_MAX} 首，請先按 ✕ 移除一首再加入。` : '';
      hint.className = full ? 'text-[11px] text-amber-600 dark:text-amber-400 font-bold' : 'hidden';
      const btn = document.getElementById('fetchSongBtn');
      if (btn && document.getElementById('fetchBtnText')?.textContent.trim() === '抓取') btn.disabled = isPptTab() && full;
    }
    async function fetchAllSongs() {
      if (setlistFull()) { warnSetlistFull(); return; }
      await searchAndFetchLyrics();
    }

    // ------------------------------------------------------------------ 管理員頁尾：只新增，不覆蓋，交易式寫入歌曲、歷史與搜尋索引。
    function updateQuickAdminVisibility() {
      const granted=!!(window.isAdmin && window.auth?.currentUser);
      // 同一個入口：管理員看到可存入資料庫的完整表單，一般使用者／檢視者只有歌名（不存檔）。
      document.querySelectorAll('.add-admin-only').forEach(el=>el.classList.toggle('hidden',!granted));
      document.querySelectorAll('.add-user-only').forEach(el=>el.classList.toggle('hidden',granted));
      const inPpt=!document.getElementById('pptWorkspace')?.classList.contains('hidden');
      document.getElementById('addSongLinkRow')?.classList.toggle('hidden',inPpt);
      document.getElementById('adminSaveCard')?.classList.toggle('hidden',!(granted && addSongMode && !inPpt));
      document.getElementById('userSubmitCard')?.classList.toggle('hidden',!(!granted && addSongMode && !inPpt));
    }
    // 新增歌曲模式：左側搜尋區換成新增表單、右側白紙清空成一段空白 Verse；列印／排版設定維持不變。
    let addSongMode=false;
    function setAddSongMode(on){
      addSongMode=on;
      document.getElementById('searchModeBody').classList.toggle('hidden',on);
      document.getElementById('addSongBody').classList.toggle('hidden',!on);
      document.getElementById('searchCardTitle').textContent=on?'➕ 新增歌曲':'🔍 歌詞搜尋抓取系統';
      document.getElementById('sourceBadge')?.classList.toggle('hidden',on);
      document.getElementById('backToSearchRow')?.classList.toggle('hidden',!on);
      updateQuickAdminVisibility();
      updateLayoutSaveUi();
    }
    function enterAddSongMode(){
      if(!document.getElementById('pptWorkspace').classList.contains('hidden')) switchLyricsTab('print');
      if(isPaperEditorActive()) document.activeElement.blur();
      hideSuggestions();
      currentSong={ title:'', sections:[{ label:'Verse', lines:[''] }], _loaded:true };
      setlistActive=-1;
      resetLayoutDefaults();
      resetPaperHistory(); rememberInitialLayout(currentSong);
      for(const id of ['quickSongTitle','quickSongNote','quickSongAliases']) document.getElementById(id).value='';
      document.getElementById('quickSongCategory').value='慢歌';
      document.getElementById('allowSubmitSong').checked=true;
      document.getElementById('addSongHint').className='hidden text-xs text-rose-500';
      quickSongStatus(''); songFileStatus('');
      document.getElementById('userSubmitStatus').className='hidden text-xs';
      setAddSongMode(true);
      renderAll(); renderSetlist();
      const t=document.getElementById('quickSongTitle'); t.dataset.manual='1'; t.focus();
    }
    // ====== 管理員：拖曳 Word／文字檔帶入歌名與歌詞（.docx 用 JSZip，.doc 用 docToText，.txt 直接讀） ======
    function loadScriptOnce(src){
      return new Promise((ok,fail)=>{
        if(document.querySelector(`script[src="${src}"]`)) return ok();
        const el=document.createElement('script'); el.src=src; el.onload=()=>ok(); el.onerror=()=>fail(new Error('無法載入解析器：'+src));
        document.head.appendChild(el);
      });
    }
    function songFileStatus(msg,error=false){
      const el=document.getElementById('songFileStatus');
      el.textContent=msg||''; el.className=msg?('text-xs mt-1 '+(error?'text-rose-500':'text-slate-500 dark:text-slate-400')):'hidden';
    }
    async function loadSongFile(files){
      const list=[...(files||[])];
      if(!list.length) return;
      const file=list[0];
      closeUploadModal('songFileModal');
      const H=window.HymnCore;
      try{
        if(!/\.(docx|doc|txt)$/i.test(file.name)) throw new Error('只支援 .docx、.doc、.txt。');
        if(file.size>5*1024*1024) throw new Error('檔案超過 5 MB。');
        songFileStatus('⏳ 讀取中…');
        let r;
        if(/\.txt$/i.test(file.name)) r=H.fromParagraphs((await file.text()).replace(/\r\n?/g,'\n').split('\n'),file.name);
        else {
          if(/\.docx$/i.test(file.name) && !window.JSZip) await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
          if(/\.doc$/i.test(file.name) && typeof window.docToText!=='function') await loadScriptOnce('https://cdn.jsdelivr.net/gh/Alpaq92/JSDoc@main/src/docToText.js');
          r=await H.readWord(await file.arrayBuffer(),file.name,window.JSZip,window.docToText);
        }
        if(!r||!String(r.lyrics||'').trim()) throw new Error('檔案裡沒有讀到歌詞。');
        const titleInput=document.getElementById('quickSongTitle');
        const title=H.stripBrackets(r.title||'').trim();
        if(title){ titleInput.value=title; }
        if(isPaperEditorActive()){ document.activeElement.dataset.skipBlur='1'; document.activeElement.blur(); }
        pushHistory();
        const secs=H.parseLyrics(r.lyrics,title).sections.map(x=>({label:x.label,lines:[...x.lines]}));
        currentSong.title=title?`【${title}】`:currentSong.title;
        currentSong.sections=H.orderSections?H.orderSections(secs):secs;
        currentSong.byFormat=null; ensureFormatCopies(currentSong);
        syncSongBadge(); renderAll();
        const more=list.length>1?`（一次只能帶入一首，已使用第一個檔案；多首請到「歌詞管理」批次匯入）`:'';
        songFileStatus(`✅ 已帶入「${file.name}」，請在白紙上確認歌詞與段落。${more}${(r.warnings||[]).length?' ⚠️ '+r.warnings.join('；'):''}`, false);
      }catch(err){ songFileStatus('讀取失敗：'+(err.message||err),true); }
    }
    function initSongFileDrop(){
      const drop=document.getElementById('songFileDrop'), input=document.getElementById('songFileInput');
      if(!drop||!input) return;
      drop.addEventListener('click',()=>input.click());
      drop.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); input.click(); } });
      input.addEventListener('change',()=>{ loadSongFile(input.files); input.value=''; });
      for(const t of ['dragenter','dragover']) drop.addEventListener(t,e=>{ e.preventDefault(); drop.classList.add('ring-2','ring-[#007E8A]'); });
      for(const t of ['dragleave','drop']) drop.addEventListener(t,e=>{ e.preventDefault(); drop.classList.remove('ring-2','ring-[#007E8A]'); });
      drop.addEventListener('drop',e=>loadSongFile(e.dataTransfer?.files));
    }

    function exitAddSongMode(){
      if(isPaperEditorActive()){ document.activeElement.dataset.skipBlur='1'; document.activeElement.blur(); }
      const saved=!!currentSong._id;
      setAddSongMode(false);
      // 剛新增完的歌：留在白紙上；沒有存的：回到預設的《神本為大》。
      if(!saved) currentSong=JSON.parse(JSON.stringify(DEFAULT_SONG));
      currentSong.byFormat=null; ensureFormatCopies(currentSong);
      resetLayoutDefaults(); resetPaperHistory(); rememberInitialLayout(currentSong);
      setLayoutSaveStatus(''); updateLayoutSaveUi();
      if(saved) applySavedLayout(currentSong);
      renderAll(); renderSetlist();
    }
    // 一般使用者自行新增的歌：列印／下載 PDF 時（且勾選允許）送到 hymn_submissions 待審核；不影響列印本身。
    const submittedSongs=new Set();
    async function submitSongForReview(force=false){
      try{
        if(!addSongMode || window.isAdmin || (!force && !document.getElementById('allowSubmitSong')?.checked) || !window.db) return false;
        const H=window.HymnCore;
        const title=(H?.stripBrackets?H.stripBrackets(currentSong.title||''):String(currentSong.title||'')).trim();
        const lyrics=currentSong.sections.filter(sec=>sec.lines.some(l=>l.trim()))
          .map(sec=>[sec.label,...sec.lines.filter(l=>l.trim())].join('\n')).join('\n\n');
        if(!title || lyrics.length<25 || title.length>100 || lyrics.length>20000) return false;
        const key=title+'|'+lyrics.replace(/\s+/g,'');
        const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key.normalize('NFKC')));
        const id=[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,40);
        if(submittedSongs.has(id)) return true;
        submittedSongs.add(id);
        // 已有人送過同一首時規則會拒絕（視為已送出），不需提示錯誤。
        await window.db.collection('hymn_submissions').doc(id).set({
          title,lyrics,status:'pending',createdAt:firebase.firestore.FieldValue.serverTimestamp()
        }).catch(()=>{});
        const hint=document.getElementById('addSongHint');
        if(hint){hint.textContent='📨 已送給管理員審核，通過後會加入歌詞庫。';hint.className='text-xs text-teal-600 dark:text-teal-400';}
        return true;
      }catch(err){console.warn('送審失敗：',err); return false;}
    }
    // 「📨 提交歌詞」：送給管理員審核，完成後詢問是否列印。
    async function submitSongByUser(){
      const st=document.getElementById('userSubmitStatus'), btn=document.getElementById('userSubmitBtn');
      const say=(m,err)=>{ st.textContent=m; st.className='text-xs '+(err?'text-rose-500':'text-teal-600 dark:text-teal-400'); };
      if(isPaperEditorActive()) document.activeElement.blur();
      const H=window.HymnCore;
      const title=(H?.stripBrackets?H.stripBrackets(currentSong.title||''):String(currentSong.title||'')).trim();
      const chars=currentSong.sections.reduce((n,sec)=>n+sec.lines.join('').trim().length,0);
      if(!title){ say('請先在左側輸入歌名。',true); document.getElementById('quickSongTitle')?.focus(); return; }
      if(chars<10){ say('歌詞太短，請先在白紙上輸入完整歌詞。',true); return; }
      btn.disabled=true; say('⏳ 提交中…');
      const ok=await submitSongForReview(true);
      btn.disabled=false;
      if(!ok){ say('提交失敗：請確認歌名與歌詞完整（歌詞至少需要幾行）後再試一次。',true); return; }
      say('📨 新歌詞已經提交，管理員審核通過後會加入歌詞庫。');
      if(confirm('新歌詞已經提交，是否列印？')) triggerPrint();
    }
    // 「確認新增歌曲」：歌名已即時帶到白紙；捲到白紙並把游標放到第一段歌詞，直接開始輸入。
    function confirmAddSong(){
      const hint=document.getElementById('addSongHint');
      const name=document.getElementById('quickSongTitle').value.trim();
      if(!name){ hint.textContent='請先輸入歌名。'; hint.className='text-xs text-rose-500'; document.getElementById('quickSongTitle').focus(); return; }
      hint.className='hidden text-xs text-rose-500';
      const col=document.getElementById('lyricsPreviewColumn');
      col?.scrollIntoView({behavior:'smooth',block:'start'});
      setTimeout(()=>{
        placePaperCaret({ s:0, l:0, o:0 });
      },450);
    }
    window.addEventListener('clc-admin-changed',updateQuickAdminVisibility);
    function quickSongStatus(message,error=false){
      const el=document.getElementById('quickSongSaveStatus');
      if(!el)return;
      el.textContent=message;
      el.className='flex-1 text-xs '+(error?'text-rose-500':'text-slate-500 dark:text-slate-400');
    }
    function quickRandomId(){
      const bytes=new Uint8Array(12);crypto.getRandomValues(bytes);
      return [...bytes].map(n=>n.toString(16).padStart(2,'0')).join('');
    }
    async function saveCurrentSongAsNew(){
      if(!window.isAdmin || !window.auth?.currentUser || !window.db){
        quickSongStatus('請先使用有編輯權限的管理員帳號登入。',true);return;
      }
      const H=window.HymnCore;
      if(!H?.versionConflict || !H?.analyze){
        quickSongStatus('缺少歌詞格式檢查模組，請更新 js/hymn-core.js 後重新整理。',true);return;
      }
      if(isPaperEditorActive())document.activeElement.blur(); // 先將白紙上最後一次輸入同步到資料模型
      clearTimeout(blockReflowTimer);
      const name=document.getElementById('quickSongTitle').value.trim();
      const title=H.stripBrackets(name);
      const note=document.getElementById('quickSongNote').value.trim();
      const category=document.getElementById('quickSongCategory').value;
      const aliases=H.parseAliases(document.getElementById('quickSongAliases').value,title);
      const source=currentSong.sections.map(sec=>[sec.label,...sec.lines].join('\n')).join('\n\n');
      const a=H.analyze(title,source,{aliases});
      if(a.errors.length){quickSongStatus(a.errors.join(' '),true);return;}
      if(note.length>80){quickSongStatus('備註最多 80 字。',true);return;}
      const btn=document.getElementById('quickSongSaveBtn');
      if(btn.disabled)return;
      btn.disabled=true;btn.textContent='檢查及儲存中…';
      try{
        // 靜態 Word 歌詞庫與 Firestore 索引都要檢查；缺任何一種來源時禁止新增。
        const token=await window.auth.currentUser.getIdToken();
        const res=await fetch('api/hymn-admin-list',{
          headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
        if(!res.ok || !(res.headers.get('content-type')||'').includes('json'))
          throw new Error('無法核對原始歌詞庫，請稍後重試或改從歌詞管理後台新增。');
        const body=await res.json();
        if(!body.available || !Array.isArray(body.songs))
          throw new Error('原始歌詞庫尚不可用，為避免同名，已取消新增。');
        const statics=body.songs;
        const idxRef=window.db.collection('hymn_meta').doc('index');
        // 先提供即時重複提醒，交易內還會再次驗證，避免同時新增兩首相同版本。
        const before=await idxRef.get();
        const indexed=((before.data()||{}).songs||[]).map(e=>({id:e.i,title:e.t,note:e.m||''}));
        const activeIds=new Set(indexed.map(e=>e.id));
        const rows=[...indexed,...statics.filter(e=>!activeIds.has(e.id))];
        const conflict=H.versionConflict(title,note,rows);
        if(conflict.error)throw new Error(conflict.error);
        if(conflict.matches.length && !confirm(`「${title}」已有其他版本。確定新增備註「${note}」的新版本，而不覆蓋原歌嗎？`))return;
        if(!confirm(`確定將「${title}」${note?'（'+note+'）':''}新增到共用歌詞資料庫嗎？\n新增後會出現在 YA／中性版的搜尋結果中。`))return;
        const id=quickRandomId();
        const songRef=window.db.collection('hymn_songs').doc(id);
        const email=window.auth.currentUser.email;
        const ts=()=>firebase.firestore.FieldValue.serverTimestamp();
        await window.db.runTransaction(async tx=>{
          const idxSnap=await tx.get(idxRef);
          const songSnap=await tx.get(songRef);
          if(songSnap.exists)throw new Error('歌曲 ID 衝突，請再試一次。');
          const entries=((idxSnap.data()||{}).songs||[]);
          const usedIds=new Set(entries.map(e=>e.i));
          const all=[...entries.map(e=>({id:e.i,title:e.t,note:e.m||''})),...statics.filter(e=>!usedIds.has(e.id))];
          const dup=H.versionConflict(title,note,all,id);
          if(dup.error)throw new Error(dup.error);
          const doc={title,aliases,category,note,lyrics:a.normalized,active:true,origin:'custom',
            version:1,createdAt:ts(),createdBy:email,updatedAt:ts(),updatedBy:email};
          tx.set(songRef,doc);
          tx.set(songRef.collection('revisions').doc(),{
            title,aliases,category,note,lyrics:a.normalized,active:true,
            action:'create',version:1,editedAt:ts(),editedBy:email});
          const songs=[...entries,{i:id,t:title,a:aliases,c:category,m:note,
            lc:H.charCount(a.normalized),on:true,b:'',bt:'',v:Date.now()}];
          tx.set(idxRef,{songs,rev:Math.max(Date.now(),Number(idxSnap.data()?.rev||0)+1),
            count:songs.length,updatedAt:ts(),updatedBy:email});
        });
        quickSongStatus(`✅ 已新增「${title}」${note?'（'+note+'）':''}；搜尋索引同步完成。`);
        currentSong._id=id; currentSong._basis=lyricsBasis(a.normalized); updateLayoutSaveUi();
        // 同時把白紙目前的排版（段落、字級、行距）存為這首歌的預設排版，取代上方「存為預設排版」按鈕。
        try { if (await saveLayoutDefault(true)) quickSongStatus(`✅ 已新增「${title}」${note?'（'+note+'）':''}，並存為預設排版；搜尋索引同步完成。`); }
        catch(err){ console.warn('預設排版儲存失敗',err); }
        // 新增完成：回到歌詞搜尋頁，白紙保留剛新增的這首歌。
        exitAddSongMode();
        showStatus(`✅ 已新增「${title}」${note?'（'+note+'）':''}到歌詞庫，並存為預設排版。`, 'emerald');
      }catch(e){
        console.error('頁尾新增歌詞失敗',e);
        quickSongStatus('新增失敗：'+(e?.code==='permission-denied'?'目前 Firebase 權限不足，請確認 admin 權限及 hymn_songs／revisions／hymn_meta 規則。':e.message||e),true);
      }finally{btn.disabled=false;btn.textContent='💾 確認新增至歌詞資料庫';}
    }

    window.addEventListener('resize', () => { if (!isPaperEditorActive()) autoFitPreview(); if (!document.getElementById('pptWorkspace').classList.contains('hidden')) paintPptPage(); });
    document.addEventListener('DOMContentLoaded', () => {
      rememberInitialLayout(currentSong);
      document.getElementById('quickSongTitle')?.addEventListener('input',e=>{
        e.target.dataset.manual='1';
        if(!addSongMode) return;
        // 新增模式：歌名即時顯示在白紙標題
        const v=(window.HymnCore?.stripBrackets?window.HymnCore.stripBrackets(e.target.value):e.target.value).trim();
        currentSong.title=v?`【${v}】`:'';
        syncSongBadge(); renderPreview();
      });
      renderAll();
      updateQuickAdminVisibility();
      initSongFileDrop();
      syncLabelToggle();
      initPptBackgroundUpload();
      initPptThumbDrag();
      renderPptPreview();
      setTimeout(autoFitPreview, 100);
      // 網頁字型載入後字寬會變，重新排版一次（編輯中則等離開再排）
      document.fonts?.ready?.then(() => { if (!isPaperEditorActive()) renderPreview(); });
    });
    // 齒輪位置（準則）：電腦（≥1024）放內容區最右上角＝搬到 main 底下（CSS 定位）；手機放回搜尋卡片標題列右上角
    (function placeHymnGear() {
      const wrap = document.getElementById('hymnGearWrap'), main = document.querySelector('main.hymn-main');
      if (!wrap || !main) return;
      const home = wrap.parentElement, mq = window.matchMedia('(min-width: 1024px)');
      const apply = () => { const to = mq.matches ? main : home; if (wrap.parentElement !== to) to.appendChild(wrap); };
      apply();
      if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply);
    })();
