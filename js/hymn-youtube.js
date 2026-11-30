// YA 歌詞頁：歌名下方的 YouTube 推薦（共用 clc-dx04/shared/widgets/music/yt-suggest.v1.js）。
// 管理者選定存在 hymn_youtube/{歌曲ID}（大家可讀、Admin 可寫）；沒選定＝搜尋第一名（要等 YouTube 金鑰接上 Worker 才有，現在先給「在 YouTube 搜尋」連結）。
// 播放畫面在「直接下載 PDF」下方（手機在最下方），按 ▶ 才展開，至少 200×200（YouTube 規定）。
(function () {
  if (!window.CLCYtSuggest) return;
  const col = () => window.db && window.db.collection('hymn_youtube');
  const ys = CLCYtSuggest.mount({
    bar: document.getElementById('ytSuggestBar'),
    video: document.getElementById('ytSuggestVideo'),
    canEdit: () => !!(window.isAdmin && window.auth?.currentUser),
    load: id => col() ? col().doc(id).get().then(s => s.exists ? s.data() : null) : Promise.resolve(null),
    save: (id, v) => v
      ? col().doc(id).set({ videoId: v.videoId, title: String(v.title).slice(0, 200), updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: window.auth.currentUser.email })
      : col().doc(id).delete()
  });
  // 換歌（搜尋載入、歌單切換）都會重畫白紙，跟著換推薦
  const sync = () => ys.setSong(currentSong && currentSong._loaded ? { id: currentSong._id || null, title: currentSong.title } : null);
  const orig = window.renderAll;
  if (typeof orig === 'function') renderAll = function () { const r = orig.apply(this, arguments); try { sync(); } catch (_) {} return r; };
  window.addEventListener('clc-admin-changed', () => ys.refresh());
  sync();
})();
