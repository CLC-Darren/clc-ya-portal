# 開發原則

## 離線導覽與分站放行

1. **入口與導覽。** 各站以自己的 `sw.js` 註冊，載入固定版本的 `offline-navigation.v1.js`。共用程式以 [LinFamily 原始檔](https://github.com/DX04L/LinFamily/blob/main/offline-navigation.v1.js) 為準，經該站驗收後才把相同版本帶到下一站。新站設定自己的標題與版本，並確認 Service Worker 的 scope 和必要離線程式。DX 根 scope 排除 `/lf/`、`/sr/`、`/ya/`，各分站接管自己的路徑。
2. **子頁與離線閱讀（後續）。** 先挑一個子 App 驗證，再擴充各站已瀏覽頁面和可離線閱讀的資料。顯示最後更新時間並依帳號隔離。
3. **離線編輯與同步（後續）。** 按功能設計本機佇列、權限、重試及跨裝置衝突處理，再擴充共用程式。

第一階段連網優先，網路失敗時顯示離線入口及 🏠 返回連結。LF 在本機登入帳號可辨識時顯示該帳號上次的唯讀 App 清單，按保存的排列順序顯示。Service Worker 只下載離線入口必要的明確列出程式，登入、API、寫入與受保護資料沿用原本網路流程。

依 LF → DX → SR → YA 逐站放行。每站先驗證連網開啟、Service Worker 更新、斷網重開入口與 🏠 返回，以及恢復連線。LF 同時測獨立網址和 DX 的 `/lf/`。放行後觀察兩天並詢問使用者。遇到白屏、登入卡住或回首頁失敗時暫停下一站。回退應發布能啟用的新 Service Worker 以接回原流程，並清除此站的 `clc-offline-` 版本快取。

## 2026-12-03 平台登入決策
YA 與 LF／DX／SR 統一使用 Firebase Authentication 原生 Google popup，不使用 Google One Tap（GIS/FedCM 小卡）。保留 OAuth、Firebase OAuth Client ID、Token、既有角色與跨站保管箱；不要為修登入錯誤放寬權限。共用正本見 [DX 登入架構](https://github.com/CLC-Darren/clc-dx04/blob/main/docs/login-architecture.md)。
