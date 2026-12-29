# Hymn System 舊版封存（待刪除）

- 封存日期：2026-12-29（Asia/Taipei）
- 預定清理日期：**2027-03-29**（三個月觀察期；若本 PR 延後合併，至少從實際合併日起保留三個月）
- 現行程式正本：[DX04L/hymn-system](https://github.com/DX04L/hymn-system)
- 現行正式入口：https://hymn-system.pages.dev/
- 來源：YA main `f82872cc5be416675b27e8411b1d7390cca1c550`，下列 41 個檔案依原相對路徑移入，Git blob SHA 原樣保留（包括圖片）。
- 本資料夾不屬於正式站功能；YA Worker 封鎖 `/archive/`，不可作為公開頁面或部署入口。GitHub repo 原有可見性不變。

## 封存範圍

- `.github/workflows/hymn-chord-browser.yml`
- `admin-hymns.html`
- `hymn-lyrics.html`
- `hymn-pptx.js`
- `js/hymn-admin-bulk.js`
- `js/hymn-admin-core.js`
- `js/hymn-admin-credit-cleanup.js`
- `js/hymn-admin-editor.js`
- `js/hymn-admin-list.js`
- `js/hymn-admin-tabs.js`
- `js/hymn-admin-tools.js`
- `js/hymn-autolabel.js`
- `js/hymn-chords.css`
- `js/hymn-chords.js`
- `js/hymn-core.js`
- `js/hymn-lyrics-app.js`
- `js/hymn-lyrics-data.js`
- `js/hymn-lyrics-export.js`
- `js/hymn-lyrics-layout.js`
- `js/hymn-lyrics-paper.js`
- `js/hymn-lyrics-search.js`
- `js/hymn-lyrics.css`
- `js/hymn-navigation.js`
- `js/hymn-offline-adapter.v1.js`
- `js/hymn-original-folders.js`
- `js/hymn-pptx.js`
- `js/hymn-youtube.js`
- `js/hymn-yt-player.js`
- `paper_tools.png`
- `ppt-backgrounds/clc-mountains.jpg`
- `ppt-backgrounds/index.json`
- `ppt-backgrounds/the-way-green.jpg`
- `ppt-backgrounds/the-way-red.jpg`
- `ppt-backgrounds/thumbs/clc-mountains.jpg`
- `ppt-backgrounds/thumbs/the-way-green.jpg`
- `ppt-backgrounds/thumbs/the-way-red.jpg`
- `shared/offline/hymn-snapshot.browser.cjs`
- `tests/hymn-chords-browser.cjs`
- `tests/hymn-share-completeness.test.cjs`
- `tools/import_word_lyrics.py`
- `部署與測試說明.txt`

## 刻意不搬、不刪

- YA `_worker.js` 原詩歌 API、相容短網址及舊頁面轉址：LF 等舊 clients／已分享網址可能仍在使用。
- `lyrics-db/`、`reference/hymn-ranking/index.html`：YA Worker 的受保護資產與舊入口；不能只憑新站有副本就刪除。
- `functions/hymn-sync/`、`js/hymn-admin-setlists.js`：AutoSync 執行環境與兩站共用 Firebase；YA 的同步測試仍使用該 JS。保留原 workflow。
- `firestore.rules`、`storage.rules`、`firebase.json`、`admin-users.html`／管理權限、其他 YA 站台系統、既有資料與設定都不更動。

## 清理前核對

1. 確認本變更已合併且正式部署滿三個月；核對 Hymn System 新站正常使用，舊 URL（含 `/h/l`、`/h/p`、`/h/c`、歌曲 ID、query/hash）都到新站。
2. 核對 YA 首頁、場地、登記、登入／權限、舊 API 相容及資料保護無回歸；確認 Cloudflare 正式、預覽兩者均不能直接開啟此封存目錄。
3. 搜尋 active main、新 PR、CI、其他 consumer，確認沒有依賴本封存資料夾。若有疑慮，延長保存並註記。
4. 確認 rollback point 仍存在、取得 Owner 清理確認，僅刪本資料夾；保留上面列出的相容入口、資料、共用權限。不要清 Git 歷史。
5. 如需回復，由來源 SHA 或封存的原始同 SHA blobs 還原各舊路徑；使用 revert 本次 PR 之方式回復路由與測試設定。禁止覆蓋較新的 main 變更。

舊 UI 的現行開發和測試已由獨立 Hymn System repo 負責；YA 的現行回歸測試檢查相容轉址、封存保護、其他 YA 路由、離線導覽及既有同步安全。
