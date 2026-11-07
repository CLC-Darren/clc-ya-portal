// Cloudflare Pages advanced mode: same-origin hymn lookup.
// _worker.js is used deliberately to avoid conflict with Firebase functions/index.js.
// All non-API paths pass through unchanged to Cloudflare static assets.
// No credentials, no open proxy, no persistent storage of third-party lyrics.
const CHRISTIAN_STUDY = 'https://www.christianstudy.com';
const INDEX_STROKES = Array.from({ length: 32 }, (_, i) => i + 1);
const COMMON_STROKES = {
  '一':1,'十':2,'大':3,'天':4,'主':5,'以':5,'永':5,'全':6,'有':6,'你':7,'我':7,
  '奇':8,'祢':9,'神':9,'耶':9,'信':9,'恩':10,'唯':11,'深':11,'最':12,'喜':12,
  '聖':13,'愛':13,'榮':14,'讚':26
};
const REMOTE_TIMEOUT = 6500;

function response(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}
function normalizeTitle(text) {
  return String(text || '').normalize('NFKC').replace(/[〖〗【】《》「」『』\s\u200B\uFEFF]/g, '')
    .replace(/\[(?:國語|粵語|简谱|簡譜|和弦|和絃|繁體|简体)\]$/ig, '')
    .replace(/[，。！？、：:,.!?·•\-]/g, '').toLowerCase();
}
function decodeEntities(s) {
  const named = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', mdash:'—', ndash:'–', lsquo:'‘', rsquo:'’', ldquo:'“', rdquo:'”' };
  return String(s || '').replace(/&(#(?:x[0-9a-f]+|[0-9]+)|[a-z]+);/gi, (all, code) => {
    if (code[0] === '#') {
      const cp = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : all;
    }
    return named[code.toLowerCase()] ?? all;
  });
}
function textOnly(html) {
  return decodeEntities(String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(?:script|style|noscript)\b[^>]*>[\s\S]*?<\/(?:script|style|noscript)\s*>/gi, '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|div|tr|td|li|h[1-6]|center|blockquote)\s*>/gi, '\n')
    .replace(/<\/(?:table|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' '));
}
async function getRemote(url, context, opts = {}) {
  const allowed = new Set(['www.christianstudy.com', 'christianstudy.com', 'www.youtube.com',
    'lrclib.net', 'www.churchinmarlboro.org', 'cnbbooks.com']);
  const u = new URL(url);
  if (u.protocol !== 'https:' || !allowed.has(u.hostname)) return null;
  const key = new Request(u.href, { method: 'GET' });
  const cache = opts.cache && typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    const found = await cache.match(key).catch(() => null);
    if (found) return found.text();
  }
  let res;
  try {
    res = await fetch(u.href, { headers: { Accept: 'text/html,application/json;q=0.9,*/*;q=0.7' },
      redirect: 'follow', signal: AbortSignal.timeout(opts.timeout || REMOTE_TIMEOUT) });
  } catch (_) { return null; }
  if (!res.ok) return null;
  const finalURL = new URL(res.url || u.href);
  if (!allowed.has(finalURL.hostname)) return null;
  const contentLength = Number(res.headers.get('content-length') || 0);
  if (contentLength > 3_000_000) return null;
  const ab = await res.arrayBuffer().catch(() => null);
  if (!ab || ab.byteLength > 3_000_000) return null;
  const bytes = new Uint8Array(ab);
  const label = (res.headers.get('content-type') || '').match(/charset\s*=\s*['"]?([\w-]+)/i)?.[1];
  const ascii = new TextDecoder('windows-1252').decode(bytes.slice(0, 2000));
  const metaLabel = ascii.match(/charset\s*=\s*['"]?([\w-]+)/i)?.[1];
  let txt = '';
  try { txt = new TextDecoder(label || metaLabel || 'utf-8', { fatal: true }).decode(bytes); }
  catch (_) {
    for (const enc of ['utf-8', 'big5', 'gb18030']) {
      try { txt = new TextDecoder(enc, { fatal: true }).decode(bytes); break; } catch (_) {}
    }
  }
  if (!txt) return null;
  if (cache && res.status === 200 && txt.length > 100) {
    const put = cache.put(key, new Response(txt, { headers: { 'Cache-Control': 'public, max-age=86400' } }));
    context.waitUntil?.(put.catch(() => {}));
  }
  return txt;
}
function findIndexEntries(html, title) {
  const matches = [];
  const target = normalizeTitle(title);
  const rx = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(rx)) {
    const href = m[1].match(/\bhref\s*=\s*['"]([^'"]+)['"]/i)?.[1]
      || m[1].match(/\bhref\s*=\s*([^\s>]+)/i)?.[1];
    if (!href || !/data\/hymns\/text\//i.test(href)) continue;
    const name = normalizeTitle(textOnly(m[2]));
    if (name !== target && !name.startsWith(target + '[') && !name.startsWith(target + '(')) continue;
    let url;
    try { url = new URL(decodeEntities(href), CHRISTIAN_STUDY).href; } catch (_) { continue; }
    if (!url.startsWith(CHRISTIAN_STUDY + '/data/hymns/text/')) continue;
    if (!matches.some(v => v.url === url)) matches.push({ url, name });
  }
  return matches;
}
function extractChristianLyrics(html, title) {
  const plain = textOnly(html);
  const lines = plain.split('\n').map(v => v.trim().replace(/\s{2,}/g,' ')).filter(Boolean);
  let titleIndex = lines.findIndex(v => normalizeTitle(v).includes(normalizeTitle(title)) && (v.includes('〖') || v.includes('【')));
  if (titleIndex < 0) titleIndex = lines.findIndex(v => normalizeTitle(v) === normalizeTitle(title));
  if (titleIndex < 0 || titleIndex > 12) return null;
  const output = [];
  for (let i = titleIndex + 1; i < lines.length && output.length < 45; i++) {
    const s = lines[i];
    if (/^(版權屬|版權所有|copyright\b|著作權|本頁更新|返回上一頁|查詢：|瀏覽人數|©)/i.test(s)) break;
    if (/^(詩集|詞|曲|作詞|作曲|編曲|原唱|演唱|收錄|出版|製作|歌詞提供|簡譜|midi|下載|試聽|即聽)\s*[:：]/i.test(s)) continue;
    if (/^(試聽|即聽|返回|上一頁|首頁|Image)$/i.test(s) || s === '\u001a') continue;
    if (s.length > 250) continue;
    output.push(s.replace(/\u001a/g, '').trim());
  }
  const lyrics = output.join('\n').trim();
  return lyrics.length >= 22 && output.length >= 2 ? lyrics : null;
}
async function christianStudy(title, context) {
  const first = title.charAt(0);
  const guess = COMMON_STROKES[first];
  const order = guess ? [guess, ...INDEX_STROKES.filter(n => n !== guess)] : INDEX_STROKES;
  // Try the expected stroke first. For uncommon initial characters, scan remaining indices in small batches.
  const groups = guess ? [[guess], ...Array.from({length: Math.ceil((order.length - 1) / 6)}, (_, i) => order.slice(1 + i*6, 1 + (i+1)*6))]
    : Array.from({length: Math.ceil(order.length / 6)}, (_, i) => order.slice(i*6, (i+1)*6));
  for (const group of groups) {
    const results = await Promise.all(group.map(async n => {
      const html = await getRemote(`${CHRISTIAN_STUDY}/hymns_stroke_${n}.html`, context, { cache:true, timeout:5000 });
      return html ? findIndexEntries(html, title) : [];
    }));
    const candidates = results.flat().slice(0, 6);
    for (const c of candidates) {
      const page = await getRemote(c.url, context, { cache:true });
      if (!page) continue;
      const lyrics = extractChristianLyrics(page, title);
      if (lyrics) return { lyrics, source:'christianstudy.com', sourceUrl:c.url };
    }
  }
  return null;
}
function jsonStringValue(text, key) {
  const rx = new RegExp('"' + key + '"\\s*:\\s*("(?:\\\\.|[^"\\\\])*")');
  const m = text.match(rx);
  try { return m ? JSON.parse(m[1]) : ''; } catch (_) { return ''; }
}
function extractVideoDescription(description, title) {
  let t = description.replace(/\r\n?/g, '\n');
  const i = t.search(/(?:^|\n)\s*(?:歌詞|Lyrics)\s*[:：]?\s*(?:\n|$)/i);
  if (i < 0) return null; // 避免把教會影片說明／講道大綱誤判成歌詞。
  t = t.slice(i).replace(/^(?:\s*歌詞|\s*lyrics)\s*[:：]?\s*/i, '');
  const lines = t.split('\n').map(s => s.trim()).filter(Boolean).filter(s =>
    !/https?:\/\/|www\.|@\w+|訂閱|按讚|追蹤|聯絡|電話|Facebook|Instagram|影片製作|製作團隊|copyright|版權|詞曲|錄音|混音|邀請/i.test(s)
    && s.length < 110);
  // Metadata and descriptions are not lyrics; only return when the description has multiple verse-like lines.
  if (lines.length < 3 || lines.filter(s => /[\u3400-\u9fff]/.test(s) && s.length >= 8).length < 3) return null;
  const body = lines.slice(0, 40).join('\n');
  return body.length >= 35 && !body.startsWith('歡迎') ? body : null;
}
async function changeLifeChannel(title, context) {
  const search = await getRemote(`https://www.youtube.com/@changelifechannel/search?query=${encodeURIComponent(title)}`, context);
  if (!search) return null;
  const ids = [...new Set([...search.matchAll(/"videoId"\s*:\s*"([\w-]{11})"/g)].map(m => m[1]))].slice(0, 5);
  for (const id of ids) {
    const html = await getRemote(`https://www.youtube.com/watch?v=${id}`, context, {timeout:4500});
    if (!html) continue;
    const name = jsonStringValue(html, 'title') || textOnly(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    if (!normalizeTitle(name).includes(normalizeTitle(title))) continue;
    const owner = jsonStringValue(html, 'ownerChannelName') || jsonStringValue(html, 'author');
    if (owner && !/change\s*life|行道會/i.test(owner)) continue;
    const description = jsonStringValue(html, 'shortDescription');
    if (!description) continue;
    const lyrics = extractVideoDescription(description, title);
    if (lyrics) return { lyrics, source:'YouTube (@changelifechannel)', sourceUrl:`https://www.youtube.com/watch?v=${id}` };
  }
  return null;
}
async function generalWeb(title, context) {
  // LRCLIB is the stable, documented, searchable public endpoint used by the original site.
  const raw = await getRemote(`https://lrclib.net/api/search?q=${encodeURIComponent(title)}`, context, {timeout:5500});
  if (raw) {
    try {
      const tracks = JSON.parse(raw);
      const match = Array.isArray(tracks) && tracks.find(t =>
        normalizeTitle(t.trackName) === normalizeTitle(title) && typeof t.plainLyrics === 'string' && t.plainLyrics.trim().length > 25);
      if (match) return { lyrics:match.plainLyrics.trim(), source:'全網歌詞資料庫 (LRCLIB)', sourceUrl:`https://lrclib.net/api/get/${encodeURIComponent(match.id)}` };
    } catch (_) {}
  }
  return null;
}
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const title = (url.searchParams.get('title') || '').trim();
  const source = url.searchParams.get('source');
  if (!title || title.length > 100 || !['1','2','3'].includes(source)) return response({ found:false, error:'請提供有效歌名及搜尋來源' }, 400);
  try {
    const out = source === '1' ? await christianStudy(title, context)
      : source === '2' ? await changeLifeChannel(title, context)
      : await generalWeb(title, context);
    return response(out ? { found:true, ...out } : { found:false });
  } catch (err) {
    console.error('Hymn source error:', source, String(err));
    return response({ found:false, error:'來源網站暫時無法讀取' });
  }
}

// In Pages advanced mode, this is the single request entrypoint. All other site
// paths (index.html, header.js, venue.html, icons, etc.) remain static assets.
export default {
  async fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/api/hymn-search') {
      if (request.method !== 'GET') return response({ found:false, error:'Method not allowed' }, 405);
      return onRequestGet({ request, waitUntil: p => ctx.waitUntil(p) });
    }
    return env.ASSETS.fetch(request);
  }
};
