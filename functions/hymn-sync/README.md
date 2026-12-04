# CLC Hymn AutoSync v2.3｜第一階段完整安裝版
更新：2026-12-05。程式已整合；正式 Google 授權、真實 Gemini 辨識與 Firebase 寫入須由擁有者驗收，不能把單元測試當成正式入庫。

## 目標
每週自動發現江翠、新莊、林口主日（含青崇、晚崇）敬拜文件，提取當週歌單、Key、BPM、走法與歌詞，補齊缺少的歌詞和歌譜，留下原譜資料夾及來源。已存在內容不覆蓋；異版或歧義留待複核。第二階段網頁讀取同一週歌單與 Song ID，連至既有歌詞／和弦譜，不另建內容庫。

## 一次性安裝
1. 使用同一 Google 帳號開啟 https://script.google.com/ ，建立私人獨立專案 CLC Hymn AutoSync。帳號須有敬拜歌詞與樂譜讀取權限、私人佇列擁有權及 clc-ya-portal Firestore 適當 IAM 權限。不要分享專案或佇列，不需部署 Web App。
2. 將本目錄的 Code.gs、AutoSync.gs、Gemini.gs 分別放入三個 Apps Script 指令碼檔；專案設定勾選顯示 appsscript.json，替換為本目錄 manifest。勿同時安裝舊版重複函式。
3. Google AI Studio https://aistudio.google.com/ 確認既有 Gemini API 專案使用 Free tier、沒有開啟付費計費，且有權將必要原譜傳給 Gemini。免費方案可能將內容用於改善 Google 產品；不接受即不要啟用。既有 QT 使用的 API key 可沿用，但 GitHub Secret 無法直接讀出；不要貼到聊天或 repo。
4. Apps Script 專案設定 → 指令碼屬性（Script Properties）新增：
   - GEMINI_API_KEY：既有 API key
   - HYMN_GEMINI_ENABLED：true
   - HYMN_FREE_TIER_AUTHORIZED：true
   可選 HYMN_GEMINI_DAILY_SONGS（1–50，預設 12）。此為程式上限，不是 Google 免費配額保證；預設每日最多 24 次生成請求。HTTP 429/503 暫停四小時，不切換付費模型。
   HYMN_FREE_TIER_AUTHORIZED 表示擁有者已核對免費方案與資料處理授權，不是程式能驗證帳單的證明。免費額度不足時不啟用付費備援。
5. 儲存，執行 checkHymnAutoSync 完成 Google 授權，確認讀取資料庫及來源成功；再執行 checkHymnGemini，確認可用模型（不送原譜）。若 403，檢查 Google 帳號/IAM/API/Workspace 政策；不要為 Apps Script 放寬前端安全規則。
6. 驗收：手動執行 testHymnAutoSyncOne（最多一份真實敬拜文件，會補寫缺少歌詞/連結）；再執行 testHymnGeminiOne（最多一首缺譜，兩次 API 呼叫，會在一致且驗證通過時入庫）。查看私人報告與網站的資料。若目前沒有符合條件的新歌，不能視為已驗證新增歌譜。確認成功才執行 installHymnAutoSync 一次。
7. 安裝會先檢查兩類權限，再建立四個觸發器並移除舊同名觸發器；建立失敗時回收本次新增觸發器。停止全部工作執行 stopHymnAutoSync。Google 時間觸發器在指定時段執行，不保證整點。

## 自動工作
- 06、18 時段：runHymnAutoSync。掃描服務日期前後 21 天，跨年度自動選年度子資料夾；首次補掃窗口內文件，後續依 File ID / 修改時間 / 未完成狀態處理。每次最多六份，時間界限四分鐘；優先尚未處理項目。僅接受已知主日 Google Docs 命名；其他文件留人工處理。
- 每兩小時：runHymnGemini。只處理資料庫仍缺和弦譜的歌。查原譜資料夾，優先和弦譜與當週 Key；無和弦譜時可嘗試唯一明確的五線譜／簡譜，但只能擷取原有和弦。多版本歧義、分頁、模糊、無和弦標註時不匯入。保持原譜 Key，當週 Key/BPM/走法另記。每次最多兩首，預設每日最多十二首，每首兩次辨識；兩次結果一致、ChordPro 結構及小節數檢查通過才補入。這些是自動品質門檻，並非人工音樂校對。只使用可用的 Gemini 3.5 Flash-Lite 或 3.1 Flash-Lite，無可用模型／額度不足則停止；程式無法查帳單，須由擁有者維持免費方案。
- 每 15 分鐘：runHymnSync。處理 AI/人工直接指定歌曲的私人 JSON 工作佇列，無需手動網站上傳。
- 跨分堂同歌使用同一 Song ID，已存在譜不再送 AI；同一原譜版本需人工確認的項目不再反覆消耗 API，暫時性錯誤次日重試。來源變更時重新比對。不將歌詞送給 Gemini。

## 來源、結果及第二階段資料
- 私人佇列：https://drive.google.com/drive/folders/1DcDr4wbWAUotAyu0ql5EJEbwba3UFkrF
- 自動建立 AutoSync v2 reports，每個來源 File ID 一份最新 event-*.json，含分堂、日期、原順序 setlist（包括尚待確認歌曲）、Song ID、Key/BPM、走法、來源、轉錄狀態與原因。歌單修改不重複計數。報告保留在私人 Drive；不把歌詞或原譜送入公開 GitHub。第二階段將建立適當權限的週歌單查詢介面和合併下載，目前尚未上線。
- 既有六份真實敬拜文件測試：21 個歌曲出現項目，20 個安全解析、一個待確認。未使用正式 API 或寫入資料庫。

## 私人指定歌曲佇列協定（v1 相容）
檔名 hymn-sync-唯一識別碼.json；kind=hymn-sync-v1，songs 1–20 首。欄位 title、category、lyrics、source（ChordPro）、bpm、originalFolderUrl、lyricsSourceUrl。至少一種內容或 metadata；歌詞必須附原始來源，歌譜必須附原譜資料夾。AI 每次同步應雙向查找歌詞、和弦譜、BPM 和來源，以既有索引及 Workspace 優先；不猜測、不覆蓋非空內容。只接受佇列擁有者工作檔；result.json 記錄結果，讀回成功才能稱已入庫。失敗修正後用新 job 送出。
Firestore 更新以單首原子 commit 與 updateTime/exists 前置條件保護；不刪歌、不改權限、不改 PPT。既有非空歌詞、歌譜、BPM、來源連結保留。Apps Script 使用 Google OAuth/IAM 而非前台 rules。

## Firebase 獨立事項
和弦譜公開讀取是另一項發布：只改線上 hymn_chord_layouts 的 get 條件，使 active song 可讀，其他寫入仍限 Superuser。不需為 AutoSync 另開寫入規則。使用者已回報完成前一輪操作，正式訪客讀取仍需實測；不要重複覆蓋整份 Rules。

## 測試
node --test functions/hymn-sync/sync.test.cjs
GitHub Actions 僅執行測試，不觸碰正式 Firebase。真實 Apps Script、Gemini 額度和雲端寫入仍以步驟 5–7 驗收為準。
