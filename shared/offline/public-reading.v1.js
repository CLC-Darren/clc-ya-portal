/* Public, read-only offline cache. Opt-in exact URLs; no user data. */
function createOfflineReading(config, base, cacheName) {
  const entries = new Map();
  const labels = new Map();
  const maxBytes = 4 * 1024 * 1024; // bound individual explicitly public copies
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  for (const item of config || []) {
    const url = new URL(item.path, base);
    if (entries.size >= 64 || url.origin !== base.origin ||
        !url.pathname.startsWith(base.pathname) || url.hash ||
        /(?:^|\/)(?:api|__|admin[^/]*|auth|login|logout|account|private)(?:\/|$)/i.test(url.pathname) ||
        !['page', 'asset'].includes(item.kind)) throw new Error('Invalid offline entry');
    entries.set(url.href, item.kind);
    if (item.kind === 'page') labels.set(url.href, String(item.label || url.pathname).slice(0,120));
  }
  function matches(request) {
    const kind = entries.get(request.url);
    return request.method === 'GET' && !request.headers.has('Authorization') &&
      !request.headers.has('Range') &&
      ((kind === 'page' && request.mode === 'navigate') ||
       (kind === 'asset' && ['script','style','image','font'].includes(request.destination)));
  }
  function cacheable(response) {
    const cc = response.headers.get('cache-control') || '';
    const vary = response.headers.get('vary') || '';
    return response.status === 200 && !response.redirected &&
      response.headers.get('x-clc-offline-public') === '1' &&
      /(?:^|,)\s*public\s*(?:,|$)/i.test(cc) &&
      !/(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(cc) &&
      (!vary || /^\s*accept-encoding\s*$/i.test(vary));
  }
  async function handle(request) {
    const kind = entries.get(request.url);
    let online;
    try {
      // Only explicitly public URLs enter this branch; no cookies or auth.
      online = await fetch(request.url, {credentials:'omit', redirect:'manual', cache:'no-cache'});
    } catch (_) {}
    if (online && (online.type === 'opaqueredirect' || online.status === 0 || online.redirected || (online.status >= 300 && online.status < 400))) {
      try { await (await caches.open(cacheName)).delete(request.url); } catch (_) {}
      return fetch(request); // Never use stale content for an online redirect.
    }
    if (online && online.status < 500) {
      try {
        const cache = await caches.open(cacheName);
        if (cacheable(online)) {
          const copy = online.clone();
          const headers = new Headers(copy.headers);
          headers.delete('content-length');
          headers.delete('content-encoding');
          headers.set('x-clc-cached-at', String(Date.now()));
          const length = Number(copy.headers.get('content-length'));
          const type = headers.get('content-type') || '';
          if (length > maxBytes || (kind === 'page' && !/^text\/html\b/i.test(type))) {
            await cache.delete(request.url); if (copy.body) void copy.body.cancel(); return online;
          }
          const reader = copy.body?.getReader();
          const chunks = []; let size = 0;
          if (reader) {
            while (true) {
              const part = await reader.read();
              if (part.done) break;
              size += part.value.byteLength;
              if (size > maxBytes) { void reader.cancel(); await cache.delete(request.url); return online; }
              chunks.push(part.value);
            }
          }
          await cache.put(request.url, new Response(new Blob(chunks), {status:200, headers}));
        } else {
          // A 403, 404, or changed policy invalidates the prior copy.
          await cache.delete(request.url);
        }
      } catch (_) {} // Storage quota must never break online access.
      return online;
    }
    try {
      const cache = await caches.open(cacheName);
      const saved = await cache.match(request.url);
      if (!saved || !cacheable(saved)) return online || null;
      const stamp = Number(saved.headers.get('x-clc-cached-at'));
      if (!Number.isFinite(stamp) || stamp <= 0 || Date.now() - stamp > maxAge || stamp > Date.now()) {
        await cache.delete(request.url);
        return online || null;
      }
      if (kind === 'page') {
        const type = saved.headers.get('content-type') || '';
        if (!/^text\/html\b/i.test(type)) return online || null;
        const html = await saved.text();
        if (!/<body(?:\s[^>]*)?>/i.test(html)) return online || null;
        const banner = '<aside role="status" style="padding:12px;background:#eee;color:#222;text-align:center">離線閱讀・上次更新：' +
          new Date(stamp).toLocaleString('zh-TW', {timeZone:'Asia/Taipei'}) + '（台灣時間）</aside>';
        const headers = new Headers(saved.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');
        headers.set('cache-control','no-store');
        return new Response(html.replace(/<body(?:\s[^>]*)?>/i, m => m + banner), {status:200, headers});
      }
      return saved;
    } catch (_) { return online || null; }
  }
  async function availablePages() {
    const available = [];
    try {
      const cache = await caches.open(cacheName);
      for (const [url,label] of labels) {
        const saved = await cache.match(url);
        if (!saved || !cacheable(saved) || !/^text\/html\b/i.test(saved.headers.get('content-type') || '')) continue;
        const stamp = Number(saved.headers.get('x-clc-cached-at'));
        if (!Number.isFinite(stamp) || stamp <= 0 || stamp > Date.now() || Date.now() - stamp > maxAge) {
          await cache.delete(url);
          continue;
        }
        available.push({url,label,updatedAt:stamp});
      }
    } catch (_) {}
    return available;
  }
  async function prune() {
    try {
      if (!await caches.has(cacheName)) return;
      const cache = await caches.open(cacheName);
      for (const req of await cache.keys()) {
        const kind = entries.get(req.url);
        const saved = kind && await cache.match(req);
        const stamp = Number(saved?.headers.get('x-clc-cached-at'));
        const type = saved?.headers.get('content-type') || '';
        if (!saved || !cacheable(saved) || !Number.isFinite(stamp) || stamp <= 0 ||
          stamp > Date.now() || Date.now() - stamp > maxAge ||
          (kind === 'page' && !/^text\/html\b/i.test(type))) await cache.delete(req);
      }
    } catch (_) {} // Storage failures must not block installation of new program assets.
  }
  return {matches, handle, availablePages, prune};
}
if (typeof module !== 'undefined') module.exports = {createOfflineReading};
