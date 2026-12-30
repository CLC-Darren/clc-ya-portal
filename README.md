# CLC YA

## 離線導覽

四站共用固定版本的 Service Worker 導覽程式，依 LF → DX → SR → YA 逐站啟用。第一階段支援離線入口及 🏠 返回，後續再做子頁閱讀與離線同步。[開發原則與驗收方式](docs/development-guidelines.md)

## 後續開發｜外部 App 在 YA／SR 站內開啟

**狀態：待開發。** 希望 Superuser 在既有的 App 編輯流程中勾選「在站內開啟」，儲存後由 YA／SR 自動產生可分享的站內網址，在自己的 Header 下方顯示合作網站。合作網站只需允許嵌入，由 YA／SR 管理入口和名稱。

### 可直接貼給 ChatGPT／Codex 的開發指令

```text
請先讀 CLC-Darren/clc-ya-portal 和 CLC-Darren/clc-sr-portal 的 README、index.html、header.js、js/home-apps.js 和 Firestore 規則，實作「外部 App 在站內開啟」。

1. 在 Superuser 的「編輯 App」加入「在站內開啟」設定。支援單一網址，也支援多入口 App 的個別入口。既有資料與未啟用的連結維持原本開啟方式。
2. 儲存後使用既有 App ID 與穩定的入口 ID 產生可分享的站內網址。單入口範例是 open.html?id=partner，多入口範例是 open.html?id=partner&entry=booking。網址須適用於 YA／SR 獨立站，以及 DX 下的 /ya/、/sr/。
3. 站內入口從本站已儲存的 App 設定解析外部 HTTPS 網址，在既有 Header 下方用 iframe 顯示。沿用既有讀取和編輯權限，檢查核准的嵌入來源。網址列使用本站入口，保留返回首頁和「另開原網站」的按鈕。
4. 若入口已移除、網址無效，或對方限制嵌入，提供可理解的說明與原站連結。跨來源 iframe 無法可靠地用 load 事件判斷嵌入成功，因此請一直提供另開連結。遵守對方的 CSP、X-Frame-Options 和登入限制。
5. 盡量共用 YA／SR 的程式，維持首頁排列與原有 App 功能。驗證獨立網址、DX 子路徑、分享後重新整理、原有單一／多入口 App，以及手機與桌面。

請合作網站在要嵌入的頁面回傳以下 HTTP 回應標頭，並依實際開放的站台保留所需網域：

Content-Security-Policy: frame-ancestors 'self' https://clc-ya-portal.pages.dev https://clc-sr-portal.pages.dev https://clc-dx04.pages.dev;

若對方已有 CSP，請修改現有政策中的 frame-ancestors，並檢查同頁的 X-Frame-Options: DENY 或 SAMEORIGIN 等衝突設定。標頭由外部網站設定，YA／SR 負責產生並開啟站內網址。
```

## YouTube 搜歌搬家（YA 跟 DX 分家、換 Cloudflare 帳號時）
目前歌名下方的 YouTube 推薦呼叫 DX 的 `https://clc-dx04.pages.dev/api/yt-search?site=ya`（金鑰 `YT_API_KEY_YA`）。分家時：
1. 把 clc-dx04 `_worker.js` 裡的 `YT_ORIGINS` 和 `handleYtSearch()` 整段複製到本 repo 的 `_worker.js`，在 `fetch()` 開頭加一行 `if (url.pathname === '/api/yt-search') return handleYtSearch(request, env, ctx);`（YA 的網域要在 `YT_ORIGINS` 裡）。
2. 在 YA 的 Cloudflare Pages 專案設定：密碼 `YT_API_KEY_YA`（教會帳戶的金鑰，`YT_API_KEY_LF` 不用設，程式會用 YA 那把）、KV 繫結 `YT_CACHE`（新建一個 namespace）。
3. `js/hymn-youtube.js` 最上面的 `YT_SEARCH_API` 改成 `'api/yt-search'`，`hymn-lyrics.html` 換 `?v=`。
4. 管理者選定的影片存在 YA 自己的 Firebase（`hymn_youtube`），不用搬。

## 和弦譜 WYSIWYG｜開發中・測試專區（2026-12-03）

目前僅 Superuser；暫停擴充曲庫，先以原始 MVP 信心英雄＋Batch-001 十首為固定開發／回歸樣本。下列為現有預覽網址（需登入及已儲存對應 Firebase 歌譜；信心英雄的原始範本尚不保證已寫入雲端）。不代表已通過正式環境驗收。

1. [信心英雄](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E4%BF%A1%E5%BF%83%E8%8B%B1%E9%9B%84)（原始 MVP 範本）
2. [我要歌頌你的力量](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E6%88%91%E8%A6%81%E6%AD%8C%E9%A0%8C%E4%BD%A0%E7%9A%84%E5%8A%9B%E9%87%8F)
3. [揚聲歡呼讚美](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E6%8F%9A%E8%81%B2%E6%AD%A1%E5%91%BC%E8%AE%9A%E7%BE%8E)
4. [當我讚美](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E7%95%B6%E6%88%91%E8%AE%9A%E7%BE%8E)
5. [保護我的是耶和華](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E4%BF%9D%E8%AD%B7%E6%88%91%E7%9A%84%E6%98%AF%E8%80%B6%E5%92%8C%E8%8F%AF)
6. [不住感謝不停讚美](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E4%B8%8D%E4%BD%8F%E6%84%9F%E8%AC%9D%E4%B8%8D%E5%81%9C%E8%AE%9A%E7%BE%8E)（反覆及第一／第二結尾測試）
7. [愛中相遇](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E6%84%9B%E4%B8%AD%E7%9B%B8%E9%81%87)
8. [一顆謙卑的心](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E4%B8%80%E9%A1%86%E8%AC%99%E5%8D%91%E7%9A%84%E5%BF%83)
9. [活出愛](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E6%B4%BB%E5%87%BA%E6%84%9B)
10. [心靈深處的渴慕](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E5%BF%83%E9%9D%88%E6%B7%B1%E8%99%95%E7%9A%84%E6%B8%B4%E6%85%95)
11. [陪我走過春夏秋冬](https://clc-ya-portal.pages.dev/hymn-lyrics.html?chord=%E9%99%AA%E6%88%91%E8%B5%B0%E9%81%8E%E6%98%A5%E5%A4%8F%E7%A7%8B%E5%86%AC)

開發優先：WYSIWYG 直接編輯 A4 小節格、四欄固定寬度（不足不拉伸、不添加假小節）、段落／反覆／結尾、移調與原始 ChordPro 雙向同步、Undo/Redo、手機鍵盤、既有列印 PDF/JPG 與歌詞/PPT 回歸。現有渲染器 `js/hymn-chords.js` / `js/hymn-chords.css`；Firebase `hymn_chord_layouts` 與原權限維持不變。先評估開源元件再實作，不導入未確認授權的程式。最小測試方案：純 JS 解析／序列化／操作測試，後續 GitHub Actions + Playwright 使用非正式資料與測試帳號或 mock，避免測試覆寫正式歌譜。

規格與批次紀錄：[Ideas Incubator](https://github.com/DX04L/ideas-incubator/tree/main/clc-hymn-site)／[Gemini Prompt v1.1](https://github.com/DX04L/ideas-incubator/blob/main/clc-hymn-site/GEMINI-CHORDPRO-PROMPT.md)。

### WYSIWYG 開源候選與下次接續點（2026-12-04）

**狀態：研究／討論中，尚未選定或導入函式庫。** 使用者確認五個候選皆值得保留；下次談此專案先從以下比較開始，不重複搜尋或直接重構。

| 候選 | 用途與評估方向 |
|---|---|
| [Leadsheet Editor](https://github.com/hadareal/leadsheet-editor)／[Demo](https://hadareal.github.io/leadsheet-editor/) | 優先研究逐小節編輯、段落、反覆及原生 JS 整合；待核對 LICENSE、實際架構與可抽取元件。 |
| [ChordCharts](https://github.com/pepperhorn/chordcharts) | 優先研究小節操作、Undo/Redo、鍵盤互動及資料模型；先前評估為 MIT、Astro/React，導入前仍須核對指定版本授權與依賴。 |
| [Free Chords](https://github.com/alexbroderickforster/free-chords) | 研究 Grid Editor 與 ChordPro 雙向轉換；待核對授權與相容語法。 |
| [ChordSheetJS](https://github.com/martijnversluis/ChordSheetJS)／[文件](https://martijnversluis.github.io/ChordSheetJS/) | 底層解析、移調與格式轉換候選，非完整 WYSIWYG；先前評估 GPL-2.0，導入前確認授權相容性及 Grid/volta 支援。 |
| [Jspreadsheet CE](https://github.com/jspreadsheet/ce) | 格狀編輯、鍵盤、Undo/Redo 備選；先前評估 MIT，導入前確認版本授權與 A4、音樂記號整合成本。 |

**下次第一步：** 比較 Leadsheet Editor 與 ChordCharts 的實際原始碼、授權、依賴與資料模型，評估是否能抽取最小編輯層；必要時再看 Free Chords 的雙向轉換。以現有原生 JS、A4 預覽、四欄固定寬度、ChordPro、Firebase 權限及 11 首測試歌為基礎。不預設一定要新增函式庫，若自行實作薄層更簡單則採用。先提最小測試方案（純 JS／GitHub Actions／Playwright），再分階段開發：雙擊編輯 → 小節增刪 → 反覆/結尾/轉調 → Undo/Redo 與手機 → 段落移動。保留歌詞/PPT、YouTube 與列印下載，避免覆寫正式資料。暫停新增歌曲批次，11 首原譜複核與正式環境驗收仍待完成。

本輪只做交接紀錄，不修改網站程式、不安裝依賴、不寫 Firebase。

### 2026-12-04｜P0–P2 Beta 已提交 main

- P0：保留 ChordPro 為唯一資料來源，逐行定位修改小節／段落、保留未支援指令及既有反覆／結尾記號；支援 time、tempo 讀取。
- P1：固定四欄，小節線高度為全譜字級 2.4 倍；行距獨立控制留白，單一小節文字超寬自動縮字，不換行。
- P2：Superuser 編輯／預覽切換，直接點小節輸入，段落改名，新增 Verse／Chorus／Bridge 等段落，插入／複製／刪除選定小節，基本 Undo/Redo，Key/BPM 可留空。移調後須回到原 Key 才能編輯；不自動寫 Firebase。
- 使用者確認 P0–P2 直接上 main，不改原歌詞/PPT。原生 JS/CSS，無新增依賴。入口啟用 JS v7 / CSS v6，commit `73f1ef42cbb5685a99404dc24e2bf6c89633e326`；JS `5b6b203`，CSS `515647e`。13 項純程式測試通過，尚未完成 Cloudflare 正式部署確認、瀏覽器/手機/11 首回歸、列印 PDF/JPG 驗收；GitHub Actions/Playwright 尚未建立。
- 下一步 P3：小節線與內容獨立點擊區；點 barline 才顯示拍號與小節線選擇，拍號可留空、只在設定處顯示，不推算原始拍數。P4：自由輸入＋選單、和弦／調性／拍數提示（不阻擋合法非調內和弦）。P5：完整鍵盤、手機與回歸測試。暫不增加歌譜批次。

### 2026-12-04｜P3/P4 Beta
- Key/BPM 與歌名同列，直接點數值設定；自原譜讀取，不猜測缺值；中途轉調仍保留。
- 點 Barline 設定拍號及單線、雙線、終止線、反覆線或不顯示；拍號可不標示，沿用前一有效拍號。小節內依拍號等分；舊譜多和弦未標拍位時等距預覽，需人工確認，不自動寫回。超出格數時保留原文待確認。
- 自由和弦輸入與調內常用和弦選單、非調內根音及語法提示；提示不阻擋輸入，不出現在輸出。逐拍編輯使用 `~` 分隔，局部拍號與小節線使用 `[clc:time=4/4;left=single]` 等本站擴充語法，非標準 ChordPro；外部工具互通尚待驗證。Firebase schema 不變。
- JS v8/CSS v7 已提交 main；純函式測試 12 項及後續 10 項通過。正式部署、手機、11 首瀏覽器及輸出回歸、GitHub Actions/Playwright 尚待驗證。無新增依賴，不改歌詞/PPT或 Firebase 資料。下一步：P5 驗收及修正。

### 2026-12-04｜P5 使用者驗收修正：拍號、和弦字型及鍵盤
- 依 Leadsheet Editor 參考圖：拍號上下堆疊置於 barline 左側；未指定拍號預設 4/4，既有明確拍號優先，可隱藏拍號而保留有效拍數。編輯 dialog 改為螢幕置中。
- 和弦同一拍起點可借用後續空白拍子的可用寬度，不因單格寬度而過度縮字；遇到下個非空和弦才限制寬度，必要時個別縮字。全譜字級、小節線高度、四小節固定欄寬不變。
- 手打／選單共用和弦顯示解析：例如 E7 的 7 上標、F#m 的 m 保持基準字級、升降符號及斜線低音；原有非標準文字保留。完整三列和弦鍵盤與手打並存，舊譜多拍欄位共用鍵盤，點選欄位決定輸入位置。N.C.、% 等可保留，警示不禁止輸入。
- JS v9/CSS v8 已提交 main，16 項純函式檢查通過（含隱藏拍號、和弦解析及原範本）。未修改歌詞、PPT、YouTube 或 Firebase。尚未進行正式瀏覽器、手機及 PDF/JPG 視覺驗收，需測試拍號在中途小節的間距、鍵盤輸入與拍位對齊；GitHub Actions/Playwright 尚未建立。

### 2026-12-04｜P1–P3 操作介面精簡（使用者確認）
- 和弦譜進入即編輯，取消編輯／完成切換；保留 Superuser 測試限制及既有雲端預設寫入權限。批次匯入、ChordPro 原始碼及本機操作介面暫隱藏，保留底層功能。移除 Beta／A4 說明及重複載入按鈕。
- Undo/Redo/回復預設值參照歌詞工具列；歷史包含原譜、字級、行距及移調，回復以目前歌曲載入或最後成功儲存的預設為準，不回到信心英雄範本。新增／複製／刪除小節及新增段落仍在上方。
- Key 數值右側依序 ＋／原 Key／−；移調時仍可編輯顯示的和弦，修改逆向換算至原調資料，暫時移調只影響預覽及輸出，管理者存預設仍以原調為準。手動 Key/BPM 欄仍保留。
- 每個拍格改成淡灰底線，移除虛線方框與整格警示底色；提示改淡色底線／文字提示；列印、PDF、JPG 不含編輯底線與 Key 按鈕。固定拍格與個別縮字規則不變。
- 桌面下載留左欄；1024px 以下下載置於全部 A4 歌譜後，YouTube 留控制區，切換分頁恢復原位置。沿用既有匯出程式。
- JS v10/CSS v9 入口已提交 main；15 項純函式檢查通過，HTML 差異僅兩個和弦檔案版本。原歌詞、PPT、YouTube 程式及 Firebase 規則／資料未改。正式 Cloudflare 部署、11 首真機／瀏覽器、手機直式下載順序、移調編輯及輸出仍待驗收；GitHub Actions/Playwright 測試環境尚未導入。

### 2026-12-04｜三頁籤搜尋、分享與播放狀態
- 和弦譜使用原搜尋 DOM 與 currentSong，依既有歌曲 ID 讀取雲端和弦譜，保留每首本次編輯草稿；切換到和弦譜時退出 PPT 歌單模式但保留歌單。未匯入者顯示提示，不以其他歌曲替代。
- 三頁籤右側分享選單、右鍵複製對應系統連結；已選歌曲帶 song/songId，未選只帶 mode。接收者仍依原權限存取，網址不包含未儲存編輯或登入資料。
- YouTube 問題：原共用 widget 的非同步 onReady 無取消機制且 iframe 可能跨頁籤重掛載；YA 暫以本地相容版本修正，停止／切換頁籤取消待播放並銷毀 iframe，重新播放需明確點擊。未修改 DX 共用檔。待確認後再評估回併共用元件。
- JS 語法檢查及分享 URL 基本測試通過；已提交 main，正式部署、登入後搜尋／分享、播放器與 PPT 歌單實際回歸尚待驗收。GitHub Actions/Playwright 尚未建立。

### 和弦譜 Word 式操作（開發測試）
- JS v12/CSS v10：閃爍定位游標、拖曳與 Shift/Ctrl 多選、Ctrl+C/V（含小節線設定）、Delete 清除內容不刪小節線；單擊定位，雙擊和弦或備註編輯，單擊小節線開設定。
- 新增／複製／刪除以目前視覺列為單位，新列四小節，原本不足四小節不補拍；新增備註列四欄獨立，字級約 2/3，Shift+Enter 換行、自動增高。備註以 clc_notes 擴充指令保存。
- 新增轉調區塊使用獨立 key 指令，後續 Key 顯示「轉調 Key：」，全曲移調同步；不批次重寫 Firebase。既有十一首共用新版渲染器，實際歌曲逐首驗收待做。
- 兩輪純 JS 測試 8/8、10/10；正式瀏覽器多選、剪貼簿、手機、輸出及原有歌詞/PPT 回歸尚待驗證。保留原權限及資料；不新增依賴。

### 2026-12-04｜和弦譜工具列及 Word 式操作精簡
- JS v14/CSS v12：Key/BPM/轉調的直接輸入框浮於原欄位，不增加行高；「＋ 新增」整合四小節、備註、Intro、Verse、Chorus、Bridge、Ending、轉調、其他（空白可編輯文字），改善深色模式選項文字。
- Barline 單擊選取、雙擊編輯；每排右端小節線按 Enter 插入四小節並移動游標；紙張左側留白可選取整行。複製／刪除工具依選取範圍操作，整行複製／刪除、局部複製到剪貼簿或清除內容，不因局部 Delete 移除小節線。保留既有拍號、和弦及 A4 輸出。
- 新增小節／備註依目前游標插入；目前新段落、轉調及其他文字區塊仍附加於歌曲末尾。八項純函式測試通過，尚未完成瀏覽器／剪貼簿／手機回歸驗收。
- 待辦：歌譜右側版本選單（原版、聖誕、變奏、自訂名稱、新增版本），Admin 以上可另存新版本、不覆蓋原版；歌譜排版建議與審核須獨立於現有歌詞審核，待確認資料模型與權限。GitHub 內 firestore.rules 的 hymn_chord_layouts 段落出現截斷，不能以此檔直接部署，先取得正式 Firebase Rules 的完整正確版本。現階段不更動正式資料或權限。原有歌詞/PPT 不變。

### 歌譜原始來源與批次轉錄入口
- Google Drive 樂譜&和聲：[總資料夾](https://drive.google.com/drive/folders/0B9m67CgdlSpeNWg1T29vdk1TUEU?resourcekey=0-TH5W-TW9lyRBSZbubpINoA)；依歌名字數→歌曲資料夾→原始檔案搜尋，不使用全 Drive 全文搜尋作為主要方法。
- [樂譜索引](https://docs.google.com/spreadsheets/d/17YAuLZSf5LQu-C7vqK9EFeuAwdRdy1Aqmcx-Zc16X2E/edit)；[加樂敬拜調性紀錄](https://docs.google.com/spreadsheets/d/1w9hv33D3a6pDwI5wK0NL1SzKedkLYvKTf40FrsRC_Vc/edit)。
- 選曲優先常唱、快慢兼顧、手寫和弦譜優於五線譜，同類以最新建立版本優先；先對照 Batch-001 與信心英雄去重。第二批九首尚未完成辨識或匯入，不標記為完成。
- [Ideas Incubator 批次與規格紀錄](https://github.com/DX04L/ideas-incubator/tree/main/clc-hymn-site)。

### 敬拜歌詞來源與 Reference（2026-12-04）
- [教會 Workspace 原始敬拜歌詞](https://drive.google.com/drive/folders/0B9m67CgdlSpeV29kS19QUTlJcGc?resourcekey=0-TrTkxvvxBogy61a4BRqiJg)：使用者指定自有歌詞來源，一檔可能多首。現有連線回傳 404，待恢復存取。
- [歷年歌單排名](https://clc-ya-portal.pages.dev/reference/hymn-ranking/) 及 [樂譜索引](https://docs.google.com/spreadsheets/d/17YAuLZSf5LQu-C7vqK9EFeuAwdRdy1Aqmcx-Zc16X2E/edit) 優先作指路標，可能與原始歌詞庫略有出入；不重建全量 Catalog，找不到或有異動才增量修正原索引。
- [統一 Reference／來源與工作流程](https://github.com/DX04L/ideas-incubator/blob/main/clc-hymn-site/reference/README.md)；[轉錄登錄檔](https://github.com/DX04L/ideas-incubator/blob/main/clc-hymn-site/hymn-import-registry.json)。歌詞原文留在授權來源及既有資料庫，不將私人歌詞檔公開至靜態站。

### 歌詞與歌譜雙向同步｜永久開發原則（2026-12-04）
- 任何新增、匯入或更新歌詞／歌譜的任務，都必須主動同步搜尋另一種資料，即使使用者沒有再提醒；缺少才補入，同一 Song ID，找不到則記錄待補及來源。
- 歌詞來源優先順序：教會 Workspace 原始敬拜歌詞（https://drive.google.com/drive/folders/0B9m67CgdlSpeV29kS19QUTlJcGc?resourcekey=0-TrTkxvvxBogy61a4BRqiJg） > 舊歌詞庫 > 外部來源。教會版本較完整，遇版本差異以教會版本為優先比對及更新依據；已有不同內容先比較及保留，不能靜默覆蓋。
- 沿用既有歷年歌單索引及樂譜索引定位年度、日期、原始文件；有缺漏或異動才增量更新原索引，不重建全量 Catalog。
- 2026-12-04 已成功讀取 Workspace 2016–2026 年度資料夾，並從七份敬拜文件取得 Batch 002 八首缺少的歌詞。整合 JSON 包含十九首和弦譜及八首歌詞、原譜資料夾及歌詞來源；JS v23 單一歌曲交易新增／補齊，不覆蓋既有歌詞與歌譜。正式 Firebase 寫入及 Cloudflare 部署仍需使用者驗收；沒有發布損壞的 firestore.rules。You Are My All In All 已找到歌詞，但原譜尚待核對，暫不納入此批。

### BPM 同步規則（2026-12-04）
新增或更新歌詞／歌譜時，同步擷取教會 Workspace 敬拜歌詞標題行 Key 後的 BPM；優先同一演奏版本的教會文件，其次既有歷年歌單指路標與教會原譜明確速度。保留速度區間及來源，不猜測、不以轉調或拍號推算 BPM。BPM 專用 JSON `kind: bpm-update-v1` 由現有管理者批次匯入入口讀取，僅更新唯一匹配且已存在歌譜的標題 tempo，保留和弦、歌詞、Key、段落及排版，不新建空白歌譜。v24 八項純函式測試通過；未完成正式站寫入及瀏覽器回歸。BPM-001 五十首核對：45 首敬拜歌詞、4 首原譜，活出愛待查。

### Hymn Sync v1｜自動補齊（2026-12-04）
- [安裝與交接文件](functions/hymn-sync/README.md)；[私人 Drive 匯入佇列](https://drive.google.com/drive/folders/1phHzFY6jUKA3e3CPmkNq6dCOpusQIKBL)。Google Apps Script + Firebase OAuth/IAM，不新增付費 AI API；GitHub Actions 只做回歸測試。每次使用者指定歌曲，必須同步查歌詞、原譜、BPM、來源，優先教會 Workspace；安裝驗收後由 AI 直接送私人佇列，讀回執行結果，不要求使用者手動匯入 JSON。保護所有既有內容；不同版本列出、不靜默覆蓋。
- 程式及測試已提交 main；Google Apps Script 一次性授權、觸發器安裝及正式 Firebase 寫入尚未驗收。現階段不更動既有網站/Firestore rules，不新增公開 HTTP 寫入 API。排班表及每週歌單自動製作為下一階段。

### 和弦譜除錯、智慧輸入及原譜完整性（2026-12-04）
- JS v27/CSS v19：除錯模式分紅色語法、橙色舊譜拍位、藍色非調內根音；顯示具體原因與可定位說明，非調內和弦僅提示、不視為錯誤。關閉不顯示診斷，輸出不含診斷線。
- 升降記號縮小上移；每一和弦量測到下一個非空拍格或小節右界，優先使用後續空拍、必要才縮小該和弦組，不讓整頁縮小。選格後直接鍵盤輸入，Enter/Tab 提交並移到下一格，Esc 取消；自動正規化根音、slash bass、升降號、m/maj 等，保留大小調含義；舊譜拍位不明時進入保留原和弦的拍位確認，不自動猜測或清空同小節。
- [50 首原譜登錄](https://github.com/DX04L/ideas-incubator/blob/main/clc-hymn-site/hymn-import-registry.json) 已補完最初十一首資料夾。`js/hymn-original-folders.js` 為網站來源對照表，既有歌譜優先使用自己的 clc_original，缺少時顯示對照表連結；正常儲存時補入，批次匯入遇既有歌譜僅補缺失原譜連結；管理者可一次同步 50 首，保留既有內容、排版及已有連結。未實際寫入正式 Firebase，需登入執行同步按鈕或完成 Hymn Sync 安裝。
- 每次新增/更新歌曲都應同步維護歌詞、和弦譜、BPM、原譜連結及來源登錄；增加來源連結時更新對照表，禁止公開歌詞全文。13 項鍵盤及連結基本測試、16 項診斷及字體測試通過；已建立 GitHub Actions Playwright mock-Firebase 回歸測試，正式站登入後驗收另行確認。

### 手機和弦譜操作（2026-12-04，JS v29 / CSS v21）
- 600px 以下工具列固定兩排：回復預設、新增、複製、刪除；結束（反覆結尾）、原連結、除錯。隱藏多選及編輯按鈕；桌機工具列維持原樣。
- 觸控單點和弦格直接使用原生鍵盤，長按 500ms 開啟原編輯器，滑動取消長按。舊譜未確定拍位時單點編輯原有小節文字，不自動更改其他和弦或確認拍位；長按仍可進入拍位確認。小節線單點選取、長按設定。右向箭頭選取整行，Delete 刪除整行。
- 一般使用者／訪客可讀取已啟用歌曲的和弦譜並列印下載；儲存、匯入及編輯維持 Superuser。正式 Firebase 規則須由管理者發布已啟用歌曲的 get 條件（不可直接覆蓋其他線上規則），GitHub 提交不等於發布。未完成正式站驗收。
- Playwright 回歸涵蓋手機雙排、單點／長按、整行 Delete、訪客只讀，實際 Android 原生鍵盤仍須真機驗收。

### Hymn AutoSync v2（2026-12-04）
- [安裝及維護](functions/hymn-sync/README.md)：Apps Script 主動掃描江翠、新莊、林口主日 Google Docs，每日兩次，增量同步歌詞及缺少的 BPM/原譜連結。沿用 v1 安全寫入；待辨識和弦譜進私人報告，不自動猜測、不使用付費 AI。正式授權及排程尚未啟用。
- 未來新增歌曲仍須雙向搜尋；AI 只處理原譜轉錄及格式疑難，不重掃已處理文件。原始歌詞以教會 Workspace 為準，差異不靜默覆蓋。
- 另：和弦譜公開讀取規則已修復 GitHub 檔案，正式 Firebase 規則尚未發布；僅需更新和弦譜讀取條件，不應整份覆蓋未核對的線上規則。


### 2026-12-05｜歌詞管理完整度及站內分享短網址
- 紙本歌詞 `/h/l`、PPT 製作 `/h/p`、和弦譜 `/h/c`：原頁籤右鍵與 Share 共用短網址；選定資料庫歌曲時附原 Song ID，Worker 從現有索引解析歌名及版本；無 ID 則以短參數 `s` 傳歌名。不串 94s、不新增短網址資料庫或寫入權限；舊長網址仍可用，原權限不變。
- 歌詞管理後台新增啟用歌曲數、歌詞、歌譜、兩者皆有、缺譜與讀取未知統計，以及全部／歌詞／歌譜篩選；歌詞與歌譜可重疊。空白格及 N.C. 不算有效和弦譜；與完整度稽核共用判定。每頁工作階段快取歌譜結果，可按更新統計重新讀取；讀取失敗不當作缺譜。未修改正式資料或 Firestore Rules。
- 已重新讀取修改後七個 JS 檔並通過語法檢查，14 項實際函式與 mock 篩選斷言通過。追加 `node --test tests/hymn-share-completeness.test.cjs`（含 Worker 模擬轉址）；完整 Node 測試、GitHub Actions／Playwright 與 Cloudflare 正式部署後右鍵／Share、手機、登入角色及統計回讀仍待驗證。沿用既有測試方向，未新增安裝或付費依賴。

## 站內原生短網址（2026-12-06）
- 新增或修改分享入口時，先讀 [Core AI｜Native Short Share URLs](https://github.com/DX04L/core-AI/blob/main/governance/standards/CORE.STD.KNOWLEDGE-GOVERNANCE.000027.md#native-short-share-urls)。本站短路徑優先，直接複製，不另建短網址服務或改動既有權限。開發及驗收規則見本站開發指引。
- 既有歌詞路由 `/h/l`、`/h/p`、`/h/c` 及可選 Song ID 為設計參考；此次只更新文件，不改原有程式。


## 2026-12-29｜Hymn System 舊版封存
- 現行詩歌系統：[DX04L/hymn-system](https://github.com/DX04L/hymn-system)，正式站 https://hymn-system.pages.dev/。
- 已將舊版獨立前端集中於 [封存資料夾](archive/hymn-system-legacy-20261229/README.md)，預定 2027-03-29 清理（實際合併後滿三個月）。舊頁面／分享網址保留轉址；YA 的既有詩歌 API、受保護資料、Firebase／AutoSync 及共用權限不動。
