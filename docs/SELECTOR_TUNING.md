# EZTABLE 訂位頁選擇器（Selector）與日期／方案／時段比對微調指南

所有 EZTABLE DOM 選擇器皆集中於 [`src/config.ts`](../src/config.ts) 的 `EZTABLE_SELECTORS`，遇到 EZTABLE 改版或特定餐廳客製版面時，只需調整該物件後重新執行 `npm run build` 即可更新 `src/userscript.user.js`。

---

## 1. 常見 EZTABLE 元件屬性檢查順序

1. 開啟目標餐廳的 `https://tw.eztable.com/restaurant/...` 頁面，按 `F12` 使用元素檢查器點選：
   - 人數選擇器（常見 `select[name*="people"]`、`[data-testid*="people"]` 或第一個數值 `<select>`）
   - 日期觸發器與日曆元件（常見 `.DayPicker`、`.rdp`、`.react-datepicker`、`[data-date]`、`[role="gridcell"]`）
   - 預訂方案／座位按鈕（常見 `[data-testid*="quota"]`、`[data-testid*="plan"]`、卡片 `<button>`）
   - 用餐時段按鈕（常見 `[data-testid*="slot"]`、`button[data-time]`、純 `HH:MM` 文字的 `<button>`）
2. 優先挑選穩定屬性：`data-testid` / `data-date` / `name` / `aria-label` / `role`，避免複製隨機雜湊 class。

---

## 2. 各區段調整說明

- **`peopleSelectors`**：若 EZTABLE 改用自訂人數下拉選單（非 `<select>`），將觸發按鈕選擇器加到陣列前方；腳本點擊後會以 `MutationObserver` 等待下拉選項出現並以 `humanClick` 點選。
- **`calendar*`**：支援 `2027年2月`、`2027 / 02`、`February 2027`、`2月`，亦支援水平日期列上的 `2/6 (六)`、`2月6日` 文字。若跨月箭頭未命中，將實際按鈕選擇器加入 `calendarNextMonthButtons` / `calendarPrevMonthButtons`。
- **`planOptionSelectors`**：對應 EZTABLE 的餐期／預付／座位方案；若頁面不需要選方案，只要將設定中的「預訂方案／座位偏好順序」留空即會自動略過。
- **`timeSlotSelectors` 與 `unavailableKeywords`**：自動排除 `disabled`、`aria-disabled="true"`、刪除線（`line-through`）、淡灰字加底線、`cursor: not-allowed`、低透明度以及 `已滿`、`客滿`、`候補`、`已售完`、`無可訂時段`、`暫無空位` 等關鍵字。

---

## 3. 修改後重新建置與測試

```bash
npm run typecheck
npm test
npm run build
```
