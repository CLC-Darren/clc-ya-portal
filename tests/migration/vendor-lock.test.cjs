// 平台搬遷 M2：vendored 共用檔必須與 migration/shared-engines-lock.json 的 git blob SHA 一致（不連網）
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const lockFile = path.join(root, 'migration/shared-engines-lock.json');
const sha = b => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');

test('vendored shared files match lock', { skip: !fs.existsSync(lockFile) }, () => {
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  assert.match(lock.revision, /^[0-9a-f]{40}$/);
  for (const f of lock.files) {
    assert.ok(!f.path.split('/').includes('..'), f.path);
    const p = path.join(root, f.path);
    assert.ok(fs.existsSync(p), 'missing ' + f.path);
    assert.equal(sha(fs.readFileSync(p)), f.sha, f.path);
  }
});

test('index.html loads every vendored file locally', { skip: !fs.existsSync(lockFile) }, () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  for (const f of lock.files) {
    if (!/\.(js|css)$/.test(f.path)) continue;
    assert.ok(!html.includes('https://clc-dx04.pages.dev/' + f.path), 'still remote: ' + f.path);
  }
});
