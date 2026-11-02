# CLC YA 權限管理與每日審核摘要部署說明

## 檔案
- 網站需要覆蓋 `header.js`、`index.html`、`venue.html`、`signup.html`、`admin-venues.html`（後四個只修改 Header 的版本參數，以避免舊版快取）。
- 新增 `admin-users.html` 與 `admin-users.js`。
- `functions/` 需部署 Firebase Cloud Functions；它**不會**隨 GitHub Pages / Cloudflare 靜態網站自動啟用。

## 重要：安全權限
新增管理員由 `admin_users/{email}` 管理，文件欄位：`role: 'admin'`、`active: true`、`notifyReview: true/false`。原本兩個白名單帳號仍可登入。
**必須同步更新 Firebase Firestore Security Rules**，確保只有經認證的管理員可讀取/修改 `admin_users`，且一般使用者不能把 `venue_bookings.approved` 寫成 true。否則單純前端限制不等於安全。
現有規則未附上，不能安全地直接覆蓋現有規則；請參照 `FIRESTORE-RULES-PATCH.txt` 合併。

## 每天 09:00 寄送
1. Firebase 專案需啟用 Cloud Functions / Cloud Scheduler（可能需要 Blaze 計費方案）。
2. 安裝 Node 20 與 Firebase CLI，登入：`firebase login`，並選擇正確專案。
3. 設定以下 Secret：`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASSWORD`、`MAIL_FROM`、`REVIEW_LINK_SECRET`（至少 32 位隨機字串）、`SITE_URL`（網站完整 HTTPS URL）。
   每項透過 `firebase functions:secrets:set NAME` 設定。
4. 在專案根目錄放置 `firebase.json`（範例已附），執行 `firebase deploy --only functions --project clc-ya-portal`。
5. 每日台北時間 09:00 發送**目前仍待審核**的清單，同一天只寄一次。沒有待審核或沒有勾選寄信者不寄送。
6. 郵件「審核這筆申請」打開確認頁，再按一次「確認核准」，可防止郵件預覽器直接核准。簽署連結 36 小時內有效；收到郵件的人若轉寄連結，對方也可能操作，務必保護郵件和連結。

**注意**：這不是 Google Apps Script / Gmail 已直接設定完成；沒有 SMTP 與部署時不會寄信。沒有外部寄信設定不能保證 09:00 寄送。

## 測試
新增管理員後，用另一個 Google 帳號登入測試；注意 Firestore Security Rules 是否允許。新增 `venue_bookings` 待審核資料，確認通知選項、排程執行紀錄及核准狀態。


## 測試 Email（本次新增）
- 更新前端 `admin-users.html`、`admin-users.js`，重新部署 `functions/index.js`（此包僅包含修改檔案）。
- 登入管理員後，開啟「👤 權限管理」，點選「✉️ 寄送測試 Email」。
- 測試信只寄到**目前登入且 Email 已驗證**的管理員本人；不取用待審核清單、不要求有待審核，也不影響每日發送鎖。
- 本功能使用 Firebase Functions `asia-east1` 的 callable `sendTestReviewEmail`，需已設定 SMTP_HOST、SMTP_PORT、SMTP_USER、SMTP_PASSWORD、MAIL_FROM Secrets 並部署 Functions；僅上傳靜態網頁無法寄出。
- 正式摘要 `dailyReviewDigest` 原本已有 `if(!selected.length||users.empty)return`，**沒有待審核案件不寄任何信**；每日仍是台北時間 09:00，與手動測試獨立。
- 「已送出」表示郵件伺服器接受傳送，實際送達請以收件匣為準。
