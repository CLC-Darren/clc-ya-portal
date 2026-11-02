# CLC YA｜權限管理修正（以你提供的正式 Firestore Rules 為基準）

## 一、部署順序（這步很重要）
1. 開啟 Firebase Console → clc-ya-portal → Firestore Database → Rules。
2. **先備份現有 Rules**。確認仍與本次提供的規則相同；若已變更，請勿覆蓋其他人的修改。
3. 將 `firestore.rules` **完整內容**貼到 Rules 編輯器，按 **Publish（發布）**。
4. 再把 `admin-users.html`、`admin-users.js` 上傳 GitHub 專案根目錄，覆蓋同名檔案。
5. 如果你目前 GitHub 尚未使用上一輪更新後的 `header.js`，也請更新到帶有 `clcIsAuthorizedAdmin` 和「👤 權限管理」選單的版本。這次 `header.js` 沒有變更，不必重新覆蓋。
6. 強制重新整理網站，先用原本兩個管理員其中之一登入，確認可讀取兩筆初始帳號及調整通知勾選；新增測試管理員並以該 Google 帳號登入，驗證場地、登記及預設維護權限。

## 二、這次實際調整
- Firestore Rules 的 `isAdmin()`：保留兩位初始管理員，同時支援 `admin_users/{email}` 中 `role: 'admin'` 且 `active: true` 的新管理員。
- `admin_users`：授權管理員可列出、新增、啟用／停用並修改 `notifyReview`，一般帳號只能讀取自己的授權記錄（不能更改）。
- `system_config`：保留原本所有人可讀、管理員才能寫入的規則。
- `venue_bookings`：**完全保留你提供的原始讀寫規則**，避免更改既有登記流程。
- `admin-users.html`：對齊手機 viewport，並採用場地與首頁使用的字體和 15px 基準字級，使 CLC YA Header Logo 的尺寸與其他頁一致。
- `admin-users.js`：沿用已修正版本，原本兩位會固定顯示，收信勾選才建立／更新相應 Firestore 設定。

## 三、兩位管理員何時收到 Email？
原本兩位預設都保有登入權限；但 **是否收信** 是另外的設定。
登入「👤 權限管理」後，在各管理員旁勾選「接收審核 Email」並等儲存完成，才會在 `admin_users` 建立收信記錄。未勾選則不寄。
新管理員新增時可直接指定是否收信，停用中的管理員不收信。
正式每日 09:00 的摘要仍必須先完成 Cloud Functions SMTP 與排程部署，並且有待審核資料才會寄送；本更新不包含更動 Cloud Functions 程式。

## 四、重要安全提醒（原始規則已存在的問題）
你目前 `venue_bookings` 的 `allow write: if true` 代表 **任何訪客都能直接修改任何登記文件（包含 approved）**。本次因你要求保留其他原本設定，因此沒有改動這段規則；但這**不是安全的管理員專用核准權限**。要真正防止未授權人士偽造核准，需要另外調整登記流程與安全規則；不建議只靠前端隱藏按鈕。

## 五、測試
已作語法與靜態程式檢查；因未連線你的正式 Firebase 專案，仍需在部署後進行實際讀寫和登入測試。
