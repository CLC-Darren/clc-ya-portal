CLC YA｜回復上一版功能（2026-11-03）

此包使用 11/3 凌晨提供的前一版本為基礎，恢復：
- 獨立 admin-users.html / admin-users.js 權限管理頁面
- 兩個固定 Superuser 與動態 Admin 身分驗證
- 原有審核明細、場地新申請、休會、審核 Email 通知與測試寄信 UI
- admin-venues.html 的桌機/手機小組拖曳排序
- index.html 的上一版首頁功能（不保留後續增加的小組人數登記連結）
- signup.html 的上一版月份／待審核流程

僅保留後來的新 icon.svg、favicon.svg，並統一瀏覽器標題與安裝名稱：
CLC YA | 社青小組掌控台

部署：
1. 請先在 GitHub 建立還原前的備份／commit。
2. 將此包中根目錄的 HTML / JS / SVG / JSON 同名檔覆蓋 GitHub 根目錄。
3. functions/ 的原始碼內容與前一版相同，若雲端 Cloud Functions 已正常運作，不需要重新部署後端。
4. 若 GitHub 目前已有後來新增的 form_embed.html，請視需要自行從 GitHub 移除；本版首頁不再引用它。
5. 請勿使用先前上傳的舊 firestore(1).rules 直接覆蓋 Firebase Console 已發布的 Rules。
   本包刻意不包含 firestore.rules，也不修改 Firestore 資料庫、管理員名單或現有雲端 Rules。
6. 部署完成後，請使用強制重新整理／無痕視窗測試，以避開舊 header.js 的瀏覽器快取。

驗證重點：
- 兩個原始 Superuser 都能登入；後台新增的 Admin 亦能登入並進入預設管理。
- 皇冠選單包含「👤 權限管理」，且可前往獨立 admin-users.html。
- 管理員名單支援新增、停用、啟用、刪除（兩個 Superuser 不可刪除）。
- 權限管理原有「接收審核 Email」選項和測試寄信按鈕仍在。
- 預設場地管理、小組拖曳排序、異動審核及場地登記仍能執行。

註：已通過靜態程式與語法檢查；未連線正式 Firebase 或執行寄信測試。
