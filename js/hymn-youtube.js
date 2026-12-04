// YA 歌詞頁：歌名下方的 YouTube 推薦（共用 clc-dx04/shared/widgets/music/yt-suggest.v1.js）。
// 管理者選定存在 hymn_youtube/{歌曲ID}（大家可讀、Admin 可寫）；沒選定＝搜尋第一名（搜不到時給「在 YouTube 搜尋」連結）。
// 播放畫面在「直接下載 PDF」下方（手機在最下方），按 ▶ 才展開，至少 200×200（YouTube 規定）。
(function () {
  // 搜歌 Worker 網址（只改這一行）。YA 跟 DX 分家時：照 README「YouTube 搜歌搬家」把 Worker 搬到 YA 自己的 _worker.js，這裡改成 'api/yt-search'。
  const YT_SEARCH_API = 'https://clc-dx04.pages.dev/api/yt-search';
  if (!window.CLCYtSuggest) return;
  const col = () => window.db && window.db.collection('hymn_youtube');
  const ys = CLCYtSuggest.mount({
    bar: document.getElementById('ytSuggestBar'),
    video: document.getElementById('ytSuggestVideo'),
    // 沒有選定時用搜尋第一名（DX Worker /api/yt-search，金鑰 YT_API_KEY_YA；同一首歌快取 30 天）
    search: q => fetch(YT_SEARCH_API + '?site=ya&q=' + encodeURIComponent(q))
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => j.items || []),
    canEdit: () => !!(window.isAdmin && window.auth?.currentUser),
    load: id => col() ? col().doc(id).get().then(s => s.exists ? s.data() : null) : Promise.resolve(null),
    save: (id, v) => v
      ? col().doc(id).set({ videoId: v.videoId, title: String(v.title).slice(0, 200), updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: window.auth.currentUser.email })
      : col().doc(id).delete()
  });
  window.HymnYouTube = ys;   // hymn-lyrics-app.js「存為預設排版」會呼叫 pinCurrent()
  // 換歌（搜尋載入、歌單切換）都會重畫白紙，跟著換推薦
  // 還沒搜歌時白紙上是預設的《神本為大》，推薦也跟著用它示意（不要出現灰掉的空狀態）
  // 白紙上的預設《神本為大》沒有歌曲 ID：用歌名查一次 YA 歌庫的 ID，才能讀到管理者設定的主要推薦連結（查不到才用搜尋第一名）
  const ids = {};
  const findDefaultId = title => title in ids ? Promise.resolve(ids[title])
    : fetch('api/hymn-suggest?q=' + encodeURIComponent(title)).then(r => r.ok ? r.json() : {}).catch(() => ({}))
      .then(j => (ids[title] = ((j.items || []).find(it => String(it.title || '').replace(/[【】\s]/g, '') === title) || {}).id || ''));
  let chordTitle = '', chordId = '', generation = 0;
  const sync = () => {
    const run = ++generation;
    if (chordTitle) {
      const title = chordTitle;
      if(chordId) return ys.setSong({id:chordId,title});
      return findDefaultId(title.replace(/\s/g, '')).then(id => { if (run === generation) ys.setSong({ id: id || null, title }); });
    }
    const s = typeof currentSong !== 'undefined' && currentSong;
    const title = String((s && s.title) || '神本為大').replace(/[【】]/g, '').trim() || '神本為大';
    if (s && s._id) return ys.setSong({ id: s._id, title });
    findDefaultId(title.replace(/\s/g, '')).then(id => {
      const now = typeof currentSong !== 'undefined' && currentSong;
      if (run === generation && !(now && now._id)) ys.setSong({ id: id || null, title });
    });
  };
  const orig = window.renderAll;
  if (typeof orig === 'function') renderAll = function () { const r = orig.apply(this, arguments); try { window.dispatchEvent(new Event('hymn-song-selected')); sync(); } catch (_) {} return r; };
  window.addEventListener('hymn-chord-song', e => { chordTitle = String(e.detail?.title || '').trim(); chordId=e.detail?.id||''; sync(); });
  window.addEventListener('clc-admin-changed', () => ys.refresh());
  window.addEventListener('hymn-tab-changed',()=>{ys.stop?.(); sync();});
  sync();
})();
