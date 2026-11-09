# 首頁影片：Firebase Storage 設定與驗證

首頁背景影片使用既有 Firebase 專案 `clc-ya-portal`；影片存放於 Storage，Firestore 只存影片位置、遮罩透明度與啟用狀態。一般訪客可讀取啟用中的素材，只有已驗證 Email 的 Admin／Superuser 可上傳、更換或刪除，Viewer 不可修改。

## 首次設定

1. 在 Firebase Console 選擇 `clc-ya-portal`，開啟 Storage。實作時查詢目前程式設定的 `clc-ya-portal.firebasestorage.app`，Google Cloud Storage 回傳 `NoSuchBucket`，此位置目前無法提供上傳。若尚未啟用 Storage，先確認 Firebase 顯示的計費方案、儲存位置與用量費用，再完成啟用；若已有其他名稱的 bucket，請一併將 `header.js` 的 `firebaseConfig.storageBucket` 修正為 Console 的實際名稱，避免上傳到不存在的位置。
2. 先備份 Console 目前的 Storage Rules。若已有其他上傳功能，**以線上規則為底合併** `storage.rules` 中名稱以 `homeBackground` 開頭的函式及 `/home-backgrounds/{uid}/{fileName}` 區塊；保留其他路徑的規則。
3. 檢查既有規則是否包含 `match /{allPaths=**}` 的公開寫入或清單權限。Firebase 規則採「任一符合條件的 allow 即放行」，新區塊的拒絕條件無法蓋過既有寬鬆規則。先縮小重疊範圍，才能確保背景影片真的只有管理員可修改、不能列舉。
4. Storage 規則會從 Firestore `(default)` 資料庫讀取 `admin_users/{小寫 Email}`，確認 `role == 'admin'` 且 `active == true`。第一次發布跨服務規則時，依 Console 提示授予 Cloud Storage 存取 Firestore 的服務權限。兩個既有初始管理員與網站沿用相同名單，不需要新增權限資料。
5. 核對線上 Firestore Rules：`system_config/home_appearance` 應可公開讀取、只有 Admin／Superuser 可寫入。repo 的 `firestore.rules` 已有這個集合的權限，若線上不同，僅合併此設定路徑的必要規則；不要整份覆蓋場地或歌詞的線上規則。

**GitHub 提交／Cloudflare 部署不會發布 Firebase Storage 或 Firestore 規則。** 目前開發環境沒有 Firebase 身分或部署權限，尚未替正式專案啟用 bucket 或發布規則。首次啟用必須完成上述 Console 設定；前端在儲存失敗時會保留原本公開設定。

本次不將 Storage 部署目標加入 `firebase.json`，避免未檢視正式規則就被 CLI 整份覆蓋。若日後改由 CLI 管理，先把正式規則完整合併至 repo，再設定該部署目標。

## 資料與素材

- 上傳路徑：`home-backgrounds/{目前登入使用者 UID}/{隨機檔名}.mp4`。
- 檔案限制：MP4、`video/mp4`、大於 0 且不超過 10 MiB；前端另檢查瀏覽器可播放與短片長度。
- 規則只能驗證大小、名稱與宣告的 Content-Type，無法確認實際影音編碼或移除音軌。播放器固定靜音且不顯示播放控制列。
- 換片會上傳新檔，再儲存 `system_config/home_appearance`。設定儲存前，其他訪客不會看到管理員的本機預覽。
- 公開設定文件只放 `enabled`、`videoUrl`、`storagePath`、`overlayOpacity`、`updatedAt`、`updatedBy` 等必要資料；不要放密碼、金鑰或影音二進位內容。
- 素材是公開首頁背景，下載網址可被訪客取得。使用版本化隨機檔名搭配快取；不要放只能給管理員看的檔案。
- 清理素材前，先確認它不是目前設定中的 `storagePath`；不要刪除目前使用的背景。

## 上線驗收

1. 未登入、一般使用者、Viewer、停用的 Admin 均無法上傳、覆寫或刪除；未驗證 Email 的帳號也不能修改。
2. 啟用中的 Admin 可在自己的 UID 路徑建立新 MP4；不能上傳到別人的 UID 路徑；檔案清單與覆寫舊檔均應被拒絕。
3. 超過 10 MiB、空檔、錯誤 Content-Type 或非 `.mp4` 檔名應被拒絕；前端選檔也應顯示原因。
4. 上傳後先預覽，按取消不改公開設定；儲存成功後，用未登入視窗重新整理確認背景與遮罩一致。
5. 人為製造上傳／設定寫入失敗，應保持原本的公開影片；可以取消並回到編輯前畫面。
6. 關閉影片、影片不存在、網路中斷或自動播放被拒絕時，首頁使用原本背景，卡片與選單仍可操作。

手機系統可能快取 PWA 啟動資訊。若部署後仍看到舊啟動底色，先關閉 App 並由瀏覽器開啟首頁更新；必要時移除舊捷徑後重新安裝。

## 本次驗證

- Playwright／Chromium：桌機與手機、深淺模式、影片開關前後的主要元素位置與尺寸比對；影片使用實際 MP4 播放。上傳、儲存、取消、失敗回復及權限撤銷以模擬 Auth／Firestore／Storage 驗證，不操作正式資料。
- Firebase Storage＋Firestore Emulator：25 項規則檢查通過，涵蓋管理員／Viewer／未登入／未驗證帳號、大小邊界、跨 UID、檔名、覆寫、metadata 修改與刪除權限。
- 尚待首次啟用後的正式 Firebase 上傳與寫入，以及 Android／iOS 真機的原生 App 啟動畫面確認。
