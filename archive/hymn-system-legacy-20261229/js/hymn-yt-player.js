/*!
 * CLC 共用：YouTube 推薦小 widget v1 — clc-dx04/shared/widgets/music/yt-suggest.v1.js
 * 用在「選了一首歌，底下自動帶出 YouTube 影片、按了就播」的地方（YA 歌詞頁；SR 等以後也能用）。
 * 樣式沿用 music-player.v1.css 的變數與按鍵（要先載那個 css）。
 *
 *   const ys = CLCYtSuggest.mount({
 *     bar: el,                       // 小 widget 放這裡（電腦：歌名下方）
 *     video: el,                     // 播放畫面放這裡（按 ▶ 才展開，至少 200px 高，符合 YouTube 最小尺寸）
 *     load: songId => Promise<{ videoId, title } | null>,   // 讀管理者選定
 *     save: (songId, { videoId, title }) => Promise,        // 存管理者選定（canEdit 才會呼叫）
 *     canEdit: () => bool,          // Superuser／該站 Admin
 *     search: q => Promise<[{ id, title }]>                 // 可省略：有金鑰（Worker）後再接；沒有就顯示「在 YouTube 搜尋」
 *   });
 *   ys.setSong({ id, title })   // 換歌時呼叫；id 沒有（自己貼的歌）就只能搜尋、不能設定
 *   ys.pinCurrent()             // 「存為預設排版」時呼叫：目前顯示的搜尋結果存成主要推薦
 * 一直顯示（沒選歌＝淡色空狀態）；「更多 ▾」在下方展開第 2～5 名；✎ 只給管理者、在右下角。
 * 排序：管理者選定 > 搜尋第一名。
 */
(function (root) {
  'use strict';
  var ytReady = null;
  function loadYT() {
    if (ytReady) return ytReady;
    ytReady = new Promise(function (res) {
      if (root.YT && root.YT.Player) return res(root.YT);
      var prev = root.onYouTubeIframeAPIReady;
      root.onYouTubeIframeAPIReady = function () { if (prev) prev(); res(root.YT); };
      var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
    });
    return ytReady;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ic(d, fill) { return '<svg viewBox="0 0 24 24" aria-hidden="true" ' + (fill ? 'fill="currentColor" stroke="none"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') + '>' + d + '</svg>'; }
  var I = {
    play: ic('<path d="M7 4.5v15l13-7.5z"/>', true),
    pause: ic('<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>', true),
    edit: ic('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
    out: ic('<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>')
  };
  function videoId(s) {
    s = String(s || '').trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    var m = s.match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/);
    return m ? m[1] : '';
  }
  function oembedTitle(id) {
    return fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id))
      .then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { return j.title || 'YouTube 影片'; }).catch(function () { return 'YouTube 影片'; });
  }
  function css() {
    if (document.getElementById('ys-css')) return;
    var st = document.createElement('style'); st.id = 'ys-css';
    st.textContent =
      '.ys{display:flex;align-items:stretch;gap:10px;padding:8px 8px 8px 0;border:1px solid var(--mp-line);border-radius:calc(var(--mp-r) + 4px);overflow:hidden;font-family:"CLC Arial",Arial,"Microsoft JhengHei","PingFang TC",sans-serif;color:var(--mp-fg)}' +
      '.ys[hidden],.ys-video[hidden]{display:none}.ys-art{width:84px;flex:none;margin:-8px 0;background:var(--mp-hover);position:relative}.ys-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.ys-row{display:flex;gap:4px;margin-top:2px}' +
      '.ys-meta{flex:1;min-width:0}.ys-meta b{display:block;font-size:14px;padding-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.ys-meta small{font-size:12px;color:var(--mp-muted)}.ys-meta a{color:var(--mp-accent);font-weight:700;text-decoration:none}' +
      '.ys button,.ys a.ys-btn{width:40px;height:44px;flex:none;display:grid;place-items:center;border:0;background:transparent;color:inherit;border-radius:var(--mp-r);cursor:pointer}' +
      '.ys .ys-play{color:var(--mp-accent)}.ys svg{width:22px;height:22px}.ys .ys-play svg{width:28px;height:28px}' +
      '@media (hover:hover){.ys button:hover,.ys a.ys-btn:hover{background:var(--mp-hover)}}' +
      '.ys{position:relative}.ys-off{opacity:.55}.ys button:disabled,.ys .ys-dis{opacity:.4;cursor:default}' +
      '.ys .ys-more{width:auto;padding:0 10px;font-size:13px;color:var(--mp-muted)}' +
      '.ys .ys-pin{position:absolute;right:4px;bottom:4px;width:32px;height:32px;color:var(--mp-muted)}.ys .ys-pin svg{width:16px;height:16px}' +
      '.ys-list{list-style:none;margin:6px 0 0;padding:4px;border:1px solid var(--mp-line);border-radius:12px;display:grid;gap:2px;font-family:inherit}.ys-list[hidden]{display:none}' +
      '.ys-list li{display:flex;align-items:center;gap:8px;padding:4px;border-radius:8px;cursor:pointer;min-height:44px}.ys-list img{width:64px;height:36px;object-fit:cover;border-radius:6px;flex:none}' +
      '.ys-list span{flex:1;min-width:0;font-size:13px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}' +
      '.ys-list button{font:inherit;font-size:12px;border:1px solid var(--mp-line);background:transparent;color:var(--mp-accent);border-radius:14px;padding:4px 10px;cursor:pointer;flex:none}' +
      '@media (hover:hover){.ys-list li:hover{background:var(--mp-hover)}}' +
      '.ys-video{position:relative;aspect-ratio:16/9;min-height:200px;min-width:200px;border-radius:12px;overflow:hidden;background:#000}' +
      '.ys-video iframe,.ys-video>div{position:absolute;inset:0;width:100%;height:100%}';
    document.head.appendChild(st);
  }

  function mount(o) {
    css();
    var bar = o.bar, vbox = o.video, song = null, cur = null, player = null, playing = false, seq = 0, list = [], open = false, busy = false, playSeq = 0, wantsPlay = false;
    bar.classList.add('ys'); vbox.hidden = true;
    var mbox = document.createElement('ul'); mbox.className = 'ys-list'; mbox.hidden = true; bar.after(mbox);
    vbox.innerHTML = '<div class="ys-video"><div></div></div>';
    var vEl = vbox.firstChild;

    // 一直顯示：沒選歌＝淡色空狀態（按鍵灰色）；選歌後帶入影片。✎（管理者）放右下角，跟一般按鍵分開。
    function draw() {
      var edit = o.canEdit && o.canEdit() && song && song.id, more = list.filter(function (v) { return !cur || v.id !== cur.videoId; });
      var off = !cur, vid = cur ? cur.videoId : '';
      bar.classList.toggle('ys-off', !song);
      bar.innerHTML = '<div class="ys-art">' + (vid ? '<img src="https://i.ytimg.com/vi/' + vid + '/mqdefault.jpg" alt="">' : '') + '</div>' +
        '<div class="ys-meta"><b title="' + (cur ? (cur.pinned ? '主要推薦' : 'YouTube 搜尋第一名') : '') + '">' +
        esc(cur ? cur.title : song ? (busy ? '搜尋中…' : '找不到影片') : 'YouTube（選歌後自動帶出影片）') + '</b><div class="ys-row">' +
        '<button class="ys-play" data-a="play" aria-label="' + (playing ? '暫停' : '播放') + '"' + (off ? ' disabled' : '') + '>' + (playing ? I.pause : I.play) + '</button>' +
        (vid ? '<a class="ys-btn" href="https://www.youtube.com/watch?v=' + vid + '" target="_blank" rel="noopener" aria-label="在 YouTube 開啟">' + I.out + '</a>'
          : '<a class="ys-btn' + (song ? '' : ' ys-dis') + '" href="' + (song ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(song.title) : '#') + '" target="_blank" rel="noopener" aria-label="在 YouTube 搜尋">' + I.out + '</a>') +
        (more.length ? '<button class="ys-more" data-a="more" aria-expanded="' + open + '">更多 ' + (open ? '▴' : '▾') + '</button>' : '') +
        '</div></div>' + (edit ? '<button class="ys-pin" data-a="pin" aria-label="設定主要推薦（管理者）">' + I.edit + '</button>' : '');
      // 更多：第 2～5 名，展開在 widget 下方（有縮圖，不用下拉選單）
      mbox.hidden = !(open && more.length);
      mbox.innerHTML = more.map(function (v) {
        return '<li data-id="' + esc(v.id) + '" data-title="' + esc(v.title) + '"><img src="https://i.ytimg.com/vi/' + esc(v.id) + '/mqdefault.jpg" alt="" loading="lazy"><span>' + esc(v.title) + '</span>' +
          (edit ? '<button data-a="setmain">設為主要</button>' : '') + '</li>';
      }).join('');
      bar.querySelectorAll('[aria-label]').forEach(function (x) { x.title = x.getAttribute('aria-label'); });
    }

    function setSong(s) {
      var title = s && String(s.title || '').replace(/^[【《]|[】》]$/g, '').trim();
      var key = s && (s.id || title);
      if (song ? song.key === key : !title) return;
      stop(); var my = ++seq; cur = null; list = []; open = false; busy = !!title;
      song = title ? { id: s.id || null, title: title, key: key } : null;
      draw(); if (!song) return;
      (song.id && o.load ? o.load(song.id).catch(function () { return null; }) : Promise.resolve(null)).then(function (p) {
        if (my !== seq) return null;
        if (p && p.videoId) { cur = { videoId: p.videoId, title: p.title || 'YouTube 影片', pinned: true }; draw(); }
        if (!o.search) { busy = false; return draw(); }
        return o.search(song.title).then(function (r) {
          if (my !== seq) return;
          list = (r || []).slice(0, 5);
          if (!cur && list.length) cur = { videoId: list[0].id, title: list[0].title, pinned: false };
        }).catch(function () {}).then(function () { if (my === seq) { busy = false; draw(); } });
      });
    }
    function save(v) {
      return o.save(song.id, v).then(function () { var k = song; song = null; setSong({ id: k.id, title: k.title }); });
    }
    // 給「存為預設排版」用：目前顯示的是搜尋結果（還沒選定）就存成主要推薦。回傳 Promise<是否有存>
    function pinCurrent() {
      if (!cur || cur.pinned || !song || !song.id || !(o.canEdit && o.canEdit())) return Promise.resolve(false);
      return o.save(song.id, { videoId: cur.videoId, title: cur.title }).then(function () { cur.pinned = true; draw(); return true; });
    }

    // Cancel both an existing player and any pending iframe API initialization.
    function stop() {
      ++playSeq; wantsPlay = false; playing = false;
      var old = player; player = null;
      if (old && old.destroy) { try { old.destroy(); } catch (_) {} }
      vEl.replaceChildren(document.createElement('div')); vbox.hidden = true; draw();
    }
    function play() {
      if (!cur) return;
      stop(); var my = ++playSeq, id = cur.videoId;
      wantsPlay = true; playing = true; vbox.hidden = false; draw();
      loadYT().then(function (YT) {
        if (my !== playSeq || !wantsPlay || !cur || cur.videoId !== id) return;
        player = new YT.Player(vEl.firstChild, { width: '100%', height: '100%', videoId: id,
          playerVars: { playsinline: 1, rel: 0, autoplay: 0 },
          events: { onReady: function (e) { if (my === playSeq && wantsPlay) e.target.playVideo(); },
            onStateChange: function (e) {
              if (my !== playSeq) return;
              var on = e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING;
              if (on && !wantsPlay) { e.target.pauseVideo(); return; }
              if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) wantsPlay = false;
              if (on !== playing) { playing = on; draw(); }
            }, onError: function () { if (my === playSeq) stop(); } } });
      }).catch(function () { if (my === playSeq) stop(); });
    }
    // 管理者設定主要推薦：<dialog> 貼網址（留空＝取消設定，改回搜尋第一名）
    function pin() {
      var d = document.createElement('dialog'); d.className = 'mp-dlg';
      d.innerHTML = '<form method="dialog"><b>「' + esc(song.title) + '」的主要推薦</b>' +
        '<input class="mp-in" placeholder="貼上 YouTube 影片網址（留空＝取消設定）" value="' + (cur && cur.pinned ? 'https://youtu.be/' + cur.videoId : '') + '">' +
        '<small class="ys-err" style="color:#c0392b"></small><div class="mp-dlg-btns"><button value="">取消</button><button value="ok" class="mp-main">儲存</button></div></form>';
      document.body.appendChild(d);
      var inp = d.querySelector('input'), err = d.querySelector('.ys-err'), k = song;
      d.querySelector('form').addEventListener('submit', function (e) {
        if (e.submitter && e.submitter.value !== 'ok') return;
        e.preventDefault();
        var id = videoId(inp.value);
        if (inp.value.trim() && !id) { err.textContent = '看不懂這個網址，請貼 YouTube 影片網址'; return; }
        err.textContent = '儲存中…';
        (id ? oembedTitle(id) : Promise.resolve('')).then(function (t) {
          return o.save(k.id, id ? { videoId: id, title: t } : null).then(function () {
            d.close(); if (song !== k) return;
            stop(); song = null; setSong({ id: k.id, title: k.title });
          });
        }).catch(function (x) { err.textContent = '儲存失敗：' + (x.message || x); });
      });
      d.addEventListener('close', function () { d.remove(); });
      d.showModal(); inp.select();
    }

    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button, a'); if (!b) return;
      if (b.classList.contains('ys-dis')) { e.preventDefault(); return; }
      var a = b.dataset.a;
      if (a === 'play' && cur) { if (wantsPlay || playing) { stop(); } else play(); }
      if (a === 'pin') pin();
      if (a === 'more') { open = !open; draw(); }
    });
    mbox.addEventListener('click', function (e) {
      var li = e.target.closest('li'); if (!li) return;
      var v = { videoId: li.dataset.id, title: li.dataset.title };
      if (e.target.closest('[data-a="setmain"]')) { save(v).catch(function (x) { alert('儲存失敗：' + (x.message || x)); }); return; }
      cur = { videoId: v.videoId, title: v.title, pinned: false }; open = false; draw(); play();   // 先播這首（不改主要推薦）
    });
    draw();
    return { setSong: setSong, pinCurrent: pinCurrent, stop: stop, refresh: function () { draw(); } };
  }
  root.CLCYtSuggest = { version: 1, mount: mount };
})(typeof window !== 'undefined' ? window : this);
