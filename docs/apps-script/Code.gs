/**
 * CLC YA 寄信程式（Google Apps Script）
 *
 * 用途：
 *   1. processMailJobs：每 5 分鐘處理 Firestore mail_jobs 佇列（後台「寄測試信」）。
 *   2. dailyDigest：每天 09:00（台灣時間）寄一封摘要給「接收每日審核摘要」的管理員：
 *        - 小組場地登記：待審核的申請
 *        - 歌詞：使用者送審、尚未通知過的新歌
 *   3. weeklyEditDigest：每週二 09:00 寄「使用者排版修改建議」（後台 📥 待審核 可開關），
 *      信裡每一筆可「✅ 直接存為預設」（本程式的網頁應用程式）或「✏️ 到網站調整」。
 *
 * 必要條件：
 *   - 這份程式必須放在「有 Firebase 專案 clc-ya-portal 權限」的 Google 帳號（專案擁有者或編輯者）。
 *     程式用該帳號的身分讀寫 Firestore，所以不受網站的 Firestore 規則限制。
 *   - 寄件人就是這個 Google 帳號。
 *
 * 安裝：
 *   1. script.google.com 新增專案，貼上本檔（Code.gs）與 appsscript.json（專案設定 → 顯示「appsscript.json」）。
 *   2. 執行一次 setup()，依提示授權。它會建立三個觸發條件（每 5 分鐘、每天 09:00、每週二 09:00），並先跑一次檢查。
 *   3. 舊的寄信專案請先刪除觸發條件，避免重複寄信。
 *   4. （信裡「直接存為預設」要用）部署 → 新增部署作業 → 類型「網頁應用程式」：
 *      執行身分「我」、存取權「任何人」→ 部署。之後改程式要用「管理部署作業 → 編輯 → 新版本」更新。
 *      連結附有簽章，只能處理信裡那一筆；點開後還要再按一次確認才會寫入。
 */

const PROJECT_ID = 'clc-ya-portal';
const SITE_URL = 'https://clc-ya-portal.pages.dev';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

// ---------------------------------------------------------------- 安裝／檢查
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('processMailJobs').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('dailyDigest').timeBased().atHour(9).everyDays(1).inTimezone('Asia/Taipei').create();
  ScriptApp.newTrigger('weeklyEditDigest').timeBased().onWeekDay(ScriptApp.WeekDay.TUESDAY).atHour(9).inTimezone('Asia/Taipei').create();
  secret_(); // 建立信內連結的簽章金鑰（存在這個程式的「指令碼屬性」，不會外流）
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

// ---------------------------------------------------------------- 3. 每週二：使用者排版修改建議
function weeklyEditDigest() {
  const date = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  if (!createIfAbsent_('system_mail_jobs', 'edit-digest-' + date, { status: 'sending', createdAt: new Date() })) return;
  const cfg = getDoc_('system_config', 'hymn_edit_suggest');
  if (!cfg || cfg.data.enabled !== true) { patch_(docName_('system_mail_jobs', 'edit-digest-' + date), { status: 'disabled' }); return; }

  const recipients = listAll_('admin_users')
    .filter(u => u.data.active === true && u.data.notifyReview === true && u.data.role === 'admin').map(u => u.id);
  const all = runQuery_('hymn_edit_suggestions', 'status', 'pending', 200);
  const items = all.filter(x => !x.data.notifiedAt);
  if (!recipients.length || !items.length) {
    patch_(docName_('system_mail_jobs', 'edit-digest-' + date), { status: 'skipped', items: items.length });
    return;
  }
  const webapp = webAppUrl_();
  let html = `<div style="font-family:Arial,'Microsoft JhengHei',sans-serif;color:#1e293b">` +
    `<h2>CLC YA｜使用者排版修改建議（${items.length} 筆）</h2>` +
    `<p style="color:#64748b">使用者改過這些歌的段落、字級或行距並列印／下載 PDF。左邊是原本的預設，右邊是使用者的版本（黃底＝新的或改過的行）。</p>`;
  items.forEach(x => {
    const d = x.data, title = String(d.title || '').replace(/^【|】$/g, '');
    const fonts = d.fonts || {}, lh = d.lineHeights || {};
    const links = [];
    if (webapp) links.push(`<a href="${webapp}?action=approve&id=${x.id}&sig=${sign_(x.id, 'approve')}" style="background:#007E8A;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold">✅ 直接存為預設</a>`);
    links.push(`<a href="${SITE_URL}/hymn-lyrics.html?review=${x.id}" style="background:#f1f5f9;color:#0f172a;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold">✏️ 到網站調整</a>`);
    if (webapp) links.push(`<a href="${webapp}?action=reject&id=${x.id}&sig=${sign_(x.id, 'reject')}" style="color:#e11d48;padding:8px 6px;text-decoration:none">✕ 不採用</a>`);
    html += `<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin:16px 0">` +
      `<h3 style="margin:0 0 6px">${esc_(title)}</h3>` +
      `<div style="color:#64748b;font-size:13px;margin-bottom:10px">${esc_(Utilities.formatDate(d.createdAt || new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'))}｜字級 A4 ${fonts.A4 || '-'}／A3 ${fonts.A3 || '-'}／A3多拼 ${fonts.A2 || '-'} pt｜行距 A3 ${lh.A3 || '-'} 倍｜段落${d.keepTogether ? '' : '不'}維持在同一頁</div>` +
      `<table style="width:100%;border-collapse:collapse"><tr>` +
      `<td style="vertical-align:top;width:50%;padding-right:8px"><div style="font-size:12px;color:#94a3b8">原本</div>${sectionsHtml_(d.before, d.sections, false)}</td>` +
      `<td style="vertical-align:top;width:50%;padding-left:8px;border-left:1px solid #e2e8f0"><div style="font-size:12px;color:#94a3b8">使用者的版本</div>${sectionsHtml_(d.sections, d.before, true)}</td>` +
      `</tr></table><div style="margin-top:12px">${links.join(' ')}</div></div>`;
  });
  if (!webapp) html += `<p style="color:#b45309">（尚未部署「網頁應用程式」，所以信裡沒有「直接存為預設」按鈕；請到網站調整後按「存為預設排版」。）</p>`;
  html += `<p style="color:#94a3b8;font-size:12px">不想再收到：歌詞管理 → 📥 待審核 → 取消「收集使用者的排版修改建議」。</p></div>`;

  const subject = `CLC YA｜${date} 使用者排版修改建議 ${items.length} 筆`;
  const failed = [];
  recipients.forEach(to => {
    try { MailApp.sendEmail({ to, subject, htmlBody: html, name: 'CLC YA' }); }
    catch (err) { failed.push(to + '：' + err.message); }
  });
  items.forEach(x => patch_(x.name, { notifiedAt: new Date() }));
  patch_(docName_('system_mail_jobs', 'edit-digest-' + date), {
    status: failed.length ? 'partial' : 'sent', sentAt: new Date(), recipients: recipients.length, items: items.length, error: failed.join('\n').slice(0, 500)
  });
}
// 段落 → 信件 HTML；mark=true 時，對方沒有的行用黃底標出
function sectionsHtml_(secs, other, mark) {
  const seen = new Set();
  (other || []).forEach(s => (s.lines || []).forEach(l => seen.add(String(l).trim())));
  return (secs || []).map(s => {
    const label = String(s.label || '').trim();
    const lines = (s.lines || []).map(l => {
      const t = String(l).trim();
      const hi = mark && t && !seen.has(t);
      return `<div style="${hi ? 'background:#fef08a;' : ''}line-height:1.5">${esc_(t) || '&nbsp;'}</div>`;
    }).join('');
    return `<div style="margin:6px 0">${label ? `<div style="font-size:11px;color:#94a3b8">${esc_(label)}</div>` : ''}${lines}</div>`;
  }).join('');
}

// ---------------------------------------------------------------- 網頁應用程式：信裡的「直接存為預設」「不採用」
// 點連結 → 顯示確認頁（避免信箱的連結預覽誤觸）→ 按按鈕（POST）才寫入。
function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = p.action === 'reject' ? 'reject' : 'approve';
  if (!p.id || p.sig !== sign_(p.id, action)) return page_('連結無效', '<p>這個連結無效或已過期，請到網站處理。</p>');
  const x = getDoc_('hymn_edit_suggestions', p.id);
  if (!x) return page_('找不到', '<p>找不到這筆修改建議，可能已經處理過。</p>');
  if (x.data.status !== 'pending') return page_('已處理', `<p>這筆修改建議先前已${x.data.status === 'approved' ? '採用' : '不採用'}。</p>`);
  const title = esc_(String(x.data.title || '').replace(/^【|】$/g, ''));
  const url = webAppUrl_();
  const btn = action === 'approve' ? '✅ 確認存為預設' : '✕ 確認不採用';
  return page_(title, `<h2>${title}</h2><p>${action === 'approve' ? '將使用者的版本存為這首歌的預設排版（A4、A3、A3 多拼）。' : '不採用這筆修改建議。'}</p>` +
    `<form method="post" action="${url}" target="_top"><input type="hidden" name="id" value="${esc_(p.id)}"><input type="hidden" name="action" value="${action}"><input type="hidden" name="sig" value="${esc_(p.sig)}">` +
    `<button style="background:${action === 'approve' ? '#007E8A' : '#e11d48'};color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:16px;font-weight:bold">${btn}</button></form>` +
    `<p style="margin-top:16px"><a href="${SITE_URL}/hymn-lyrics.html?review=${esc_(p.id)}" target="_top">✏️ 改到網站查看／調整</a></p>`);
}
function doPost(e) {
  const p = (e && e.parameter) || {};
  const action = p.action === 'reject' ? 'reject' : 'approve';
  if (!p.id || p.sig !== sign_(p.id, action)) return page_('連結無效', '<p>這個連結無效，請到網站處理。</p>');
  const x = getDoc_('hymn_edit_suggestions', p.id);
  if (!x || x.data.status !== 'pending') return page_('已處理', '<p>這筆修改建議已經處理過。</p>');
  const me = Session.getEffectiveUser().getEmail();
  const d = x.data, title = String(d.title || '');
  if (action === 'approve') {
    const fonts = d.fonts || {}, lh = d.lineHeights || {};
    const fmt = k => ({ fontSize: Number(fonts[k]) || 0, lineHeight: Number(lh[k]) || 1.25,
      sections: (d.sections || []).map(s => ({ label: String(s.label || ''), lines: (s.lines || []).map(String) })) });
    set_('hymn_layouts', d.songId, { title: title.slice(0, 120), formats: { A4: fmt('A4'), A3: fmt('A3'), A2: fmt('A2') },
      keepTogether: d.keepTogether === true, basis: String(d.basis || ''), updatedAt: new Date(), updatedBy: me });
  }
  patch_(x.name, { status: action === 'approve' ? 'approved' : 'rejected', reviewedAt: new Date(), reviewedBy: me });
  const name = esc_(title.replace(/^【|】$/g, ''));
  return page_(name, action === 'approve'
    ? `<h2>✅ 已存為預設</h2><p>《${name}》之後所有人搜尋到都會套用這個排版。</p><p><a href="${SITE_URL}/hymn-lyrics.html?review=${esc_(p.id)}" target="_top">到網站查看</a></p>`
    : `<h2>已不採用</h2><p>《${name}》的這筆修改建議已略過。</p>`);
}
function page_(title, body) {
  return HtmlService.createHtmlOutput(`<div style="font-family:Arial,'Microsoft JhengHei',sans-serif;max-width:560px;margin:40px auto;padding:0 16px;color:#1e293b">${body}</div>`)
    .setTitle('CLC YA｜' + title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function webAppUrl_() { try { return ScriptApp.getService().getUrl() || ''; } catch (_) { return ''; } }
function secret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('LINK_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('LINK_SECRET', s); }
  return s;
}
function sign_(id, action) {
  const raw = Utilities.computeHmacSha256Signature(id + ':' + action, secret_());
  return Utilities.base64EncodeWebSafe(raw).replace(/=+$/, '');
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
function getDoc_(col, id) {
  try { return fromDoc_(api_('get', `${BASE}/${col}/${encodeURIComponent(id)}`)); }
  catch (err) { if (err.code === 404) return null; throw err; }
}
// 整份文件寫入（取代原內容）
function set_(col, id, fields) {
  return api_('patch', `https://firestore.googleapis.com/v1/${docName_(col, id)}`, { fields: toFields_(fields) });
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
