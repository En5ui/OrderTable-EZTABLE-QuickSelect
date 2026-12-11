# Chrome DevTools Console 測試與除錯指引（EZTABLE 版）

腳本載入後會在 `window.__EZTABLE_QUICK_SELECT__` 暴露檢查與除錯工具，可於實際 `https://tw.eztable.com/restaurant/*` 頁面的 Console 驗證元素命中與事件觸發。

---

## 1. 檢查掛載狀態與「一鍵填表 (Alt+Q)」錨點

```js
console.log('Version:', window.__EZTABLE_QUICK_SELECT__.version);
console.table(window.__EZTABLE_QUICK_SELECT__.getSettings());
console.log('Anchor:', window.__EZTABLE_QUICK_SELECT__.findAnchor());
console.log('Button count:', document.querySelectorAll('#ot-ez-quickselect-bar').length); // 預期必為 1
```

---

## 2. 檢查人數、日期、方案與時段候選元素

```js
const inspected = window.__EZTABLE_QUICK_SELECT__.inspectElements();
console.log('是否頻道頁:', inspected.isChannelPage);
console.log('人數控制項:', inspected.peopleControl);
console.log('日期觸發器:', inspected.dateTrigger);
console.log('日曆是否可見:', inspected.calendarVisible);
console.table(
  inspected.planCandidates.map((c) => ({
    text: c.text,
    available: c.available,
    tag: c.element.tagName,
  }))
);
console.table(
  inspected.timeSlotCandidates.map((c) => ({
    time: c.time,
    text: c.text,
    available: c.available,
    reason: c.reason || 'ok',
    tag: c.element.tagName,
  }))
);
```

---

## 3. 驗證事件鏈與安全守衛

```js
// 檢查目前頁面是否觸發任何合規阻斷（正常餐廳頁應為 { blocked: false }）
console.log('Safety:', window.__EZTABLE_QUICK_SELECT__.detectSafetyBlocker());

// 單次試跑並列出每一步詳細結果
const result = await window.__EZTABLE_QUICK_SELECT__.runQuickSelect();
console.log('Headline:', result.headline);
console.table(result.steps);
```
