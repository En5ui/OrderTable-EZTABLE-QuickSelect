# OrderTable-EZTABLE-QuickSelect（EZTABLE 快速選位與長間隔空位提醒助手）

專為 **EZTABLE 線上訂位系統**（`https://*.eztable.com/restaurant/*`、`https://*.eztable.com/channel/*`，如旭集、饗饗等餐廳）打造的 Tampermonkey（篡改猴）前端輔助工具。

它會在頁面既有的 **「⚡ 一鍵填表 (Alt+Q)」** 按鈕**正上方**自動掛載 **「🔔 長間隔提醒」**、**「⚡ EZ 快速選位 (Alt+S)」** 與 **「⚙️」** 設定鈕，並以貼近人類操作節奏依序完成：

1. **品牌頻道頁分店導向（選填）**：若停留在 `/channel/*`（如旭集品牌頁）並填寫偏好分店，點擊即協助進入該分店訂位頁。
2. **選取用餐人數**：支援原生 `<select>` 與自訂下拉選單（`2人`、`2位` 等格式）。
3. **複選指定日期 或 只要有位置的日期都可以**：
   - **複選指定日期（依優先順序）**：可透過日期選擇器加入多個優先日期（例：`2027-02-06, 2027-02-07`），前項停用客滿或點選後當日時段全滿時自動跳下一個日期，並可選勾「全滿時自動備援第一個有空位的日期」。
   - **只要有位置的日期都可以**：從目前日曆月份起自動掃描第一個可預訂且有空位時段的日期（支援自動跨月）。
4. **預訂方案／座位偏好與備援（選填）**：針對 EZTABLE 常見的餐期方案／座位卡片（如 `平日午餐`、`平日下午餐`、`一般訂位`），若第一順位顯示已售完或不可選則自動備援下一順位；留空則直接略過進時段選擇。
5. **自動選取用餐時段**：支援具體時間（如 `11:30, 14:30, 17:30`）或餐期關鍵字（`午餐`/`中午`、`下午茶`/`下午餐`、`晚餐`），未指定或指定時段已滿時預設自動挑第一個可訂時段，並自動排除刪除線、淡灰底線、`disabled` 與客滿時段。
6. **溫和長間隔空位提醒＋聲音與桌面通知（`🔔 長間隔提醒`）**：可設定每 **2 / 3（建議）/ 5 / 10 / 15 分鐘**（強制 ≥ 2 分鐘並加上 **0–35% 隨機延遲**）溫和重整檢查空位；**找到空位後立即播放 Web Audio 提示音＋發送桌面通知＋閃爍分頁標題並自動停止監測**。

> **合規與安全底線**
> - **絕不做高頻刷單**：長間隔監測強制最低 2 分鐘起並加隨機抖動，全專案零 `setInterval`，並設單次最高檢查次數上限（40 次）。
> - **絕不繞過驗證或自動付款**：偵測到 reCAPTCHA / Cloudflare Turnstile / hCaptcha、HTTP 429 限流、簡訊 OTP 驗證碼或信用卡付款輸入框時立即停止交由手動操作（不會被餐廳簡介的「預付訂金說明文字」誤觸發）。
> - **純本機儲存**：偏好設定僅保存於本機 Tampermonkey，不外傳任何資料。

---

## 快速安裝（Tampermonkey）

1. 先安裝 [Tampermonkey](https://www.tampermonkey.net/) 瀏覽器擴充功能。
2. 點擊下方 Raw 腳本連結即可一鍵安裝與自動更新：  
   👉 **[安裝 `src/userscript.user.js`](https://raw.githubusercontent.com/En5ui/OrderTable-EZTABLE-QuickSelect/main/src/userscript.user.js)**
3. 開啟任一 EZTABLE 分店訂位頁（例如 `https://tw.eztable.com/restaurant/...`），即可於右下角「⚡ 一鍵填表 (Alt+Q)」正上方看到操作列；點 `⚙️` 設定條件並可按 **「🔊 試聽音效」** 測試提醒音。

---

## 專案目錄結構

```text
OrderTable-EZTABLE-QuickSelect/
├── package.json                    # 建置、型別檢查與測試指令
├── tsconfig.json                   # 嚴格模式 TypeScript 設定
├── vitest.config.ts                # Vitest + jsdom 測試設定
├── scripts/
│   └── build.mjs                   # esbuild 打包腳本（注入 EZTABLE ==UserScript== 標頭）
├── src/
│   ├── types.ts                    # 設定、選擇器與執行結果型別
│   ├── config.ts                   # GM 儲存讀寫、預設偏好、集中化 EZTABLE_SELECTORS 與日期解析
│   ├── humanActions.ts             # 貼近人類操作（humanClick / humanType / humanSelect / DOM 等待 / 合規守衛）
│   ├── soundAlert.ts               # Web Audio 提醒音效、GM_notification 桌面通知與分頁標題閃爍
│   ├── eztableSelectors.ts         # EZTABLE 分店／人數／複選與不限日期／方案備援／時段自動選取核心
│   ├── monitor.ts                  # 溫和長間隔空位提醒（>=2 分鐘＋隨機延遲＋自動停機）
│   ├── ui.ts                       # 掛載於「一鍵填表 (Alt+Q)」正上方的浮動列與設定 Modal
│   ├── index.ts                    # 主入口點、MutationObserver 掛載與 window.__EZTABLE_QUICK_SELECT__ 除錯 API
│   └── userscript.user.js          # 建置產出、可直接於 Tampermonkey 安裝執行的完整腳本
├── tests/
│   └── eztableQuickSelect.test.ts  # 完整單元與 DOM 整合測試
└── docs/
    ├── SELECTOR_TUNING.md          # EZTABLE 選擇器與日期／方案／時段微調指南
    └── DEBUG_GUIDE.md              # Chrome DevTools Console 測試與除錯指引
```

---

## 本機開發與建置

```bash
npm install
npm run typecheck
npm run build
npm test
```

---

## 進階文件

- [EZTABLE 選擇器與日期／方案／時段比對微調指南](docs/SELECTOR_TUNING.md)
- [Chrome DevTools Console 測試與除錯指引](docs/DEBUG_GUIDE.md)
