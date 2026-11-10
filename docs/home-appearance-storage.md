# COCYA 首頁影片：獨立素材 repository

首頁編輯圖示、預覽、遮罩、取消、儲存及既有 layout 維持原樣。影片只寫入 `CLC-Darren/clc-assets/main`，Firebase 登入與 Firestore `system_config/home_appearance` 繼續沿用。

新影片使用 `videos/<UUID>.mp4`，部署就緒後才更新首頁設定。現有影片直接使用素材 repo 的 **`videos/home-background.mp4`**，不改檔名，也不需要再上傳一次。

## 手動設定

1. 在 Cloudflare 建立或連接獨立 Pages 專案，來源選 **`CLC-Darren/clc-assets`、`main` 分支**。Framework 選 None、Build command 填 `exit 0`、Build output directory 選根目錄 `.`。讓 Cloudflare GitHub 應用程式可以讀取此 repo。
2. 在 GitHub 建立 fine-grained Token：Resource owner 選 `CLC-Darren`，Only select repositories **僅選 `clc-assets`**，Contents 設為 Read and write，其餘維持預設。在 **YA 主網站**的 Cloudflare Pages Production 環境，將此值存為加密 Secret **`GITHUB_ASSETS_TOKEN`**；不要沿用可寫入主 repo 的舊 Token。
3. 從素材 Pages 專案取得**實際公開 origin**，填入 YA 主網站環境變數 **`HOME_VIDEO_ASSETS_ORIGIN`**。格式須為 `https://<實際專案名稱>.pages.dev`，不加路徑、query 或結尾 `/`；以實際建立的網址為準，不假定 `https://clc-assets.pages.dev` 已存在。測試分支需設定相同的 Preview 環境，變更後重新部署對應版本。

Token 不貼到聊天、不寫入 GitHub 或前端程式。素材 Pages 不需要放 Token。

## 部署與清理順序

1. 先確認素材 Pages 的 `/videos/home-background.mp4` 可讀取，MP4 MIME、Range 與原影片雜湊一致。
2. 完成 YA Pages 的新 Secret、實際 origin 及測試分支部署，再測試管理員上傳。Worker 僅接受原有 Admin／Superuser 與同源請求，不接受使用者指定 repo、分支或任意來源。
3. 新 UUID 影片確實可播放後，前端才寫入 Firestore；上傳、部署或儲存失敗維持原公開設定，重試沿用已上傳版本。
4. 原 Firestore URL `/home-background.mp4` 保持相容。Worker 只從素材站的固定 `/videos/home-background.mp4` 串流，不轉送 Authorization；素材未就緒時仍退回主 repo 舊片。
5. 確認 legacy 代理及新影片上傳都正常後，才刪主 repo 目前分支的舊影片、移除舊 `GITHUB_VIDEO_TOKEN` Secret，並在 GitHub 撤銷先前授權主 repo 的舊 PAT。保留 Git 歷史，不撤銷新 Token 或其他專案共用憑證。

前置設定與驗證完成前，不刪舊影片、不停用正式上傳、不撤銷舊 Token，也不提前切換公開設定。

## 驗證

- `node --test tests/home-video-assets.test.mjs`：23 項，包含管理員權限、固定素材 repo、拒用舊 Secret、Base64、10 MiB 邊界、素材檔頭與 legacy 代理。
- 既有 Chromium／Playwright 驗證含版型、WYSIWYG、實際 MP4 播放、部署門檻、重試、取消、權限撤銷及設定讀取失敗防誤寫；Auth／Firestore／上傳 API 使用模擬，不操作正式資料。
- 真實 Cloudflare 配額、帳號權限、影片上傳與素材部署，需在上述手動設定完成後驗證。

## 正式切換檢查

素材站 `https://clc-assets.pages.dev/videos/home-background.mp4` 已確認與原影片相同。部署分支只檢查設定讀取與素材讀取；Preview 與 Production 共用現有 Firestore，正式站仍用舊網址驗證時，不在 Preview 儲存新背景。正式程式上線後，才從正式首頁登入管理員測試上傳與儲存。

刪除主 repo 舊影片前，確認正式 `/home-background.mp4` 回應標頭為 `X-Home-Video-Source: assets`，再比對原影片雜湊。只有內容一致不能證明來源已搬移。
