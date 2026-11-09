# YA 首頁背景影片：後台直接上傳 GitHub

**介面完全不變**。管理員在首頁「首頁風格調整」選 MP4 → 本機預覽 → 按「儲存套用」，即由 Cloudflare Pages Worker 安全上傳至 `CLC-Darren/clc-ya-portal` 的 `main` 分支根目錄 `home-background.mp4`。已存在的影片直接覆寫同一路徑，不會多出另一個檔案；舊版本仍保存在 Git 歷史中。Cloudflare Pages 從 GitHub 收到 commit 後自動部署，訪客重新載入即可播放新版。

## 第一次使用：需要完成兩項設定

1. **建立 GitHub fine-grained Personal Access Token**：到 https://github.com/settings/personal-access-tokens/new ，Repository access 選 **Only select repositories**，只勾選 `CLC-Darren/clc-ya-portal`，Repository permissions 的 **Contents** 選 **Read and write**，其他權限保持預設。建議設定有效期限，屆時需要更新權杖。
2. **將 Token 加入 Cloudflare Pages 的加密 Secret**：開啟 https://dash.cloudflare.com/ → Workers & Pages → YA 專案（對應 `clc-ya-portal.pages.dev`）→ Settings → Variables and Secrets → Add。名稱必須是 `GITHUB_VIDEO_TOKEN`，類型選 **Secret / Encrypt**，值貼上剛生成的 Token。存檔後確認此 Secret 已套用至 **Production**；必要時重新部署。**Token 不要加入 `header.js`、GitHub 程式碼或任何公開檔案，也不要貼在對話中。**

接著把更新包內的檔案按原路徑覆蓋上傳 GitHub。新影片在網站後台選檔並儲存，不需再次進 GitHub 操作。預計需等 Cloudflare 部署完成後，新訪客／重新整理頁面才會播放新影片。

## 設計與限制

- 固定路徑：`/home-background.mp4`，大小 **0–10 MiB（不含 0）**、MP4、30 秒以內；前端檢查影片可播放，後端檢查大小及 MP4 檔頭。
- GitHub 更新覆寫的是目前檔案，**Git 歷史仍保留舊版本**，不會真正永久清除過去的影片內容；只放可公開的首頁背景。
- 由 Firebase ID Token + Firestore `admin_users` 驗證已驗證 Email 的 Admin（兩位 bootstrap 管理員亦適用），Viewer、已停用管理員與未登入者均不得上傳。
- 只有 Worker 知道 GitHub Token；不開放前端直接寫入 GitHub。新影片上傳成功後才寫 Firestore 的 `system_config/home_appearance`。
- GitHub commit 完成不代表 Cloudflare 已部署：新影片可能需要片刻才更新。在部署完成前，舊影片可能繼續播放，首次上傳可能暫時顯示原背景。
- **重要限制**：因覆寫相同公開檔案，如果 GitHub 上傳成功、但 Firestore 設定寫入失敗，部署後仍可能換成新影片。網站會提示此情況，請重新儲存設定；這是採用固定檔名與最少改動方案的限制。
- 本次未更改 Firebase Storage、Firestore Rules、CSS、其他後台頁面或歌詞搜尋。
- Cloudflare Workers Free 每次請求有 CPU 配額；本實作由瀏覽器轉 Base64、Worker 以串流代理至 GitHub，避免伺服器端大型編碼，但仍需在真實 Pages 環境測試。若遇到 CPU 限制須再調整架構，不能保證所有 10 MiB 影片都會成功。
