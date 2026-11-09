
/*
  CLC YA 詩歌搜尋後端
  1. 教會歌詞庫：Firestore 後台最新版 + 靜態 Word 歌詞庫（含模糊 / 同音 / 台灣口音搜尋）
  2. 台灣聖經網（內建解析器）
  3. 讚美之泉（內建解析器）
  ※ 第 2、3 順位的「顯示順序 / 啟用」由前端依 Firestore hymn_sources 設定；
    Worker 只會抓取以上兩個寫死、已驗證的網站（SSRF 白名單），不會抓取管理員輸入的任意網址。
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
// V2：Firestore 後台歌詞（hymn_meta/index + hymn_songs/{id}）
// - 不需要任何伺服器密鑰：Worker 以公開 REST 讀取「索引」與「單首（依 ID）」。
// - Firestore Rules：hymn_songs 只允許 get（且 active == true），禁止 list；
//   hymn_meta/index 只含歌名 / 別名 / 分類 / ID，不含歌詞。
// - 任何失敗都不影響原有靜態歌詞庫（自動退回靜態資料）。
// ---------------------------------------------------------------------------
const FS_DEFAULT_PROJECT = 'clc-ya-portal';
const FS_DEFAULT_KEY = 'AIzaSyDAEOzDZQ4afNc4dWl2XuF9a-1x9Z1LeUA'; // 與 header.js 相同的公開 Web API Key
const BOOTSTRAP_ADMINS = ['darren710404@gmail.com', 'darren.lin@twclc.org'];
const FS_INDEX_TTL = 5000;   // 每 5 秒最多讀一次索引文件（1 次讀取）
const fsState = { idx: null, t: 0, error: '', lyrics: new Map(), merged: null };

const fsProject = env => env?.FIREBASE_PROJECT_ID || FS_DEFAULT_PROJECT;

function fsValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsValue);
  if ('mapValue' in v) return fsFields(v.mapValue.fields);
  return null;
}
const fsFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fsValue(v)]));

// 讀取單一文件。token 有值時以使用者身分讀取（由 Firestore Rules 實際驗證）。
async function fsDoc(path, env, request, { token = '', timeout = 6000 } = {}) {
  const key = env?.FIREBASE_API_KEY || FS_DEFAULT_KEY;
  const url = `https://firestore.googleapis.com/v1/projects/${fsProject(env)}/databases/(default)/documents/${path}?key=${encodeURIComponent(key)}`;
  const headers = { accept: 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  // 若 API Key 設有 HTTP referrer 限制，伺服器端請求需帶站台來源。
  try { headers.referer = new URL(request.url).origin + '/'; } catch (_) {}
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  if (r.status === 404) return { status: 404, data: null };
  if (!r.ok) return { status: r.status, data: null };
  const j = await r.json();
  return { status: 200, data: fsFields(j.fields) };
}

const entryOf = e => ({
  id: String(e.i || ''),
  title: String(e.t || ''),
  aliases: Array.isArray(e.a) ? e.a.map(String) : [],
  category: String(e.c || ''),
  note: String(e.m || ''),
  charCount: Number(e.lc) || 0,
  active: e.on === true,
  baseId: e.b ? String(e.b) : '',
  baseTitle: e.bt ? String(e.bt) : '',
  v: Number(e.v) || 0
});

// 回傳 { songs:[entry], rev } 或 null（Firestore 無法讀取且沒有舊快取）。
async function firestoreIndex(env, request) {
  if (env?.HYMN_FIRESTORE === 'off') return null;
  const now = Date.now();
  if (fsState.idx && now - fsState.t < FS_INDEX_TTL) return fsState.idx;
  try {
    const r = await fsDoc('hymn_meta/index', env, request);
    if (r.status === 404) {
      fsState.idx = { songs: [], rev: 0 };
    } else if (r.status === 200) {
      const rev = Number(r.data?.rev) || 0;
      if (!fsState.idx || fsState.idx.rev !== rev || fsState.idx.songs.length !== (r.data?.songs || []).length) {
        fsState.idx = {
          rev,
          songs: (Array.isArray(r.data?.songs) ? r.data.songs : []).map(entryOf).filter(x => /^[a-f0-9]{24}$/.test(x.id) && x.title)
        };
      }
    } else {
      throw new Error('HTTP ' + r.status);
    }
    fsState.t = now;
    fsState.error = '';
  } catch (e) {
    fsState.error = String(e?.message || e).slice(0, 120);
    fsState.t = now - FS_INDEX_TTL + 1000; // 失敗時 1 秒後再試，並先沿用舊資料
  }
  return fsState.idx;
}

// 單首歌詞（依 ID）。以索引中的 v（更新時間）當快取鍵，後台一儲存就會重新讀取。
async function firestoreLyrics(entry, env, request) {
  const key = entry.id + ':' + entry.v;
  const hit = fsState.lyrics.get(key);
  if (hit) return hit;
  const r = await fsDoc('hymn_songs/' + entry.id, env, request);
  if (r.status !== 200 || !r.data || r.data.active !== true || !good(r.data.lyrics)) return null;
  const song = { id: entry.id, title: r.data.title || entry.title, lyrics: r.data.lyrics };
  if (fsState.lyrics.size > 300) fsState.lyrics.clear();
  fsState.lyrics.set(key, song);
  return song;
}

// 只遮蔽「同一筆 ID 被後台覆寫」的靜態歌曲。
// 新增同名、不同備註的歌曲要和原始版本並存，讓使用者在搜尋結果選擇。
function shadowSets(fsIdx) {
  const ids = new Set();
  for (const e of fsIdx?.songs || []) {
    ids.add(e.id);
    if (e.baseId) ids.add(e.baseId);
  }
  return { ids };
}

// 後台歌曲的拼音（與 pinyin-map.json 同一份對照表；多音字取第一個讀音）。
function nameSyllables(name, ctx) {
  const raw = applyVariants(String(name).normalize('NFKC').toLowerCase());
  const out = [];
  for (const m of raw.matchAll(/[㐀-鿿]|[a-z]+|[0-9]+/g)) {
    const t = m[0];
    out.push(CJK_RE.test(t) ? (ctx?.map?.[t] ? ctx.map[t].split(',')[0] : t) : t);
  }
  return out.join(' ');
}

// 靜態 index.json + 後台索引 → 合併後的搜尋索引（以快取避免每次重算）。
function mergeIndex(staticIdx, fsIdx, ctx) {
  if (!fsIdx || !fsIdx.songs.length) return staticIdx;
  const c = fsState.merged;
  if (c && c.s === staticIdx && c.f === fsIdx && c.c === ctx.map) return c.v;
  const { ids } = shadowSets(fsIdx);
  const songs = (staticIdx?.songs || []).filter(s => !ids.has(s.i));
  for (const e of fsIdx.songs) {
    if (!e.active) continue;
    const names = [e.title, ...e.aliases.filter(a => a && a !== e.title)];
    songs.push({ i: e.id, n: names, c: e.category, p: names.map(n => nameSyllables(n, ctx)),
      m: e.note, lc: e.charCount, fs: true });
  }
  const v = { schema_version: 1, songs };
  fsState.merged = { s: staticIdx, f: fsIdx, c: ctx.map, v };
  return v;
}

// ---------------------------------------------------------------------------
// 管理員專用 API：驗證方式 = 把使用者的 Firebase ID Token 轉交給 Firestore，
// 由 Firestore Security Rules 實際驗證簽章，並讀取自己的 admin_users 文件判斷角色。
// （不依賴前端 window.isAdmin，也不需要在 Worker 放任何私鑰。）
// ---------------------------------------------------------------------------
const b64urlText = s => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0)));
};

async function adminRole(request, env) {
  const m = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  const token = m[1];
  let p;
  try { p = JSON.parse(b64urlText(token.split('.')[1])); } catch (_) { return null; }
  const email = String(p.email || '').toLowerCase().trim();
  const project = fsProject(env);
  if (!email || p.email_verified !== true || p.aud !== project ||
      p.iss !== 'https://securetoken.google.com/' + project || !(p.exp * 1000 > Date.now())) return null;
  try {
    const r = await fsDoc('admin_users/' + encodeURIComponent(email), env, request, { token });
    if (r.status === 200) {
      const d = r.data || {};
      if (d.active === false || (d.email && d.email !== email)) return null;
      return d.role === 'admin' || d.role === 'viewer' ? d.role : null;
    }
    // 404：Token 已被 Firestore 接受，但沒有 admin_users 文件 → 只有初始管理員可通過。
    if (r.status === 404 && BOOTSTRAP_ADMINS.includes(email)) return 'admin';
  } catch (_) {}
  return null;
}

// 後台清單用：靜態歌詞庫的歌名 / 別名 / 分類（不含歌詞）。
async function adminStaticList(env, request) {
  const db = await readCatalog(env, request);
  if (!db) return { songs: [], total: 0, available: false };
  const best = new Map();
  const dupes = new Map();
  for (const song of db.songs) {
    if (song.active === false || !good(song.lyrics)) continue;
    const k = norm(song.title);
    dupes.set(k, (dupes.get(k) || 0) + 1);
    const cur = best.get(k);
    if (!cur || Number(song.preferred === true) > Number(cur.preferred === true) ||
        (Number(song.preferred === true) === Number(cur.preferred === true) && (song.import_priority || 0) > (cur.import_priority || 0))) {
      best.set(k, song);
    }
  }
  const songs = [...best.entries()].map(([k, s]) => ({
    id: s.id, title: s.title, aliases: Array.isArray(s.aliases) ? s.aliases : [],
    category: s.category || '', note: s.note || '', dupes: dupes.get(k) - 1
  }));
  return { songs, total: songs.length, available: true };
}

// ---------------------------------------------------------------------------
// 首頁背景影片：管理員選檔 -> 本站 Worker 安全代理 -> GitHub repo 同一路徑覆寫。
// GitHub Token 僅存在 Cloudflare Pages 加密 Secret，絕不傳回前端。
// 接收瀏覽器已編碼的 Base64，以串流封裝成 GitHub JSON，避免在 Workers Free
// 10ms CPU 限額內對 10 MiB 的影片重新編碼。
// ---------------------------------------------------------------------------
const HOME_VIDEO_MAX_SIZE = 10 * 1024 * 1024;
const HOME_VIDEO_REPO_API = 'https://api.github.com/repos/CLC-Darren/clc-ya-portal/contents/home-background.mp4';
const HOME_VIDEO_BRANCH = 'main';
const HOME_VIDEO_MAX_BASE64 = Math.ceil(HOME_VIDEO_MAX_SIZE / 3) * 4;

function githubVideoHeaders(token) {
  return {
    authorization: 'Bearer ' + token,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'CLC-YA-home-background-video',
  };
}

function videoCommitStream(base64Body, beginning, ending, expectedLength) {
  const reader = base64Body.getReader();
  const encoder = new TextEncoder();
  let stage = 0;
  let size = 0;
  let first = '';
  return new ReadableStream({
    async pull(controller) {
      try {
        if (stage === 0) {
          stage = 1;
          controller.enqueue(encoder.encode(beginning));
          return;
        }
        if (stage === 1) {
          const { done, value } = await reader.read();
          if (done) {
            if (size !== expectedLength || first.length < 24) throw new Error('Encoded MP4 data invalid');
            stage = 2;
            controller.enqueue(encoder.encode(ending));
            return;
          }
          size += value.byteLength;
          if (size > expectedLength || size > HOME_VIDEO_MAX_BASE64) throw new Error('Video exceeds maximum size');
          if (first.length < 24) {
            // 一般 MP4 第一個 box 為 ftyp；只需確認檔頭，避免上傳誤選的檔案。
            const needed = 24 - first.length;
            first += new TextDecoder().decode(value.subarray(0, needed));
            if (first.length >= 24) {
              if (!/^[A-Za-z0-9+/]{24}$/.test(first)) throw new Error('Invalid Base64 header');
              const binary = atob(first);
              if (binary.slice(4, 8) !== 'ftyp') throw new Error('Not an MP4 file');
            }
          }
          controller.enqueue(value);
          return;
        }
        controller.close();
        stage = 3;
      } catch (err) {
        controller.error(err);
        try { await reader.cancel(err); } catch (_) {}
      }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); } catch (_) {}
    }
  });
}

async function uploadHomeVideo(request, env) {
  if (request.method !== 'POST') return response({ error: '只接受 POST 上傳。' }, 405);
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return response({ error: '請從正式網站進行操作。' }, 403);
  }
  // 既有 adminRole 透過 Firestore + Firebase ID Token 驗證 Email 與管理員角色。
  const role = await adminRole(request, env);
  if (role !== 'admin') return response({ error: '只有已驗證 Email 的 Admin / Superuser 可以上傳。' }, 403);
  // 不接受停用或未標示 active=true 的動態管理員。
  try {
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const claims = JSON.parse(b64urlText(token.split('.')[1]));
    const email = String(claims.email || '').trim().toLowerCase();
    const r = await fsDoc('admin_users/' + encodeURIComponent(email), env, request, { token });
    if (r.status === 200 && !BOOTSTRAP_ADMINS.includes(email) && (r.data?.role !== 'admin' || r.data?.active !== true)) {
      return response({ error: '管理員權限已停用。' }, 403);
    }
    if (r.status === 404 && !BOOTSTRAP_ADMINS.includes(email)) {
      return response({ error: '管理員權限不存在。' }, 403);
    }
    if (r.status !== 200 && r.status !== 404) return response({ error: '無法確認管理員權限。' }, 503);
  } catch (_) { return response({ error: '無法確認登入權限。' }, 403); }

  if (!env.GITHUB_VIDEO_TOKEN) return response({ error: '尚未在 Cloudflare 設定 GITHUB_VIDEO_TOKEN Secret。' }, 503);
  const declaredSize = request.headers.get('x-home-video-size') || '';
  const rawLength = request.headers.get('content-length') || '';
  if (!/^\d+$/.test(declaredSize)) return response({ error: '影片大小資訊無效。' }, 400);
  const size = Number(declaredSize);
  if (size <= 0 || size > HOME_VIDEO_MAX_SIZE) return response({ error: '請使用不超過 10 MiB 的 MP4。' }, 413);
  const encodedLength = Math.ceil(size / 3) * 4;
  if (rawLength && (!/^\d+$/.test(rawLength) || Number(rawLength) !== encodedLength)) {
    return response({ error: '上傳資料大小不符。' }, 400);
  }
  if (!/^text\/plain\b/i.test(request.headers.get('content-type') || '') || !request.body) {
    return response({ error: '影片傳輸格式錯誤。' }, 415);
  }

  const apiUrl = HOME_VIDEO_REPO_API + '?ref=' + encodeURIComponent(HOME_VIDEO_BRANCH);
  const headers = githubVideoHeaders(env.GITHUB_VIDEO_TOKEN);
  try {
    // 先查舊檔 SHA。GitHub PUT 加上 SHA 即覆寫，不產生第二支影片。
    const existing = await fetch(apiUrl, { headers });
    let oldSha = '';
    if (existing.status === 200) {
      oldSha = String((await existing.json()).sha || '');
      if (!/^[a-f0-9]{40}$/.test(oldSha)) return response({ error: '無法取得 GitHub 原影片版本。' }, 502);
    } else if (existing.status !== 404) {
      return response({ error: '無法查詢 GitHub 影片（HTTP ' + existing.status + '）。請檢查 Token 的 Contents 權限。' }, 502);
    }
    const beginning = JSON.stringify({
      message: 'Update homepage background video via CLC YA admin',
      branch: HOME_VIDEO_BRANCH,
      ...(oldSha ? { sha: oldSha } : {}),
      content: ''
    });
    // JSON.stringify 後最後一定是 '"content":""}'；用串流在其中插入 Base64。
    const prefix = beginning.slice(0, -2);
    const suffix = '"}';
    const body = videoCommitStream(request.body, prefix, suffix, encodedLength);
    const uploaded = await fetch(HOME_VIDEO_REPO_API, {
      method: 'PUT',
      headers: { ...headers, 'content-type': 'application/json' },
      body,
      duplex: 'half'
    });
    if (!uploaded.ok) {
      const code = uploaded.status;
      const message = code === 401 || code === 403 ? 'GitHub Token 無效或缺少 Contents 寫入權限。'
        : code === 409 ? '影片剛被其他人更新，請重新儲存一次。'
          : code === 404 ? '找不到指定 GitHub Repository 或 main 分支。'
            : 'GitHub 更新失敗（HTTP ' + code + '）。';
      return response({ error: message }, 502);
    }
    return response({ ok: true, videoPath: '/home-background.mp4', deploying: true });
  } catch (error) {
    console.error('Home video upload failed', String(error?.message || error).slice(0, 180));
    return response({ error: '連線 GitHub 上傳失敗，請稍後重試。' }, 502);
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
    note: String(song.m || ''),
    charCount: Number(song.lc) || 0,
    names: song.n.map((n, k) => {
      const exact = String(song.p?.[k] || '').split(' ').filter(Boolean);
      return { title: n, text: norm(n), exact, fuzzy: exact.map(fuzzySyllable) };
    })
  }));
  return index.__prepared;
}

async function suggestSongs(q, env, request, sort = 'relevance') {
  let index = await assetJson('/lyrics-db/index.json', env, request);
  const fsIdx = await firestoreIndex(env, request);
  if (index?.schema_version !== 1 || !Array.isArray(index.songs)) {
    // 舊匯入流程只產生 catalog.json 時仍可依歌名 / 英文文字提供建議；
    // 拼音與同音比對要等新版 Actions 產生 index.json / pinyin-map.json 才會啟用。
    const catalog = await readCatalog(env, request);
    // V2：沒有靜態資料庫時，仍可搜尋後台新增的歌曲。
    if (!catalog && !fsIdx?.songs?.length) return [];
    const grouped = new Map();
    for (const song of (catalog?.songs || [])) {
      if (song.active === false || !good(song.lyrics)) continue;
      const k = norm(song.title);
      if (!grouped.has(k) || (song.preferred === true && grouped.get(k).preferred !== true)) grouped.set(k, song);
    }
    index = {schema_version: 1, songs: [...grouped.values()].map(song => ({
      i: song.id, n: [song.title, ...(song.aliases || [])], c: song.category || '', p: []
    }))};
  }
  const ctx = await pinyinContext(env, request);
  index = mergeIndex(index, fsIdx, ctx);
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
        note: song.note,
        charCount: song.charCount,
        score: Math.round(best)
      });
    }
  }
  // 字數只在伺服器端讀取靜態歌詞庫，API 只回傳長度，不回傳全庫歌詞。
  const catalogForLength = await readCatalog(env, request);
  const chars = new Map((catalogForLength?.songs || []).map(x => [x.id,
    [...String(x.lyrics || '').replace(/\s/gu, '')].length]));
  results.forEach(x => { if (!x.charCount) x.charCount = chars.get(x.id) || 0; });
  const stroke = new Intl.Collator('zh-Hans-u-co-stroke', { sensitivity: 'base' });
  const comparators = {
    'length-asc': (a, b) => a.charCount - b.charCount,
    'length-desc': (a, b) => b.charCount - a.charCount,
    'stroke-asc': (a, b) => stroke.compare(a.title, b.title),
    'stroke-desc': (a, b) => stroke.compare(b.title, a.title)
  };
  const compare = comparators[sort];
  results.sort((a, b) => compare ? compare(a, b) || b.score - a.score : b.score - a.score || a.title.length - b.title.length);
  // 同名版本一律保留在前面，不能被 12 筆截斷後只剩一個。
  const exact = results.filter(x => x.score >= 995);
  const rest = results.filter(x => x.score < 995);
  const display = [...exact, ...rest].slice(0, Math.max(12, exact.length));
  const titleCounts = new Map();
  for (const x of display) titleCounts.set(norm(x.title), (titleCounts.get(norm(x.title)) || 0) + 1);
  return display.map(x => ({ ...x,
    note: x.note || (titleCounts.get(norm(x.title)) > 1 ? '原始版' : ''),
    exact: x.score >= 995 }));
}

// ---------------------------------------------------------------------------
// 第一順位：教會歌詞庫
// ---------------------------------------------------------------------------
async function readCatalog(env, request) {
  const db = await assetJson('/lyrics-db/catalog.json', env, request);
  return db?.schema_version === 1 && Array.isArray(db.songs) ? db : null;
}

async function libraryById(id, env, request) {
  // V2：後台版本優先（含停用 = 隱藏）；找不到才回退靜態歌詞庫。
  const fsIdx = await firestoreIndex(env, request);
  const hit = fsIdx?.songs.find(e => e.id === id || e.baseId === id);
  if (hit) {
    if (!hit.active) return null;
    const song = await firestoreLyrics(hit, env, request);
    return song ? { found: true, lyrics: song.lyrics, title: song.title, note: hit.note || '', source: '教會歌詞庫（後台更新版）' } : null;
  }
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

  // V2：後台（Firestore）版本優先，依更新時間新到舊。
  const fsIdx = await firestoreIndex(env, request);
  const shadow = shadowSets(fsIdx);
  const mine = (fsIdx?.songs || [])
    .filter(e => e.active && [e.title, ...e.aliases].some(n => norm(n) === query))
    .sort((a, b) => b.v - a.v);
  for (const e of mine) {
    const song = await firestoreLyrics(e, env, request);
    if (song) return { found: true, title: song.title, lyrics: song.lyrics, source: '教會歌詞庫（後台更新版）' };
  }

  const db = await readCatalog(env, request);
  if (!db) return null;

  const rows = db.songs.filter(x =>
    x.active !== false &&
    !shadow.ids.has(x.id) &&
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

    if (url.pathname === '/api/home-video-upload') return uploadHomeVideo(request, env);

    if (url.pathname === '/api/hymn-health') {
      const catalog = await readCatalog(env, request);
      const idx = await assetJson('/lyrics-db/index.json', env, request);
      const py = await assetJson('/lyrics-db/pinyin-map.json', env, request);
      const fi = await firestoreIndex(env, request);
      return response({
        ok: !!catalog,
        catalogCount: catalog?.songs?.length || 0,
        suggestionsReady: Array.isArray(idx?.songs),
        pinyinReady: !!py?.map,
        firestoreReady: !!fi && !fsState.error,
        firestoreSongs: fi?.songs?.length || 0,
        firestoreActive: fi?.songs?.filter(x => x.active).length || 0,
        firestoreError: fsState.error || '',
        message: catalog ? '教會歌詞庫已載入' : '歌詞庫尚未部署：請先執行 import-lyrics Actions'
      }, catalog ? 200 : 503);
    }

    // V2：後台清單（靜態歌詞庫的歌名 / 別名 / 分類）。僅限已授權管理員 / 檢視者，不含歌詞。
    if (url.pathname === '/api/hymn-admin-list') {
      if (request.method !== 'GET') return response({ error: 'Method not allowed' }, 405);
      const role = await adminRole(request, env);
      if (!role) return response({ error: '需要管理員登入', songs: [] }, 401);
      return response({ role, ...(await adminStaticList(env, request)) });
    }

    if (url.pathname === '/api/hymn-suggest') {
      if (request.method !== 'GET') {
        return response({ items: [], error: 'Method not allowed' }, 405);
      }
      const q = (url.searchParams.get('q') || '').trim();
      if (!q || q.length > 60) return response({ items: [] });
      try {
        const sort = url.searchParams.get('sort') || 'relevance';
        return response({ items: await suggestSongs(q, env, request, sort) });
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
