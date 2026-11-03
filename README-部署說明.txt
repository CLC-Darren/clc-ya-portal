CLC YA - 權限管理原獨立頁面恢復版 (2026-11-03)

請將下列三個檔案上傳至 GitHub 專案根目錄並覆蓋同名檔案：
- header.js
- admin-users.html
- admin-users.js

權限管理仍是 admin-users.html 獨立頁面；原本收信設定與 Google Apps Script 郵件佇列功能保留。
兩位原始 Superuser 的登入授權仍由白名單保護。

請另外在 Firebase Console → Firestore Database → Rules 確認規則匹配此版程式，與本次 ChatGPT 回覆提供的完整 Rules 一致。
注意：本檔案包不包含 venue.html、signup.html、admin-venues.html，請勿覆蓋那些檔案。
