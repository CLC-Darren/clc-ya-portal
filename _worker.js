
/*
  CLC YA 詩歌搜尋後端
  1. 教會 Word 歌詞庫（含模糊 / 同音 / 台灣口音搜尋）
  2. 台灣聖經網
  3. 讚美之泉
*/

// 與 import_word_lyrics.py 的 VARIANTS 必須一致。
const VARIANTS = {
  '祢': '你', '袮': '你', '妳': '你',
  '祂': '他', '她': '他', '牠': '他',
  '臺': '台', '裏': '裡', '着': '著', '爲': '為'
};
const VARIANT_RE = new RegExp('[' + Object.keys(VARIANTS).join('') + ']', 'g');
const applyVariants = s => s.replace(VARIANT_RE, c => VARIANTS[c]);

const norm = s => applyVariants(String(s || '').normalize('NFKC').toLowerCase())
  .replace(/[^\p{L}\p{N}]+/gu, '');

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

// 歌詞庫、ZIP、腳本與設定檔只給 Worker 內部讀取，不可由瀏覽器直接下載。
const BLOCKED_PATHS = [
  /^\/lyrics-db(\/|$)/i,
  /\.(zip|py|yml|yaml)$/i,
  /^\/(functions|\.github)(\/|$)/i,
  /^\/firestore\.rules$/i
];

const isBlockedPath = pathname => {
  let p = pathname;
  try { p = decodeURIComponent(pathname); } catch (_) {}
  return BLOCKED_PATHS.some(re => re.test(p));
};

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

// ---------------------------------------------------------------------------
// 靜態資料快取：同一個 Worker 實例內 5 分鐘不重複讀取歌詞庫 / 索引。
// ---------------------------------------------------------------------------
const assetCache = {};

async function assetJson(path, env, request, ttl = 300000) {
  const hit = assetCache[path];
  if (hit && Date.now() - hit.t < (hit.v ? ttl : 60000)) return hit.v;
  let value = null;
  try {
    if (env?.ASSETS?.fetch) {
      const r = await env.ASSETS.fetch(new Request(new URL(path, request.url).href));
      if (r.ok) value = await r.json();
    }
  } catch (_) {}
  assetCache[path] = { t: Date.now(), v: value };
  return value;
}

// ---------------------------------------------------------------------------
// 模糊搜尋：完全相同 > 開頭 > 包含 > 同音 > 台灣口音近似音 > 部分字相同 / 相似度
// ---------------------------------------------------------------------------
const CJK_RE = /[㐀-鿿]/;

// 台灣口音近似音：zh/ch/sh→z/c/s、l→n、fu→hu、-ing→-in、-eng→-en。
const fuzzySyllable = s => s
  .replace(/^zh/, 'z').replace(/^ch/, 'c').replace(/^sh/, 's')
  .replace(/^l/, 'n').replace(/^fu/, 'hu')
  .replace(/ing$/, 'in').replace(/eng$/, 'en');

async function pinyinContext(env, request) {
  const data = await assetJson('/lyrics-db/pinyin-map.json', env, request, 3600000);
  const map = data?.schema_version === 1 && data.map ? data.map : {};
  let valid = assetCache.__validSyllables;
  if (!valid || assetCache.__validFor !== data) {
    valid = new Set();
    for (const v of Object.values(map)) for (const r of v.split(',')) valid.add(r);
    assetCache.__validSyllables = valid;
    assetCache.__validFor = data;
  }
  return { map, valid };
}

// 將輸入的拼音（可連寫，如 shenbenweida）切成音節。
function segmentPinyin(token, valid) {
  const memo = new Map();
  const go = i => {
    if (i === token.length) return [];
    if (memo.has(i)) return memo.get(i);
    for (let len = Math.min(6, token.length - i); len >= 1; len--) {
      const part = token.slice(i, i + len);
      if (valid.has(part)) {
        const rest = go(i + len);
        if (rest) { const out = [part, ...rest]; memo.set(i, out); return out; }
      }
    }
    memo.set(i, null);
    return null;
  };
  return go(0);
}

function buildQuery(q, ctx) {
  const raw = applyVariants(String(q).normalize('NFKC').toLowerCase());
  const sets = [];
  for (const m of raw.matchAll(/[㐀-鿿]|[a-z]+|[0-9]+/g)) {
    const t = m[0];
    if (CJK_RE.test(t)) {
      sets.push(ctx.map[t] ? ctx.map[t].split(',') : [t]);
    } else if (/^[a-z]+$/.test(t)) {
      const seg = ctx.valid.size ? segmentPinyin(t, ctx.valid) : null;
      if (seg) seg.forEach(s => sets.push([s])); else sets.push([t]);
    } else {
      sets.push([t]);
    }
  }
  return {
    text: norm(q),
    exact: sets,
    fuzzy: sets.map(a => [...new Set(a.map(fuzzySyllable))])
  };
}

const matchAt = (S, T, off) => S.every((alts, j) => alts.includes(T[off + j]));

function syllableMatch(S, T) {
  if (!S.length || !T.length) return null;
  if (S.length <= T.length && matchAt(S, T, 0)) {
    return S.length === T.length ? 'whole' : 'prefix';
  }
  for (let off = 1; off + S.length <= T.length; off++) {
    if (matchAt(S, T, off)) return 'sub';
  }
  if (S.length >= 2) {
    let j = 0;
    for (const t of T) if (j < S.length && S[j].includes(t)) j++;
    if (j === S.length) return 'subseq';
  }
  return null;
}

function bigrams(items) {
  const out = new Map();
  for (let i = 0; i < items.length - 1; i++) {
    const k = items[i] + '\u0001' + items[i + 1];
    out.set(k, (out.get(k) || 0) + 1);
  }
  return out;
}

function dice(a, b) {
  let total = 0, overlap = 0;
  for (const v of a.values()) total += v;
  for (const v of b.values()) total += v;
  if (!total) return 0;
  for (const [k, v] of a) if (b.has(k)) overlap += Math.min(v, b.get(k));
  return (2 * overlap) / total;
}

const isSubsequence = (needle, hay) => {
  let j = 0;
  for (const c of hay) if (j < needle.length && c === needle[j]) j++;
  return j === needle.length;
};

function scoreName(query, name) {
  const q = query.text, t = name.text;
  let best = 0;
  const take = n => { if (n > best) best = n; };
  const gap = Math.min(Math.abs(t.length - q.length), 50);

  if (q && t) {
    if (t === q) take(1000);
    else if (t.startsWith(q)) take(900 - gap);
    else if (t.includes(q)) take(800 - gap);
    else if (q.length >= 3 && t.length >= 3 && q.includes(t)) take(650 - Math.min(q.length - t.length, 50));
    if (q.length >= 2 && [...q].length === q.length && isSubsequence([...q], [...t])) take(600 - gap);
  }

  const ex = syllableMatch(query.exact, name.exact);
  if (ex) take({ whole: 850, prefix: 760, sub: 700, subseq: 560 }[ex] - gap);
  const fz = syllableMatch(query.fuzzy, name.fuzzy);
  if (fz) take({ whole: 640, prefix: 580, sub: 540, subseq: 420 }[fz] - gap);

  if (best >= 400 || q.length < 2) return best;

  // 部分相同：字詞重疊或相似度達門檻才列出。
  const qChars = [...new Set([...q])];
  const tChars = new Set([...t]);
  if (qChars.length >= 3) {
    const coverage = qChars.filter(c => tChars.has(c)).length / qChars.length;
    if (coverage >= 0.67) take(200 + 100 * coverage);
  }
  const textDice = dice(bigrams([...q]), bigrams([...t]));
  if (textDice >= 0.4) take(250 + 250 * textDice);
  if (query.fuzzy.length >= 2 && name.fuzzy.length >= 2) {
    const sylDice = dice(bigrams(query.fuzzy.map(a => a[0])), bigrams(name.fuzzy));
    if (sylDice >= 0.5) take(200 + 200 * sylDice);
  }
  return best;
}

function prepareIndex(index) {
  if (index.__prepared) return index.__prepared;
  index.__prepared = index.songs.map(song => ({
    id: song.i,
    category: song.c || '',
    names: song.n.map((n, k) => {
      const exact = String(song.p?.[k] || '').split(' ').filter(Boolean);
      return { title: n, text: norm(n), exact, fuzzy: exact.map(fuzzySyllable) };
    })
  }));
  return index.__prepared;
}

async function suggestSongs(q, env, request) {
  let index = await assetJson('/lyrics-db/index.json', env, request);
  if (index?.schema_version !== 1 || !Array.isArray(index.songs)) {
    // 舊匯入流程只產生 catalog.json 時仍可依歌名 / 英文文字提供建議；
    // 拼音與同音比對要等新版 Actions 產生 index.json / pinyin-map.json 才會啟用。
    const catalog = await readCatalog(env, request);
    if (!catalog) return [];
    const grouped = new Map();
    for (const song of catalog.songs) {
      if (song.active === false || !good(song.lyrics)) continue;
      const k = norm(song.title);
      if (!grouped.has(k) || (song.preferred === true && grouped.get(k).preferred !== true)) grouped.set(k, song);
    }
    index = {schema_version: 1, songs: [...grouped.values()].map(song => ({
      i: song.id, n: [song.title, ...(song.aliases || [])], c: song.category || '', p: []
    }))};
  }
  const ctx = await pinyinContext(env, request);
  const query = buildQuery(q, ctx);
  if (!query.text && !query.exact.length) return [];

  const results = [];
  for (const song of prepareIndex(index)) {
    let best = 0, hit = 0;
    song.names.forEach((name, k) => {
      const s = scoreName(query, name) - (k === 0 ? 0 : 5);
      if (s > best) { best = s; hit = k; }
    });
    if (best >= 150) {
      results.push({
        id: song.id,
        title: song.names[0].title,
        matchedName: song.names[hit].title,
        category: song.category,
        score: Math.round(best)
      });
    }
  }
  results.sort((a, b) => b.score - a.score || a.title.length - b.title.length);
  return results.slice(0, 12).map(r => ({ ...r, exact: r.score >= 1000 }));
}

// ---------------------------------------------------------------------------
// 第一順位：教會歌詞庫
// ---------------------------------------------------------------------------
async function readCatalog(env, request) {
  const db = await assetJson('/lyrics-db/catalog.json', env, request);
  return db?.schema_version === 1 && Array.isArray(db.songs) ? db : null;
}

async function libraryById(id, env, request) {
  const db = await readCatalog(env, request);
  const song = db?.songs.find(x => x.id === id && x.active !== false && good(x.lyrics));
  return song ? {
    found: true,
    lyrics: song.lyrics,
    title: song.title,
    source: '教會 Word 歌詞庫'
  } : null;
}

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

  const db = await readCatalog(env, request);
  if (!db) return null;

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
    title: song.title,
    lyrics: song.lyrics,
    source: '教會 Word 歌詞庫'
  } : null;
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

// 第三順位：讚美之泉（歌曲總表頁面很大，10 分鐘內共用同一份）
let sopPage = { t: 0, html: null };

async function sop(title) {
  if (!sopPage.html || Date.now() - sopPage.t > 600000) {
    const fresh = await getHtml('https://sop.org/songs/', 15000);
    if (fresh) sopPage = { t: Date.now(), html: fresh };
  }
  const html = sopPage.html;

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

    if (isBlockedPath(url.pathname)) {
      return new Response('Not found', { status: 404 });
    }

    if (url.pathname === '/api/hymn-health') {
      const catalog = await readCatalog(env, request);
      const idx = await assetJson('/lyrics-db/index.json', env, request);
      const py = await assetJson('/lyrics-db/pinyin-map.json', env, request);
      return response({
        ok: !!catalog,
        catalogCount: catalog?.songs?.length || 0,
        suggestionsReady: Array.isArray(idx?.songs),
        pinyinReady: !!py?.map,
        message: catalog ? '教會歌詞庫已載入' : '歌詞庫尚未部署：請先執行 import-lyrics Actions'
      }, catalog ? 200 : 503);
    }

    if (url.pathname === '/api/hymn-suggest') {
      if (request.method !== 'GET') {
        return response({ items: [], error: 'Method not allowed' }, 405);
      }
      const q = (url.searchParams.get('q') || '').trim();
      if (!q || q.length > 60) return response({ items: [] });
      try {
        return response({ items: await suggestSongs(q, env, request) });
      } catch (e) {
        console.error('Lyrics suggest error', String(e));
        return response({ items: [], error: '搜尋索引暫時無法讀取' });
      }
    }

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

    const id = (url.searchParams.get('id') || '').trim();
    const source = url.searchParams.get('source');
    const byId = source === '1' && /^[a-f0-9]{24}$/.test(id);

    if (
      (!title && !byId) ||
      title.length > 100 ||
      !['1', '2', '3'].includes(source)
    ) {
      return response({
        found: false,
        error: 'Invalid request'
      }, 400);
    }

    try {
      const found = byId
        ? await libraryById(id, env, request)
        : source === '1'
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
