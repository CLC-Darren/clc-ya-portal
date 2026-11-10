# COCYA 首頁影片：獨立素材 repository

保留現有 layout、首頁編輯圖示、預覽、遮罩、取消與儲存操作。此次只遷移影片儲存與讀取；Firebase 登入、Firestore `system_config/home_appearance` 及其他功能繼續使用。

## 架構與權限

選片 → 原首頁預覽 → 儲存 → YA Worker 驗證管理員 → 寫入 `CLC-Darren/clc-ya-assets/main` 的 `videos/<UUID>.mp4` → 等素材 Pages 的新版本確實可播放 → 才更新首頁設定。

- 素材 repo 為 Public；主網站 repo 保持 Private。
- Token 僅授權素材 repo 的 Contents 讀寫。後端使用新 Secret `GITHUB_ASSETS_TOKEN`，不回退使用舊 `GITHUB_VIDEO_TOKEN`，不把憑證傳到前端。
- 版本檔名由後端產生；前端不能指定 repo、分支或任意路徑。素材 origin 僅接受 HTTPS 的單層 `project.pages.dev` 網域。
- 每次換片建立獨立版本，失敗時不覆寫舊片、不更換公開設定。
- MP4、最多 10 MiB、30 秒以內、靜音循環播放等限制保留。

## 首次帳號設定

1. 建立公開的 `CLC-Darren/clc-ya-assets`，初始化 README 及 `main` 分支。將新 repo 加入 ChatGPT／Codex GitHub 應用程式的授權範圍，讓代理能搬移素材。
2. 讓 Cloudflare GitHub 應用程式可讀取素材 repo。建立獨立 Pages，建議名稱 `clc-ya-assets`，來源為新 repo 的 `main`，Framework 選 None、Build command 留空、Build output directory 為根目錄（`.`）。介面若要求命令，可使用 `exit 0`。
3. 記錄實際公開網址，例如 `https://clc-ya-assets.pages.dev`。素材專案不放網站程式或 Secrets。
4. 到 https://github.com/settings/personal-access-tokens/new 建立 fine-grained Token：Resource owner 為 `CLC-Darren`、Only select repositories 只選 `clc-ya-assets`、Contents 為 Read and write，其餘維持預設。依 GitHub 政策可選 No expiration；這代表不自動到期，仍可撤銷，並非保證永久有效。
5. 在 **YA 主網站** Cloudflare Pages 的 Production 設定：`GITHUB_ASSETS_TOKEN` 為新 Token（類型 Secret／Encrypt）；`HOME_VIDEO_ASSETS_ORIGIN` 為素材站實際 origin，不加路徑、query 或結尾 `/`。
6. 測試分支需要同樣的 Preview 設定。修改環境設定後，重新部署對應版本才會生效。

Token 不貼到聊天，不放 JavaScript、README 或 GitHub。建立 repo、Pages 及 PAT 屬帳號操作；修改既有 repo 內容的權限不代表能執行這些操作。

## 搬移與清理順序

1. 將主 repo `home-background.mp4` 的相同 bytes 放到素材 repo `videos/legacy-home-background.mp4`，比對 SHA-256。可加入 `_headers`，為 `/videos/*` 設定 MP4、immutable 快取及 nosniff。
2. 等素材 Pages 部署成功，確認 HTTP、MP4 MIME、Range 與雜湊。
3. 完成 YA Pages 新 Secret／origin 設定，再合併並部署新版程式。
4. 原 Firestore 設定仍可使用 `/home-background.mp4`。新版 Worker 以固定路徑從素材站串流原影片；素材未就緒時退回主 repo 舊片，不向素材站轉送 Authorization。
5. 測試管理員上傳與儲存：等待素材站新 UUID 影片就緒後才寫設定；新訪客重新整理會讀新網址。等待逾時可重試，同片不重複提交。
6. 確認原網址已由素材站提供且雜湊一致、新上傳正常後，才刪主 repo 目前分支的 `home-background.mp4`。Git 歷史保留，不重寫歷史。
7. 最後移除 YA Pages 舊 `GITHUB_VIDEO_TOKEN` Secret，並到 https://github.com/settings/tokens 撤銷先前授權主 repo 的舊 PAT。刪 Secret 不等於撤銷 Token；不要撤銷新 Token、GitHub 連線或其他專案共用憑證。

前置設定與驗證完成前，不刪舊影片、不停用正式上傳、不撤銷舊 Token。

## 驗收

- 桌機／手機、深淺模式、影片有無播放，主要元素位置與尺寸須與原版一致；HTML、CSS、header、PWA、歌詞及場地不修改。
- 未登入、Viewer、停用帳號拒絕上傳；保留後端 Firebase 管理員驗證與同源檢查。
- GitHub 寫入固定在素材 repo；僅有舊 Secret 時不能上傳。
- 新檔 404、HTML fallback、非 MP4、redirect 或部署逾時時，不切換公開設定。
- 取消、權限撤銷、上傳／設定儲存失敗及無效網域不更新公開設定。
- 未配置素材站時，舊片照常可讀；新上傳明確提示缺少設定，不偷偷寫回主 repo。

公開 GitHub 和 Pages 均可取得影片，Git 也可能保留歷史版本；只放可公開素材。

## 已完成的程式驗證

- Chromium／Playwright：33 項通過，含桌機／手機深淺模式的版型與介面比對、實際 MP4 播放、部署就緒門檻、重試不重傳、取消、權限撤銷、設定讀取失敗防誤寫及舊網址相容。Auth、Firestore 和上傳／部署 API 使用模擬，不碰正式資料。
- `node --test tests/home-video-assets.test.mjs`：23 項通過，涵蓋權限、固定 repo 隔離、舊 Secret 拒用、Base64 串流、10 MiB 邊界、素材檔頭與 legacy 代理。無新增測試依賴。
- 10 MiB 為 Node 模擬測試；正式 Cloudflare 的 CPU 配額、真實帳號上傳及素材站部署須在帳號設定完成後驗證。
