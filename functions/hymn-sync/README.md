# Hymn Sync v1｜Google Apps Script 私人匯入佇列

狀態：程式及測試已提交；尚未安裝 Apps Script 觸發器或驗證正式 Firebase 寫入。不得聲稱已匯入。

## 架構
AI 經已連接 Google Drive 擷取教會原始歌詞、歌譜、BPM，整理為 job，直接上傳至 [私人匯入佇列](https://drive.google.com/drive/folders/1DcDr4wbWAUotAyu0ql5EJEbwba3UFkrF)。不要求使用者手動下載／上傳 JSON。Apps Script 每五分鐘掃描，使用安裝者的 Google OAuth 與既有 Firebase IAM 權限寫入，生成私人 result.json。GitHub 僅存程式及測試，不存原始歌詞或工作載荷。無公開寫入 API、無新增付費 AI API。此版以私人佇列代替原規劃公開 HTTP Sync API，減少金鑰管理。

## 一次性安裝（需要佇列擁有者且已有 clc-ya-portal Firestore 適當 IAM 權限）
1. 同一 Google 帳號開啟 https://script.google.com/ ，新增獨立專案 CLC Hymn Sync。勿分享專案或佇列，不要開啟「知道連結的任何人」。
2. 複製 Code.gs 完整內容至專案的 Code.gs。專案設定勾選顯示 appsscript.json，貼上本目錄 manifest，儲存。
3. 選擇 checkHymnSync 執行，檢視 Google OAuth 權限後授權。這一步只讀取正式索引，不寫資料。若 403，先核對帳號 IAM、Firestore API 及 Google Workspace 政策；不可放寬網站 security rules 或新增公開權限。Google OAuth 走 IAM，並非 Firebase 前台 security rules；請妥善保護 Script 與佇列。
4. 執行 installHymnSync 一次。以一首真實歌曲進行正式驗收，再讀回 result.json 確認完整結果、網站顯示及既有資料不被覆蓋。若需停止，執行 stopHymnSync。
5. 連接器無 Apps Script 安裝或 IAM 修改工具，因此上述 Google 授權及安裝需要擁有者本人操作。沒有完成前不得送出正式工作並聲稱自動匯入可用。

## AI 每次新增歌曲
- 優先既有歌單索引指路，再查 Workspace 歌詞及原始和弦譜，雙向搜尋、補齊缺少資料，附來源 URL、BPM。不要猜測。
- 核對歌名、別名、版本，遇同名異曲停止。job 為 UTF-8 JSON，檔名 hymn-sync-唯一識別碼.json；kind 為 hymn-sync-v1，songs 為 1–20 首；每首 title、category、lyrics、source（ChordPro）、bpm、originalFolderUrl、lyricsSourceUrl。缺少欄位可以空白；至少一種資料或 metadata 存在，歌詞必須有原始來源，歌譜必須有原譜資料夾。不要將未核對歌詞或虛構歌譜放入正式佇列。
- 使用 Drive 連接器直接將已完成的 JSON 上傳到上述私人資料夾；不透過公開 GitHub/網站。只接受佇列擁有者所擁有之工作檔。等待結果的工作不得冒充已寫入；下次讀 result.json 才可報告結果。單次三個 job，每五分鐘處理，失敗留結果，修正後用新 job 重送。
- 安全邊界：只能新增歌詞／歌譜、補空白歌詞、補缺少標題 BPM 或原譜連結，不覆蓋既有非空白歌詞、已有和弦譜、已有 BPM/原譜連結，不刪除、不改角色、不改 PPT。不同版本列衝突。採 Firestore commit 與 updateTime/exists precondition，防止併發覆蓋。歌詞新增與修訂、索引、歌譜同一首原子寫入；跨歌曲各自獨立。結果記錄來源，不自動改原始 Workspace 文件。
- 版本差異採教會原始版本優先比對，但既有資料有差異時留待確認，不靜默覆蓋。
- 此版尚未支援排班表自動辨識、每週定時選歌或自動產出 PPT；下一階段在基礎匯入驗收後再接續。

## 測試
node --test functions/hymn-sync/sync.test.cjs
GitHub Actions workflow 僅測試，不接觸正式 Firebase。部署前核對測試結果；正式寫入及瀏覽器回歸必須另外驗收。
