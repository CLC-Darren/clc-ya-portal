/* 歌詞頁：歌詞搜尋、搜尋來源設定、PPT 下載。一般 script（非 module），載入順序不能換。 */
    // 歌詞搜尋
    // 輸入時即時顯示教會歌詞庫的相近歌名（完全相同 / 開頭 / 包含 / 同音 / 台灣口音 / 部分字相同）。
    // 按「抓取」：歌名完全相同直接載入；否則依序查台灣聖經網 → 讚美之泉；
    // 都找不到時，列出歌詞庫中相近的歌名供點選。
    // =========================================================================
    const SOURCE_NAMES = ['教會 Word 歌詞庫', '台灣聖經網', '讚美之泉'];
    let suggestTimer = null, suggestSeq = 0, suggestItems = [], suggestActive = -1;

    async function apiJson(url, timeoutMs) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
        if (res.status === 404 || !(res.headers.get('content-type') || '').includes('application/json')) {
          throw new Error('找不到歌詞搜尋後端，請一併上傳 _worker.js 至 GitHub 專案根目錄。');
        }
        if (!res.ok) throw new Error(`來源查詢暫時失敗 (HTTP ${res.status})`);
        return await res.json();
      } finally {
        clearTimeout(timer);
      }
    }

    async function fetchSuggestions(q) {
      const sort = document.getElementById('hymnSortSelect')?.value || 'relevance';
      const data = await apiJson(`api/hymn-suggest?q=${encodeURIComponent(q)}&sort=${encodeURIComponent(sort)}`, 8000);
      if (data.error) throw new Error(data.error);
      return Array.isArray(data.items) ? data.items : [];
    }

    function publicFacingText(msg) {
      if (!document.documentElement.classList.contains('neutral-lyrics')) return msg;
      return String(msg).replace(/教會(?: Word)?歌詞庫(?:（[^）]*）)?/g, '歌詞資料庫');
    }

    function showProgress(msg) {
      const el = document.getElementById('fetchStatus');
      el.classList.remove('hidden');
      el.className = 'text-xs rounded-xl p-2.5 border border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400';
      el.textContent = publicFacingText(msg);
    }

    function hideSuggestions() {
      const box = document.getElementById('hymnSuggest');
      if (!box) return;
      box.classList.add('hidden');
      box.innerHTML = '';
      suggestItems = [];
      suggestActive = -1;
    }

    // 歌名字數：中文一字算 1，英文一個單字算 1（與歌詞管理的字數相同）。
    function titleLength(t) {
      const v = String(t || '').normalize('NFKC').replace(/^[【《〈<\[]|[】》〉>\]]$/g, '');
      const cjk = [...v].filter(c => /[\u3400-\u9fff\uf900-\ufaff]/.test(c)).length;
      const words = (v.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+(?:[,.'’][A-Za-z0-9]+)*/g) || []).length;
      return cjk + words;
    }
    const isDesktopSearch = () => window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)').matches;

    function renderSuggestions(items) {
      const box = document.getElementById('hymnSuggest');
      suggestItems = items;
      suggestActive = -1;
      if (!items.length) { hideSuggestions(); return; }
      box.innerHTML = items.map((it, i) => `
        <button type="button" data-idx="${i}" class="suggest-item w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-teal-500/10 border-b border-slate-100 dark:border-white/5 last:border-0">
          <span class="min-w-0">
            <span class="block text-sm font-bold text-slate-900 dark:text-white truncate">${escapeSongText(it.title)}</span>
            ${it.note ? `<span class="block text-[11px] font-bold text-amber-600 dark:text-amber-300 truncate">版本：${escapeSongText(it.note)}</span>` : ''}
            ${it.matchedName && it.matchedName !== it.title ? `<span class="block text-[10px] text-slate-400 truncate">相符別名：${escapeSongText(it.matchedName)}</span>` : ''}
          </span>
          <span class="shrink-0 text-[10px] text-slate-500">${titleLength(it.title) ? titleLength(it.title) + '字' : ''}</span>
          ${it.category ? `<span class="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300">${escapeSongText(it.category)}</span>` : ''}
        </button>`).join('');
      box.classList.remove('hidden');
      if (isDesktopSearch() && items.length) setSuggestActive(0);
    }

    function setSuggestActive(index) {
      suggestActive = index;
      document.querySelectorAll('#hymnSuggest .suggest-item').forEach((el, k) => {
        el.classList.toggle('bg-teal-500/15', k === index);
        if (k === index) el.scrollIntoView({ block: 'nearest' });
      });
    }

    const pendingUsage = new Set();
    let usageSession;
    async function recordHymnUsage(song, action) {
      if (!song?.title || !window.db) return;
      try {
        const songId = await song.id;
        if (!songId) return;
        if (!usageSession) {
          usageSession = sessionStorage.getItem('hymn-usage-session') || crypto.randomUUID();
          sessionStorage.setItem('hymn-usage-session', usageSession);
        }
        const kind = action === 'search' ? 'search' : 'download';
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([usageSession, songId, kind])));
        const key = 'hymn-usage-' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
        if (pendingUsage.has(key) || sessionStorage.getItem(key)) return;
        pendingUsage.add(key);
        try {
          await window.db.collection('hymn_usage').doc(key.slice(11)).set({
            songId, title: song.title, kind, action,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
          sessionStorage.setItem(key, '1');
        } finally {
          pendingUsage.delete(key);
        }
      } catch (err) {
        if (err?.code !== 'permission-denied') console.warn('使用紀錄寫入失敗：', err);
      }
    }

    async function finishFetchedHymn(raw) {
      const song = currentSong;
      const title = song.title.replace(/^【|】$/g, '').trim().slice(0, 120);
      const id = song._id || Promise.resolve().then(async () => {
        const identity = JSON.stringify([title.normalize('NFKC').toLowerCase(), raw.normalize('NFKC').replace(/\s+/g, '')]);
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
        return 'external-' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
      }).catch(() => '');
      const usage = { id, title };
      song._usage = usage;
      recordHymnUsage(usage, 'search');
      const preset = await applySavedLayout(song);
      if (preset === 'missing') offerHymnLayout(song, usage, raw).catch(err => console.warn('AI 排版檢查失敗：', err));
    }

    const layoutOffered = new Set();
    async function offerHymnLayout(song, usage, raw) {
      if (isPptTab() || song !== currentSong || song._usage !== usage) return;
      if (song.sections.length !== 1 || song.sections[0].label !== 'Verse') return;
      const lines = song.sections[0].lines.slice();
      if (lines.length < 8 || lines.length > 40 || lines.join('').length > 1600) return;
      const source = raw.replace(/\r\n?/g, '\n').split('\n').map(line => line.trim());
      const start = source.findIndex(line => line === lines[0]);
      if (start < 0 || JSON.stringify(source.slice(start).filter(Boolean)) !== JSON.stringify(lines)) return;
      const cuts = [];
      let count = 0;
      for (const line of source.slice(start)) {
        if (line) count++;
        else if (count >= 2 && count <= lines.length - 2 && cuts.at(-1) !== count) cuts.push(count);
      }
      if (!cuts.length || cuts.length > 12) return;
      const id = await usage.id;
      if (!id || song !== currentSong || song._usage !== usage || isPptTab()) return;
      const offerKey = id + '|' + song._basis + '|' + cuts.join(',');
      const dialog = document.getElementById('hymnAiLayoutDialog');
      if (dialog.open || layoutOffered.has(offerKey)) return;
      const before = JSON.stringify(snapshotPaper());
      const stillCurrent = () => song === currentSong && song._usage === usage && !isPptTab() && before === JSON.stringify(snapshotPaper());
      const available = await apiJson('api/hymn-layout-check', 4000).catch(() => null);
      if (!available?.enabled || !stillCurrent() || dialog.open || layoutOffered.has(offerKey)) return;
      layoutOffered.add(offerKey);
      dialog.returnValue = '';
      dialog.showModal();
      await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
      if (dialog.returnValue !== 'apply' || !stillCurrent()) return;
      try {
        const res = await fetch('api/hymn-layout-check', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lines, cuts }), signal: AbortSignal.timeout(12000)
        });
        if (!res.ok) throw new Error('AI 排版暫時無法使用');
        const { breaks } = await res.json();
        syncActiveBlock();
        if (!stillCurrent()) return;
        if (!Array.isArray(breaks) || breaks.some((n, i) => !cuts.includes(n) || n - (breaks[i - 1] || 0) < 2)) return;
        if (!breaks.length) { showStatus('AI 沒有建議調整這首歌的排版。', 'amber'); return; }
        const sections = [...breaks, lines.length].map((end, i) => ({
          label: i === 0 ? song.sections[0].label : '',
          lines: lines.slice(i === 0 ? 0 : breaks[i - 1], end)
        }));
        pushHistory();
        leaveEditor();
        typingOpen = false;
        for (const format of LAYOUT_FORMATS) song.byFormat[format] = cloneSections(sections);
        song.sections = song.byFormat[currentFormat];
        renderPreview();
        showStatus('已套用 AI 分段。可以按「復原」回到原本的排版。', 'amber');
      } catch (err) {
        if (stillCurrent()) showStatus('AI 排版暫時無法使用，請稍後再試。', 'amber');
      }
    }

    async function loadLibrarySong(item, track = true) {
      if (setlistFull()) { warnSetlistFull(); return; }
      const input = document.getElementById('hymnSearchInput');
      showProgress(`⏳ 正在載入：${item.title}${item.note ? '（' + item.note + '）' : ''}...`);
      try {
        const data = await apiJson(`api/hymn-search?source=1&id=${encodeURIComponent(item.id)}`, 15000);
        if (!data.found || typeof data.lyrics !== 'string' || !data.lyrics.trim()) {
          throw new Error('歌詞庫找不到這首歌的歌詞');
        }
        parseRawLyricsIntoSong(item.title, data.lyrics);
        currentSong._id = data.id || item.id;
        renderAll();
        showStatus(`✅ 已載入【${item.title}】${item.note ? '（' + item.note + '）' : ''}，來源：${data.source}。請確認歌詞與段落。`, 'emerald');
        const layoutDone = track ? finishFetchedHymn(data.lyrics) : applySavedLayout(currentSong);
        loadPptLayout(currentSong);
        input.value = ''; syncHymnSearchClear();
        return layoutDone;
      } catch (err) {
        showStatus(`⚠️ ${err.message || '載入失敗'}。原有歌詞不受影響。`, 'rose');
      }
    }

    async function pickSuggestion(index) {
      const item = suggestItems[index];
      if (!item) return;
      hideSuggestions();
      await loadLibrarySong(item);
    }

    // ====== 搜尋框：✕ 清除、🎤 語音輸入（Web Speech API，瀏覽器內建，不需額外資源） ======
    function syncHymnSearchClear() {
      const has = !!document.getElementById('hymnSearchInput').value;
      document.getElementById('hymnSearchClear').classList.toggle('hidden', !has);
      document.getElementById('hymnSearchDivider').classList.toggle('hidden', !has);
    }
    function clearHymnSearch() {
      const input = document.getElementById('hymnSearchInput');
      input.value = ''; hideSuggestions(); syncHymnSearchClear(); input.focus();
    }
    let hymnVoice = null, hymnVoiceOn = false;
    function initHymnVoice() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return; // 不支援的瀏覽器（例如 Firefox）不顯示麥克風
      document.getElementById('hymnVoiceBtn').classList.remove('hidden');
      hymnVoice = new SR();
      hymnVoice.lang = 'zh-TW'; hymnVoice.interimResults = true; hymnVoice.maxAlternatives = 1;
      const input = document.getElementById('hymnSearchInput');
      hymnVoice.onresult = e => {
        const text = Array.from(e.results).map(r => r[0].transcript).join('').replace(/[。，,.！!？?\s]+$/u, '');
        input.value = text;
        input.dispatchEvent(new Event('input')); // 顯示歌名建議，再由使用者點選或按 Enter 搜尋
      };
      hymnVoice.onend = () => setHymnVoiceState(false);
      hymnVoice.onerror = e => {
        setHymnVoiceState(false);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') showStatus('⚠️ 無法使用麥克風：請在瀏覽器允許此網站使用麥克風。', 'amber');
        else if (e.error === 'no-speech') showStatus('沒有聽到聲音，請再按一次 🎤 說出歌名。', 'amber');
      };
    }
    function setHymnVoiceState(on) {
      hymnVoiceOn = on;
      const btn = document.getElementById('hymnVoiceBtn');
      btn.classList.toggle('text-rose-500', on); btn.classList.toggle('animate-pulse', on);
      btn.setAttribute('aria-label', on ? '停止語音輸入' : '語音輸入'); btn.title = on ? '聆聽中…再按一次停止' : '語音輸入';
    }
    function toggleHymnVoice() {
      if (!hymnVoice) return;
      if (hymnVoiceOn) { hymnVoice.stop(); return; }
      try { hymnVoice.start(); setHymnVoiceState(true); } catch (_) {}
    }

    async function searchAndFetchLyrics() {
      const input = document.getElementById('hymnSearchInput');
      const songTitle = input.value.trim();
      const btn = document.getElementById('fetchSongBtn');
      const btnText = document.getElementById('fetchBtnText');
      if (!songTitle) { showStatus('請先輸入詩歌名稱！', 'rose'); return; }
      if (setlistFull()) { warnSetlistFull(); return; }
      if (btn.disabled) return;
      btn.disabled = true;
      btnText.innerText = '查詢中...';
      hideSuggestions();
      try {
        let items = [];
        showProgress(`⏳ [1/${(sourceCache.list || []).filter(x => x.auto).length + 1}] 正在檢索：${SOURCE_NAMES[0]}...`);
        try {
          items = await fetchSuggestions(songTitle);
        } catch (err) {
          // 未部署 _worker.js 應立即提示，不要假裝「全部來源都無歌詞」。
          if (/找不到歌詞搜尋後端/.test(err.message || '')) throw err;
          console.warn('教會歌詞庫查詢失敗：', err);
        }
        // 同名不同備註：不可逕自抓其中一首；先列出每個版本讓使用者選擇。
        const exactVersions = items.filter(it => it.exact === true &&
          [it.title, it.matchedName].some(n => String(n || '').normalize('NFKC').toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '') === String(songTitle).normalize('NFKC').toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '')));
        if (exactVersions.length > 1) {
          showStatus(`找到 ${exactVersions.length} 個同名版本，請依備註選擇要使用的歌詞：`, 'amber');
          renderSuggestions(exactVersions);
          return;
        }
        if (exactVersions.length === 1) {
          await loadLibrarySong(exactVersions[0]);
          return;
        }
        // 無論模糊建議索引是否可用，第一順位都必須直接查詢歌詞庫。
        // 英文歌名與別名也走相同邏輯，不再依賴 suggestions[0].exact。
        try {
          const own = await apiJson(`api/hymn-search?source=1&title=${encodeURIComponent(songTitle)}`, 15000);
          if (own.found && typeof own.lyrics === 'string' && own.lyrics.trim()) {
            parseRawLyricsIntoSong(own.title || songTitle, own.lyrics);
            currentSong._id = own.id || null;
            renderAll();
            showStatus(`✅ 成功抓取！來源：${own.source}。請確認歌詞與段落。`, 'emerald');
            finishFetchedHymn(own.lyrics);
            loadPptLayout(currentSong);
            input.value = ''; syncHymnSearchClear();
            return;
          }
        } catch (err) {
          if (/找不到歌詞搜尋後端/.test(err.message || '')) throw err;
          console.warn('教會歌詞庫直接查詢失敗：', err);
        }

        // V2：第 2 順位以後依管理員設定（Firestore hymn_sources）。第 1 順位固定為教會歌詞庫。
        const configured = await loadSearchSources();
        const autoList = configured.filter(src => src.auto);
        for (let i = 0; i < autoList.length; i++) {
          const src = autoList[i];
          showProgress(`⏳ [${i + 2}/${autoList.length + 1}] 正在檢索：${src.name}...`);
          try {
            const data = await apiJson(`api/hymn-search?source=${src.workerSource}&title=${encodeURIComponent(songTitle)}`, 35000);
            if (data.found && typeof data.lyrics === 'string' && data.lyrics.trim().length > 20) {
              parseRawLyricsIntoSong(songTitle, data.lyrics);
              renderAll();
              showStatus(`✅ 成功抓取！來源：${data.source}。請確認歌詞版本與使用授權。`, 'emerald');
            finishFetchedHymn(data.lyrics);
              input.value = ''; syncHymnSearchClear();
              return;
            }
          } catch (err) {
            if (/找不到歌詞搜尋後端/.test(err.message || '')) throw err;
            console.warn(`來源 ${src.name} 查詢失敗：`, err);
          }
        }

        renderLinkSources(configured, songTitle);
        if (items.length) {
          showStatus('⚠️ 沒有歌名完全相同的歌詞。下方是教會歌詞庫中相近的歌名，請點選：', 'amber');
          renderSuggestions(items);
        } else {
          showStatus(`⚠️ 教會歌詞庫找不到【${songTitle}】。原有編輯內容已保留，可核對歌名，或按「找不到要的歌曲？自行新增＋」。`, 'amber');
        }
      } catch (err) {
        console.error('歌詞搜尋功能：', err);
        showStatus(`⚠️ ${err.message || '搜尋失敗'}。原有歌詞不受影響。`, 'rose');
      } finally {
        btn.disabled = false;
        btnText.innerText = '抓取';
        refreshSourcePanel();
        renderSetlist();
      }
    }

    document.addEventListener('DOMContentLoaded', () => {
      const input = document.getElementById('hymnSearchInput');
      const box = document.getElementById('hymnSuggest');

      document.getElementById('hymnSortSelect')?.addEventListener('change', () => {
        if (input.value.trim()) input.dispatchEvent(new Event('input'));
      });
      input.addEventListener('input', syncHymnSearchClear);
      initHymnVoice();
      input.addEventListener('input', () => {
        clearTimeout(suggestTimer);
        const q = input.value.trim();
        if (!q) { hideSuggestions(); return; }
        const seq = ++suggestSeq;
        suggestTimer = setTimeout(async () => {
          try {
            const items = await fetchSuggestions(q);
            if (seq === suggestSeq) renderSuggestions(items);
          } catch (err) {
            if (seq === suggestSeq) {
              hideSuggestions();
              if (/後端|索引|404|HTTP/i.test(err.message || '')) {
                showStatus('⚠️ 歌名建議暫不可用：' + err.message, 'amber');
              }
            }
          }
        } , 200);
      });

      input.addEventListener('keydown', async e => {
        if (e.isComposing || e.keyCode === 229) return;
        const n = suggestItems.length;
        if (e.key === 'ArrowDown' && n) { e.preventDefault(); setSuggestActive((suggestActive + 1) % n); }
        else if (e.key === 'ArrowUp' && n) { e.preventDefault(); setSuggestActive((suggestActive - 1 + n) % n); }
        else if (e.key === 'Enter') {
          e.preventDefault();
          if (suggestActive >= 0) {
            pickSuggestion(suggestActive);
          } else if (isDesktopSearch()) {
            if (n > 0) {
              pickSuggestion(0);
            } else {
              const q = input.value.trim();
              if (!q) { fetchAllSongs(); return; }
              clearTimeout(suggestTimer);
              const seq = ++suggestSeq;
              try {
                const items = await fetchSuggestions(q);
                if (seq === suggestSeq && items.length) {
                  suggestItems = items;
                  await pickSuggestion(0);
                  return;
                }
              } catch (_) {}
              fetchAllSongs();
            }
          } else {
            fetchAllSongs();
          }
        }
        else if (e.key === 'Escape') hideSuggestions();
      });

      box.addEventListener('click', e => {
        const el = e.target.closest('.suggest-item');
        if (el) pickSuggestion(Number(el.dataset.idx));
      });

      document.addEventListener('click', e => {
        if (!box.contains(e.target) && e.target !== input) hideSuggestions();
      });
    });


    // =========================================================================
    // V2：搜尋來源設定（第 1 順位固定；第 2 順位以後讀取 Firestore hymn_sources）
    // 只有 id 與 parser 同為 taiwanbible / sop 的內建來源才會自動抓取（對應 Worker 寫死的解析器）；
    // 其他任何管理員新增的網址一律視為「連結搜尋」，只開啟外部網站，絕不當作自動來源。
    // =========================================================================
    const BUILTIN_PARSERS = { taiwanbible: 2, sop: 3 };
    const DEFAULT_SOURCES = [
      { id: 'taiwanbible', name: '台灣聖經網', url: 'https://taiwanbible.com/web/lyrics/', parser: 'taiwanbible', enabled: true, order: 2 },
      { id: 'sop', name: '讚美之泉', url: 'https://sop.org/songs/', parser: 'sop', enabled: true, order: 3 }
    ];
    const sourceCache = { list: null, fromDb: false };

    function safeHttps(u) {
      try { const x = new URL(String(u)); return x.protocol === 'https:' && !x.username && !x.password ? x.href : ''; } catch (_) { return ''; }
    }

    async function loadSearchSources() {
      // 2026-11-12：停用上網搜尋外部歌詞網站，只查教會歌詞庫（好的來源改為一次匯入歌詞庫）。
      sourceCache.list = []; sourceCache.fromDb = false;
      return [];
      let rows = null;
      try {
        const snap = await Promise.race([
          window.db.collection('hymn_sources').get(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))
        ]);
        if (!snap.empty) rows = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      } catch (err) { console.warn('讀取搜尋來源設定失敗，使用預設順序：', err); }
      const fromDb = !!rows;
      const list = (rows || DEFAULT_SOURCES)
        .filter(r => r && r.enabled !== false && typeof r.name === 'string' && r.name.trim())
        .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999))
        .map(r => {
          const auto = BUILTIN_PARSERS[r.id] !== undefined && r.parser === r.id;
          return { id: r.id, name: r.name.trim(), url: safeHttps(r.url), auto, workerSource: auto ? BUILTIN_PARSERS[r.id] : 0 };
        });
      sourceCache.list = list; sourceCache.fromDb = fromDb;
      return list;
    }

    function linkFor(src, title) {
      if (!src.url) return '';
      return src.url.includes('{q}') ? safeHttps(src.url.split('{q}').join(encodeURIComponent(title))) : src.url;
    }

    async function refreshSourcePanel() {
      const list = await loadSearchSources();
      const box = document.getElementById('sourceOrderList');
      const badge = document.getElementById('sourceBadge');
      if (!box) return;
      const medals = ['🥇', '🥈', '🥉'];
      const colors = ['text-teal-600 dark:text-teal-400', 'text-rose-500', 'text-sky-500'];
      const rows = [`<div class="flex items-center justify-between gap-2"><b class="text-teal-600 dark:text-teal-400">🥇 第一優先：</b><span>教會歌詞庫（含後台最新版，可打錯字、同音字）</span></div>`];
      list.forEach((src, i) => {
        const n = i + 1;
        const tag = src.auto ? '' : '<span class="ml-1 text-[10px] px-1 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">連結</span>';
        const name = src.url
          ? `<a href="${escapeSongText(linkFor(src, '') || src.url)}" target="_blank" rel="noopener noreferrer" class="hover:underline">${escapeSongText(src.name)}</a>`
          : escapeSongText(src.name);
        rows.push(`<div class="flex items-center justify-between gap-2"><b class="${colors[Math.min(n, 2)]}">${medals[Math.min(n, 2)] || '▫️'} 第${['二', '三', '四', '五', '六', '七', '八', '九', '十'][i] || n + 1}優先：</b><span class="${colors[Math.min(n, 2)]}">${name}${tag}</span></div>`);
      });
      box.innerHTML = rows.join('');
      if (badge) badge.textContent = `${list.length + 1} 階優先順序`;
    }

    function renderLinkSources(list, title) {
      const box = document.getElementById('linkSources');
      if (!box) return;
      const links = (list || []).filter(x => !x.auto && x.url);
      if (!links.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
      box.innerHTML = '<div class="font-bold text-slate-600 dark:text-slate-300">以下來源無法自動取得歌詞，請自行開啟搜尋：</div>' +
        links.map(src => `<a href="${escapeSongText(linkFor(src, title))}" target="_blank" rel="noopener noreferrer" class="block text-[#007E8A] dark:text-teal-300 font-bold hover:underline">🔗 ${escapeSongText(src.name)}：搜尋「${escapeSongText(title)}」</a>`).join('');
      box.classList.remove('hidden');
    }

    // =========================================================================
    // PPT 製作：共用目前歌詞資料、獨立 16:9 排版與背景設定。
    // =========================================================================
    async function downloadPptx() {
      if (isPaperEditorActive()) document.activeElement.blur();
      const btn = document.getElementById('btnDownloadPptx');
      if (!window.HymnPptx) { setPptStatus('PPTX 模組尚未載入，請重新整理。'); return; }
      if (pptState.mode === 'image' && !pptState.backgroundData) { setPptStatus(pptState.bgSource === 'preset' ? '請先點選一張背景，或改選黑底／白底。' : '請先上傳背景圖片，或改選黑底／白底。'); return; }
      const original = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = '⏳ 正在產生 PPTX…';
      try {
        const res = await window.HymnPptx.download(pptSongList(), { ...pptOptions(), order: pptState.order });
        setPptStatus(`✅ 已下載 ${res.fileName}（共 ${res.slides} 張）。`);
      } catch (err) {
        console.error('PPTX 匯出錯誤：', err);
        setPptStatus('⚠️ PPTX 產生失敗：' + (err.message || err));
      } finally { btn.disabled = false; btn.innerHTML = original; }
    }

    document.addEventListener('DOMContentLoaded', () => { refreshSourcePanel(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSourcePanel(); });

    // V2：段落標籤判斷（原有規則的超集合：多接受 Verse 2 / Chorus 1 / Pre-Chorus 這類帶編號的標籤）。
    function isSectionLabel(line) {
      const lower = line.toLowerCase();
      return lower === 'verse' || lower === 'chorus' || lower === 'bridge' || lower.includes('副歌') || lower.includes('主歌') ||
        /^(verse|chorus|bridge|pre-?chorus)\s*\d*$/i.test(line);
    }

    function parseRawLyricsIntoSong(title, text) {
      let cleanTitle = title.trim();
      if (!cleanTitle.startsWith('【')) cleanTitle = `【${cleanTitle}】`;
      prepareSongSlot();
      currentSong._loaded = true;
      currentSong.title = cleanTitle;

      const lines = text.replace(/\r\n?/g, '\n').split('\n').map(l => l.trim());
      // 歌詞檔第一行常是【歌名】，標題已另外顯示，不要當成歌詞印出。
      while (lines.length && (!lines[0] || /^[【《〈<\[].*[】》〉>\]]$/.test(lines[0]))) lines.shift();
      const sections = [];
      let curSection = { label: "Verse", lines: [] };

      lines.forEach(line => {
        if (!line) return;
        if (isSectionLabel(line)) {
          if (curSection.lines.length > 0) sections.push(curSection);
          curSection = { label: line, lines: [] };
        } else {
          curSection.lines.push(line);
        }
      });
      if (curSection.lines.length > 0) sections.push(curSection);

      if (sections.length === 0) {
        sections.push({ label: "Verse", lines: lines.filter(Boolean) });
      }

      // 有兩段以上 Verse：紙本與 PPT 都排成 Verse 1 → Verse 2 → Chorus → Bridge（規則在 hymn-core.js）。
      currentSong.sections = window.HymnCore?.orderSections ? window.HymnCore.orderSections(sections) : sections;
      currentSong.byFormat = null;
      currentSong._id = null;
      currentSong._basis = lyricsBasis(text);
      currentSong._usage = null;
      ensureFormatCopies(currentSong);
      resetLayoutDefaults();
      resetPaperHistory();
      rememberInitialLayout(currentSong);
      setLayoutSaveStatus('');
      syncSongBadge();
      renderSetlist();
    }

    function showStatus(msg, type) {
      const el = document.getElementById('fetchStatus');
      // 成功訊息只給管理員看；一般使用者只看到警告／錯誤。
      if (type === 'emerald' && !(window.isAdmin && window.auth?.currentUser)) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden');
      el.className = `text-xs rounded-xl p-2.5 border ${
        type === 'emerald' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25' :
        type === 'amber' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25' :
        'bg-rose-500/10 text-rose-500 border-rose-500/25'
      }`;
      el.innerText = publicFacingText(msg);
    }


    // =========================================================================
