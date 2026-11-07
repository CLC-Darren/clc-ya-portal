# CLC YA｜完整專案整合包（2026-11-07）

> 本 ZIP 已將你本次上傳的網站檔案、最近的修正、原始歌詞 ZIP、歌詞 JSON 與匯入流程合在一起，並統一為專案應有的檔名與資料夾。**它是以聊天中收到的檔案組成的快照，不保證與 GitHub 上未提供給我的最新內容完全一致。**


## 2026-11-07 場地管理補丁（本版新增）
- `venue.html`：在總表**非 n/a** 的格子顯示紅色 `✕`（只有管理員可見）。點擊並確認後，將該週、該場地記錄為 `n/a`（綠色「手動釋出」）。**只改 `system_config/overrides_月份`，不刪除小組名冊或 `venue_bookings` 正式登記資料**。管理員可在格子重新輸入名稱，或雙擊還原原有顯示來源。
- `venue.html`：休會自動產生的 n/a 仍可直接編輯；只點一下、不修改文字時不會錯誤寫入永久手動覆寫。
- `header.js`：管理員開啟「小組異動審核與登記名冊」，所有已登記小組都新增「編輯週次」，**包括已自動核准的休會記錄**。可選正常聚會／小組休會／未申請／自訂異動，儲存後更新同一筆 `venue_bookings`、標記為管理員核准，並同步刷新當前場地總表。檢視者及未登入者無此操作權限。
- **僅改動 `venue.html`、`header.js`（加上本說明與清單）；其他原有功能的程式保持整合包原狀。**
- 新版的 `✕` 為「釋出某週單一格」；管理員名冊既有的「刪除登記」是刪除整筆月登記、回復未登記，請勿混淆。

## 上傳前後的清理清單（必讀）
**先不要刪除正式網站檔案。** 在 GitHub 建立備份分支或下載原始 ZIP，再把**解壓後的檔案及資料夾**覆蓋正確位置。上傳「整個 ZIP 本身」到 GitHub 不會自動解壓覆蓋網站。

可在確認新版運作後，刪除以下確實存在的過期重複檔：
- 根目錄 `import-lyrics.yml`（正式版 `.github/workflows/import-lyrics.yml`）
- 根目錄 `import_word_lyrics.py`（正式版 `tools/import_word_lyrics.py`）
- 根目錄 `CLC 歌詞 20261107.zip`（正式版 `lyrics-db/source/CLC 歌詞 20261107.zip`）
- 原 Google Drive 歌詞抓取專用 `drive-connector/`（不再使用、無其他程式引用時）
- 已核對不在正式連結中使用的 `index(1).html`、`venue(日期).html`、`header(日期).js`、`import_word_lyrics (1).py` 等帶版本備份

**絕對不要為了整理把 `functions/`、`.github/`、`lyrics-db/`、`tools/`、`header.js`、`sw.js`、`manifest.json` 或圖示檔刪掉。**

`firebase.json`、`firestore.rules`、`functions/index.js`、`functions/package.json` 建議**先保留 GitHub 正式線上的版本，不直接覆寫本 ZIP 內的參考版本**。這次只修前端場地管理，不需要 `firebase deploy`；Firestore 規則是否允許管理員更新 `venue_bookings` 與 `system_config`，需以現在線上規則為準。

## 網站功能
- 保留首頁（四個卡片已適度縮小）、場地查詢與申請、管理員、共用 Header、PWA。
- 歌詞系統使用教會 Word 歌詞庫 → 台灣聖經網 → 讚美之泉，含歌名建議、模糊查詢、英文歌名查詢與 A4/A3/A2 自動分頁及 PDF/列印。
- 第一順位內建 311 份可讀取歌詞；另 2 份圖片型 Word 無法自動讀取，參考 `lyrics-db/import-report.json`。
- `lyrics-db/index.json` 及 `pinyin-map.json` 是本地**使用近似拼音轉換**預先產生的啟動版。可立即讓英文及中文文字搜尋工作，但精確的多音字／同音拼音功能以 GitHub Actions 安裝真正 pypinyin 後重新生成為準。請勿將初始索引視作已驗證完整拼音。

## 目錄整理
- `functions/index.js` 與 `functions/package.json` 是 Firebase Cloud Functions，不是網站首頁；切勿放到根目錄。
- `tools/import_word_lyrics.py` 是唯一正式匯入程式；不保留根目錄的舊版重複檔。
- `.github/workflows/import-lyrics.yml` 才會被 GitHub Actions 辨識；不保留根目錄的舊版 `import-lyrics.yml`。
- `lyrics-db/source/CLC 歌詞 20261107.zip` 為原始來源；4 個 JSON 已存在，即使未立即執行 Actions 也有初始資料可供搜尋。
- `header.js`、`sw.js`、`manifest.json`、`favicon.svg`、`icon.svg`、`apple-touch-icon.png` 留在根目錄以相容原本 HTML 的引用。
- 同名重複的 `signup(日期).html`、`index (2).js` 等備份不要混入正式 root。
- `firebase.json` 目前只有 Functions 配置；`firestore.rules` 未自動部署，請勿直接用此份取代 Firebase 主控台的正式規則。

## 推薦部署步驟（先確保不破壞現有站點）
1. **先備份**目前 GitHub repo 的 main 分支或建立一個 backup branch。由於你未直接提供 GitHub repo 的檔案清單，這份快照只依上傳資料整理；GitHub 內其他必要檔案（如 `.gitignore`、自訂域名設定、其他圖片／工作流程）請保留。
2. 最安全方式是先開 `integration-20261107` 新分支，將本 ZIP 對應內容上傳並與 main 比較；確認後再合併。不要先刪除現有 repo 的未確認檔案。
3. Cloudflare Pages 若使用專案根目錄當輸出目錄，請確保 `_worker.js` 跟 `index.html` 同層；如果設定的輸出目錄是 `dist`，則建置流程必須把整包網站資產及 `_worker.js` 複製到 `dist`，否則 API 不會生效。
4. 先不用重新部署 Firebase Functions、Firestore Rules；這次修正重點是 Cloudflare Pages 網站。若之後需要部署 Firebase，先比較既有函式清單與 Apps Script 寄信流程，不要直接答應刪除雲端函式。
5. 開啟 GitHub Actions → 匯入教會 Word 歌詞 → Run workflow。該工作流程會安裝 `pypinyin` 並重建 `catalog.json`、`index.json`、`pinyin-map.json`、`import-report.json`，提交回 repo；之後 Cloudflare Pages 會再部署新版。
6. 驗證 `https://clc-ya-portal.pages.dev/api/hymn-health` 顯示 `ok: true`、`suggestionsReady: true`、`pinyinReady: true`。注意 `pinyinReady` 代表檔案存在，不代表已用真正 pypinyin 重新產生，必須看 Actions 有無成功執行。
7. 依序測試《滿有能力》、《How great is our God》、`shenbenweida`；切換 A3 與 A2，檢查 PDF 頁數、文字是否被裁切，並試瀏覽器列印預覽。

## 不要刪除／不必做的事
- 不要刪除網站根目錄目前已用的 `header.js`、`sw.js`、`manifest.json`、SVG icon、Firebase 設定。
- 不要因下載包內有 `functions/index.js` 就自動執行 Firebase functions 部署：Claude 的版本有移除部分測試函式，可能與線上既有流程不同。
- **不需要建立 Cloudflare KV** 才能使用靜態歌詞庫；未來若要開發後台，才討論資料庫更新／授權管理。

## 重要安全事項
- 原始 Word ZIP 與 `lyrics-db/catalog.json` 含受著作權保護的歌詞。Worker 可以封鎖站點直接索取資料庫的 URL，**但公開 GitHub repository 的原始檔及提交歷史仍可能被下載**，而且搜尋 API 也會返回歌詞全文。請確認授權，必要時採 Private repository 與登入權限。
- `_worker.js` 是 Cloudflare Pages Advanced Mode 的入口；在部署前請先用 staging 測試所有既有連結和日常功能。

## 本次檔案來源與範圍
- `hymn-lyrics.html`、`_worker.js`、`tools/import_word_lyrics.py`、`.github/workflows/import-lyrics.yml` 取自上一輪已建立的穩定化修正版。
- 首頁與其他頁面取自你這次上傳較新的檔案，未額外修改頁面業務流程。
- `functions/index.js` 放入最新 Claude 上傳版供參考；**不應視為已通過正式線上 Firebase 驗證**。
- 補上網頁引用的 `apple-touch-icon.png`（由你原本提供的 icon.svg 匯出），避免原始檔案包缺少 PWA 圖示資產。
