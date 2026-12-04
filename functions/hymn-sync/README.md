# Hymn AutoSync v2｜教會敬拜文件自動同步

## 第一階段完整驗收門檻（更新 2026-12-05）
暫停使用者安裝，直到掃描、Gemini 轉錄、匯入及正式驗收步驟統一。Gemini.gs 已提交，包含免費模型候選動態比對、原譜檔案及 Key 選擇、獨立雙讀、ChordPro 結構驗證與每日最多三首、每次最多兩首。API 失敗不換付費模型，疑難項目留私人報告。原譜多版本不明、只有非和弦譜格式或模糊內容暫不自動入庫。尚未用真實 API key 測試，也未完成 runHymnGemini 的排程整合；不要以舊版安裝指令宣稱全自動啟用。
既有 QT 的 GEMINI_API_KEY 可沿用同一 Google API 專案及金鑰（確認其允許 Apps Script 呼叫，且 Google AI Studio 為 Free tier），GitHub Secret 無法直接跨至 Apps Script。最後由擁有者在私人 Apps Script 的 Script Properties 設定 GEMINI_API_KEY；HYMN_GEMINI_ENABLED=true、HYMN_FREE_TIER_AUTHORIZED=true 代表確認免費方案及有權將原譜送至 Gemini。免費方案內容可能被用於改善 Google 產品；未授權、未設定、免費額度不足或無適用模型即停止 AI。歌詞純本機解析，不傳入 Gemini，原始樂譜僅於缺譜時送必要原檔。勿將金鑰寫入 repo、前端或日誌。
第二階段：以第一階段來源 File ID、日期、分堂、歌曲順序、Song ID、Key/BPM/走法及完成狀態建立週歌單查詢頁。使用既有歌詞及和弦譜深連結，不另外複製歌詞版本、不複製同一份歌譜；缺譜可連回有權限的原譜搜尋。週歌單讀取介面、合併歌譜下載及排名更新尚未開發。
Firebase：和弦譜訪客讀取為獨立前端功能，需將線上 hymn_chord_layouts 的 get 條件改為 active song 可讀（其他寫入仍限 Superuser），GitHub 規則已修復但尚未發布。不要直接覆蓋整份線上規則。Apps Script 使用 Google OAuth/IAM 寫入，不需開放 Firestore 前端寫入規則。正式環境仍未驗收。


## v2 安裝入口（2026-12-04）
- 同一個 Apps Script 專案（建議名稱 CLC Hymn AutoSync），不是 Cloudflare 或 Firebase Functions。將本目錄 Code.gs（v1 安全寫入與私人佇列）及 AutoSync.gs（v2 掃描與解析）分別貼入兩個指令碼檔；專案設定顯示 appsscript.json 後，使用本目錄新版 manifest。
- 使用可讀取敬拜歌詞與樂譜資料夾、擁有私人佇列且具 Firestore 適當 IAM 權限的 Google 帳號。勿公開 Apps Script 或佇列。執行 checkHymnAutoSync，先確認唯讀測試結果；再執行 installHymnAutoSync 一次。它會取代 v1 的同名觸發器，安裝每天台北時間 06、18 時段掃描及每 15 分鐘私人匯入佇列。Google 時間觸發器不是精準整點。
- 首次正式測試可手動執行 runHymnAutoSync；此函式會實際寫入符合條件的資料。stopHymnAutoSync 可停止兩類觸發器。
- 原始資料：教會敬拜歌詞年度資料夾（江翠、新莊、林口主日，含青崇），以及樂譜資料夾。掃描服務日期前後 21 天；首次補掃窗口內文件。只讀取尚未處理、修改時間變更或未完成文件的內容。每次最多六份、預留四分鐘時間界限，優先新文件。跨年度自動找年度子資料夾。其他日期、命名及檔型暫不自動匯入。
- 確定性解析標題、Key、BPM、走法、歌詞段落；原譜以字數／英文類別內精確名稱及祢／你變體查找。缺少歌詞才新增或補齊；不覆蓋非空歌詞、已有和弦譜、BPM 或原譜連結。每次沿用 v1 Firestore 原子寫入及併發前置條件。當週 Key、速度及走法保存在紀錄，不擅自改原始 Key。
- 私人匯入佇列內自動建立 AutoSync v2 reports 子資料夾，每個來源 File ID 一份最新報告，含日期、分堂、歌單順序、來源、更新結果及待複核項目。不同版本、未知段落、原譜歧義及待轉錄歌譜均標記；此版不呼叫 AI、不猜測和弦、不將原譜圖片自動轉為 ChordPro。後續 AI 需讀取私人報告，核對原譜，再提交 v1 job；尚未自動串接 AI。報告可供後續使用頻率統計，但本版未自動更新既有排名網站或服事表。
- 實際來源格式試驗：2026-12-06 與 12-13 共六份三分堂文件，21 個歌曲出現項目中 20 個通過解析、1 個因不明提示待複核。沒有將測試歌詞存入 GitHub。正式 Apps Script 尚未安裝，Firebase 寫入及排程仍待擁有者驗收。
- 下方 v1 說明保留作為手動佇列協定及安全邊界參考；安裝請以本節 v2 為準。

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
