import {
  EZTABLE_SELECTORS,
  UI_ROOT_ATTR,
  loadSettings,
  normalizeStringList,
  saveSettings,
} from './config';
import { isElementVisible, isOurUiElement } from './humanActions';
import { formatCountdownMmSs, type MonitorStateSnapshot } from './monitor';
import { playFoundAlertSound, unlockAudio } from './soundAlert';
import type {
  EztableQuickSelectSettings,
  EztableSelectorConfig,
  QuickSelectRunSummary,
} from './types';

export const BAR_ID = 'ot-ez-quickselect-bar';
export const FLOAT_ROOT_ID = 'ot-ez-quickselect-float-root';
export const MODAL_ID = 'ot-ez-quickselect-modal';
export const TOAST_ID = 'ot-ez-quickselect-toast';

export interface AnchorDetectionResult {
  mode: 'tm_root' | 'floating_anchor' | 'standalone';
  anchorElement: HTMLElement | null;
  insertBeforeElement?: HTMLElement | null;
}

/**
 * 偵測頁面上既有的「一鍵填表 (Alt+Q)」按鈕或浮動容器（相容 Tampermonkey 與 Chrome 擴充功能版）
 */
export function findQuickFillAnchor(
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): AnchorDetectionResult {
  const { tmRootId, chromeFabId, buttonTextKeywords } = selectors.quickFillAnchors;

  const tmRoot = document.getElementById(tmRootId);
  if (tmRoot && isElementVisible(tmRoot)) {
    const buttons = Array.from(tmRoot.querySelectorAll('button')).filter(
      (btn) => !isOurUiElement(btn)
    );
    const fillBtn = buttons.find((btn) => {
      const txt = (btn.textContent || '').trim();
      return buttonTextKeywords.some((kw) => txt.includes(kw));
    });
    const fillBar =
      fillBtn && fillBtn.parentElement && fillBtn.parentElement !== tmRoot
        ? fillBtn.parentElement
        : fillBtn ?? null;

    return {
      mode: 'tm_root',
      anchorElement: tmRoot,
      insertBeforeElement: fillBar,
    };
  }

  const chromeFab = document.getElementById(chromeFabId);
  if (chromeFab && !isOurUiElement(chromeFab) && isElementVisible(chromeFab)) {
    return {
      mode: 'floating_anchor',
      anchorElement: chromeFab,
    };
  }

  const allButtons = Array.from(document.querySelectorAll('button')).filter(
    (btn) => !isOurUiElement(btn) && isElementVisible(btn)
  );
  const matchedBtn = allButtons.find((btn) => {
    const txt = (btn.textContent || '').trim();
    return buttonTextKeywords.some((kw) => txt.includes(kw));
  });
  if (matchedBtn) {
    return {
      mode: 'floating_anchor',
      anchorElement: matchedBtn,
    };
  }

  return {
    mode: 'standalone',
    anchorElement: null,
  };
}

export interface QuickSelectUIController {
  mountOrRelocate: () => AnchorDetectionResult;
  openSettingsModal: () => void;
  closeSettingsModal: () => void;
  triggerQuickSelect: () => Promise<QuickSelectRunSummary | null>;
  setButtonState: (text: string, color?: string, disabled?: boolean) => void;
  updateMonitorState: (snapshot: MonitorStateSnapshot) => void;
  showToast: (message: string, tone?: 'info' | 'success' | 'warn' | 'error') => void;
  destroy: () => void;
}

const DEFAULT_BTN_LABEL = '⚡ EZ 快速選位 (Alt+S)';
const DEFAULT_BTN_BG = '#ea580c';

export function createQuickSelectUI(
  onExecute: (
    settings: EztableQuickSelectSettings,
    onStatus: (msg: string) => void
  ) => Promise<QuickSelectRunSummary>,
  onToggleMonitor?: () => Promise<void>
): QuickSelectUIController {
  let isRunning = false;
  let resetTimer: number | null = null;
  let toastTimer: number | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let trackedAnchor: HTMLElement | null = null;

  const bar = document.createElement('div');
  bar.id = BAR_ID;
  bar.setAttribute(UI_ROOT_ATTR, 'true');
  Object.assign(bar.style, {
    display: 'flex',
    gap: '6px',
    alignItems: 'center',
    justifyContent: 'flex-end',
    fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif",
  });

  const monitorBtn = document.createElement('button');
  monitorBtn.type = 'button';
  monitorBtn.id = 'ot-ez-monitor-btn';
  monitorBtn.textContent = '🔔 長間隔提醒';
  monitorBtn.title = '溫和長間隔監測 EZTABLE 空位（最低 2 分鐘＋隨機延遲），找到後發聲音提醒並自動停止';
  Object.assign(monitorBtn.style, {
    padding: '10px 12px',
    borderRadius: '999px',
    border: 'none',
    background: '#475569',
    color: '#ffffff',
    fontSize: '12.5px',
    fontWeight: '700',
    lineHeight: '1.2',
    boxShadow: '0 6px 16px rgba(15, 23, 42, 0.24)',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: 'transform 0.12s ease, background 0.15s ease',
  });

  const actionBtn = document.createElement('button');
  actionBtn.type = 'button';
  actionBtn.id = 'ot-ez-quickselect-trigger';
  actionBtn.textContent = DEFAULT_BTN_LABEL;
  actionBtn.title = '單次手動觸發：依序選取人數、日期、方案與時段（Alt+S）';
  Object.assign(actionBtn.style, {
    padding: '10px 14px',
    borderRadius: '999px',
    border: 'none',
    background: DEFAULT_BTN_BG,
    color: '#ffffff',
    fontSize: '13px',
    fontWeight: '700',
    lineHeight: '1.2',
    boxShadow: '0 6px 18px rgba(234, 88, 12, 0.34)',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: 'transform 0.12s ease, background 0.15s ease, opacity 0.15s ease',
  });

  actionBtn.addEventListener('mouseenter', () => {
    if (!isRunning) actionBtn.style.transform = 'translateY(-1px)';
  });
  actionBtn.addEventListener('mouseleave', () => {
    actionBtn.style.transform = 'translateY(0)';
  });

  const gearBtn = document.createElement('button');
  gearBtn.type = 'button';
  gearBtn.id = 'ot-ez-settings-btn';
  gearBtn.textContent = '⚙️';
  gearBtn.title = '設定 EZTABLE 快速選位與長間隔提醒條件';
  Object.assign(gearBtn.style, {
    width: '38px',
    height: '38px',
    borderRadius: '999px',
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    color: '#0f172a',
    fontSize: '15px',
    lineHeight: '1',
    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.12)',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  });

  bar.appendChild(monitorBtn);
  bar.appendChild(actionBtn);
  bar.appendChild(gearBtn);

  const floatRoot = document.createElement('div');
  floatRoot.id = FLOAT_ROOT_ID;
  floatRoot.setAttribute(UI_ROOT_ATTR, 'true');
  Object.assign(floatRoot.style, {
    position: 'fixed',
    right: '18px',
    bottom: '18px',
    zIndex: '2147483647',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '8px',
    fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif",
  });

  const toastEl = document.createElement('div');
  toastEl.id = TOAST_ID;
  toastEl.setAttribute(UI_ROOT_ATTR, 'true');
  Object.assign(toastEl.style, {
    position: 'fixed',
    right: '18px',
    bottom: '122px',
    zIndex: '2147483647',
    maxWidth: '350px',
    padding: '10px 14px',
    borderRadius: '10px',
    background: '#0f172a',
    color: '#f8fafc',
    fontSize: '12.5px',
    lineHeight: '1.45',
    boxShadow: '0 10px 26px rgba(15, 23, 42, 0.25)',
    fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif",
    display: 'none',
    whiteSpace: 'pre-line',
  });

  const modalBackdrop = document.createElement('div');
  modalBackdrop.id = MODAL_ID;
  modalBackdrop.setAttribute(UI_ROOT_ATTR, 'true');
  Object.assign(modalBackdrop.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483647',
    background: 'rgba(15, 23, 42, 0.42)',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    fontFamily: "'Segoe UI', 'Microsoft JhengHei', sans-serif",
  });

  const modalCard = document.createElement('div');
  Object.assign(modalCard.style, {
    width: '100%',
    maxWidth: '410px',
    maxHeight: '90vh',
    overflowY: 'auto',
    background: '#ffffff',
    borderRadius: '14px',
    border: '1px solid #cbd5e1',
    padding: '18px',
    boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)',
    color: '#0f172a',
    fontSize: '13px',
  });

  modalCard.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <strong style="font-size:15px;color:#0f172a;">⚡ EZTABLE 快速選位與提醒設定</strong>
      <button type="button" id="ot-ez-close" aria-label="關閉設定" style="border:none;background:transparent;font-size:18px;cursor:pointer;color:#64748b;line-height:1;">×</button>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
      <div>
        <label for="ot-ez-people" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">用餐人數</label>
        <input id="ot-ez-people" type="number" min="1" max="30" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
      </div>
      <div>
        <label for="ot-ez-branch" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">偏好分店（頻道頁用，選填）</label>
        <input id="ot-ez-branch" type="text" placeholder="例：信義店、天母店" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
      </div>
    </div>

    <div style="margin-bottom:10px;padding:10px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
      <div style="font-size:12px;font-weight:700;margin-bottom:6px;color:#0f172a;">用餐日期模式</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">
        <label style="display:flex;align-items:center;gap:5px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;cursor:pointer;font-size:12px;">
          <input id="ot-ez-mode-specific" type="radio" name="ot-ez-date-mode" value="specific" /> 複選指定日期
        </label>
        <label style="display:flex;align-items:center;gap:5px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;cursor:pointer;font-size:12px;">
          <input id="ot-ez-mode-any" type="radio" name="ot-ez-date-mode" value="any_available" /> 只要有位置都可以
        </label>
      </div>

      <div id="ot-ez-specific-box">
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:6px;">
          <input id="ot-ez-date-picker" type="date" style="width:100%;box-sizing:border-box;height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;background:#ffffff;" />
          <button type="button" id="ot-ez-add-date" style="height:32px;padding:0 10px;border:none;border-radius:8px;background:#ea580c;color:#ffffff;font-weight:700;cursor:pointer;font-size:12px;white-space:nowrap;">＋ 加入日期</button>
        </div>

        <div id="ot-ez-date-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;min-height:24px;"></div>

        <input id="ot-ez-dates-text" type="text" placeholder="或直接輸入多個日期，逗號分隔（例：2027-02-06, 2027-02-07）" style="width:100%;box-sizing:border-box;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#ffffff;margin-bottom:6px;" />

        <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#334155;cursor:pointer;">
          <input id="ot-ez-fallback-any-date" type="checkbox" /> 以上指定日期皆無空位時，自動改選第一個有空位的日期
        </label>
      </div>

      <div id="ot-ez-any-box" style="display:none;font-size:12px;color:#c2410c;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:8px 10px;line-height:1.45;">
        ✨ 不限特定日期：點擊後會從目前日曆月份起，自動尋找第一個可預訂且有空位時段的日期（支援自動跨月）。
      </div>
    </div>

    <div style="margin-bottom:10px;">
      <label for="ot-ez-plans" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">預訂方案／座位偏好順序（選填，每行一個，前者滿位自動備援下一個）</label>
      <textarea id="ot-ez-plans" rows="2" placeholder="例：平日午餐&#10;一般訂位（留空則略過方案直接選時段）" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;resize:vertical;font-family:inherit;"></textarea>
    </div>

    <div style="margin-bottom:10px;">
      <label for="ot-ez-times" style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:#334155;">偏好用餐時段或餐期（選填，逗號分隔如 午餐, 11:30, 14:30, 17:30）</label>
      <input id="ot-ez-times" type="text" placeholder="留空時若勾選下方選項會自動挑第一個可訂時段" style="width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;" />
    </div>

    <div style="margin-bottom:12px;padding:10px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-size:12px;font-weight:700;color:#0f172a;">🔔 空位監測與聲音提醒</span>
        <button type="button" id="ot-ez-test-sound" style="height:26px;padding:0 8px;border:1px solid #cbd5e1;border-radius:6px;background:#ffffff;color:#0f172a;font-size:11.5px;font-weight:600;cursor:pointer;">🔊 試聽音效</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 110px;gap:8px;margin-bottom:6px;align-items:center;">
        <label for="ot-ez-monitor-seconds" style="font-size:12px;color:#334155;">檢查間隔（自訂秒數，最低 15 秒）</label>
        <div style="display:flex;align-items:center;gap:4px;">
          <input id="ot-ez-monitor-seconds" type="number" min="15" max="3600" step="5" style="width:100%;box-sizing:border-box;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;background:#ffffff;" />
          <span style="font-size:12px;color:#475569;white-space:nowrap;">秒</span>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">
        <button type="button" class="ot-ez-sec-preset" data-sec="15" style="padding:2px 7px;border:1px solid #cbd5e1;border-radius:999px;background:#ffffff;color:#334155;font-size:11px;cursor:pointer;">15秒</button>
        <button type="button" class="ot-ez-sec-preset" data-sec="30" style="padding:2px 7px;border:1px solid #cbd5e1;border-radius:999px;background:#ffffff;color:#334155;font-size:11px;cursor:pointer;">30秒</button>
        <button type="button" class="ot-ez-sec-preset" data-sec="60" style="padding:2px 7px;border:1px solid #cbd5e1;border-radius:999px;background:#ffffff;color:#334155;font-size:11px;cursor:pointer;">60秒</button>
        <button type="button" class="ot-ez-sec-preset" data-sec="120" style="padding:2px 7px;border:1px solid #cbd5e1;border-radius:999px;background:#ffffff;color:#334155;font-size:11px;cursor:pointer;">120秒</button>
        <button type="button" class="ot-ez-sec-preset" data-sec="180" style="padding:2px 7px;border:1px solid #cbd5e1;border-radius:999px;background:#ffffff;color:#334155;font-size:11px;cursor:pointer;">180秒</button>
      </div>
      <div id="ot-ez-monitor-warn" style="display:none;margin-bottom:6px;font-size:11px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:4px 8px;">
        ⚠️ 低於 60 秒較可能觸發網站限流或驗證；若被偵測將自動立即停止。
      </div>
      <div style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#334155;">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
          <input id="ot-ez-monitor-sound" type="checkbox" /> 找到空位時播放提醒音效並自動停止監測
        </label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
          <input id="ot-ez-monitor-notify" type="checkbox" /> 找到空位時發送桌面通知（背景分頁也能收到）
        </label>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;font-size:12px;color:#334155;">
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input id="ot-ez-auto-time" type="checkbox" /> 未指定時段或指定時段已滿時，自動選擇第一個可訂時段
      </label>
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input id="ot-ez-human-pace" type="checkbox" /> 啟用貼近人類操作節奏（平滑捲動＋自然停頓）
      </label>
      <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
        <input id="ot-ez-highlight" type="checkbox" /> 操作目標元素時顯示藍色外框提示
      </label>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1.2fr;gap:8px;">
      <button type="button" id="ot-ez-save-only" style="height:36px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#0f172a;font-weight:600;cursor:pointer;font-size:13px;">僅儲存設定</button>
      <button type="button" id="ot-ez-save-run" style="height:36px;border:none;border-radius:8px;background:#ea580c;color:#ffffff;font-weight:700;cursor:pointer;font-size:13px;">儲存並立即選位</button>
    </div>

    <p style="margin:10px 0 0;font-size:11px;color:#64748b;line-height:1.45;">
      合規提醒：監測間隔支援自訂秒數（最低 15 秒＋隨機延遲），找到空位或遇 CAPTCHA、簡訊驗證碼、限流、信用卡付款表單會立即自動停止交由您操作。
    </p>
  `;

  modalBackdrop.appendChild(modalCard);

  function ensureOverlaysAttached(): void {
    if (!document.body) return;
    if (!toastEl.isConnected) document.body.appendChild(toastEl);
    if (!modalBackdrop.isConnected) document.body.appendChild(modalBackdrop);
  }

  function syncFloatingPosition(anchor: HTMLElement | null): void {
    if (!anchor || !anchor.isConnected) {
      floatRoot.style.right = '18px';
      floatRoot.style.bottom = '18px';
      return;
    }

    const rect = anchor.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      floatRoot.style.right = '18px';
      floatRoot.style.bottom = '68px';
      return;
    }

    const bottomPx = Math.max(66, Math.round(window.innerHeight - rect.top + 8));
    const rightPx = Math.max(18, Math.round(window.innerWidth - rect.right));
    floatRoot.style.bottom = `${bottomPx}px`;
    floatRoot.style.right = `${rightPx}px`;
    toastEl.style.bottom = `${bottomPx + 54}px`;
  }

  function attachAnchorResizeTracking(anchor: HTMLElement | null): void {
    if (trackedAnchor === anchor) return;
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    trackedAnchor = anchor;
    if (anchor && typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        if (floatRoot.isConnected) syncFloatingPosition(anchor);
      });
      resizeObserver.observe(anchor);
    }
  }

  function mountOrRelocate(): AnchorDetectionResult {
    ensureOverlaysAttached();
    const detected = findQuickFillAnchor();

    if (detected.mode === 'tm_root' && detected.anchorElement) {
      if (floatRoot.isConnected) floatRoot.remove();
      attachAnchorResizeTracking(null);

      const targetParent = detected.anchorElement;
      const beforeEl = detected.insertBeforeElement ?? null;
      const alreadyInRightPlace =
        bar.parentElement === targetParent &&
        (beforeEl ? bar.nextElementSibling === beforeEl : targetParent.lastElementChild === bar);

      if (!alreadyInRightPlace) {
        if (beforeEl && beforeEl.parentElement === targetParent) {
          targetParent.insertBefore(bar, beforeEl);
        } else {
          targetParent.appendChild(bar);
        }
      }
      toastEl.style.bottom = '122px';
      return detected;
    }

    if (bar.parentElement !== floatRoot) floatRoot.appendChild(bar);
    if (!floatRoot.isConnected && document.body) document.body.appendChild(floatRoot);
    syncFloatingPosition(detected.anchorElement);
    attachAnchorResizeTracking(detected.anchorElement);
    return detected;
  }

  function setButtonState(text: string, color = DEFAULT_BTN_BG, disabled = false): void {
    actionBtn.textContent = text;
    actionBtn.style.background = color;
    actionBtn.disabled = disabled;
    actionBtn.style.opacity = disabled ? '0.88' : '1';
    actionBtn.style.cursor = disabled ? 'wait' : 'pointer';
  }

  function scheduleButtonReset(delayMs = 3000): void {
    if (resetTimer !== null) window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      if (!isRunning) setButtonState(DEFAULT_BTN_LABEL, DEFAULT_BTN_BG, false);
    }, delayMs);
  }

  function showToast(message: string, tone: 'info' | 'success' | 'warn' | 'error' = 'info'): void {
    ensureOverlaysAttached();
    const bgMap = {
      info: '#0f172a',
      success: '#14532d',
      warn: '#92400e',
      error: '#991b1b',
    };
    toastEl.textContent = message;
    toastEl.style.background = bgMap[tone];
    toastEl.style.display = 'block';

    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.style.display = 'none';
    }, 5200);
  }

  let draftDates: string[] = [];

  function syncDateModeVisibility(): void {
    const anyRadio = modalCard.querySelector<HTMLInputElement>('#ot-ez-mode-any');
    const specificBox = modalCard.querySelector<HTMLElement>('#ot-ez-specific-box');
    const anyBox = modalCard.querySelector<HTMLElement>('#ot-ez-any-box');
    const isAny = Boolean(anyRadio?.checked);
    if (specificBox) specificBox.style.display = isAny ? 'none' : 'block';
    if (anyBox) anyBox.style.display = isAny ? 'block' : 'none';
  }

  function renderDateChips(): void {
    const chipsContainer = modalCard.querySelector<HTMLElement>('#ot-ez-date-chips');
    const textInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-dates-text');
    if (textInput) textInput.value = draftDates.join(', ');
    if (!chipsContainer) return;

    chipsContainer.innerHTML = '';
    if (draftDates.length === 0) {
      const emptyHint = document.createElement('span');
      emptyHint.textContent = '尚未加入指定日期（可使用上方日期選擇器或下方輸入）';
      Object.assign(emptyHint.style, { fontSize: '11.5px', color: '#64748b' });
      chipsContainer.appendChild(emptyHint);
      return;
    }

    draftDates.forEach((d, idx) => {
      const chip = document.createElement('span');
      Object.assign(chip.style, {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '3px 8px',
        borderRadius: '999px',
        background: '#ffedd5',
        color: '#9a3412',
        fontSize: '12px',
        fontWeight: '600',
      });

      const labelSpan = document.createElement('span');
      labelSpan.textContent = `${idx + 1}. ${d}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.textContent = '×';
      removeBtn.title = `移除 ${d}`;
      Object.assign(removeBtn.style, {
        border: 'none',
        background: 'transparent',
        color: '#c2410c',
        cursor: 'pointer',
        fontWeight: '700',
        fontSize: '13px',
        padding: '0 2px',
        lineHeight: '1',
      });
      removeBtn.addEventListener('click', () => {
        draftDates = draftDates.filter((_, i) => i !== idx);
        renderDateChips();
      });

      chip.appendChild(labelSpan);
      chip.appendChild(removeBtn);
      chipsContainer.appendChild(chip);
    });
  }

  function syncMonitorWarnVisibility(): void {
    const secInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-seconds');
    const warnEl = modalCard.querySelector<HTMLElement>('#ot-ez-monitor-warn');
    if (!secInput || !warnEl) return;
    const val = Number(secInput.value);
    warnEl.style.display = Number.isFinite(val) && val < 60 ? 'block' : 'none';
  }

  function populateModalFields(settings: EztableQuickSelectSettings): void {
    const peopleInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-people');
    const branchInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-branch');
    const specificRadio = modalCard.querySelector<HTMLInputElement>('#ot-ez-mode-specific');
    const anyRadio = modalCard.querySelector<HTMLInputElement>('#ot-ez-mode-any');
    const datePicker = modalCard.querySelector<HTMLInputElement>('#ot-ez-date-picker');
    const fallbackAnyInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-fallback-any-date');
    const plansInput = modalCard.querySelector<HTMLTextAreaElement>('#ot-ez-plans');
    const timesInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-times');
    const monitorSecInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-seconds');
    const monitorSoundInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-sound');
    const monitorNotifyInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-notify');
    const autoTimeInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-auto-time');
    const paceInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-human-pace');
    const highlightInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-highlight');

    if (peopleInput) peopleInput.value = String(settings.people);
    if (branchInput) branchInput.value = settings.preferredBranch;
    if (specificRadio) specificRadio.checked = settings.dateMode === 'specific';
    if (anyRadio) anyRadio.checked = settings.dateMode === 'any_available';
    draftDates = [...settings.targetDates];
    if (datePicker) {
      const firstIso = settings.targetDates.find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
      datePicker.value = firstIso || '';
    }
    if (fallbackAnyInput) fallbackAnyInput.checked = settings.fallbackToAnyAvailableDate;
    if (plansInput) plansInput.value = settings.planPreferences.join('\n');
    if (timesInput) timesInput.value = settings.preferredTimes.join(', ');
    if (monitorSecInput) monitorSecInput.value = String(settings.monitorIntervalSeconds);
    if (monitorSoundInput) monitorSoundInput.checked = settings.monitorSoundEnabled;
    if (monitorNotifyInput) monitorNotifyInput.checked = settings.monitorNotifyEnabled;
    if (autoTimeInput) autoTimeInput.checked = settings.autoSelectFirstAvailableTime;
    if (paceInput) paceInput.checked = settings.humanPace;
    if (highlightInput) highlightInput.checked = settings.highlightTarget;

    renderDateChips();
    syncDateModeVisibility();
    syncMonitorWarnVisibility();
  }

  function readModalSettings(): EztableQuickSelectSettings {
    const peopleInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-people');
    const branchInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-branch');
    const anyRadio = modalCard.querySelector<HTMLInputElement>('#ot-ez-mode-any');
    const datesTextInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-dates-text');
    const fallbackAnyInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-fallback-any-date');
    const plansInput = modalCard.querySelector<HTMLTextAreaElement>('#ot-ez-plans');
    const timesInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-times');
    const monitorSecInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-seconds');
    const monitorSoundInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-sound');
    const monitorNotifyInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-notify');
    const autoTimeInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-auto-time');
    const paceInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-human-pace');
    const highlightInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-highlight');

    const parsedDates = normalizeStringList(datesTextInput?.value ?? draftDates, []);
    const dateMode = anyRadio?.checked ? 'any_available' : 'specific';

    return saveSettings({
      people: Number(peopleInput?.value ?? 2),
      preferredBranch: (branchInput?.value || '').trim(),
      dateMode,
      targetDates: parsedDates,
      targetDate: parsedDates[0] || '',
      fallbackToAnyAvailableDate: Boolean(fallbackAnyInput?.checked ?? true),
      planPreferences: normalizeStringList(plansInput?.value || '', []),
      preferredTimes: normalizeStringList(timesInput?.value || '', []),
      monitorIntervalSeconds: Number(monitorSecInput?.value ?? 60),
      monitorSoundEnabled: Boolean(monitorSoundInput?.checked ?? true),
      monitorNotifyEnabled: Boolean(monitorNotifyInput?.checked ?? true),
      autoSelectFirstAvailableTime: Boolean(autoTimeInput?.checked ?? true),
      humanPace: Boolean(paceInput?.checked ?? true),
      highlightTarget: Boolean(highlightInput?.checked ?? true),
    });
  }

  function updateMonitorState(snapshot: MonitorStateSnapshot): void {
    if (!snapshot.active) {
      if (snapshot.phase === 'found') {
        monitorBtn.textContent = '🎉 已找到空位';
        monitorBtn.style.background = '#15803d';
        window.setTimeout(() => {
          monitorBtn.textContent = '🔔 長間隔提醒';
          monitorBtn.style.background = '#475569';
        }, 6000);
      } else {
        monitorBtn.textContent = '🔔 長間隔提醒';
        monitorBtn.style.background = '#475569';
      }
      return;
    }

    if (snapshot.phase === 'checking') {
      monitorBtn.textContent = `⏳ 檢查中 (${snapshot.checksDone + 1}/${snapshot.maxChecks})`;
      monitorBtn.style.background = '#0369a1';
    } else if (snapshot.phase === 'waiting') {
      monitorBtn.textContent = `🔔 監測中 ${formatCountdownMmSs(snapshot.remainingMs)} (按停)`;
      monitorBtn.style.background = '#b45309';
    }
  }

  function openSettingsModal(): void {
    ensureOverlaysAttached();
    populateModalFields(loadSettings());
    modalBackdrop.style.display = 'flex';
  }

  function closeSettingsModal(): void {
    modalBackdrop.style.display = 'none';
  }

  async function triggerQuickSelect(): Promise<QuickSelectRunSummary | null> {
    if (isRunning) return null;
    isRunning = true;
    if (resetTimer !== null) {
      window.clearTimeout(resetTimer);
      resetTimer = null;
    }

    const settings = loadSettings();
    setButtonState('⏳ 開始快速選位...', '#0369a1', true);

    try {
      const summary = await onExecute(settings, (statusMsg) => {
        setButtonState(statusMsg, '#0369a1', true);
      });

      const detailLines = summary.steps
        .filter((s) => s.status !== 'skipped')
        .map((s) => {
          const icon =
            s.status === 'success'
              ? '✓'
              : s.status === 'fallback'
                ? '↪'
                : s.status === 'blocked'
                  ? '🛑'
                  : '⚠️';
          return `${icon} ${s.detail}`;
        })
        .join('\n');

      if (summary.blocked) {
        setButtonState(summary.headline, '#b91c1c', false);
        showToast(detailLines || summary.blockerReason || summary.headline, 'error');
      } else if (summary.ok) {
        setButtonState(summary.headline, '#15803d', false);
        showToast(detailLines || summary.headline, 'success');
      } else {
        setButtonState(summary.headline, '#b45309', false);
        showToast(detailLines || summary.headline, 'warn');
      }

      scheduleButtonReset(3600);
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setButtonState('⚠️ 選位發生錯誤', '#b91c1c', false);
      showToast(`執行失敗：${msg}`, 'error');
      scheduleButtonReset(3600);
      return null;
    } finally {
      isRunning = false;
    }
  }

  monitorBtn.addEventListener('click', () => {
    if (onToggleMonitor) void onToggleMonitor();
  });
  actionBtn.addEventListener('click', () => {
    void triggerQuickSelect();
  });
  gearBtn.addEventListener('click', openSettingsModal);

  modalCard.querySelector('#ot-ez-close')?.addEventListener('click', closeSettingsModal);
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeSettingsModal();
  });

  modalCard.querySelector('#ot-ez-mode-specific')?.addEventListener('change', syncDateModeVisibility);
  modalCard.querySelector('#ot-ez-mode-any')?.addEventListener('change', syncDateModeVisibility);

  modalCard.querySelector('#ot-ez-test-sound')?.addEventListener('click', () => {
    void (async () => {
      await unlockAudio();
      const ok = await playFoundAlertSound(1);
      showToast(
        ok
          ? '🔊 已播放提醒音效（找到空位時會播放兩輪並發送桌面通知）'
          : '⚠️ 瀏覽器目前封鎖音效，請確認分頁未靜音',
        ok ? 'info' : 'warn'
      );
    })();
  });

  modalCard.querySelector('#ot-ez-add-date')?.addEventListener('click', () => {
    const picker = modalCard.querySelector<HTMLInputElement>('#ot-ez-date-picker');
    const val = (picker?.value || '').trim();
    if (!val) return;
    if (!draftDates.includes(val)) {
      draftDates = [...draftDates, val];
      renderDateChips();
    }
  });

  modalCard.querySelector('#ot-ez-dates-text')?.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    draftDates = Array.from(new Set(normalizeStringList(input.value, [])));
    renderDateChips();
  });

  modalCard.querySelector('#ot-ez-monitor-seconds')?.addEventListener('input', syncMonitorWarnVisibility);
  modalCard.querySelectorAll<HTMLButtonElement>('.ot-ez-sec-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const secInput = modalCard.querySelector<HTMLInputElement>('#ot-ez-monitor-seconds');
      if (secInput && btn.dataset.sec) {
        secInput.value = btn.dataset.sec;
        syncMonitorWarnVisibility();
      }
    });
  });

  modalCard.querySelector('#ot-ez-save-only')?.addEventListener('click', () => {
    const saved = readModalSettings();
    closeSettingsModal();
    const dateDesc =
      saved.dateMode === 'any_available'
        ? '只要有位置都可以'
        : saved.targetDates.join(' → ') || '未指定日期';
    showToast(
      `✓ 設定已儲存：${saved.people}位・${dateDesc}・每 ${saved.monitorIntervalSeconds} 秒提醒`,
      'success'
    );
  });

  modalCard.querySelector('#ot-ez-save-run')?.addEventListener('click', () => {
    readModalSettings();
    closeSettingsModal();
    void triggerQuickSelect();
  });

  const handleResize = () => {
    if (floatRoot.isConnected) syncFloatingPosition(trackedAnchor);
  };
  window.addEventListener('resize', handleResize);

  const handleKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && modalBackdrop.style.display === 'flex') {
      closeSettingsModal();
      return;
    }
    if (e.altKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      void triggerQuickSelect();
    }
  };
  window.addEventListener('keydown', handleKeydown);

  return {
    mountOrRelocate,
    openSettingsModal,
    closeSettingsModal,
    triggerQuickSelect,
    setButtonState,
    updateMonitorState,
    showToast,
    destroy: () => {
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeydown);
      bar.remove();
      floatRoot.remove();
      toastEl.remove();
      modalBackdrop.remove();
    },
  };
}
