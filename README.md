# 教練回報網站：設定教學

整套系統由三個部分組成：

- **網站**（`docs` 資料夾）：放在你的網域，學員用 Google 帳號登入。介面是手機 app 風格，有首頁、課表、回報、進度、我的五個頁面，可以切換中／英文和深／淺色。字體（思源宋體＋Source Serif 4）放在 `docs/fonts`，跟網站一起上傳，不依賴 Google Fonts。
- **Google 試算表**（`Coaching_System_Sheet.xlsx`）：放所有資料。你在這裡改課表、寫週回饋，學員的回報也會寫進這裡。
- **Apps Script**（`Code.gs`）：連接網站和試算表的後端，免費，跑在你的 Google 帳號底下。

全部設定大約 40 分鐘，只需要做一次。之後新增學員，在試算表加一列就好。

---

## 步驟 1：建立 Google 試算表（5 分鐘）

1. 把 `Coaching_System_Sheet.xlsx` 上傳到 Google 雲端硬碟。
2. 打開它，選 **檔案 → 儲存為 Google 試算表**。之後都用轉換出來的這份。
3. 到 **Students** 分頁，把 `cassie@example.com` 換成 Cassie 登入用的 Google 帳號。
4. 再加一列你自己的 Gmail（programId 填 `cassie-bikini`、active 填 `TRUE`），方便你自己測試。

> 試算表不要分享給學員。學員只透過網站存取自己的資料。

## 步驟 2：建立 Google 登入用的用戶端 ID（10 分鐘）

1. 到 [Google Cloud Console](https://console.cloud.google.com/)，建立一個新專案，例如「Coaching」。
2. 左側選單：**API 和服務 → OAuth 同意畫面**
   - 使用者類型選「外部」
   - 填應用程式名稱（例如你的品牌名）和支援 email
   - 範圍不用新增（只用到 email 和基本資料）
   - 最後把發布狀態改成「實際運作中」。若停在「測試中」，只有列在測試使用者名單上的人能登入
3. 左側選單：**API 和服務 → 憑證 → 建立憑證 → OAuth 用戶端 ID**
   - 應用程式類型：**網頁應用程式**
   - 已授權的 JavaScript 來源：加入你的網址，例如 `https://train.你的網域.com`。等步驟 4 拿到 `xxx.pages.dev` 網址後，也加進來
4. 複製「用戶端 ID」，格式像 `1234-abcd.apps.googleusercontent.com`。

## 步驟 3：部署 Apps Script 後端（10 分鐘）

1. 在步驟 1 的 Google 試算表裡：**擴充功能 → Apps Script**。
2. 刪掉預設內容，把 `Code.gs` 整份貼上。
3. 第一行 `CLIENT_ID` 換成步驟 2 的用戶端 ID，按儲存。
4. 右上角 **部署 → 新增部署作業**
   - 類型：**網頁應用程式**
   - 執行身分：**我**
   - 存取權：**所有人**
5. 按部署，依畫面授權（會出現「Google 尚未驗證這個應用程式」，選 進階 → 前往，這是你自己的程式）。
6. 複製 **網頁應用程式網址**（結尾是 `/exec`）。

> 之後若修改 `Code.gs`：**部署 → 管理部署作業 → 編輯 → 版本選「新版本」→ 部署**。網址不會變。

## 步驟 4：網站上線（GitHub Pages，5 分鐘）

網站放在 GitHub repo 的 `docs` 資料夾，用 GitHub Pages 免費上線。

1. 打開 repo 的 **Settings → Pages**。
2. Source 選 **Deploy from a branch**，分支選 `main`，資料夾選 `/docs`，按 Save。
3. 約 1 分鐘後網站上線：`https://solosu57.github.io/Coaching_Site/`
4. 在 GitHub 網頁打開 `docs/index.html`，按鉛筆圖示編輯最上面的設定，填入兩個值後按 Commit：
   ```js
   const CONFIG = {
     API_URL: "步驟 3 的 /exec 網址",
     GOOGLE_CLIENT_ID: "步驟 2 的用戶端 ID"
   };
   ```
5. 回到步驟 2 的憑證，在「已授權的 JavaScript 來源」加入 `https://solosu57.github.io`（只要網域，不含後面的路徑）。

**接自己的網域（選做）：** Settings → Pages → Custom domain 填例如 `train.你的網域.com`，再到網域商後台加一筆 CNAME，指向 `solosu57.github.io`。生效後勾選 Enforce HTTPS，並把這個網域也加進「已授權的 JavaScript 來源」。

> 免費版 GitHub Pages 需要 repo 設成 Public。repo 裡只有網站程式和設定教學，學員資料都在你的 Google 試算表，不在 GitHub。
> `docs/demo.json` 只在 `API_URL` 空白時用來預覽。

## 步驟 5：測試

1. 用你自己的 Gmail 打開網站並登入，應該會看到 Cassie 的課表。
2. 到「回報」送出一筆，回到試算表的 **Checkins** 分頁確認多了一列。
3. 在 **Feedback** 分頁寫一則回饋、`publish` 改成 `TRUE`，回到網站「進度」頁重新整理，應該會看到回饋。
4. 都正常後，把網址傳給 Cassie。

---

## 日常使用

| 要做的事 | 在哪裡做 |
| --- | --- |
| 調整課表 | 試算表 **Exercises** 分頁：改組數、換動作、換影片連結。學員重新整理網頁就看到新版 |
| 改每天的標題或說明 | **Days** 分頁 |
| 換階段（例如 1/1 開始減脂） | **Programs** 分頁：`stageZh` / `stageEn` 是首頁倒數卡片右邊的短字；`phaseZh` / `phaseEn` 是「我的」頁的完整說明 |
| 改比賽日期 | **Programs** 分頁的 `showDate`（yyyy-mm-dd）和 `showZh` / `showEn`（比賽名稱）。`showDate` 留空，首頁就不顯示倒數 |
| 看學員回報 | **Checkins** 分頁（可以用篩選器只看一位學員） |
| 寫週回饋 | **Feedback** 分頁：`week` 填該週週一（yyyy-mm-dd），`textZh` 寫中文、`textEn` 寫英文，寫好後 `publish` 改 `TRUE`。學員切換語言時會看到對應的版本 |
| 新增學員 | **Students** 加一列：email、name、programId、active = TRUE |
| 給新學員不同課表 | 在 Programs、Days、Exercises 複製一份，換一個新的 programId，再把學員的 programId 指過去 |
| 停用學員 | **Students** 該列 `active` 改 `FALSE` |
| 改某個動作的說明 | **Exercises** 分頁的 `whyZh/En`（為什麼）、`howZh/En`（怎麼做）、`progressZh/En`（進步目標）。學員點開動作才會看到 |

**請 Claude 擬週回饋：** 把 Checkins 分頁該學員近 14 天的資料貼給 Claude，或把 Google 雲端硬碟連接到 Claude 讓它直接讀，請它照「學員交付系統」的週回饋結構擬稿。你改完再貼進 Feedback 分頁。

## 注意事項

- **加到手機主畫面**：學員用 Safari（iPhone）或 Chrome（Android）打開網站 → 分享 → 加入主畫面，之後就像 app 一樣全螢幕打開。

- **資料隱私**：所有資料都在你自己的 Google 雲端硬碟。學員只拿得到自己的課表、回報和回饋。試算表本身不要分享給學員。
- **登入失效**：Google 登入憑證約 1 小時過期，過期後網站會請學員重新登入。
- **規模**：Apps Script 的免費額度足夠幾十位學員每天使用。學員數量很大時，再考慮換成正式的資料庫。

## 對調訓練日

學員回報時可以選「今天做的是哪一天的課」。如果跟實際日期不同，系統會在「每日回報」的「心得」欄開頭加上 `【做週日的課】` 這類標記，教練在試算表直接看得到；網站讀回來時會自動辨認。今天的課如果這週已經提前做掉，首頁會自動改成顯示被對調的那一天。

## 按週顯示課表

「動作」「每日安排」的文字可以按週寫，用全形「｜」分段，例如 `第1週 2×8｜第2週 3×8`。網站和教練總覽會依學員在「學員名單」的開始日期算出現在第幾週，只顯示那一段；超過最後一段的週數會一直顯示最後一段。沒寫週標記的文字照原樣顯示。

## 教練總覽

「教練總覽」分頁在每次有學員送出回報時自動更新（也可以在 Apps Script 執行 `refreshOverview` 手動更新）。最上面每位學員一列：本週完成、跑量、體重、疲勞、睡眠和需要注意的事項；最後一欄是整理好的文字摘要，複製後可以直接貼給 Claude 討論下週課表。下面是每位學員本週每天的明細。

## 隱藏生理期欄位

「課表設定」的「隱藏生理期」打勾，用這個課表的學員回報頁就不會出現生理期欄位。

## 跑步和重訓分開回報

同一天課表裡同時有跑步和重訓／站點時，回報頁會分成「跑步」和「重訓／站點」各自選完成、部分完成或還沒做。「每日回報」會多存「跑步狀況」「重訓狀況」兩欄，「完成狀況」會自動算：兩個都完成是完成，兩個都沒做是休息，其他是部分完成。

## 學員資料

學員第一次登入會先看到「學員資料」表單（性別、身高體重、跑步成績、輕鬆跑配速、重訓經驗、傷病、可練時間、目標），存在「學員資料」分頁，也會放進教練總覽給 Claude 的摘要。學員之後可以在「我的」修改。

## 新手提示

課表頁、回報頁有可以按 × 關掉的提示；第一次進首頁會跳出使用說明。送出回報前如果沒寫心得或沒填重量，會跳出提醒。
