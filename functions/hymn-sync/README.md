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
- 私人佇列：https://drive.google.com/drive/folders/1phHzFY6jUKA3e3CPmkNq6dCOpusQIKBL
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


## 2026-12-05 凌晨交接｜正式環境驗收暫停點（必讀）
### 架構及不變原則
- Workspace 帳號 darren.lin@twclc.org 擁有及執行獨立 Apps Script「CLC Hymn AutoSync」，讀取敬拜來源、私人佇列與排程；原 Firebase 管理私人 Google 帳號負責 IAM 管理，兩者不必相同。Gemini key 可來自另一專案，須確認 Free tier、無付費備援及原譜資料處理授權。
- Apps Script：Code.gs 核心 Firestore REST/OAuth、AutoSync.gs 原生 Drive/Docs 掃描、Gemini.gs 缺譜才轉錄、appsscript.json Asia/Taipei 與 scopes。無 Web App 部署；不重寫、不放寬 Firebase Rules。
- Gemini 每兩小時檢查，最多兩首/批，預設十二首/日是上限不是固定消耗；無待處理缺譜不呼叫 Gemini；已有譜、無合適原譜或同版本待人工複核跳過。有舊待處理缺譜亦可執行，不必當天有新歌詞。每首最多兩次生成，另有模型查詢；不送歌詞。
- 第二階段沿用 event reports、Song ID 和現有內容庫，做各分堂每週歌單及合併下載；未開始。
### 已完成及實際證據
- [x] GitHub v2.3 tests #20（run 47377381696）及更換佇列 Code.gs/README 後兩輪 Actions success；不是正式入庫驗收。
- [x] 四個檔案已放進 Workspace Apps Script；使用者回報三項 Gemini Script Properties 已設定，實際 API/免費帳單狀態仍待驗證，不記錄 key。
- [x] 原佇列誤建在私人 Google 帳號，Workspace 讀取失敗。新 Workspace 私人佇列為上文連結；已更新 main Code.gs、兩份 README，使用者亦已修改 Apps Script HS_FOLDER。
- [x] diagnoseHymnDrive 實機結果：執行帳號與擁有者相同、Folder ID 正確、資料夾讀取成功、PRIVATE、Editors 0。先前 Drive 錯誤已排除。
- [x] checkHymnAutoSync 現在通過 hsQueue，停在 Code.gs:83 Firestore REST GET hymn_meta/index；diagnoseHymnFirestore 實機回傳 HTTP 403、PERMISSION_DENIED、Missing or insufficient permissions。IAM 不足為主要假設，尚未確認實際角色，勿稱根因已完全證實。
- [x] Workspace 進 Google Cloud Console 被 2SV 政策阻擋（畫面稱組織管理者尚未開放）；改由原 Firebase 管理私人帳號登入 Console，已成功進入 clc-ya-portal 專案並打開 Grant access 的 Select a role 選單。尚未收到 Save 成功證據。
### 下次接續順序（不重做前面）
1. 現在停在 Google Cloud IAM 選角色畫面：https://console.cloud.google.com/iam-admin/iam?project=clc-ya-portal 。以私人管理帳號先確認 Workspace principal 現有權限；若不足且接受該角色的資料庫級權限，選 Cloud Datastore User (roles/datastore.user)，principal darren.lin@twclc.org，無需 Owner/Editor，按 Save。該角色可讀寫整個資料庫並不限歌譜；若不接受需另議更窄的後端架構。不得用放寬前端 Rules 替代 IAM。
2. 回 Workspace Apps Script 執行 checkHymnAutoSync（AutoSync.gs）；核對 Execution log 的 index 讀取及來源掃描結果。若仍 403，不重複授權，使用 diagnoseHymnFirestore 並檢查 IAM 生效、有效角色/政策、OAuth scope/API。兩次同問題不成功即停損。兩個 diagnose 函式為本機暫加唯讀工具，未提交 repo，不需重貼。
3. 執行 checkHymnGemini（Gemini.gs），只查模型，不送譜；核對可用模型及免費方案。
4. 手動 testHymnAutoSyncOne、testHymnGeminiOne，檢查私人 report、Firestore 回讀、網站歌詞與和弦譜；沒有真正缺譜成功匯入不可視為完成。確認訪客公開讀取亦正常。
5. 全部驗收後才 installHymnAutoSync 一次；查四個觸發器。未啟用正式排程，沒有已確認的真實歌曲寫入。
6. 再進第二階段。
### Problem Solving / Tool-First
依 DX04L/ideas-incubator DEV-PRINCIPLES.md 1-4/1-5/1-7：以官方原生 OAuth/IAM、唯讀診斷、最小修正優先；AI 判斷，GitHub Actions 跑回歸，使用者只做真機授權。Playwright 留給第二階段網站驗收；不把單元測試當實機成功。後續可改善錯誤摘要顯示，但不為本次授權先改核心。私人帳號的 ChatGPT Drive 連接器不一定可直接提交 Workspace 私人佇列，手動指定歌曲工作流待另驗，勿共享或放寬佇列安全。

## 2026-12-05 上午驗收更新（優先於凌晨交接）
- 09:10 實機已讀 Firestore index：ok:true、songs:1023、writeTest:false。先前 HTTP 403 已排除，讀取通過，寫入仍待驗收。
- DocumentApp.openById 拒絕 documents.readonly；使用者修正本機 manifest 為 auth/documents 後，09:32 checkHymnAutoSync 完成，mode:read-only、candidates:15、scoreGroups:14，樣本歌名/Key/BPM 解析成功。同步 GitHub manifest；程式仍僅讀來源 Docs，不寫來源文件。授權範圍較原先大。
- 下一步 checkHymnGemini，再 testHymnAutoSyncOne、testHymnGeminiOne，查實際入庫及網站回讀，驗收後才啟用排程。尚無真實寫入或 Gemini 轉錄成功證據。
- 新需求：快歌10首、慢歌10首，四批各5首，先比對既有歌曲並補齊缺項。ChatGPT Drive connector 查 Workspace 私人佇列回404，不能直接提交工作；保持私人佇列安全，待另驗工作流。每日12首及每批2首的 Gemini 自動轉錄限制不變。尚未確認任何一首新需求已入庫。


## 2026-12-05｜排名批次接續（快慢各10首）與三項同步驗收
- 09:34 實機 checkHymnGemini 回傳 ok:true, model:gemini-3.5-flash-lite, scoreSent:false。使用者表示基本驗證已完成，要求優先處理歌曲；未收到 testHymnAutoSyncOne / testHymnGeminiOne 寫入與回讀的完整紀錄，不能稱正式排程已驗收。
- GitHub reference/hymn-ranking/index.html 重新計算全教會近三年 2023-12-05～2026-12-04：3790 筆、536 首，與原 Excel 一致。原譜登錄表 js/hymn-original-folders.js 有50首。前次 Batch 003 使用江翠主日2026排名，故不能把新範圍直接稱為快/慢第21–30名。以新範圍按頻次排序、現存索引的快歌/慢歌分類、排除前50首及已完整入庫歌曲，挑各10首；未分類、同名歧義、既有內容不完整但不宜覆蓋者列報告，不猜測。
- **每首歌的驗收單位＝歌詞＋和弦譜＋原始 Google Drive 原譜資料夾連結，三項同步；BPM/Key 有可靠來源一併補。** 前50首只做存在性回讀，不要讓使用者逐首肉眼核對；內容精確性及音樂校對留後續。資料庫存在不等於內容正確，原譜登錄表不等於三項入庫。
- ChatGPT Drive connector 實測連接個人 Gmail，而 Apps Script 為 Workspace；新私人佇列讀取 HTTP404，直接遠端呼叫 Apps Script 的能力目前不可用。既有公開或共用來源與私人佇列權限不同；不分享私人佇列、不降級安全、不新增公開寫入 endpoint。
- 新增獨立選用 RankedBatch.gs，沿用已授權的 Code.gs / AutoSync.gs / Gemini.gs，不改正式掃描、既有網站、授權或定時觸發器。擁有者只需在 Apps Script 新增一個指令碼檔 RankedBatch，貼入 GitHub 同名完整內容並儲存，執行 runHymnRankedBatch。若要先唯讀審查，可執行 auditHymnRankedBatch（只讀 Firestore，私人 Drive 保存計畫）。首次讀回前50首三項狀態，選出尚缺資料的快歌10、慢歌10，按快5、慢5、快5、慢5分四批。每次 run 最多處理當前批次5首；時間/額度不足可再次執行接續，不重新建立計畫；每日12首的共用嘗試上限與4小時冷卻不變。未分類或候選不足如實列出，不硬湊。
- 新批次處理前確認 Song ID、既有資料、原譜資料夾；必要時讀取近三年排名對應的近期最多10個敬拜日期，沿用既有 Docs parser 查缺失歌詞及 Key/BPM；找不到可信來源或有歧義時列待人工確認，不送猜測結果入庫。已有歌詞或歌譜不重做，缺譜才使用 Gemini 兩次交叉辨識。新批次缺歌詞且缺譜時須先備齊，才以既有 hsSyncOne 逐首 commit，回讀三項才標 complete。原譜連結以 {clc_original: ...} 隨和弦譜保存。
- 私人報告：Workspace 私人佇列內 ranked-batch-20261205.json；包含原50首的存在性、候選順位/分類、每首處理結果及失敗原因、回讀狀態。日誌僅顯示歌名及狀態，不輸出歌詞、譜面、API key。當前新增程式尚未在正式 Apps Script 安裝/執行，實際入庫數未確認。
- 已知待改善（不阻塞本批）：正式 AutoSync 仍為先掃歌詞後補譜兩階段，不能把單項寫入當成完整匯入；未來統一完整狀態及歌詞來源持久化。既有排程 Gemini 重試紀錄暫未與手動 ranked plan 的失敗指紋雙向合併，手動批次執行時不啟用正式排程，避免重複轉錄。讀寫真正來源之權限、分類覆蓋率、實際批次耗時、原譜版本歧義及免費額度均待真機報告確認。
- 依 Problem Solving / Tool-First：重用已授權的原生 Apps Script、Firestore、Drive、Gemini，僅新增一次性批次介面；GitHub Actions 驗證分類去重、三項完整條件、共用資料與不重複執行，不能代替真機入庫回讀。使用者不必逐首人工確認，AI 也不得把來源索引或模擬結果當正式完成。

### 2026-12-05 09:56 更正（優先於上段）
使用者改為全教會近一年（2025-12-05～2026-12-04，1293次、352首），不是近三年。先處理排名最高的未完成快歌10首、慢歌10首，四批各5首；前50首完整稽核延後提醒，不阻塞本批。現有原譜索引50首暫排除，候選依正式資料庫分類和三項狀態選取。RankedBatch.gs 已換為一年快照，私人計畫檔 ranked-batch-one-year-20261205.json，避免誤用三年計畫。仍需擁有者貼入最新版並執行 runHymnRankedBatch；本對話無法直接執行 Apps Script，未確認新增入庫。三項同步規格不變。

### 2026-12-05 待辦索引
原 12/5 23:00 ChatGPT 一次性接續提醒已依使用者指示停用；實際專案待辦仍保留，由 Core AI 待辦索引追蹤。未因此啟用或停用 Apps Script 正式觸發器。

## Core AI task metadata
此區是本專案目前待辦的機器可讀摘要，與上方最新交接同次更新；完成須有驗收證據。Core AI 快取只讀此來源。

<!-- core-ai:tasks:v1 -->
```json
[
  {
    "id": "HYMN-20261205-01",
    "project": "Hymn AutoSync",
    "title": "手動 Superuser JSON 批次匯入與回讀",
    "status": "awaiting_user",
    "priority": "unspecified",
    "next_action": "依最新手動 JSON 交接匯入已交付批次，回傳正式匯入摘要及最新完整性稽核；AI 排除已成功入庫者並續作。",
    "evidence": "2026-12-05 最新手動流程優先於 RankedBatch；來源記錄14筆缺譜有效紀錄 JSON 已產出，未確認正式入庫。近三年江翠排名僅為這一輪手動選曲依據。"
  },
  {
    "id": "HYMN-20261205-02",
    "project": "Hymn AutoSync",
    "title": "前50首稽核及正式 AutoSync 驗收",
    "status": "pending",
    "priority": "unspecified",
    "next_action": "不重跑現有測試；有自然缺譜候選再驗證 Gemini，核對耶穌基督 metadata 回讀及後續定時執行。",
    "evidence": "2026-12-06 兩份真實 event report 均 complete，六首已有歌詞歌譜，五首未寫入，一首 metadata 更新成功。四 triggers 已建立，首個 time-driven runHymnSync Completed。尚缺獨立欄位回讀及有候選的 Gemini 實際轉錄。"
  },
  {
    "id": "HYMN-20261206-01",
    "project": "Hymn AutoSync",
    "title": "正式驗收後整合管理員聚會歌單及持續更新",
    "status": "pending",
    "priority": "unspecified",
    "next_action": "先完成 HYMN-20261205-02 正式 AutoSync 驗收，再審查並合併 feature/admin-hymn-setlists；發布必要 Rules、唯讀 Sheets 授權、首次同步回讀及持續更新測試，RankedBatch 共用即時索引。",
    "evidence": "2026-12-06 第一版分支單元測試通過 run 47553047475；未合併、未部署、未啟用正式同步。使用者要求先驗收原系統。"
  },
  {
    "id": "HYMN-20261206-02",
    "project": "Hymn AutoSync",
    "title": "後續：敬拜團專屬本週歌單及樂手／Vocal 下載",
    "status": "pending",
    "priority": "unspecified",
    "next_action": "暫緩；待 HYMN-20261206-01 完成且系統穩定，由使用者另行啟動。規劃獨立頁面及受權限保護的唯讀串接合約，共用 Google Drive/Sheets → AutoSync 資料，分堂／聚會週歌單、逐首及整週歌譜與歌詞下載。",
    "evidence": "2026-12-06 使用者明確要求今日僅列待開發，不建立新頁面或 API；權限、網址與下載格式待定。"
  }
]
```
<!-- /core-ai:tasks -->

### 2026-12-05｜同名／別名多筆處理決策（使用者確認）
- 手動 Superuser JSON 匯入：同名／別名匹配到多筆有效 Song ID 時，允許將同一來源的和弦譜、原始 Drive 連結補入每一筆；不因多筆而阻塞。忽略停用紀錄；僅有停用紀錄時不復活、不另建。保留各版本既有歌詞、既有譜面與原譜連結，不自動合併或刪除。缺歌詞時才補；若別名版本的歌詞語言或內容不能確認且原歌詞空白，該筆保留待確認，不錯填。匯入日誌列明各筆紀錄名稱與 ID 尾碼。
- 叫我抬起頭的神：使用者前台只看到一筆，按有效索引處理。成為神蹟的器皿：使用者已移除衝突筆。將天敞開：使用者確認兩種語言版使用同一和弦譜，兩筆皆補入，歌詞各自保留。
- 此次只改網站手動 JSON 匯入路徑，另提供原三首補匯檔。正式 Firebase 寫入須經 Superuser 操作與回讀確認；AutoSync 對應多筆 Song ID 策略列待辦，不在本次改 Apps Script 或排程。


### 2026-12-05｜手動 JSON 選譜與辨識規則（最新使用者確認）
- 本輪先用原有 Superuser 網頁 JSON 匯入路徑，依江翠主日近三年排名，目標快慢各 50 首，每五首存檔。RankedBatch.gs、正式 AutoSync、Gemini 排程驗收留待後續，不作本輪前置條件，亦不修改其規則或程式。
- 先讀 Superuser 的 hymn-completeness-audit-v1 匯出，依有效 Song ID、歌名及別名排除已有譜；資料庫已有歌詞原樣保留，缺歌詞才以可信來源補齊。不同歌曲同名不得錯套；相同歌曲多筆有效紀錄按上節規則補缺，不覆蓋。
- 逐首列出原譜資料夾的全部檔案，比對檔名標註更新日期（無日期參考建立時間）；最新原譜優先，手寫和弦譜優先，和弦譜優先於五線譜／簡譜。同日期再比建立時間及可辨識性。不得只因 PDF 容易讀取而改取較舊原譜。必要時取得原始 PDF/JPG，逐頁視覺辨識，保留原譜 Key、和弦、slash bass、延伸和弦、實際小節與反覆，未知拍位不猜；無可信來源、異曲歧義、模糊或無法忠實表達的演奏記號直接跳過。保存原譜資料夾 URL 與檔名。
- 江翠主日 2023-12-05～2026-12-04 排名索引（509 筆、232 名稱）與 12/05 稽核（1070 有效歌曲，216 已有譜、854 缺譜）比對：以 NFKC、常見代名詞／標點差異正規化，172 名稱匹配均已有譜、21 名稱匹配均缺譜、2 名稱混合已完成及缺譜、37 名稱未匹配，後者需查是否別名或真正新歌；近三年名稱範圍不足以直接選出 100 首新歌。快慢分類有異常，可靠敬拜 BPM 可作人工分類參考，不覆寫既有分類。
- 本輪已產出手動匯入 JSON 14 筆缺譜有效紀錄，含兩筆同歌曲標點版本；尚未執行正式匯入及回讀，不稱已入庫或達成 100 首。已有歌詞無須複製進 JSON。後續繼續前須排除最新稽核中已成功匯入者。


### 手動匯入｜空白歌詞權限修正
- 使用者回傳 SixYear 50 首實際匯入結果：27 首成功，23 首 Missing or insufficient permissions，6 首新增歌詞；23 首為新建待補歌詞候選。不可將這 23 首計為正式入庫。
- 原因：手動匯入交易允許空白歌詞的新歌曲，但 GitHub firestore.rules 的 hymn_songs 寫入仍要求 lyrics.size() > 0。修正僅允許已驗證 Superuser 在同一原子交易中建立 custom 歌曲與和弦譜，或維護已有空白歌詞且存在和弦譜的 custom 紀錄；不允許清空既有非空白歌詞，也不擴張一般 Admin/Viewer 權限。
- 規則修正 commit 18b7f1b69a048f6cd8930041073fc7b9a201f83d；GitHub 不會自動發布 Firebase Rules。由擁有者在正式 Firebase Console 僅修改 hymn_songs 對應歌詞條件，保留現有其他規則（repo 與線上可能有差異）。發布後重試失敗 23 首，確認正式回讀及缺歌詞統計；中英文別名仍須核對。未執行正式部署或 Emulator 測試。RankedBatch.gs 不變。


### 管理員「聚會歌單」第二階段（2026-12-06，待驗收）
- 原始資料：CLC-歷年活動歌單（Google Sheets ID `1ah7hS99pOelLnYGAPHLNKmvIFdMMsZizst7DwUjEWUA`）。不寫入原表、不重新收歌。歷史 14,449 筆快照搬到既有受阻擋的 lyrics-db 資料夾，僅經已驗證 Admin API 讀取。舊公開路徑改為後台入口；舊部署仍須確認撤除或限制。
- `admin-hymns.html#setlists`（實際 hash 無空格）：聚會歌單 Tab，Admin/Superuser 可讀，Viewer/visitor 禁止。每週（週一至週日）、常用歌排名、歷年歌名查詢，含分堂／聚會篩選；歷史快照未保存曲序，不能冒稱原曲序。
- 同一 Apps Script 增加 `checkHymnSetlists`（唯讀）及 `syncHymnSetlists`（私人 Firestore 快照）。原排程維持 06/18，不新增 Trigger；在確認來源權限、規則及首次同步回讀後，才設定 `HYMN_SETLIST_SYNC_ENABLED=true`。更新 AutoSync.gs 和 manifest，新增唯讀 Sheets scope，重新授權。原有歌詞／歌譜流程不依賴此新功能。
- Firestore 新增獨立 `hymn_setlists` 集合，僅 Admin get，禁止所有 client write/list；Apps Script 使用既有 IAM。需由擁有者只發布此 match 區塊，不覆蓋其他線上規則。歷史資料為 2026-12-04 截止快照，較新明確日期才納入即時索引；歷史更正、非標準日期及缺日期的特殊聚會待核對，不猜測。未確認歌詞文件的連結不顯示；已存在歌詞／歌譜可直接連到既有功能。
- 尚未啟用正式同步；RankedBatch.gs 靜態排名更換成共用即時索引為下一階段，須先核對各分頁解析與既有去重，禁止重做已收資料。
- 驗收：GitHub Actions 單元測試；正式部署前確認 visitor/viewer 直接請求 API、私人 asset 與 Firestore 均被拒絕；Admin 確認歷年資料、各分堂、當週、搜尋、來源連結；checkHymnSetlists 後核對最新原表日期與歌名、首次 syncHymnSetlists 回讀、重複執行不新增重複列。尚未正式部署或驗收。


## 2026-12-06｜結案交接：正式驗收優先，敬拜團週歌單為後續獨立頁面
使用者確認今日停止功能開發。先完成現有 Hymn AutoSync 正式驗收（歌詞、和弦譜、原譜連結實際入庫與回讀；既有排程正常且不重複處理），再整合管理員「聚會歌單」分支 feature/admin-hymn-setlists。該分支第一版與 GitHub Actions 單元測試已通過（run 47553047475），未合併 main、未發布 Firebase Rules、未啟用 Google Sheets 同步。不得把測試視為正式驗收。整合後沿用既有排程持續讀取 CLC-歷年活動歌單及 Drive 歌詞／原譜來源，已完整歌曲跳過；維持一套資料來源及同步流程，RankedBatch 改讀同一最新索引。原公開排名頁須遷移到管理員後台並驗證舊網址不再公開歷史資料。

### 後續待開發｜敬拜團專屬「本週敬拜歌單」頁面（Deferred）
- 獨立前台頁面，不是歌詞歌譜管理後台的 Tab；網址、版面及成員登入／授權方式日後決定。管理員 Tab 仍只限 Admin/Superuser。
- 保留供未來前台串接的穩定、版本化唯讀資料介面（API 或等效受權限保護介面）；目前只規劃合約，不開放公開 API、不新增服務或資料庫、不把管理員歷史索引暴露給一般使用者。日後依敬拜團角色與分堂存取需求決定權限，不能沿用 Admin API 的特權給一般團員。
- Google Drive 內原始 CLC 歷年活動歌單 Google Sheets（ID 1ah7hS99pOelLnYGAPHLNKmvIFdMMsZizst7DwUjEWUA）與敬拜歌詞文件、原譜資料夾為同工維護來源。團員頁面只讀取已同步的共用資料；不須重複輸入歌單、另建資料庫或手動每週上傳。
- 團員選擇江翠、新莊、林口及適用聚會，即可看見當週敬拜歌曲及原始曲序、Key、BPM、走法（有可靠來源才提供），每週自動更新；顯示資料日期與最後同步時間，未同步或缺資料須明確標記。
- 樂手：逐首或整份當週歌單下載既有歌譜；Vocal：逐首或整份當週歌單下載既有歌詞。優先重用現有下載/列印/歌譜產生功能及 Song ID，保留聚會版本與調性，不重新轉錄、猜測或覆蓋歌曲。批次格式、檔案授權及實際下載方式待設計；僅提供有權使用的內容。
- 對外讀取合約候選欄位：schemaVersion、branch、service、date、updatedAt、songs[]（position、songId、title、key、bpm、walk、lyricsAvailable、scoreAvailable、授權下載入口）；不回傳私人報告、全量歷史、管理資料、憑證或未授權原始 Drive 連結。
- 開發順序：A. 現有 AutoSync 真機驗收；B. 合併及驗收管理員聚會歌單、持續同步、RankedBatch 共用索引；C. 系統穩定運行後再由使用者啟動敬拜團前台及對外唯讀介面開發。今日 C 僅記錄，不建立頁面、API、排程或任何新專案。


### 2026-12-06｜正式排程啟用與實機驗收證據
- 使用者 Apps Script 截圖確認：02:33:50 testHymnAutoSyncOne Completed；02:34:29 testHymnGeminiOne Completed，日誌 ok:true、model:gemini-3.5-flash-lite、scoreSent:false，attempts:0、daily:0、pendingDocuments:0。本次沒有實際 Gemini 轉錄，不得標記入庫驗收完成。
- 02:58:12 installHymnAutoSync Completed；Triggers 顯示四個 time-based 觸發器（runHymnAutoSync 兩個、runHymnGemini 一個、runHymnSync 一個）；03:00:24 首次 Time-Driven runHymnSync Completed。已啟用正式排程，毋須重裝；頻率依安裝程式設計，截圖未展開每個實際頻率。
- 待確認：testHymnAutoSyncOne 詳細日誌及私人報告的歌曲寫入結果、真實缺譜轉錄與資料庫回讀；其他定時處理首次實際執行。沒有待處理文件時不強造工作、不重複轉錄已完成歌曲。管理後台聚會歌單分支仍待整合；不把這次空佇列測試當成全項正式驗收。


### 2026-12-06｜02:33 AutoSyncOne 實機日誌補驗收
- 使用者截圖：02:33:52 ok:true、songs:1091、writeTest:false；02:33:56 read-only preflight candidates:15、scoreGroups:14，三個 261213 江翠／新莊／林口敬拜文件樣本有歌名、Key、BPM；02:34:17 ok:true、candidates:15、processed:1。正式來源讀取、解析、單份處理及排程安裝已確認，不重跑同一測試。
- processed:1 是處理文件數，不是成功寫入歌曲數。逐首錯誤由 haRun 捕捉並寫入私人 AutoSync v2 reports/event-*.json，故需讀最近一份報告的 complete、songs[].wrote/error/pendingChart 等欄位，及必要的正式回讀，才能標記資料寫入驗收。Gemini 此次無候選，不為驗收製造缺譜或重做既有歌曲。後台功能仍保留於獨立分支；依使用者決策待正式驗收後合併。


### 2026-12-06｜私人報告驗收（使用者提供兩份 JSON）
- 261213 新莊主日、林口青崇主日兩份 event report 均 complete:true，issues:[]；共六首，全部 pendingLyrics:false、pendingChart:false，五首 wrote:false、一首（耶穌基督）wrote:true、bpmOrLinkFilled:true。五首 lyricsConflict:true，保留既有歌詞；兩首 scoreStatus:not-found，但既有歌譜不缺。確認真實同步、去重保護及 metadata commit 成功；未獨立讀回該欄位，尚不能宣稱完整回讀驗收。Gemini attempts:0，真實轉錄仍待自然候選；不重跑已完成測試。既有四個 triggers 已啟用。
- 建議後台聚會歌單整合與歷史索引工作可繼續進行，但正式合併前應完成安全、資料完整性與回歸測試；保留未驗收事項，不以重新匯入製造測試案例。


### 2026-12-06｜第二／三階段整合候選（正式部署前驗收）
- 既有歷史 14,449 筆快照保持不變；12/04 後活動歌單以原始 Google Sheets 為主，現有 AutoSync 敬拜文件補足近期預排／未對帳週歌單。已存在同場 Sheet 不重複計數；文件補充資料只供週歌單查看、不當作已演唱次數。資料來源有衝突時保留 Sheet 及確認連結，不猜測。未能可靠解析的特殊聚會留待核對；12/04 前原始資料的後續更正不會自動重算歷史快照。
- 每次同步產生滾動近一年排行榜；歷史重疊種子是原驗證 1,293 筆，不重收歷史歌曲，隨時間自然滑出窗口。RankedBatch 先保留尚未完成的舊批次，啟用即時索引後新計畫取用同一 Firestore manifest 的最新 rankingJson；現有計畫不被覆蓋。不額外建立 ranked trigger。
- 新的後台讀取為 admin-only，前端登出清除記憶資料；歷史快照不直接送給訪客、viewer。Worker 測試涵蓋拒絕訪客／viewer／直接私有 asset、admin 讀取原 14,449 筆、no-store。正式 Cloudflare 發布與現場權限測試仍必要；舊部署預覽網址若曾公開，需另行限制或刪除。
- 擁有者一次性操作（全部沿用既有專案）：更新 AutoSync.gs、RankedBatch.gs 及 appsscript.json（增 Sheets readonly）；僅新增 hymn_setlists 規則區塊；執行 checkHymnSetlists 確認讀取與解析，再執行 syncHymnSetlists 核對快照回讀；確認網站 Admin Tab 與訪客拒絕後，設定 HYMN_SETLIST_SYNC_ENABLED=true。既有四 triggers 不重裝、不按 Deploy。新增讀取授權與首次資料核對尚須實機驗證。

- 實際原表抽查（2026-12-06）：江翠、新莊、林口主日皆已填 12/06、12/13；新莊青崇日期欄 2022/12/17 後僅月日，經連續年度跨年核對，新增保守年末→年初承接；江翠青晚崇「聖」曲序保留；Ending worship 第N首回指同場已列歌曲，作提示、不另計新歌。真實文件「261213林口青崇主日」三首恰與原表「林口主日」同日完整曲序一致，使用唯一同分堂相鄰日期全曲序配對附上來源、標記名稱待確認，不重複計數。12/19–20 等複合日期未強行當單日，列待確認。歷史範圍不任意刪除。


### 2026-12-06｜第二／三階段已合併 main，正式授權待擁有者
- 合併提交 `762351d38248ccf85a9f2ac9cb2af00b9f04d618`；開發分支兩輪測試通過（47560011377、47560274736），main Hymn Sync tests 通過（47560362710）。Testing Engine v1 本次查核：success。未能直接確認 Cloudflare 正式部署或瀏覽器登入結果。
- 不建立新專案、排程或新權限模型。歷史排名 14,449 筆保留於受 Worker 保護的私有快照，舊入口導向 admin-hymns.html#setlists。Google Sheets 新增列／敬拜文件對帳、每週預覽、共同滾動一年排名與 RankedBatch 整合已提交。既有四個 triggers 不重裝，待首次快照與 Admin/visitor 現場權限驗收才設定 HYMN_SETLIST_SYNC_ENABLED=true。歷史 12/04 前更正、無可靠日期特殊聚會待核對；不承諾所有舊列即時重算。敬拜團獨立前台維持暫緩。
- 擁有者一次完成：在原 Apps Script 專案更新 AutoSync.gs、RankedBatch.gs、appsscript.json（新增 Sheets 唯讀授權），Firebase Rules 只新增 hymn_setlists match 區塊，執行 checkHymnSetlists、syncHymnSetlists，核對後台及訪客拒絕，再設定上述屬性。正式來源／寫入、快照及角色實機驗證、Gemini 真實候選辨識與耶穌基督 metadata 獨立回讀均保留真實驗收待辦；不用重跑已通過的測試。


### 2026-12-06｜實機 Google Sheets 唯讀授權修正
- 擁有者已確認更新 AutoSync.gs、RankedBatch.gs、appsscript.json 及發布新增 Firebase Rules。首次 checkHymnSetlists 遇到 SpreadsheetApp.openById requires spreadsheets 完整寫入 scope。改用 Google Sheets API v4 GET metadata/values:batchGet（FORMATTED_VALUE），保持 manifest 原 spreadsheets.readonly；不擴大授權、不修改原始歌單。若 SERVICE_DISABLED，僅需啟用現有 Apps Script 專案的 Google Sheets API，不另建專案或 API key。只需重貼 AutoSync.gs 再執行 checkHymnSetlists；其他檔案、Rules、觸發器均不重做。正式讀取仍待驗收。
