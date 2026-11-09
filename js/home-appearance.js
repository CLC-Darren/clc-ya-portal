/* Homepage appearance is optional: all failures leave the existing homepage usable. */
(function () {
  'use strict';

  const MAX_SIZE = 10 * 1024 * 1024;
  const MAX_DURATION = 30;
  const SDK_URL = 'https://www.gstatic.com/firebasejs/10.8.0/firebase-storage-compat.js';
  const DEFAULT = Object.freeze({ enabled: false, videoUrl: '', storagePath: '', overlayOpacity: 0.7 });
  let storageLoading;

  function start() {
    if (!document.querySelector('main') || document.getElementById('homeAppearanceBackground')) return;
    if (!window.db || !window.auth || !window.firebase || !window.firebaseConfig) return;
    const bucket = String(window.firebaseConfig.storageBucket || '');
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
    let uploadTask = null;
    let originalFocus = null;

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
    const progress = panel.querySelector('[data-home-progress]');
    const saveButton = panel.querySelector('[data-home-action="save"]');

    function authorized() {
      return window.isAdmin === true && !!window.auth.currentUser?.uid && window.auth.currentUser.emailVerified === true;
    }

    function statusText(message, error = false) {
      status.textContent = message;
      status.dataset.error = String(error);
    }

    function storageLocationIsValid(url, path) {
      if (!/^home-backgrounds\/[A-Za-z0-9_-]{1,128}\/[a-f0-9-]{36}\.mp4$/.test(path)) return false;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || parsed.hostname !== 'firebasestorage.googleapis.com' || parsed.port || parsed.username || parsed.password) return false;
        const prefix = '/v0/b/' + encodeURIComponent(bucket) + '/o/';
        return parsed.pathname.startsWith(prefix) && decodeURIComponent(parsed.pathname.slice(prefix.length)) === path && parsed.searchParams.get('alt') === 'media';
      } catch (_) { return false; }
    }

    function normalize(value) {
      if (!value || typeof value !== 'object') return { ...DEFAULT };
      const opacity = typeof value.overlayOpacity === 'number' && Number.isFinite(value.overlayOpacity)
        ? Math.min(1, Math.max(0, value.overlayOpacity)) : DEFAULT.overlayOpacity;
      if (!value.videoUrl && !value.storagePath) return { ...DEFAULT, overlayOpacity: opacity };
      if (typeof value.videoUrl !== 'string' || typeof value.storagePath !== 'string' || !storageLocationIsValid(value.videoUrl, value.storagePath)) return { ...DEFAULT };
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

    function renderDraft() { applyAppearance(draft, previewUrl); }

    function updateControls() {
      enabledInput.checked = draft.enabled;
      opacityInput.value = String(Math.round(draft.overlayOpacity * 100));
      opacityValue.value = opacityInput.value + '%';
      opacityValue.textContent = opacityInput.value + '%';
      filename.textContent = pendingFile ? pendingFile.name : (draft.videoUrl ? '已設定背景影片' : '尚未設定影片');
      panel.querySelectorAll('input, [data-home-action="reset"]').forEach(el => { el.disabled = busy; });
      saveButton.disabled = busy || validating || !loaded || !authorized();
      panel.querySelectorAll('[data-home-action="cancel"], [data-home-action="close"]').forEach(el => { el.disabled = committing; });
      progress.hidden = !busy || committing || !uploadTask;
    }

    function clearPreviewFile() {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = '';
      pendingFile = null;
      fileInput.value = '';
    }

    function closeEditor(returnFocus = true) {
      if (committing) return;
      editing = false;
      operationVersion++;
      selectionVersion++;
      validating = false;
      if (uploadTask) {
        try { uploadTask.cancel(); } catch (_) { /* Already completed. */ }
        uploadTask = null;
      }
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
      statusText(loaded ? '調整會立即預覽，按「儲存套用」才會發布。' : '正在讀取目前設定…');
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
        pendingFile = file;
        previewUrl = candidate;
        draft.enabled = true;
        dirty = true;
        renderDraft();
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        statusText('正在預覽新影片。拖曳滑桿調整遮罩，滿意後儲存。');
      } catch (error) {
        URL.revokeObjectURL(candidate);
        if (editing && version === selectionVersion) statusText(error.message, true);
      } finally {
        if (version === selectionVersion) { validating = false; updateControls(); }
      }
    }

    function ensureStorage() {
      if (typeof window.firebase.storage === 'function') return Promise.resolve(window.firebase.storage());
      if (!storageLoading) {
        storageLoading = new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = SDK_URL;
          script.async = true;
          const timer = setTimeout(() => fail(), 15000);
          function fail() {
            clearTimeout(timer);
            script.remove();
            storageLoading = null;
            reject(new Error('影片上傳服務載入失敗，請確認網路後重試。'));
          }
          script.onerror = fail;
          script.onload = () => {
            clearTimeout(timer);
            if (typeof window.firebase.storage !== 'function') { fail(); return; }
            resolve(window.firebase.storage());
          };
          document.head.appendChild(script);
        });
      }
      return storageLoading;
    }

    function uuid() {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    }

    async function removeUnusedUpload(ref) {
      if (!ref) return;
      try {
        const latest = await settingsRef.get({ source: 'server' });
        if (!latest.exists || latest.data().storagePath !== ref.fullPath) await ref.delete();
      } catch (_) { /* Keep an uncertain upload rather than risk deleting a published video. */ }
    }

    async function saveAppearance() {
      if (!editing || busy || validating || !loaded || !authorized()) return;
      if (draft.enabled && !pendingFile && !draft.videoUrl) { statusText('請先選擇背景影片，或取消啟用。', true); return; }
      const version = ++operationVersion;
      const user = window.auth.currentUser;
      const canContinue = () => version === operationVersion && editing && authorized() && window.auth.currentUser.uid === user.uid;
      let newRef = null;
      let committed = false;
      busy = true;
      progress.value = 0;
      statusText(pendingFile ? '正在準備上傳影片…' : '正在儲存設定…');
      updateControls();
      try {
        const next = { ...draft };
        if (pendingFile) {
          const storage = await ensureStorage();
          if (!canContinue()) return;
          newRef = storage.ref('home-backgrounds/' + user.uid + '/' + uuid() + '.mp4');
          uploadTask = newRef.put(pendingFile, { contentType: 'video/mp4', cacheControl: 'public,max-age=31536000,immutable' });
          updateControls();
          await new Promise((resolve, reject) => {
            uploadTask.on('state_changed', snapshot => {
              if (!canContinue()) return;
              const percent = snapshot.totalBytes ? Math.round(snapshot.bytesTransferred / snapshot.totalBytes * 100) : 0;
              progress.value = percent;
              statusText('正在上傳影片… ' + percent + '%');
            }, reject, resolve);
          });
          uploadTask = null;
          if (!canContinue()) { await removeUnusedUpload(newRef); return; }
          next.videoUrl = await newRef.getDownloadURL();
          next.storagePath = newRef.fullPath;
          if (!storageLocationIsValid(next.videoUrl, next.storagePath)) throw new Error('影片網址驗證失敗，未套用設定。');
        }
        if (!canContinue()) { await removeUnusedUpload(newRef); return; }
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
        committed = true;
        saved = normalize(next);
        committing = false;
        if (version === operationVersion) closeEditor();
        else if (!editing) applyAppearance(saved);
      } catch (error) {
        if (!committed && newRef) await removeUnusedUpload(newRef);
        if (version === operationVersion && editing) {
          const code = String(error?.code || '');
          if (code.includes('unauthorized') || code.includes('permission-denied')) statusText('儲存失敗：請確認管理員權限與影片上傳服務設定，原有首頁未變更。', true);
          else if (code.includes('bucket-not-found') || code.includes('project-not-found') || code.includes('unknown') || code.includes('retry-limit-exceeded')) statusText('影片儲存空間尚未就緒或無法連線，請確認 Firebase Storage 已完成設定；原有首頁未變更。', true);
          else statusText('儲存未完成，請確認連線及影片儲存服務後重試；原有首頁未變更。', true);
        }
      } finally {
        if (version === operationVersion) {
          busy = false;
          committing = false;
          uploadTask = null;
          updateControls();
        }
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
    settingsRef.get({ source: 'server' }).then(snapshot => {
      clearTimeout(loadTimer);
      saved = normalize(snapshot.exists ? snapshot.data() : null);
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
      if (editing) statusText('無法讀取目前設定，請重新整理後再試；原有首頁仍可使用。', true);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
