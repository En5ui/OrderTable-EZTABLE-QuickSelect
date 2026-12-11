import { EZTABLE_SELECTORS, loadSettings, saveSettings } from './config';
import {
  collectPlanCandidates,
  collectTimeSlotCandidates,
  executeEztableQuickSelectOnce,
  findDateTrigger,
  findPeopleControl,
  isEztableChannelPage,
} from './eztableSelectors';
import {
  detectSafetyBlocker,
  humanClick,
  humanSelect,
  humanType,
} from './humanActions';
import { createGentleMonitor, type GentleMonitorController } from './monitor';
import {
  BAR_ID,
  createQuickSelectUI,
  findQuickFillAnchor,
  type QuickSelectUIController,
} from './ui';
import type { DebugApi } from './types';

const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0';

export interface BootstrapHandle {
  ui: QuickSelectUIController;
  monitor: GentleMonitorController;
  dispose: () => void;
}

/**
 * 掛載 EZTABLE 快速選位腳本、SPA 錨點觀察器與溫和長間隔空位提醒控制器
 */
export function bootstrapEztableQuickSelect(): BootstrapHandle {
  if (document.getElementById(BAR_ID)) {
    throw new Error('[OrderTable-EZTABLE-QuickSelect] UI is already mounted.');
  }

  let monitor!: GentleMonitorController;

  const ui = createQuickSelectUI(
    (settings, onStatus) => executeEztableQuickSelectOnce(settings, { onStatus }, EZTABLE_SELECTORS),
    async () => {
      await monitor.toggle();
    }
  );

  monitor = createGentleMonitor({
    runCheck: () => ui.triggerQuickSelect(),
    onStateChange: (snapshot) => {
      ui.updateMonitorState(snapshot);
    },
    onAlertFound: (summary, audioPlayed) => {
      const soundHint = audioPlayed
        ? '🔊 已播放提醒音效'
        : '🔔 已發送桌面提醒（點此頁面可確認音效）';
      ui.showToast(`🎉 EZTABLE 發現空位！已自動停止監測\n${summary.headline}\n${soundHint}`, 'success');
    },
    onStoppedWithReason: (reason, tone) => {
      ui.showToast(reason, tone);
    },
  });

  let relocateQueued = false;
  const safeMount = () => {
    relocateQueued = false;
    ui.mountOrRelocate();
  };

  safeMount();
  monitor.resumeIfPendingAfterReload();

  const observer = new MutationObserver(() => {
    if (relocateQueued) return;
    relocateQueued = true;
    window.requestAnimationFrame(safeMount);
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  const retryTimers = [600, 1800, 3500].map((delay) =>
    window.setTimeout(() => {
      ui.mountOrRelocate();
    }, delay)
  );

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('⚡ 執行 EZTABLE 單次快速選位 (Alt+S)', () => {
      void ui.triggerQuickSelect();
    });
    GM_registerMenuCommand('🔔 開始／停止長間隔空位提醒', () => {
      void monitor.toggle();
    });
    GM_registerMenuCommand('⚙️ 設定 EZTABLE 選位與提醒條件', () => {
      ui.openSettingsModal();
    });
  }

  const debugApi: DebugApi = {
    version: VERSION,
    platform: 'eztable',
    getSettings: loadSettings,
    saveSettings,
    getSelectors: () => EZTABLE_SELECTORS,
    detectSafetyBlocker: () => detectSafetyBlocker(document),
    findAnchor: () => {
      const res = findQuickFillAnchor(EZTABLE_SELECTORS);
      return { mode: res.mode, anchorElement: res.anchorElement };
    },
    inspectElements: () => ({
      isChannelPage: isEztableChannelPage(),
      peopleControl: findPeopleControl('people', EZTABLE_SELECTORS),
      kidControl: findPeopleControl('kid', EZTABLE_SELECTORS),
      dateTrigger: findDateTrigger(EZTABLE_SELECTORS),
      calendarVisible: Boolean(
        EZTABLE_SELECTORS.calendarContainers.some((sel) => document.querySelector(sel))
      ),
      planCandidates: collectPlanCandidates(EZTABLE_SELECTORS),
      timeSlotCandidates: collectTimeSlotCandidates(EZTABLE_SELECTORS),
    }),
    humanActions: {
      humanClick: (el) => humanClick(el),
      humanType: (el, value) => humanType(el, value),
      humanSelect: (el, matcher) => humanSelect(el, matcher),
    },
    runQuickSelect: async () => {
      const summary = await ui.triggerQuickSelect();
      return (
        summary ?? {
          ok: false,
          blocked: false,
          steps: [],
          headline: '目前正在執行中，請稍候',
        }
      );
    },
  };

  window.__EZTABLE_QUICK_SELECT__ = debugApi;

  return {
    ui,
    monitor,
    dispose: () => {
      monitor.dispose();
      observer.disconnect();
      retryTimers.forEach((t) => window.clearTimeout(t));
      ui.destroy();
      delete window.__EZTABLE_QUICK_SELECT__;
    },
  };
}

const isTestEnv = typeof process !== 'undefined' && Boolean(process.env?.VITEST);

if (!isTestEnv && typeof document !== 'undefined') {
  const start = () => {
    if (!document.getElementById(BAR_ID)) {
      bootstrapEztableQuickSelect();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}
