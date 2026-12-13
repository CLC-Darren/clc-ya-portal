/* Return to the current worker scope, not the launcher or a previous session. */
function offlineHomeURLs(base) {
  const defaultHome = new URL('./', base).href;
  return {allowed: [defaultHome], defaultHome};
}
// Expose only prepared, still-valid public guides in explicitly configured child scopes.
// Never fetch, register or clear a child's worker/cache from its parent.
async function mountedOfflineGuides(base, entries) {
  const result=[];
  for(const item of entries||[]){
    if(!/^(?:[a-z0-9-]+\/)+$/.test(item.path))continue;
    const child=new URL(item.path,base);
    if(child.origin!==base.origin||!child.pathname.startsWith(base.pathname)||child.pathname===base.pathname)continue;
    const key='clc-offline-'+child.pathname+'-5-integration';
    try{
      if(!(await caches.keys()).includes(key))continue;
      const guide=createOfflineReading([{path:'offline/',kind:'page',label:item.label}],child,key);
      result.push(...await guide.availablePages());
    }catch(_){}
  }
  return result;
}

/* CLC 離線導覽 v2 candidate. Load public-reading.v1.js first. */
function installOfflineNavigation(config) {
  const base = new URL('./', self.registration.scope);
  const urlFor = path => new URL(path, base).href;
  const prefix = 'clc-offline-' + base.pathname + '-';
  // The old mixed cache name is now a stable public-reading namespace for compatibility.
  // Only program assets follow the release version; user downloads are not release assets.
  const publicCacheName = prefix + '5-integration';
  const cacheName = prefix + 'assets-' + config.version;
  const assets = new Map((config.assets || []).map(path => [urlFor(path), path]));

  const publicReading = config.publicReading || [];
  for (const item of publicReading) {
    const section = new URL(item.path, base).pathname.slice(base.pathname.length).split('/')[0];
    if ((config.exclude || []).includes(section)) throw new Error('Offline entry crosses excluded section');
  }
  const reading = createOfflineReading(publicReading, base, publicCacheName);
  const safeHtml = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  self.addEventListener('install', event => {
    event.waitUntil((async () => {
      const cache = await caches.open(cacheName);
      await Promise.all([...assets.keys()].map(async url => {
        const response = await fetch(url, { cache: 'reload', credentials: 'omit', redirect: 'error' });
        if (!response.ok || !/javascript/.test(response.headers.get('content-type') || '')) {
          throw new Error('無法下載離線程式：' + url);
        }
        await cache.put(url, response);
      }));
      await self.skipWaiting();
    })());
  });

  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await reading.prune(); // Keep only fresh, still-allowed public copies, preserve original timestamps.
      await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName && key !== publicCacheName).map(key => caches.delete(key)));
      await self.clients.claim();
    })());
  });

  self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);

    if (reading.matches(request)) {
      event.respondWith(reading.handle(request).then(result => result || new Response('此公開頁面尚未下載，請恢復連線後再試。', {status:503, headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}})));
      return;
    }

    if (assets.has(url.href) && request.destination === 'script') {
      event.respondWith(fetch(request).catch(async () => {
        const cache = await caches.open(cacheName);
        return await cache.match(url.href) || Response.error();
      }));
      return;
    }
    if (request.mode !== 'navigate' || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
    const path = url.pathname.slice(base.pathname.length);
    const section = path.split('/')[0];
    if (/^(api|__|admin)/i.test(section) || (config.exclude || []).includes(section)) return;

    event.respondWith((async () => {
      // 網路慢不算離線：不設時間上限，真的連不上（fetch 失敗）才顯示離線頁（2026-12-01：5 秒就判離線，DX 被誤判）
      try {
        const online = await fetch(request, { cache: 'no-cache' });
        if (online.status < 500) return online;
      } catch (_) {
        // 網路失敗時提供離線入口。
      }

      const savedPages = await reading.availablePages();
      // Only links from child guides explicitly prepared in this same origin.
      const childGuides = await mountedOfflineGuides(base, config.mountedReading);
      savedPages.push(...childGuides);
      const library = savedPages.length ? '<section aria-label="已儲存的公開頁面"><h2>可離線閱讀</h2><ul>' +
        savedPages.map(item => '<li><a href="' + safeHtml(item.url) + '">' + safeHtml(item.label) + '</a><br><small>上次更新：' +
          safeHtml(new Date(item.updatedAt).toLocaleString('zh-TW', {timeZone:'Asia/Taipei'})) + '</small></li>').join('') +
        '</ul></section>' : '';
      const entrance = /^(index(?:\.html)?)?$/.test(path);
      const family = config.family && entrance;
      const home = offlineHomeURLs(base).defaultHome;
      const scripts = family ? [...assets.keys()].map(src => '<script defer src="' + src + '"></script>').join('') : '';
      const homeLink = family ? '' : '<p><a id="offline-home" href="' + safeHtml(home) + '">🏠 回 ' + safeHtml(config.title) + ' 首頁</a></p>';
      return new Response(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>${config.title} · 離線</title><style>body{font:16px system-ui;margin:2rem auto;padding:0 1rem;max-width:42rem}li{margin:.7rem 0}</style>
<main><h1>${config.title}</h1><p>${entrance ? '目前無法連線。恢復連線後請重新整理。' : '這個頁面目前無法離線開啟。'}</p>
${family ? '<section id="offline-desktop" hidden><h2>上次的 App 清單</h2><ul id="offline-apps"></ul></section>' : ''}
${library}${homeLink}</main>${scripts}</html>`, {
        status: entrance ? 200 : 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    })());
  });
}

if (typeof module !== 'undefined') module.exports = {offlineHomeURLs};
