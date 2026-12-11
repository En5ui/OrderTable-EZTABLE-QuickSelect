import type {
  EztableQuickSelectSettings,
  EztableSelectorConfig,
  ParsedTargetDate,
} from './types';

export const STORAGE_KEY = 'ordertable_eztable_quickselect_settings_v1';
export const UI_ROOT_ATTR = 'data-ot-ez-quickselect-ui';

export const DEFAULT_SETTINGS: EztableQuickSelectSettings = {
  people: 2,
  kids: 0,
  preferredBranch: '',
  dateMode: 'specific',
  targetDates: ['2027-02-06'],
  targetDate: '2027-02-06',
  fallbackToAnyAvailableDate: true,
  maxDateProbes: 6,
  planPreferences: [],
  preferredTimes: [],
  autoSelectFirstAvailableTime: true,
  humanPace: true,
  highlightTarget: true,
  maxMonthSteps: 12,
  monitorIntervalSeconds: 60,
  monitorSoundEnabled: true,
  monitorNotifyEnabled: true,
  monitorMaxChecks: 40,
};

/**
 * EZTABLE 線上訂位頁面（https://*.eztable.com/restaurant/*、/channel/*）集中化選擇器設定。
 * 若 EZTABLE 改版，優先修改此物件與 docs/SELECTOR_TUNING.md 對應段落即可。
 */
export const EZTABLE_SELECTORS: EztableSelectorConfig = {
  quickFillAnchors: {
    tmRootId: 'ordertable-tm-root',
    chromeFabId: 'ordertable-quickfill-fab',
    buttonTextKeywords: ['一鍵填表', 'Alt+Q'],
  },
  branchLinkSelectors: [
    'a[href^="/restaurant/"]',
    'a[href*="/restaurant/"]',
  ],
  peopleSelectors: [
    'select[name*="people" i]',
    'select[id*="people" i]',
    'select[name*="party" i]',
    'select[name*="guest" i]',
    'select[name*="adult" i]',
    'select[aria-label*="人數"]',
    'select[aria-label*="大人"]',
    'select[aria-label*="people" i]',
    '[data-testid*="people" i] select',
    '[data-testid*="people" i]',
    '[class*="people" i] select',
    '[class*="party" i] select',
    'button[aria-label*="人數"]',
    'button[aria-label*="people" i]',
  ],
  kidSelectors: [
    'select[name*="kid" i]',
    'select[name*="child" i]',
    'select[id*="kid" i]',
    'select[id*="child" i]',
    'select[aria-label*="小孩"]',
    'select[aria-label*="兒童"]',
    'button[aria-label*="小孩"]',
    'button[aria-label*="兒童"]',
  ],
  datePickerTriggers: [
    '[data-testid*="date-picker" i]',
    '[data-testid*="date" i] button',
    '[data-cy*="date-picker" i]',
    'button[aria-label*="日期"]',
    'button[aria-label*="date" i]',
    'input[name*="date" i]',
    'input[aria-label*="日期"]',
    '[class*="date-picker" i] button',
    '[class*="datePicker" i] button',
    '[class*="datePicker" i]',
    '[class*="calendar-trigger" i]',
  ],
  calendarContainers: [
    '[data-testid*="calendar" i]',
    '[data-cy*="calendar" i]',
    '.DayPicker',
    '.rdp',
    '.react-datepicker',
    '[role="dialog"][aria-label*="日曆"]',
    '[role="grid"]',
    '[class*="calendar" i]',
    '[class*="datepicker" i]',
    '[class*="datePicker" i]',
  ],
  calendarMonthHeaders: [
    '.DayPicker-Caption',
    '.rdp-caption_label',
    '.react-datepicker__current-month',
    '[data-testid*="month" i]',
    '[class*="calendar" i] [class*="month" i]',
    '[class*="calendar" i] [class*="header" i]',
    '[class*="datepicker" i] [class*="month" i]',
    '[role="heading"]',
    'caption',
  ],
  calendarNextMonthButtons: [
    '.DayPicker-NavButton--next',
    'button[name="next-month"]',
    '.react-datepicker__navigation--next',
    'button[aria-label*="下個月"]',
    'button[aria-label*="下一個月"]',
    'button[aria-label*="next month" i]',
    'button[aria-label*="Next" i]',
    '[data-testid*="next-month" i]',
    '[class*="calendar" i] button[class*="next" i]',
    '[class*="datepicker" i] button[class*="next" i]',
  ],
  calendarPrevMonthButtons: [
    '.DayPicker-NavButton--prev',
    'button[name="previous-month"]',
    '.react-datepicker__navigation--previous',
    'button[aria-label*="上個月"]',
    'button[aria-label*="上一個月"]',
    'button[aria-label*="previous month" i]',
    'button[aria-label*="Prev" i]',
    '[data-testid*="prev-month" i]',
    '[class*="calendar" i] button[class*="prev" i]',
    '[class*="datepicker" i] button[class*="prev" i]',
  ],
  calendarDayCells: [
    '[data-date]',
    '.DayPicker-Day',
    '.rdp-day',
    '.react-datepicker__day',
    '[role="gridcell"] button',
    '[role="gridcell"]',
    '[class*="calendar" i] button',
    '[class*="datepicker" i] button',
    '[class*="calendar" i] [class*="day" i]',
  ],
  planOptionSelectors: [
    '[data-testid*="quota" i]',
    '[data-testid*="plan" i]',
    '[data-testid*="seat" i]',
    '[class*="quota" i] button',
    '[class*="plan" i] button',
    '[class*="package" i] button',
    '[class*="meal" i] button',
    'select[name*="quota" i]',
    'select[name*="plan" i]',
    'select[name*="seat" i]',
    'select[aria-label*="方案"]',
    'select[aria-label*="座位"]',
    'button[role="radio"]',
    '[role="radio"]',
    '[role="tab"]',
    'label[class*="plan" i]',
    'label[class*="quota" i]',
    'button',
    'label',
  ],
  timeSlotSelectors: [
    '[data-testid*="time-slot" i]',
    '[data-testid*="timeslot" i]',
    '[data-testid*="slot" i]',
    'button[data-time]',
    '[class*="time-slot" i]',
    '[class*="timeSlot" i]',
    '[class*="slot" i] button',
    '[role="button"]',
    '[role="radio"]',
    'button',
    'label',
    'a',
  ],
  unavailableKeywords: [
    '已滿',
    '客滿',
    '額滿',
    '無可訂時段',
    '暫無空位',
    '無空位',
    '已售完',
    '售罄',
    '無法預訂',
    '不可預訂',
    '暫無座位',
    '候補',
    '公休',
    '休息',
    'full',
    'sold out',
    'unavailable',
    'waitlist',
  ],
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function normalizeStringList(raw: unknown, fallback: string[] = []): string[] {
  if (Array.isArray(raw)) {
    const cleaned = raw.map((item) => String(item).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : [...fallback];
  }
  if (typeof raw === 'string') {
    const cleaned = raw
      .split(/[\n,，、]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : [...fallback];
  }
  return [...fallback];
}

function dedupeList(items: string[]): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

export function normalizeSettings(
  raw: Partial<EztableQuickSelectSettings> | null | undefined
): EztableQuickSelectSettings {
  const source = raw ?? {};
  const dateMode = source.dateMode === 'any_available' ? 'any_available' : 'specific';

  let targetDates: string[];
  if (Array.isArray(source.targetDates)) {
    targetDates = dedupeList(source.targetDates.map(String));
  } else if (typeof source.targetDate === 'string' && source.targetDate.trim()) {
    targetDates = dedupeList(normalizeStringList(source.targetDate, []));
  } else {
    targetDates = [...DEFAULT_SETTINGS.targetDates];
  }

  if (dateMode === 'specific' && targetDates.length === 0 && !source.fallbackToAnyAvailableDate) {
    targetDates = [...DEFAULT_SETTINGS.targetDates];
  }

  return {
    people: clampInt(source.people, 1, 30, DEFAULT_SETTINGS.people),
    kids: clampInt(source.kids, 0, 20, DEFAULT_SETTINGS.kids),
    preferredBranch:
      typeof source.preferredBranch === 'string' ? source.preferredBranch.trim() : '',
    dateMode,
    targetDates,
    targetDate: targetDates[0] || '',
    fallbackToAnyAvailableDate:
      typeof source.fallbackToAnyAvailableDate === 'boolean'
        ? source.fallbackToAnyAvailableDate
        : DEFAULT_SETTINGS.fallbackToAnyAvailableDate,
    maxDateProbes: clampInt(source.maxDateProbes, 1, 20, DEFAULT_SETTINGS.maxDateProbes),
    planPreferences: normalizeStringList(source.planPreferences, []),
    preferredTimes: normalizeStringList(source.preferredTimes, []),
    autoSelectFirstAvailableTime:
      typeof source.autoSelectFirstAvailableTime === 'boolean'
        ? source.autoSelectFirstAvailableTime
        : DEFAULT_SETTINGS.autoSelectFirstAvailableTime,
    humanPace: typeof source.humanPace === 'boolean' ? source.humanPace : DEFAULT_SETTINGS.humanPace,
    highlightTarget:
      typeof source.highlightTarget === 'boolean'
        ? source.highlightTarget
        : DEFAULT_SETTINGS.highlightTarget,
    maxMonthSteps: clampInt(source.maxMonthSteps, 1, 24, DEFAULT_SETTINGS.maxMonthSteps),
    // 可自訂秒數（最低保護下限 15 秒，最高 3600 秒）；向下相容舊版 monitorIntervalMinutes
    monitorIntervalSeconds: clampInt(
      typeof source.monitorIntervalSeconds === 'number' && Number.isFinite(source.monitorIntervalSeconds)
        ? source.monitorIntervalSeconds
        : typeof source.monitorIntervalMinutes === 'number' && Number.isFinite(source.monitorIntervalMinutes)
          ? source.monitorIntervalMinutes * 60
          : DEFAULT_SETTINGS.monitorIntervalSeconds,
      15,
      3600,
      DEFAULT_SETTINGS.monitorIntervalSeconds
    ),
    monitorSoundEnabled:
      typeof source.monitorSoundEnabled === 'boolean'
        ? source.monitorSoundEnabled
        : DEFAULT_SETTINGS.monitorSoundEnabled,
    monitorNotifyEnabled:
      typeof source.monitorNotifyEnabled === 'boolean'
        ? source.monitorNotifyEnabled
        : DEFAULT_SETTINGS.monitorNotifyEnabled,
    monitorMaxChecks: clampInt(source.monitorMaxChecks, 1, 120, DEFAULT_SETTINGS.monitorMaxChecks),
  };
}

export function loadSettings(): EztableQuickSelectSettings {
  try {
    if (typeof GM_getValue === 'function') {
      const saved = GM_getValue<unknown>(STORAGE_KEY, null);
      if (saved && typeof saved === 'object') {
        return normalizeSettings(saved as Partial<EztableQuickSelectSettings>);
      }
      if (typeof saved === 'string' && saved.trim()) {
        return normalizeSettings(JSON.parse(saved) as Partial<EztableQuickSelectSettings>);
      }
    }
  } catch {
    // fallback to localStorage
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return normalizeSettings(JSON.parse(raw) as Partial<EztableQuickSelectSettings>);
    }
  } catch {
    // ignore storage errors
  }

  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(
  partial: Partial<EztableQuickSelectSettings>
): EztableQuickSelectSettings {
  const merged = normalizeSettings({ ...loadSettings(), ...partial });
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(STORAGE_KEY, merged);
    }
  } catch {
    // ignore GM storage error
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore localStorage error
  }
  return merged;
}

/**
 * 解析目標日期字串，支援 YYYY-MM-DD、2027/2/6、2027年2月6日、2月6日、2/6
 */
export function parseTargetDate(input: string): ParsedTargetDate | null {
  const raw = (input || '').trim();
  if (!raw) return null;

  let year: number | null = null;
  let month = 0;
  let day = 0;

  const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const zhFullMatch = raw.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
  const zhShortMatch = raw.match(/^(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
  const slashShortMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})$/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (zhFullMatch) {
    year = Number(zhFullMatch[1]);
    month = Number(zhFullMatch[2]);
    day = Number(zhFullMatch[3]);
  } else if (zhShortMatch) {
    month = Number(zhShortMatch[1]);
    day = Number(zhShortMatch[2]);
  } else if (slashShortMatch) {
    month = Number(slashShortMatch[1]);
    day = Number(slashShortMatch[2]);
  } else {
    return null;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const isoDate = year ? `${year}-${mm}-${dd}` : null;

  const labelPatterns = [
    `${month}月${day}日`,
    `${mm}月${dd}日`,
    `${month}/${day}`,
    `${mm}/${dd}`,
    ...(isoDate ? [isoDate, `${year}/${month}/${day}`, `${year}年${month}月${day}日`] : []),
  ];

  return {
    raw,
    year,
    month,
    day,
    isoDate,
    labelPatterns,
  };
}
