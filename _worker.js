
/*
  CLC YA 詩歌搜尋後端
  1. 教會 Word 歌詞庫
  2. 台灣聖經網
  3. 讚美之泉
*/

const norm = s => String(s || '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[\s\u200b\ufeff【】〖〗《》「」『』()（）\[\].,，。！？?！:：、·•\-–]/g, '');

const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });

const good = s =>
  typeof s === 'string' &&
  s.trim().length >= 25 &&
  s.trim().split(/\r?\n/)
    .filter(x => x.trim().length >= 3).length >= 2;

const unescapeHtml = html =>
  String(html).replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|nbsp);/gi,
    (all, c) => {
      const m = {
        amp: '&', lt: '<', gt: '>',
        quot: '"', nbsp: ' '
      };
      if (c[0] !== '#') return m[c.toLowerCase()] || all;
      const n = c[1].toLowerCase() === 'x'
        ? parseInt(c.slice(2), 16)
        : parseInt(c.slice(1), 10);
      return n > 0 && n <= 0x10ffff
        ? String.fromCodePoint(n) : all;
    }
  );

const asText = html => unescapeHtml(String(html)
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  .replace(/<br\s*\/?\s*>/gi, '\n')
  .replace(/<\/(?:p|div|td|tr|li|h[1-6]|blockquote)\s*>/gi, '\n')
  .replace(/<[^>]+>/g, ''));

async function getHtml(url, timeout = 8500) {
  const allowed = [
    'taiwanbible.com',
    'www.taiwanbible.com',
    'sop.org',
    'www.sop.org'
  ];

  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !allowed.includes(u.hostname)) {
      return null;
    }

    const result = await fetch(u.href, {
      signal: AbortSignal.timeout(timeout),
      redirect: 'follow'
    });

    if (!result.ok ||
        !allowed.includes(new URL(result.url).hostname)) {
      return null;
    }

    const bytes = await result.arrayBuffer();
    if (bytes.byteLength > 10000000) return null;

    const b = new Uint8Array(bytes);
    const hint = new TextDecoder('windows-1252')
      .decode(b.slice(0, 2500))
      .match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];

    for (const enc of [hint, 'utf-8', 'big5', 'gb18030']
      .filter(Boolean)) {
      try {
        return new TextDecoder(enc, { fatal: true }).decode(b);
      } catch (_) {}
    }
    return new TextDecoder().decode(b);
  } catch (_) {
    return null;
  }
}

// 第一順位：教會歌詞庫
async function library(title, env, request) {
  const query = norm(title);

  // 未來可由授權後台將更新歌詞寫入 KV。
  if (env.HYMN_LIBRARY?.get) {
    try {
      const song = await env.HYMN_LIBRARY.get(
        'song:' + query, 'json'
      );

      if (
        song &&
        song.enabled !== false &&
        good(song.lyrics)
      ) {
        return {
          found: true,
          lyrics: song.lyrics,
          source: '教會歌詞庫（更新版）'
        };
      }
    } catch (_) {}
  }

  // 目前直接讀取 GitHub 部署的靜態歌詞庫
  try {
    const url = new URL(
      '/lyrics-db/catalog.json',
      request.url
    );

    const file = await env.ASSETS.fetch(
      new Request(url.href)
    );

    if (!file.ok) return null;

    const db = await file.json();

    if (
      db.schema_version !== 1 ||
      !Array.isArray(db.songs)
    ) {
      return null;
    }

    const rows = db.songs.filter(x =>
      x.active !== false &&
      [
        x.title,
        ...(Array.isArray(x.aliases) ? x.aliases : [])
      ].some(n => norm(n) === query)
    );

    rows.sort((a, b) =>
      Number(b.preferred === true) -
      Number(a.preferred === true) ||
      (b.import_priority || 0) -
      (a.import_priority || 0)
    );

    const song = rows.find(x => good(x.lyrics));

    return song ? {
      found: true,
      lyrics: song.lyrics,
      source: '教會 Word 歌詞庫'
    } : null;
  } catch (_) {
    return null;
  }
}

// 第二順位：台灣聖經網
async function taiwan(title) {
  const search = encodeURIComponent(title);
  const base = 'https://taiwanbible.com';

  const urls = [
    `${base}/web/lyrics/search.jsp?keyword=${search}`,
    `${base}/web/lyrics/search.jsp?key=${search}`,
    `${base}/web/lyrics/search.jsp?word=${search}`,
    `${base}/m/lyrics/search.jsp?keyword=${search}`
  ];

  const pages = await Promise.all(
    urls.map(u => getHtml(u, 6000))
  );

  const candidates = [];

  for (const html of pages.filter(Boolean)) {
    for (const m of html.matchAll(
      /<a\b([^>]*)>([\s\S]*?)<\/a>/gi
    )) {
      const href = unescapeHtml(
        m[1].match(/href\s*=\s*["']([^"']+)["']/i)?.[1] || ''
      );

      if (
        norm(asText(m[2])) !== norm(title) ||
        !/view\.jsp\?[^"']*\bID=\d+/i.test(href)
      ) continue;

      try {
        const u = new URL(href, base);
        if (
          u.hostname === 'taiwanbible.com' &&
          u.pathname === '/web/lyrics/view.jsp'
        ) {
          candidates.push(u.href);
        }
      } catch (_) {}
    }
  }

  for (const url of [...new Set(candidates)].slice(0, 5)) {
    const html = await getHtml(url);
    if (!html) continue;

    const lines = asText(html)
      .split(/\r?\n/)
      .map(x => x.trim())
      .filter(Boolean);

    const i = lines.findIndex((line, n) =>
      norm(line) === norm(title) &&
      lines.slice(n + 1, n + 5)
        .some(v => /^專輯\s*[:：]/.test(v))
    );

    if (i < 0) continue;

    const lyrics = [];

    for (const line of lines.slice(i + 1)) {
      if (/^(?:加到我的詩歌本|EMAIL歌詞|製作投影片|本詩歌資料庫編號|我有本詩歌|請注意!)/i.test(line)) {
        break;
      }

      if (/^(?:專輯|歌名|曲名|作詞|作曲|上傳者|歌手)\s*[:：]/.test(line)) {
        continue;
      }

      if (line.length < 240) lyrics.push(line);
    }

    if (good(lyrics.join('\n'))) {
      return {
        found: true,
        lyrics: lyrics.join('\n'),
        source: '台灣聖經網',
        sourceUrl: url
      };
    }
  }

  return null;
}

// 第三順位：讚美之泉
async function sop(title) {
  const html = await getHtml(
    'https://sop.org/songs/',
    15000
  );

  if (!html) return null;

  for (const row of html.matchAll(
    /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
  )) {
    const cols = [...row[1].matchAll(
      /<td\b[^>]*>([\s\S]*?)<\/td>/gi
    )].map(x => asText(x[1]).trim());

    if (
      cols.length >= 7 &&
      norm(cols[0].split('\n')[0]) === norm(title) &&
      good(cols[6])
    ) {
      return {
        found: true,
        lyrics: cols[6],
        source: '讚美之泉',
        sourceUrl: 'https://sop.org/songs/'
      };
    }
  }

  return null;
}

// Cloudflare Pages Advanced Mode
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== '/api/hymn-search') {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== 'GET') {
      return response({
        found: false,
        error: 'Method not allowed'
      }, 405);
    }

    const title = (
      url.searchParams.get('title') || ''
    ).trim();

    const source = url.searchParams.get('source');

    if (
      !title ||
      title.length > 100 ||
      !['1', '2', '3'].includes(source)
    ) {
      return response({
        found: false,
        error: 'Invalid request'
      }, 400);
    }

    try {
      const found = source === '1'
        ? await library(title, env, request)
        : source === '2'
          ? await taiwan(title)
          : await sop(title);

      return response(found || { found: false });
    } catch (e) {
      console.error('Lyrics search error', String(e));

      return response({
        found: false,
        error: '來源暫時無法讀取'
      });
    }
  }
};
