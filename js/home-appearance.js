/* Homepage appearance is optional: all failures leave the existing homepage usable. */
(function () {
  'use strict';

  const MAX_SIZE = 10 * 1024 * 1024;
  const MAX_DURATION = 30;
  // Legacy videos remain playable while uploads move to the isolated assets project.
  const VIDEO_PATH = '/home-background.mp4';
  const VIDEO_VERSION = '[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
  const VIDEO_STORAGE_PATH = new RegExp('^videos/(' + VIDEO_VERSION + ')\\.mp4$');
  const DEPLOYMENT_POLL_INTERVAL = 2500;
  const DEPLOYMENT_TIMEOUT = 180000;
  const DEFAULT = Object.freeze({ enabled: false, videoUrl: '', storagePath: '', overlayOpacity: 0.7 });

  function start() {
    if (!document.querySelector('main') || document.getElementById('homeAppearanceBackground')) return;
    if (!window.db || !window.auth || !window.firebase) return;
    const settingsRef = window.db.collection('system_config').doc('home_appearance');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let saved = { ...DEFAULT };
    let draft = { ...DEFAULT };
    let loaded = false;
    let editing = false;
    let dirty = false;
    let busy = false;
    let committing = false;
    let validating = false;
    let pendingFile = null;
    let previewUrl = '';
    let selectionVersion = 0;
    let operationVersion = 0;
    let playbackVersion = 0;
    let currentSource = '';
    let activeVideo = null;
    let originalFocus = null;
    let assetsOrigin = '';
    let uploadConfigured = false;
    let pendingRevision = null;
    let requestController = null;
    let settingsLoadError = '';

    const background = document.createElement('div');
    background.id = 'homeAppearanceBackground';
    background.setAttribute('aria-hidden', 'true');
    background.dataset.playing = 'false';
    const shade = document.createElement('div');
    shade.className = 'home-appearance-shade';
    background.appendChild(shade);
    document.body.classList.add('home-appearance-host');
    document.body.appendChild(background);

    const editButton = document.createElement('button');
    editButton.id = 'homeAppearanceEditButton';
    editButton.type = 'button';
    editButton.hidden = true;
    editButton.title = '首頁風格調整';
    editButton.setAttribute('aria-label', '首頁風格調整');
    editButton.setAttribute('aria-expanded', 'false');
    editButton.setAttribute('aria-controls', 'homeAppearancePanel');
    editButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z"/></svg>';
    document.body.appendChild(editButton);

    const panel = document.createElement('section');
    panel.id = 'homeAppearancePanel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-labelledby', 'homeAppearanceTitle');
    panel.innerHTML = `
      <div class="home-appearance-panel-heading">
        <h2 id="homeAppearanceTitle">首頁風格調整</h2>
        <button type="button" data-home-action="close" aria-label="取消編輯並關閉">×</button>
      </div>
      <p class="home-appearance-hint">直接預覽首頁，儲存後才會套用給所有人。</p>
      <label class="home-appearance-field home-appearance-check"><input type="checkbox" data-home-enabled> 啟用背景影片</label>
      <label class="home-appearance-field">背景影片
        <input type="file" accept="video/mp4,.mp4" data-home-file>
        <span class="home-appearance-hint" data-home-filename>尚未設定影片</span>
      </label>
      <p class="home-appearance-hint">MP4，最多 10 MB、30 秒。影片會靜音循環播放；建議使用 720p 的短片。</p>
      <label class="home-appearance-field" for="homeAppearanceOpacity">黑色遮罩深淺 <output id="homeAppearanceOpacityValue" for="homeAppearanceOpacity">70%</output>
        <input id="homeAppearanceOpacity" type="range" min="0" max="100" step="1" value="70" data-home-opacity>
      </label>
      <progress data-home-progress max="100" value="0" hidden aria-label="影片上傳進度"></progress>
      <div class="home-appearance-actions">
        <button type="button" data-home-action="reset">恢復預設</button>
        <button type="button" data-home-action="cancel">取消</button>
        <button type="button" data-home-action="save">儲存套用</button>
      </div>
      <p role="status" aria-live="polite" data-home-status></p>`;
    document.body.appendChild(panel);
    const enabledInput = panel.querySelector('[data-home-enabled]');
    const fileInput = panel.querySelector('[data-home-file]');
    const opacityInput = panel.querySelector('[data-home-opacity]');
    const opacityValue = panel.querySelector('output');
    const filename = panel.querySelector('[data-home-filename]');
    const status = panel.querySelector('[data-home-status]');
    const saveButton = panel.querySelector('[data-home-action="save"]');

    function authorized() {
      return window.isAdmin === true && !!window.auth.currentUser?.uid && window.auth.currentUser.emailVerified === true;
    }

    function statusText(message, error = false) {
      status.textContent = message;
      status.dataset.error = String(error);
    }

    function videoLocationIsValid(url, path) {
      if (path === '' && (url === VIDEO_PATH || /^\/home-background\.mp4\?v=\d{13}$/.test(url))) return true;
      // Only the exact configured project and an immutable video revision are trusted.
      return !!assetsOrigin && VIDEO_STORAGE_PATH.test(path) && url === assetsOrigin + '/' + path;
    }

    function normalize(value) {
      if (!value || typeof value !== 'object') return { ...DEFAULT };
      const opacity = typeof value.overlayOpacity === 'number' && Number.isFinite(value.overlayOpacity)
        ? Math.min(1, Math.max(0, value.overlayOpacity)) : DEFAULT.overlayOpacity;
      if (!value.videoUrl && !value.storagePath) return { ...DEFAULT, overlayOpacity: opacity };
      if (typeof value.videoUrl !== 'string' || typeof value.storagePath !== 'string' || !videoLocationIsValid(value.videoUrl, value.storagePath)) return { ...DEFAULT, overlayOpacity: opacity };
      return { enabled: value.enabled === true, videoUrl: value.videoUrl, storagePath: value.storagePath, overlayOpacity: opacity };
    }

    function hideBackground() {
      background.dataset.playing = 'false';
      document.body.classList.remove('home-appearance-playing');
    }

    function stopVideo() {
      playbackVersion++;
      hideBackground();
      if (activeVideo) {
        activeVideo.pause();
        activeVideo.removeAttribute('src');
        activeVideo.load();
        activeVideo.remove();
        activeVideo = null;
      }
      currentSource = '';
    }

    function applyAppearance(value, sourceOverride = '') {
      background.style.setProperty('--home-overlay-opacity', String(value.overlayOpacity));
      const source = sourceOverride || value.videoUrl;
      if (!value.enabled || !source || (reducedMotion.matches && !editing)) {
        stopVideo();
        return;
      }
      if (source === currentSource && activeVideo) return;
      stopVideo();
      currentSource = source;
      const version = playbackVersion;
      const video = document.createElement('video');
      activeVideo = video;
      video.muted = true;
      video.defaultMuted = true;
      video.autoplay = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.tabIndex = -1;
      video.addEventListener('volumechange', () => {
        if (!video.muted) video.muted = true;
      });
      const playbackFailed = () => {
        if (version !== playbackVersion) return;
        hideBackground();
        if (editing) statusText('此裝置目前無法播放影片，首頁會保留原本背景。', true);
      };
      video.addEventListener('playing', () => {
        if (version !== playbackVersion) return;
        background.dataset.playing = 'true';
        document.body.classList.add('home-appearance-playing');
      });
      video.addEventListener('error', playbackFailed);
      video.src = source;
      background.insertBefore(video, shade);
      const playing = video.play();
      if (playing && typeof playing.catch === 'function') playing.catch(playbackFailed);
    }

    function renderDraft() { applyAppearance(draft, previewUrl || draft.videoUrl || VIDEO_PATH); }

    function updateControls() {
      enabledInput.checked = draft.enabled;
      opacityInput.value = String(Math.round(draft.overlayOpacity * 100));
      opacityValue.value = opacityInput.value + '%';
      opacityValue.textContent = opacityInput.value + '%';
      filename.textContent = pendingFile ? pendingFile.name + '（儲存時自動上傳）' : (draft.videoUrl ? '已設定 GitHub 背景影片' : '尚未設定影片');
      panel.querySelectorAll('input, [data-home-action="reset"]').forEach(el => { el.disabled = busy; });
      saveButton.disabled = busy || validating || !loaded || !authorized();
      panel.querySelectorAll('[data-home-action="cancel"], [data-home-action="close"]').forEach(el => { el.disabled = committing; });
    }

    function clearPreviewFile() {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = '';
      pendingFile = null;
      pendingRevision = null;
      fileInput.value = '';
    }

    function closeEditor(returnFocus = true) {
      if (committing) return;
      editing = false;
      operationVersion++;
      if (requestController) requestController.abort();
      requestController = null;
      selectionVersion++;
      validating = false;
      busy = false;
      panel.hidden = true;
      editButton.setAttribute('aria-expanded', 'false');
      applyAppearance(saved);
      clearPreviewFile();
      if (returnFocus && authorized()) {
        const target = originalFocus?.isConnected ? originalFocus : editButton;
        target.focus();
      }
    }

    function openEditor() {
      if (!authorized()) return;
      originalFocus = document.activeElement;
      editing = true;
      dirty = false;
      draft = { ...saved };
      panel.hidden = false;
      editButton.setAttribute('aria-expanded', 'true');
      statusText(settingsLoadError || (loaded ? '調整會立即預覽，按「儲存套用」才會發布。' : '正在讀取目前設定…'), !!settingsLoadError);
      updateControls();
      renderDraft();
      enabledInput.focus();
    }

    function refreshPermission() {
      const allowed = authorized();
      editButton.hidden = !allowed;
      if (!allowed && editing) {
        // A write already sent is governed by Firebase rules. Stop all remaining local work.
        committing = false;
        closeEditor(false);
      }
      if (editing) updateControls();
    }

    function validateFile(file, url) {
      if (!file || file.size === 0 || file.size > MAX_SIZE) return Promise.reject(new Error('請選擇不超過 10 MB 的影片。'));
      if (!/\.mp4$/i.test(file.name) || (file.type && file.type !== 'video/mp4')) return Promise.reject(new Error('請選擇 MP4 格式的影片。'));
      return new Promise((resolve, reject) => {
        const probe = document.createElement('video');
        let settled = false;
        const timer = setTimeout(() => finish(new Error('讀取影片逾時，請重新選擇檔案。')), 12000);
        function finish(error) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          probe.removeAttribute('src');
          probe.load();
          if (error) reject(error); else resolve();
        }
        probe.muted = true;
        probe.preload = 'metadata';
        probe.onloadedmetadata = () => {
          if (!Number.isFinite(probe.duration) || probe.duration <= 0 || probe.duration > MAX_DURATION) finish(new Error('請選擇 30 秒以內的短片。'));
          else if (!probe.videoWidth || !probe.videoHeight) finish(new Error('這個檔案沒有可播放的影像。'));
          else finish();
        };
        probe.onerror = () => finish(new Error('瀏覽器無法讀取這支影片，請使用 H.264 編碼的 MP4。'));
        probe.src = url;
        probe.load();
      });
    }

    async function chooseFile() {
      if (!editing || busy || !authorized()) return;
      const file = fileInput.files?.[0];
      if (!file) return;
      const version = ++selectionVersion;
      const candidate = URL.createObjectURL(file);
      validating = true;
      updateControls();
      statusText('正在檢查影片…');
      try {
        await validateFile(file, candidate);
        if (!editing || version !== selectionVersion || !authorized()) { URL.revokeObjectURL(candidate); return; }
        const oldUrl = previewUrl;
        pendingRevision = null;
        pendingFile = file;
        previewUrl = candidate;
        draft.enabled = true;
        dirty = true;
        renderDraft();
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        statusText('影片已可預覽；按「儲存套用」將自動上傳 GitHub，部署完成後首頁就會更新。');
      } catch (error) {
        URL.revokeObjectURL(candidate);
        if (editing && version === selectionVersion) statusText(error.message, true);
      } finally {
        if (version === selectionVersion) { validating = false; updateControls(); }
      }
    }

    function abortIfNeeded(signal) {
      if (signal?.aborted) throw new DOMException('已取消操作。', 'AbortError');
    }

    async function fetchWithTimeout(url, options = {}, timeout = 10000) {
      const controller = new AbortController();
      const outerSignal = options.signal;
      const abort = () => controller.abort();
      let timedOut = false;
      abortIfNeeded(outerSignal);
      outerSignal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
      try {
        return await fetch(url, { ...options, signal: controller.signal });
      } catch (error) {
        if (timedOut && !outerSignal?.aborted) throw new Error('連線逾時，請稍後重試。');
        throw error;
      } finally {
        clearTimeout(timer);
        outerSignal?.removeEventListener('abort', abort);
      }
    }

    async function loadVideoConfiguration() {
      try {
        const response = await fetchWithTimeout('/api/home-video-config', { cache: 'no-store' }, 8000);
        const data = await response.json();
        if (!response.ok || data.ok !== true) return;
        if (typeof data.assetsOrigin !== 'string' || !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pages\.dev$/.test(data.assetsOrigin)) return;
        assetsOrigin = data.assetsOrigin;
        uploadConfigured = data.uploadConfigured === true;
      } catch (_) { /* A failed configuration request must not disable legacy videos. */ }
    }

    function fileToBase64(file, signal) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        const abort = () => reader.abort();
        const finish = (error, value) => {
          signal?.removeEventListener('abort', abort);
          if (error) reject(error); else resolve(value);
        };
        if (signal?.aborted) { reject(new DOMException('已取消操作。', 'AbortError')); return; }
        signal?.addEventListener('abort', abort, { once: true });
        reader.onerror = () => finish(new Error('讀取影片失敗，請重新選擇檔案。'));
        reader.onabort = () => finish(new DOMException('已取消讀取影片。', 'AbortError'));
        reader.onload = () => {
          const value = String(reader.result || '');
          const marker = 'base64,';
          const offset = value.indexOf(marker);
          if (offset < 0) finish(new Error('無法準備 MP4 上傳資料。'));
          else finish(null, value.slice(offset + marker.length));
        };
        reader.readAsDataURL(file);
      });
    }

    async function uploadVideoToGitHub(file, user, signal) {
      if (!uploadConfigured || !assetsOrigin) throw new Error('影片素材服務尚未完成設定，暫時無法上傳新影片；原有首頁未變更。');
      const token = await user.getIdToken();
      abortIfNeeded(signal);
      const payload = await fileToBase64(file, signal);
      abortIfNeeded(signal);
      const res = await fetchWithTimeout('/api/home-video-upload', {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + token,
          'content-type': 'text/plain; charset=US-ASCII',
          'x-home-video-size': String(file.size)
        },
        body: payload,
        cache: 'no-store',
        signal
      }, 120000);
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok || data.ok !== true) throw new Error(data.error || '上傳 GitHub 失敗，請稍後再試。');
      if (!videoLocationIsValid(data.videoUrl, data.storagePath) || !VIDEO_STORAGE_PATH.test(data.storagePath) || !/^[a-f0-9]{40}$/.test(data.commitSha)) {
        throw new Error('影片版本資訊不完整，未套用首頁設定。');
      }
      return { videoUrl: data.videoUrl, storagePath: data.storagePath, commitSha: data.commitSha };
    }

    async function videoDeploymentStatus(revision, user, signal, timeout = 10000) {
      const match = VIDEO_STORAGE_PATH.exec(revision.storagePath);
      if (!match || !videoLocationIsValid(revision.videoUrl, revision.storagePath)) throw new Error('影片版本資訊無效，未套用首頁設定。');
      const token = await user.getIdToken();
      abortIfNeeded(signal);
      const query = new URLSearchParams({ version: match[1] });
      if (revision.commitSha) query.set('commit', revision.commitSha);
      const response = await fetchWithTimeout('/api/home-video-status?' + query, {
        headers: { authorization: 'Bearer ' + token },
        cache: 'no-store',
        signal
      }, timeout);
      let data = {};
      try { data = await response.json(); } catch (_) {}
      if (!response.ok || data.ok !== true) throw new Error(data.error || '無法確認影片部署狀態，請稍後重試。');
      if (data.videoUrl !== revision.videoUrl || data.storagePath !== revision.storagePath || typeof data.ready !== 'boolean') {
        throw new Error('影片部署版本不一致，未套用首頁設定。');
      }
      return data.ready;
    }

    function pauseBeforeStatusCheck(milliseconds, signal) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) { reject(new DOMException('已取消操作。', 'AbortError')); return; }
        const abort = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
          reject(new DOMException('已取消操作。', 'AbortError'));
        };
        const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, milliseconds);
        signal.addEventListener('abort', abort, { once: true });
      });
    }

    async function waitForDeployment(revision, user, signal, canContinue) {
      const deadline = Date.now() + DEPLOYMENT_TIMEOUT;
      while (Date.now() < deadline) {
        abortIfNeeded(signal);
        if (!canContinue()) throw new DOMException('已取消操作。', 'AbortError');
        const ready = await videoDeploymentStatus(revision, user, signal, Math.min(10000, deadline - Date.now()));
        if (!canContinue()) throw new DOMException('已取消操作。', 'AbortError');
        if (ready) return;
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;
        statusText('影片已上傳，正在等待素材部署完成；原有首頁仍維持不變…');
        await pauseBeforeStatusCheck(Math.min(DEPLOYMENT_POLL_INTERVAL, remaining), signal);
      }
      throw new Error('影片已上傳，但部署尚未完成。請稍後再按「儲存套用」重試，不會重複上傳。');
    }

    async function saveAppearance() {
      if (!editing || busy || validating || !loaded || !authorized()) return;
      const version = ++operationVersion;
      const user = window.auth.currentUser;
      const controller = new AbortController();
      requestController = controller;
      const canContinue = () => version === operationVersion && editing && !controller.signal.aborted && authorized() && window.auth.currentUser?.uid === user.uid;
      busy = true;
      // Immutable assets do not replace the public video until settings are committed.
      committing = false;
      statusText(pendingFile ? '正在把影片上傳至 GitHub…' : (draft.enabled ? '正在確認背景影片…' : '正在儲存設定…'));
      updateControls();
      try {
        const next = { ...draft };
        if (pendingFile) {
          const file = pendingFile;
          const selection = selectionVersion;
          let revision = pendingRevision;
          if (!revision || revision.file !== file || revision.selection !== selection) {
            const uploaded = await uploadVideoToGitHub(file, user, controller.signal);
            if (!canContinue()) return;
            revision = { ...uploaded, file, selection };
            pendingRevision = revision;
          }
          statusText('影片已上傳，正在確認素材部署狀態…');
          await waitForDeployment(revision, user, controller.signal, canContinue);
          if (!canContinue()) return;
          next.videoUrl = revision.videoUrl;
          next.storagePath = revision.storagePath;
        } else if (next.enabled) {
          if (VIDEO_STORAGE_PATH.test(next.storagePath) && videoLocationIsValid(next.videoUrl, next.storagePath)) {
            const ready = await videoDeploymentStatus(next, user, controller.signal);
            if (!ready) throw new Error('目前影片尚未部署完成，請稍後重試；原有首頁設定未變更。');
          } else {
            // Legacy videos remain available even before the assets service is configured.
            const result = await fetchWithTimeout(VIDEO_PATH + '?check=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: controller.signal });
            if (!canContinue()) return;
            if (!result.ok || !(result.headers.get('content-type') || '').toLowerCase().startsWith('video/mp4')) {
              throw new Error('目前沒有可播放的 GitHub 影片。請先選擇 MP4 並儲存上傳。');
            }
            next.videoUrl = next.videoUrl || VIDEO_PATH + '?v=' + Date.now();
            next.storagePath = '';
          }
        }
        if (!canContinue()) return;
        committing = true;
        statusText('正在儲存設定…');
        updateControls();
        await settingsRef.set({
          enabled: next.enabled,
          videoUrl: next.videoUrl,
          storagePath: next.storagePath,
          overlayOpacity: next.overlayOpacity,
          updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
          updatedBy: user.email
        });
        saved = normalize(next);
        committing = false;
        if (version === operationVersion) closeEditor();
        else if (!editing) applyAppearance(saved);
      } catch (error) {
        if (version === operationVersion && editing) {
          const message = String(error?.message || '儲存未完成，請稍後重試。');
          if (String(error?.code || '').includes('permission-denied')) {
            statusText('儲存失敗：請確認 Firestore 管理員權限；原有設定未變更。', true);
          } else if (pendingRevision && pendingRevision.file === pendingFile && pendingRevision.selection === selectionVersion) {
            statusText(message + ' 影片版本已保留，可再次儲存；原有首頁設定未變更。', true);
          } else statusText(message, true);
        }
      } finally {
        if (version === operationVersion) {
          busy = false;
          committing = false;
          updateControls();
        }
        if (requestController === controller) requestController = null;
      }
    }

    editButton.addEventListener('click', () => { if (editing) closeEditor(); else openEditor(); });
    fileInput.addEventListener('change', chooseFile);
    enabledInput.addEventListener('change', () => {
      if (!editing || !authorized() || busy) return;
      draft.enabled = enabledInput.checked;
      dirty = true;
      renderDraft();
    });
    opacityInput.addEventListener('input', () => {
      if (!editing || !authorized() || busy) return;
      draft.overlayOpacity = Number(opacityInput.value) / 100;
      dirty = true;
      updateControls();
      renderDraft();
    });
    panel.addEventListener('click', event => {
      const action = event.target.closest('[data-home-action]')?.dataset.homeAction;
      if (action === 'cancel' || action === 'close') closeEditor();
      if (action === 'save') saveAppearance();
      if (action === 'reset' && !busy && authorized()) {
        selectionVersion++;
        validating = false;
        draft = { ...DEFAULT };
        dirty = true;
        renderDraft();
        clearPreviewFile();
        updateControls();
        statusText('已預覽原本首頁，按「儲存套用」才會恢復預設。');
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && editing && !committing) { event.preventDefault(); closeEditor(); }
    });
    window.addEventListener('clc-admin-changed', refreshPermission);
    // Header publishes permissions; this also catches logout before that event is dispatched.
    window.auth.onAuthStateChanged(refreshPermission);
    const motionChanged = () => { if (!editing) applyAppearance(saved); };
    if (typeof reducedMotion.addEventListener === 'function') reducedMotion.addEventListener('change', motionChanged);
    else reducedMotion.addListener(motionChanged);
    document.addEventListener('visibilitychange', () => {
      if (!activeVideo) return;
      if (document.hidden) activeVideo.pause();
      else {
        const playing = activeVideo.play();
        if (playing?.catch) playing.catch(() => hideBackground());
      }
    });
    refreshPermission();

    let loadTimedOut = false;
    const loadTimer = setTimeout(() => {
      loadTimedOut = true;
      if (editing) statusText('讀取設定逾時，請重新整理後再編輯。原有首頁仍可使用。', true);
    }, 15000);
    // Resolve the trusted origin before normalizing remote URLs. A slow config response
    // must not silently turn a valid saved assets revision into an empty setting.
    Promise.all([settingsRef.get({ source: 'server' }), loadVideoConfiguration()]).then(([snapshot]) => {
      clearTimeout(loadTimer);
      const raw = snapshot.exists ? snapshot.data() : null;
      if (raw && (raw.videoUrl || raw.storagePath) &&
          (typeof raw.videoUrl !== 'string' || typeof raw.storagePath !== 'string' || !videoLocationIsValid(raw.videoUrl, raw.storagePath))) {
        // An unavailable trusted-origin config is not proof that a published revision
        // is empty. Keep writes disabled instead of overwriting it with defaults.
        loaded = false;
        settingsLoadError = '目前的影片設定尚未完整讀取，請稍後重新整理再編輯；原有首頁設定未變更。';
        if (editing) { statusText(settingsLoadError, true); updateControls(); }
        return;
      }
      settingsLoadError = '';
      saved = normalize(raw);
      loaded = true;
      if (editing) {
        if (!dirty) {
          draft = { ...saved };
          renderDraft();
          statusText('調整會立即預覽，按「儲存套用」才會發布。');
        } else if (loadTimedOut) statusText('已重新取得設定，可以儲存目前的預覽。');
        updateControls();
      } else applyAppearance(saved);
    }).catch(() => {
      clearTimeout(loadTimer);
      settingsLoadError = '無法讀取目前設定，請重新整理後再試；原有首頁仍可使用。';
      if (editing) statusText(settingsLoadError, true);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();

