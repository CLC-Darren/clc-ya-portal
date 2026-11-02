# CLC YA｜權限管理：刪除管理員、逐人測試 Email

## 這次要覆蓋的檔案
1. GitHub 網站根目錄：`admin-users.html`、`admin-users.js`。
2. Firebase Cloud Functions 原始碼：`functions/index.js`，重新部署 `sendTestReviewEmail`；每日排程函式維持原樣。`functions/package.json` 隨包附上，內容未改。
3. 其他網頁、Header、Firestore 資料結構以及 Rules **均不用修改**（前提是已發布上次提供、允許 `admin_users` 的新版 Firestore Rules）。

## 新功能
- **初始兩位管理員**：永遠可見，只能設定寄信偏好、個別發送測試信；不會出現刪除鍵。
- **新增管理員**：可啟用、停用，並可「刪除」。刪除會提示確認；刪除後 Firestore `admin_users/{email}` 文件被移除，通知設定與該帳號的動態管理權限一併取消。如需恢復，可重新新增。
- **逐人寄送測試信**：每個已啟用管理員右側都有「✉️ 測試寄信」，可分別寄給該管理員，**不受是否勾選每日通知影響**。停用管理員不寄測試信。
- 原有上方「寄送測試 Email」按鈕維持寄給 **目前登入者**。
- **正式每日摘要**：台北時間 09:00，只有待審核且管理員勾選通知時才寄；若完全沒有待審核，不寄。

## 安裝/測試
- 前端：在 GitHub 覆蓋 `admin-users.html` 和 `admin-users.js`，等待 Cloudflare Pages 更新後重新整理。
- 後端：先在 Firebase 專案確認 `functions` 原本就能部署，並已完成 SMTP Secret（`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASSWORD`、`MAIL_FROM`）；將 `functions/index.js` 覆蓋後，在有 Firebase CLI 設定的專案根目錄執行：
  `firebase deploy --only functions:sendTestReviewEmail --project clc-ya-portal`
  若你還未部署過每日摘要，需依原版部署說明另行部署 `dailyReviewDigest` 並設定其他 Secret。
- 測試：以原始管理員登入，確認新增管理員有「刪除」；兩位原始管理員沒有。個別發送測試信，收件者應與按鈕所屬帳號一致；停用帳號的寄送按鈕應不能按。刪除新增管理員後確認列表消失、此帳號再登入不能操作後台。
- SMTP 寄送成功表示伺服器接受信件，不代表已必然送達收件匣。

## 安全事項
- 後端再次檢查發送者為已驗證的管理員，並確認收件者為兩位原始管理員或啟用中的新增管理員，不能用改呼叫參數寄給其他信箱。
- Firestore Rules（先前完整版本）原本已禁止刪除兩位初始管理員文件。此版前端同時隱藏初始管理員的刪除鍵。
- 如果仍有 `Missing or insufficient permissions`，請先確認 Firestore Rules 已發布，包含 `match /admin_users/{email}`，並已用已驗證的 Google 管理員重新登入。
