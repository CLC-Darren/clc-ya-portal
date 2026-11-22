// 首頁影片上傳測試：對齊目前流程（/api/home-video-upload → clc-assets 固定路徑 videos/ya/home-background.mp4）。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../_worker.js', import.meta.url), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const site = 'https://clc-ya-portal.pages.dev';
const apiPath = 'https://api.github.com/repos/CLC-Darren/clc-assets/contents/videos/ya/home-background.mp4';
const sha = 'a'.repeat(40);
const mp4 = Buffer.alloc(128, 42);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
// 假的 Firebase ID token（只解析 payload，不驗簽）；Firestore 查詢在下方模擬成啟用中的 admin。
const idToken = (role = 'admin', origin = site) => ({
  origin,
  authorization: 'Bearer ' + [{ alg: 'RS256' }, {
    email: 'tester@example.com', email_verified: true, aud: 'clc-ya-portal',
    iss: 'https://securetoken.google.com/clc-ya-portal', exp: Math.floor(Date.now() / 1000) + 3600
  }].map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).concat('sig').join('.'),
  'x-test-role': role
});

async function upload({ env = {}, existing = 200, existingSha = sha, put = 201, method = 'POST', size = mp4.length, role = 'admin', origin = site } = {}) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).startsWith('https://firestore.googleapis.com/')) {
      return json({ fields: { role: { stringValue: role }, active: { booleanValue: true } } });
    }
    const body = options.body ? await new Response(options.body).text() : '';
    calls.push({ url: String(url), method: options.method || 'GET', body });
    if ((options.method || 'GET') === 'GET') return existing === 200 ? json({ sha: existingSha }) : json({}, existing);
    return json({}, put);
  };
  const request = new Request(site + '/api/home-video-upload', {
    method,
    headers: { ...idToken(role, origin), 'x-home-video-size': String(size) },
    body: method === 'POST' ? mp4.toString('base64') : undefined
  });
  const result = await worker.fetch(request, { GITHUB_ASSETS_TOKEN: 'test-token', ASSETS: { fetch: async () => new Response('asset') }, ...env });
  return { result, data: await result.json(), calls };
}

test('上傳到 clc-assets 固定路徑並帶舊 sha 覆蓋', async () => {
  const { result, data, calls } = await upload();
  assert.equal(result.status, 200);
  assert.equal(data.videoPath, 'https://raw.githubusercontent.com/CLC-Darren/clc-assets/main/videos/ya/home-background.mp4');
  const putCall = calls.find(c => c.method === 'PUT');
  assert.equal(putCall.url, apiPath);
  const body = JSON.parse(putCall.body);
  assert.equal(body.sha, sha);
  assert.equal(body.content, mp4.toString('base64'));
});

test('檔案不存在時新建，不帶 sha', async () => {
  const { result, calls } = await upload({ existing: 404 });
  assert.equal(result.status, 200);
  assert.equal(JSON.parse(calls.find(c => c.method === 'PUT').body).sha, undefined);
});

test('沒有 Token 回 503，不呼叫 GitHub', async () => {
  const { result, calls } = await upload({ env: { GITHUB_ASSETS_TOKEN: '' } });
  assert.equal(result.status, 503);
  assert.equal(calls.length, 0);
});

test('非本站來源或非 admin 回 403，不呼叫 GitHub', async () => {
  for (const opts of [{ origin: 'https://evil.test' }, { role: 'viewer' }]) {
    const { result, calls } = await upload(opts);
    assert.equal(result.status, 403);
    assert.equal(calls.length, 0);
  }
});

test('只接受 POST', async () => {
  assert.equal((await upload({ method: 'GET' })).result.status, 405);
});

test('大小無效或超過 50 MB 被擋下', async () => {
  assert.equal((await upload({ size: 0 })).result.status, 413);
  assert.equal((await upload({ size: 50 * 1024 * 1024 + 1 })).result.status, 413);
});

test('GitHub 錯誤回 502', async () => {
  assert.equal((await upload({ existing: 403 })).result.status, 502);
  assert.equal((await upload({ existingSha: 'not-a-sha' })).result.status, 502);
  assert.equal((await upload({ put: 409 })).result.status, 502);
});
