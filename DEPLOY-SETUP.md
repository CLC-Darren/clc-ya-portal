# CLC YA｜權限管理錯誤修正與部署

## 問題原因
畫面顯示 `Missing or insufficient permissions` 代表 Firebase Firestore Security Rules 拒絕讀取/寫入 `admin_users`。
這與 Email 內容無關，也不是重新整理就能修好。先前網頁把「初始管理員」的顯示放在讀取成功後，因此失敗時連兩個原有管理員都消失。

## 一、替換前端（兩個檔案）
將 `admin-users.html`、`admin-users.js` 放到 Cloudflare Pages/GitHub 專案網站根目錄；沿用現有 `header.js` 和其他頁面，不必更動。
新版即使 Firebase 規則還沒改好，也會先列出：
- `darren710404@gmail.com` — 初始管理員，已啟用
- `darren.lin@twclc.org` — 初始管理員，已啟用

若資料庫讀取失敗，勾選框會停用並顯示「無法讀取」，避免誤以為沒有人訂閱 Email。讀取成功後顯示全部管理員及各人寄信設定。

## 二、發佈 Firestore 安全規則（必要！）
1. 前往 [Firebase Console](https://console.firebase.google.com/)，打開 `clc-ya-portal` 專案。
2. 進入 **Firestore Database → Rules**。
3. **先複製備份整份目前的 Rules。**
4. 打開本包 `FIRESTORE-RULES-PATCH.txt`，將其中三個 `function` 與三個 `match` 增補到你原本的 `match /databases/{database}/documents { ... }` 內。
5. **不要整份覆蓋原本 Rules**；原有場地公開瀏覽、小組登記等規則必須保留。
6. 點擊 **Publish**。規則生效後重新整理「權限管理」頁面。

此補丁做了三件事：
- 原本兩位管理員永遠有管理權限。
- 新增到 `admin_users/{email}`、`active:true`、`role:'admin'` 的 Google 帳號可登入。
- 新管理員可讀寫原有 `system_config`、`venue_bookings` 中後台需要管理的資料。

重要：只增加新管理員權限並不代表收緊舊的開放寫入規則。若希望嚴格防止一般填報者自行核准，仍需審核你目前完整的 Rules。

## 三、操作測試
1. 用原本管理員 Google 帳號登入。
2. 應該能看到原本兩個帳號（即使他們還沒建立 Firestore `admin_users` 文件）。
3. 勾選其中一人的「接收審核 Email」，重新整理，應保留勾選；勾選時會替原有管理員建立寄信偏好文件。
4. 新增第三位 Google Email，名單應立即出現「管理員 · 已啟用」，並顯示是否接收 Email。
5. 在無痕視窗用第三位帳號登入；應能看到皇冠及「權限管理」，並能修改場地/審核資料。
6. 停用第三位帳號，該帳號重新整理後應無法再使用後台。

## 四、每日 09:00 信件
- 寄送設定保存在 `admin_users/{email}.notifyReview`。
- 原有兩個管理員如未勾選，不會收到摘要；勾選後才會建立寄信偏好文件。
- 每日 09:00 有待審核才寄送；沒有待審核則不寄。
- 這次沒有修改 Cloud Functions 寄信程式，必須先依先前的 `functions/` 設定完成部署與寄件密鑰，Email 才會真正寄出。
- 測試 Email 按鈕保留，需部署 `sendTestReviewEmail` Function 才可實際發信。

## 注意
無法從靜態網站直接修改雲端 Firestore Security Rules。**只上傳 HTML/JS，不發佈 Rules，新增/儲存管理員仍會出現 permission-denied。**
