/**
 * CLC YA 寄信程式（Google Apps Script）
 *
 * 用途：
 *   1. processMailJobs：每 5 分鐘處理 Firestore mail_jobs 佇列（後台「寄測試信」）。
 *   2. dailyDigest：每天 09:00（台灣時間）寄一封摘要給「接收每日審核摘要」的管理員：
 *        - 小組場地登記：待審核的申請
 *        - 歌詞：使用者送審、尚未通知過的新歌
 *
 * 必要條件：
 *   - 這份程式必須放在「有 Firebase 專案 clc-ya-portal 權限」的 Google 帳號（專案擁有者或編輯者）。
 *     程式用該帳號的身分讀寫 Firestore，所以不受網站的 Firestore 規則限制。
 *   - 寄件人就是這個 Google 帳號。
 *
 * 安裝：
 *   1. script.google.com 新增專案，貼上本檔（Code.gs）與 appsscript.json（專案設定 → 顯示「appsscript.json」）。
 *   2. 執行一次 setup()，依提示授權。它會建立兩個觸發條件（每 5 分鐘、每天 09:00），並先跑一次檢查。
 *   3. 舊的寄信專案請先刪除觸發條件，避免重複寄信。
 */

const PROJECT_ID = 'clc-ya-portal';
const SITE_URL = 'https://clc-ya-portal.pages.dev';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

// ---------------------------------------------------------------- 安裝／檢查
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('processMailJobs').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('dailyDigest').timeBased().atHour(9).everyDays(1).inTimezone('Asia/Taipei').create();
  checkSetup();
}

/** 只檢查，不寄信：確認這個帳號讀得到 Firestore。結果看「執行紀錄」。 */
function checkSetup() {
  const me = Session.getEffectiveUser().getEmail();
  const admins = listAll_('admin_users');
  const pending = runQuery_('mail_jobs', 'status', 'pending', 50);
  console.log(`寄件帳號：${me}`);
  console.log(`讀取 admin_users 成功：${admins.length} 位；待處理測試信：${pending.length} 封`);
  console.log(`觸發條件：${ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction()).join('、') || '（無）'}`);
}

// ---------------------------------------------------------------- 1. 測試信佇列
function processMailJobs() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const jobs = runQuery_('mail_jobs', 'status', 'pending', 20);
    jobs.forEach(job => {
      const d = job.data;
      try {
        if (d.type !== 'test') throw new Error('不支援的信件類型：' + d.type);
        const to = String(d.recipientEmail || '').trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error('收件人 Email 格式不正確');
        MailApp.sendEmail({
          to,
          subject: 'CLC YA｜測試信',
          htmlBody: `<p>這是 CLC YA 後台寄出的測試信。</p><p>申請人：${esc_(d.requestedBy)}</p>` +
            `<p>收到這封信，代表每日 09:00 審核摘要也能正常寄到這個信箱。</p>`,
          name: 'CLC YA'
        });
        patch_(job.name, { status: 'sent', sentAt: new Date() });
      } catch (err) {
        patch_(job.name, { status: 'failed', error: String(err.message || err).slice(0, 300), failedAt: new Date() });
      }
    });
  } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- 2. 每日摘要
function dailyDigest() {
  const date = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  // 每天只寄一次（重複執行時建立鎖會失敗）
  if (!createIfAbsent_('system_mail_jobs', 'digest-' + date, { status: 'sending', createdAt: new Date() })) return;

  const recipients = listAll_('admin_users')
    .filter(u => u.data.active === true && u.data.notifyReview === true && u.data.role === 'admin')
    .map(u => u.id);

  const bookings = listAll_('venue_bookings').filter(b => b.data.hasChanges === true && b.data.approved !== true);
  const songs = runQuery_('hymn_submissions', 'status', 'pending', 200);
  const newSongs = songs.filter(s => !s.data.notifiedAt);

  if (!recipients.length || (!bookings.length && !newSongs.length)) {
    patch_(docName_('system_mail_jobs', 'digest-' + date), { status: 'skipped', bookings: bookings.length, songs: newSongs.length });
    return;
  }

  let html = `<h2>CLC YA｜${date} 每日審核摘要</h2>`;
  if (bookings.length) {
    html += `<h3>🏠 小組場地登記：${bookings.length} 筆待審核</h3><ol>` + bookings.map(b => {
      const d = b.data;
      const weeks = Object.entries(d.weeks || {})
        .filter(([, v]) => v && !['正常聚會', '未申請', '不申請'].includes(String(v).trim()))
        .map(([k, v]) => `${esc_(k)}：${esc_(v)}`).join('<br>');
      const link = `${SITE_URL}/admin-users.html?reviewMonth=${encodeURIComponent(d.month || '')}`;
      return `<li style="margin-bottom:12px"><b>${esc_(d.groupId || b.id)}</b>（${esc_(d.month || '')}）<br>${weeks || '請至後台查看說明'}<br><a href="${link}">開啟審核</a></li>`;
    }).join('') + '</ol>';
  }
  if (newSongs.length) {
    html += `<h3>🎵 使用者送審的新歌：${newSongs.length} 首</h3><ol>` +
      newSongs.map(s => `<li>${esc_(s.data.title)}</li>`).join('') + '</ol>' +
      `<p><a href="${SITE_URL}/admin-hymns.html">開啟歌詞管理 → 📥 待審核</a>（目前共 ${songs.length} 首待審核）</p>`;
  }

  const subject = `CLC YA｜${date} 待審核` +
    (bookings.length ? ` 場地 ${bookings.length} 筆` : '') + (newSongs.length ? ` 新歌 ${newSongs.length} 首` : '');
  const failed = [];
  recipients.forEach(to => {
    try { MailApp.sendEmail({ to, subject, htmlBody: html, name: 'CLC YA' }); }
    catch (err) { failed.push(to + '：' + err.message); }
  });
  newSongs.forEach(s => patch_(s.name, { notifiedAt: new Date() }));
  patch_(docName_('system_mail_jobs', 'digest-' + date), {
    status: failed.length ? 'partial' : 'sent', sentAt: new Date(), recipients: recipients.length,
    bookings: bookings.length, songs: newSongs.length, error: failed.join('\n').slice(0, 500)
  });
}

// ---------------------------------------------------------------- Firestore REST 小工具
function api_(method, url, body) {
  const res = UrlFetchApp.fetch(url, {
    method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: body ? JSON.stringify(body) : undefined
  });
  const code = res.getResponseCode(), text = res.getContentText();
  if (code >= 300) {
    const err = new Error(`Firestore ${method} ${code}：${text.slice(0, 300)}`);
    err.code = code; throw err;
  }
  return text ? JSON.parse(text) : {};
}
const docName_ = (col, id) => `projects/${PROJECT_ID}/databases/(default)/documents/${col}/${id}`;

function listAll_(col) {
  const out = []; let token = '';
  do {
    const r = api_('get', `${BASE}/${col}?pageSize=300${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
    (r.documents || []).forEach(d => out.push(fromDoc_(d)));
    token = r.nextPageToken || '';
  } while (token);
  return out;
}
function runQuery_(col, field, value, limit) {
  const r = api_('post', `${BASE}:runQuery`, { structuredQuery: {
    from: [{ collectionId: col }],
    where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: toValue_(value) } },
    limit
  } });
  return r.filter(x => x.document).map(x => fromDoc_(x.document));
}
function patch_(name, fields) {
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  return api_('patch', `https://firestore.googleapis.com/v1/${name}?${mask}`, { fields: toFields_(fields) });
}
function createIfAbsent_(col, id, fields) {
  try { api_('post', `${BASE}/${col}?documentId=${encodeURIComponent(id)}`, { fields: toFields_(fields) }); return true; }
  catch (err) { if (err.code === 409) return false; throw err; }
}
function fromDoc_(d) {
  return { name: d.name, id: d.name.split('/').pop(), data: Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue_(v)])) };
}
function fromValue_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue_(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue_);
  return null;
}
function toValue_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue_) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields_(v) } };
  return { stringValue: String(v) };
}
function toFields_(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue_(v)])); }
function esc_(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
