import { EZTABLE_SELECTORS, parseTargetDate } from './config';
import {
  detectSafetyBlocker,
  humanClick,
  humanSelect,
  isElementDisabled,
  isElementVisible,
  isOurUiElement,
  waitForDomSettled,
  waitForVisibleElement,
  waitNaturalPause,
  type HumanActionOptions,
} from './humanActions';
import type {
  EztableQuickSelectSettings,
  EztableSelectorConfig,
  ParsedTargetDate,
  QuickSelectRunSummary,
  StepResult,
} from './types';

export interface RunProgressCallbacks {
  onStatus?: (message: string) => void;
}

const ENGLISH_MONTHS: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

export function normalizeMatchText(text: string): string {
  return (text || '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function queryFirstVisible(selectors: string[], root: ParentNode = document): HTMLElement | null {
  for (const selector of selectors) {
    let nodes: NodeListOf<Element>;
    try {
      nodes = root.querySelectorAll(selector);
    } catch {
      continue;
    }
    for (const node of Array.from(nodes)) {
      if (!isOurUiElement(node) && isElementVisible(node)) {
        return node;
      }
    }
  }
  return null;
}

function queryAllVisible(selectors: string[], root: ParentNode = document): HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const results: HTMLElement[] = [];

  for (const selector of selectors) {
    let nodes: NodeListOf<Element>;
    try {
      nodes = root.querySelectorAll(selector);
    } catch {
      continue;
    }
    for (const node of Array.from(nodes)) {
      if (isOurUiElement(node) || !isElementVisible(node)) continue;
      if (!seen.has(node)) {
        seen.add(node);
        results.push(node);
      }
    }
  }
  return results;
}

export function isEztableChannelPage(loc: Location = window.location): boolean {
  return /\/channel\/\d+/i.test(loc.pathname || '');
}

/**
 * 若目前停留在 EZTABLE 品牌頻道頁（/channel/*），嘗試找到符合 preferredBranch 的分店訂位連結
 */
export function findMatchingBranchLink(
  preferredBranch: string,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): HTMLAnchorElement | null {
  const target = normalizeMatchText(preferredBranch);
  if (!target) return null;

  const links = queryAllVisible(selectors.branchLinkSelectors).filter(
    (el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement
  );

  for (const link of links) {
    const href = link.getAttribute('href') || '';
    if (!/\/restaurant\/\d+/.test(href)) continue;
    const text = normalizeMatchText(link.textContent || '');
    if (text && (text.includes(target) || target.includes(text))) {
      return link;
    }
  }
  return null;
}

/**
 * 尋找 EZTABLE 用餐人數（或小孩人數）控制項
 */
export function findPeopleControl(
  kind: 'people' | 'kid',
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): HTMLElement | null {
  const list = kind === 'people' ? selectors.peopleSelectors : selectors.kidSelectors;
  const direct = queryFirstVisible(list);
  if (direct) return direct;

  const keywords =
    kind === 'people'
      ? ['人數', '位', '人', '大人', 'people', 'guest', 'party']
      : ['小孩', '兒童', 'kid', 'child'];

  const selects = Array.from(document.querySelectorAll('select')).filter(
    (el) => !isOurUiElement(el) && isElementVisible(el)
  );

  for (const sel of selects) {
    const optionText = Array.from(sel.options)
      .slice(0, 5)
      .map((o) => o.textContent || '')
      .join(' ')
      .toLowerCase();
    const containerText = (sel.closest('div, label, section')?.textContent || '')
      .slice(0, 80)
      .toLowerCase();
    const combined = `${optionText} ${containerText}`;

    if (keywords.some((kw) => combined.includes(kw))) {
      // 避免把「小孩」select 誤認成總人數 select
      if (kind === 'people' && (combined.includes('小孩') || combined.includes('兒童'))) {
        continue;
      }
      return sel;
    }
  }

  // EZTABLE 單店頁常將人數放於第一個可見 <select>
  if (kind === 'people' && selects.length > 0) {
    const firstSelect = selects[0];
    const hasNumericOptions = Array.from(firstSelect.options).some((opt) =>
      /^\s*\d+\s*(位|人|位大人|guests?|people)?\s*$/i.test((opt.textContent || '').trim())
    );
    if (hasNumericOptions) return firstSelect;
  }

  return null;
}

function matchCountOptionText(
  text: string,
  value: string,
  count: number,
  kind: 'people' | 'kid'
): boolean {
  const normVal = (value || '').trim();
  if (normVal === String(count)) return true;

  const trimmed = (text || '').replace(/\s+/g, ' ').trim();
  const lower = trimmed.toLowerCase();
  const unitRegex =
    kind === 'people'
      ? new RegExp(`^${count}\\s*(位|人)?\\s*(大人|成人|people|guests?)?$`, 'i')
      : new RegExp(`^${count}\\s*(位|人)?\\s*(小孩|兒童|kids?|children)?$`, 'i');

  if (unitRegex.test(trimmed)) return true;

  const numMatch = lower.match(/\d+/);
  if (!numMatch || Number(numMatch[0]) !== count) return false;

  const unitKeywords =
    kind === 'people'
      ? ['人', '位', '大人', 'people', 'guest']
      : ['小孩', '兒童', '位', 'kid', 'child'];
  return unitKeywords.some((kw) => lower.includes(kw));
}

async function selectCountControl(
  kind: 'people' | 'kid',
  count: number,
  actionOpts: HumanActionOptions,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<StepResult> {
  const step = kind === 'people' ? 'people' : 'kids';
  const labelZh = kind === 'people' ? '用餐人數' : '小孩人數';
  const control = findPeopleControl(kind, selectors);

  if (!control) {
    return {
      step,
      status: kind === 'kid' && count === 0 ? 'skipped' : 'not_found',
      detail:
        kind === 'kid' && count === 0
          ? '頁面未顯示小孩人數欄位，已略過'
          : `找不到${labelZh}選擇器`,
    };
  }

  if (control instanceof HTMLSelectElement) {
    const res = await humanSelect(
      control,
      (opt) => matchCountOptionText(opt.textContent || '', opt.value, count, kind),
      actionOpts
    );
    if (res.selected) {
      await waitForDomSettled(200, 900);
      return {
        step,
        status: 'success',
        detail: `已選取${labelZh}：${res.label || `${count}位`}`,
        matchedText: res.label || String(count),
      };
    }
    return {
      step,
      status: 'not_found',
      detail: `${labelZh}下拉選單找不到「${count}」對應選項`,
    };
  }

  await humanClick(control, actionOpts);
  const optionEl = await waitForVisibleElement<HTMLElement>(() => {
    const candidates = Array.from(
      document.querySelectorAll(
        '[role="option"], [role="menuitem"], [role="listbox"] li, [class*="option" i], [class*="menu" i] button, [class*="dropdown" i] li'
      )
    ).filter(
      (el): el is HTMLElement =>
        !isOurUiElement(el) && isElementVisible(el) && !isElementDisabled(el)
    );

    return (
      candidates.find((el) =>
        matchCountOptionText(el.textContent || '', el.getAttribute('data-value') || '', count, kind)
      ) ?? null
    );
  }, 2000);

  if (!optionEl) {
    return {
      step,
      status: 'not_found',
      detail: `已開啟${labelZh}選單，但找不到「${count}」選項`,
    };
  }

  const matchedText = (optionEl.textContent || '').trim();
  await humanClick(optionEl, actionOpts);
  await waitForDomSettled(220, 1000);

  return {
    step,
    status: 'success',
    detail: `已選取${labelZh}：${matchedText || count}`,
    matchedText: matchedText || String(count),
  };
}

export function parseCalendarMonthHeader(text: string): { year: number | null; month: number } | null {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const zhFull = cleaned.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
  if (zhFull) {
    return { year: Number(zhFull[1]), month: Number(zhFull[2]) };
  }

  const numericFull = cleaned.match(/(\d{4})\s*[-/.]\s*(\d{1,2})/);
  if (numericFull) {
    return { year: Number(numericFull[1]), month: Number(numericFull[2]) };
  }

  const engMatch = cleaned.match(/([A-Za-z]+)\s+(\d{4})/);
  if (engMatch) {
    const month = ENGLISH_MONTHS[engMatch[1].toLowerCase()];
    if (month) {
      return { year: Number(engMatch[2]), month };
    }
  }

  const engYearFirst = cleaned.match(/(\d{4})\s+([A-Za-z]+)/);
  if (engYearFirst) {
    const month = ENGLISH_MONTHS[engYearFirst[2].toLowerCase()];
    if (month) {
      return { year: Number(engYearFirst[1]), month };
    }
  }

  const zhMonthOnly = cleaned.match(/(?:^|\s)(\d{1,2})\s*月/);
  if (zhMonthOnly) {
    const month = Number(zhMonthOnly[1]);
    if (month >= 1 && month <= 12) {
      return { year: null, month };
    }
  }

  return null;
}

function getCalendarContainer(selectors: EztableSelectorConfig = EZTABLE_SELECTORS): HTMLElement | null {
  return queryFirstVisible(selectors.calendarContainers);
}

function getDisplayedCalendarMonth(
  calendarRoot: ParentNode,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): { year: number | null; month: number; raw: string } | null {
  const headers = queryAllVisible(selectors.calendarMonthHeaders, calendarRoot);
  for (const el of headers) {
    const raw = (el.textContent || '').trim();
    const parsed = parseCalendarMonthHeader(raw);
    if (parsed) {
      return { ...parsed, raw };
    }
  }
  return null;
}

function isUnavailableText(
  text: string,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): boolean {
  const lower = (text || '').toLowerCase();
  return selectors.unavailableKeywords.some((kw) => lower.includes(kw.toLowerCase()));
}

function isOutsideMonthCell(el: HTMLElement): boolean {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  return (
    cls.includes('outside') ||
    cls.includes('other-month') ||
    cls.includes('prev-month') ||
    cls.includes('next-month') ||
    el.getAttribute('data-outside-month') === 'true'
  );
}

function escapeCssValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export interface CalendarDayCandidate {
  key: string;
  label: string;
  element: HTMLElement;
}

function isCalendarDayCellAvailable(
  cell: HTMLElement,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): boolean {
  if (isOutsideMonthCell(cell) || isElementDisabled(cell)) {
    return false;
  }

  const dataDisabled = cell.getAttribute('data-disabled');
  const dataAvailable = cell.getAttribute('data-available');
  const dataFull = cell.getAttribute('data-full');
  if (dataDisabled === 'true' || dataAvailable === 'false' || dataFull === 'true') {
    return false;
  }

  const cls = (cell.getAttribute('class') || '').toLowerCase();
  if (/\b(full|waitlist|booked|closed|past|muted|strike|line-through)\b/.test(cls)) {
    return false;
  }

  const aria = (cell.getAttribute('aria-label') || '').trim();
  const title = (cell.getAttribute('title') || '').trim();
  const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
  if (isUnavailableText(`${aria} ${title} ${text}`, selectors)) {
    return false;
  }

  if (cell.querySelector('s, del')) {
    return false;
  }

  const style = window.getComputedStyle(cell);
  const deco = `${style.textDecorationLine || ''} ${style.textDecoration || ''}`.toLowerCase();
  if (deco.includes('line-through') || style.cursor === 'not-allowed') {
    return false;
  }
  const opacity = parseFloat(style.opacity || '1');
  if (Number.isFinite(opacity) && opacity < 0.6) {
    return false;
  }

  return true;
}

function extractDayNumber(cell: HTMLElement): number | null {
  const dataDate = (cell.getAttribute('data-date') || '').trim();
  const isoMatch = dataDate.match(/\d{4}-\d{1,2}-(\d{1,2})$/);
  if (isoMatch) {
    const day = Number(isoMatch[1]);
    return day >= 1 && day <= 31 ? day : null;
  }

  const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 18) return null;
  // 支援 "6"、"6日"、"2/6 (六)"、"2月6日"
  const monthDayMatch = text.match(/\d{1,2}\s*[\/月]\s*(\d{1,2})/);
  if (monthDayMatch) {
    const day = Number(monthDayMatch[1]);
    return day >= 1 && day <= 31 ? day : null;
  }
  const numMatch = text.match(/^0?(\d{1,2})(?:日)?(?:\s|$)/);
  if (!numMatch) return null;
  const day = Number(numMatch[1]);
  return day >= 1 && day <= 31 ? day : null;
}

function buildCalendarDayIdentity(
  cell: HTMLElement,
  displayedMonth: { year: number | null; month: number } | null
): { key: string; label: string } | null {
  const dataDate = (cell.getAttribute('data-date') || '').trim();
  if (dataDate) {
    return { key: dataDate, label: dataDate };
  }

  const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
  const mdMatch = text.match(/(\d{1,2})\s*[\/月]\s*(\d{1,2})/);
  if (mdMatch) {
    const m = Number(mdMatch[1]);
    const d = Number(mdMatch[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return { key: `m${mm}-d${dd}`, label: `${m}月${d}日` };
    }
  }

  const day = extractDayNumber(cell);
  if (day === null) return null;

  if (displayedMonth) {
    const mm = String(displayedMonth.month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    if (displayedMonth.year) {
      const iso = `${displayedMonth.year}-${mm}-${dd}`;
      return { key: iso, label: iso };
    }
    return { key: `m${mm}-d${dd}`, label: `${displayedMonth.month}月${day}日` };
  }

  return { key: `d${day}`, label: `${day}日` };
}

export function collectAvailableCalendarDays(
  calendarRoot: ParentNode = document,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): CalendarDayCandidate[] {
  const displayed = getDisplayedCalendarMonth(calendarRoot, selectors);
  const rawCells = queryAllVisible(selectors.calendarDayCells, calendarRoot);

  const dayCells = rawCells.filter((cell) => {
    const dataDate = (cell.getAttribute('data-date') || '').trim();
    if (dataDate) return true;
    return extractDayNumber(cell) !== null;
  });

  const deduped = dayCells.filter((cell) => {
    const hasChildDay = dayCells.some((other) => other !== cell && cell.contains(other));
    return !hasChildDay;
  });

  const results: CalendarDayCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const cell of deduped) {
    if (!isCalendarDayCellAvailable(cell, selectors)) continue;
    const identity = buildCalendarDayIdentity(cell, displayed);
    if (!identity || seenKeys.has(identity.key)) continue;
    seenKeys.add(identity.key);
    results.push({
      key: identity.key,
      label: identity.label,
      element: cell,
    });
  }

  return results;
}

function findMatchingDayCell(
  target: ParsedTargetDate,
  calendarRoot: ParentNode,
  currentMonthMatches: boolean,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): { element: HTMLElement; available: boolean } | null {
  if (target.isoDate) {
    const exactDataDate = calendarRoot.querySelector<HTMLElement>(
      `[data-date="${escapeCssValue(target.isoDate)}"]`
    );
    if (exactDataDate && !isOurUiElement(exactDataDate) && isElementVisible(exactDataDate)) {
      return {
        element: exactDataDate,
        available: isCalendarDayCellAvailable(exactDataDate, selectors),
      };
    }
  }

  const cells = queryAllVisible(selectors.calendarDayCells, calendarRoot);
  const normPatterns = target.labelPatterns.map(normalizeMatchText);

  for (const cell of cells) {
    const dataDate = (cell.getAttribute('data-date') || '').trim();
    const aria = (cell.getAttribute('aria-label') || '').trim();
    const title = (cell.getAttribute('title') || '').trim();
    const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
    const normCombined = normalizeMatchText(`${dataDate} ${aria} ${title} ${text}`);

    const exactLabelHit = normPatterns.some((p) => p && normCombined.includes(p));
    const exactSuffixHit =
      dataDate &&
      !target.year &&
      dataDate.endsWith(
        `-${String(target.month).padStart(2, '0')}-${String(target.day).padStart(2, '0')}`
      );

    const dayNumberHit =
      currentMonthMatches &&
      !isOutsideMonthCell(cell) &&
      new RegExp(`^0?${target.day}(?:日)?(?:\\s|$)`).test(text) &&
      text.length <= 16;

    if (exactLabelHit || exactSuffixHit || dayNumberHit) {
      return {
        element: cell,
        available: isCalendarDayCellAvailable(cell, selectors),
      };
    }
  }

  return null;
}

function compareMonth(
  displayed: { year: number | null; month: number },
  target: ParsedTargetDate
): number {
  if (displayed.year !== null && target.year !== null) {
    const diff = target.year * 12 + target.month - (displayed.year * 12 + displayed.month);
    return Math.sign(diff);
  }
  if (displayed.month === target.month) return 0;
  const forwardDist = (target.month - displayed.month + 12) % 12;
  return forwardDist <= 6 ? 1 : -1;
}

export function findDateTrigger(selectors: EztableSelectorConfig = EZTABLE_SELECTORS): HTMLElement | null {
  const direct = queryFirstVisible(selectors.datePickerTriggers);
  if (direct) return direct;

  const buttons = Array.from(document.querySelectorAll('button')).filter(
    (btn) => !isOurUiElement(btn) && isElementVisible(btn) && !isElementDisabled(btn)
  );
  return (
    buttons.find((btn) => {
      const text = (btn.textContent || '').trim();
      return text.length <= 28 && /(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}\s*月\s*\d{1,2}\s*日|選擇日期|用餐日期)/.test(text);
    }) ?? null
  );
}

async function ensureCalendarOpen(
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<ParentNode> {
  let calendarRoot: ParentNode | null = getCalendarContainer(selectors);
  if (!calendarRoot) {
    const trigger = findDateTrigger(selectors);
    if (trigger) {
      callbacks.onStatus?.('⏳ 展開日曆中...');
      await humanClick(trigger, actionOpts);
      calendarRoot = await waitForVisibleElement(
        () => getCalendarContainer(selectors),
        actionOpts.humanPace ? 2200 : 250
      );
      await waitNaturalPause(180, 320, actionOpts.humanPace);
    }
  }
  return calendarRoot ?? document;
}

interface DateClickAttempt {
  status: 'selected' | 'unavailable' | 'not_found' | 'blocked';
  key?: string;
  label?: string;
  reason?: string;
}

async function trySelectSpecificDateOnCalendar(
  parsed: ParsedTargetDate,
  maxMonthSteps: number,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<DateClickAttempt> {
  const searchRoot = await ensureCalendarOpen(actionOpts, callbacks, selectors);

  for (let stepIdx = 0; stepIdx <= maxMonthSteps; stepIdx += 1) {
    const blocker = detectSafetyBlocker();
    if (blocker.blocked) {
      return { status: 'blocked', reason: blocker.reason || '偵測到驗證或付款步驟' };
    }

    const displayed = getDisplayedCalendarMonth(searchRoot, selectors);
    const monthDiff = displayed ? compareMonth(displayed, parsed) : 0;
    const currentMonthMatches = displayed ? monthDiff === 0 : true;

    const match = findMatchingDayCell(parsed, searchRoot, currentMonthMatches, selectors);
    if (match && (currentMonthMatches || parsed.isoDate)) {
      const label = parsed.isoDate || `${parsed.month}月${parsed.day}日`;
      const key = (match.element.getAttribute('data-date') || '').trim() || label;

      if (!match.available) {
        return {
          status: 'unavailable',
          key,
          label,
          reason: `${label}（不可選／已客滿）`,
        };
      }

      callbacks.onStatus?.(`⏳ 選取日期 ${parsed.month}/${parsed.day}...`);
      await humanClick(match.element, actionOpts);
      await waitForDomSettled(260, 1400);
      return { status: 'selected', key, label };
    }

    if (stepIdx === maxMonthSteps) break;

    const goPrev = monthDiff < 0;
    const arrowSelectors = goPrev
      ? selectors.calendarPrevMonthButtons
      : selectors.calendarNextMonthButtons;
    const arrowBtn =
      queryFirstVisible(arrowSelectors, searchRoot) ?? queryFirstVisible(arrowSelectors, document);

    if (!arrowBtn || isElementDisabled(arrowBtn)) break;

    callbacks.onStatus?.(goPrev ? '⏳ 切換至上一個月...' : '⏳ 切換至下一個月...');
    await humanClick(arrowBtn, actionOpts);
    await waitForDomSettled(220, 1000);
    await waitNaturalPause(180, 320, actionOpts.humanPace);
  }

  return {
    status: 'not_found',
    label: parsed.raw,
    reason: `${parsed.raw}（日曆範圍內未找到）`,
  };
}

async function trySelectNextAnyAvailableDateOnCalendar(
  triedKeys: Set<string>,
  maxMonthSteps: number,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<DateClickAttempt> {
  const searchRoot = await ensureCalendarOpen(actionOpts, callbacks, selectors);

  for (let stepIdx = 0; stepIdx <= maxMonthSteps; stepIdx += 1) {
    const blocker = detectSafetyBlocker();
    if (blocker.blocked) {
      return { status: 'blocked', reason: blocker.reason || '偵測到驗證或付款步驟' };
    }

    const availableDays = collectAvailableCalendarDays(searchRoot, selectors);
    const nextCandidate = availableDays.find((d) => !triedKeys.has(d.key));

    if (nextCandidate) {
      callbacks.onStatus?.(`⏳ 自動選取有位日期 ${nextCandidate.label}...`);
      await humanClick(nextCandidate.element, actionOpts);
      await waitForDomSettled(260, 1400);
      return { status: 'selected', key: nextCandidate.key, label: nextCandidate.label };
    }

    if (stepIdx === maxMonthSteps) break;

    const nextArrow =
      queryFirstVisible(selectors.calendarNextMonthButtons, searchRoot) ??
      queryFirstVisible(selectors.calendarNextMonthButtons, document);

    if (!nextArrow || isElementDisabled(nextArrow)) break;

    callbacks.onStatus?.('⏳ 當月無可訂日期，切換至下一個月...');
    await humanClick(nextArrow, actionOpts);
    await waitForDomSettled(220, 1000);
    await waitNaturalPause(180, 320, actionOpts.humanPace);
  }

  return {
    status: 'not_found',
    reason: '在日曆範圍內找不到任何可預訂日期',
  };
}

export interface PlanCandidate {
  text: string;
  available: boolean;
  element: HTMLElement;
}

export function collectPlanCandidates(
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): PlanCandidate[] {
  const elements = queryAllVisible(selectors.planOptionSelectors);
  const candidates: PlanCandidate[] = [];

  for (const el of elements) {
    if (el instanceof HTMLSelectElement) {
      const text = Array.from(el.options)
        .map((o) => o.textContent || '')
        .join(' / ');
      candidates.push({
        text,
        available: !isElementDisabled(el),
        element: el,
      });
      continue;
    }

    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 80) continue;
    // 排除純時段按鈕（如 "11:30"），交由時段模組處理
    if (/^\d{1,2}:\d{2}$/.test(text)) continue;

    const containerText = (el.closest('[role="radiogroup"] > div, li, label')?.textContent || text)
      .replace(/\s+/g, ' ')
      .trim();
    const available =
      !isElementDisabled(el) &&
      !isUnavailableText(text, selectors) &&
      !(containerText.length <= 100 && isUnavailableText(containerText, selectors));

    candidates.push({ text, available, element: el });
  }

  return candidates;
}

function planTextMatches(candidateText: string, targetPreference: string): boolean {
  const normCandidate = normalizeMatchText(candidateText);
  const normPref = normalizeMatchText(targetPreference);
  if (!normCandidate || !normPref) return false;
  return normCandidate.includes(normPref) || normPref.includes(normCandidate);
}

async function selectPreferredPlan(
  settings: EztableQuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<StepResult> {
  const prefs = settings.planPreferences.filter(Boolean);
  if (prefs.length === 0) {
    return {
      step: 'plan',
      status: 'skipped',
      detail: '未指定預訂方案／座位偏好，已略過',
    };
  }

  const candidates = collectPlanCandidates(selectors);
  const skippedReasons: string[] = [];

  for (let i = 0; i < prefs.length; i += 1) {
    const pref = prefs[i];
    const isPrimary = i === 0;

    for (const c of candidates) {
      if (!(c.element instanceof HTMLSelectElement) || !c.available) continue;
      const matchedOpt = Array.from(c.element.options).find((opt) =>
        planTextMatches(opt.textContent || '', pref)
      );
      if (!matchedOpt) continue;

      const optText = (matchedOpt.textContent || '').trim();
      const optAvailable = !matchedOpt.disabled && !isUnavailableText(optText, selectors);
      if (!optAvailable) {
        skippedReasons.push(`${pref}（無空位/已售完）`);
        continue;
      }

      callbacks.onStatus?.(`⏳ 選取方案：${pref}...`);
      const res = await humanSelect(c.element, (opt) => opt === matchedOpt, actionOpts);
      if (res.selected) {
        await waitForDomSettled(220, 1000);
        return {
          step: 'plan',
          status: isPrimary ? 'success' : 'fallback',
          detail: isPrimary
            ? `已選取優先方案：${optText}`
            : `${skippedReasons.join('、')} → 已備援切換：${optText}`,
          matchedText: optText,
        };
      }
    }

    const matchingNodes = candidates.filter(
      (c) => !(c.element instanceof HTMLSelectElement) && planTextMatches(c.text, pref)
    );
    if (matchingNodes.length === 0) {
      skippedReasons.push(`${pref}（未找到）`);
      continue;
    }

    const availableNode = matchingNodes.find((c) => c.available);
    if (!availableNode) {
      skippedReasons.push(`${pref}（無空位/已售完）`);
      continue;
    }

    callbacks.onStatus?.(`⏳ 選取方案：${pref}...`);
    await humanClick(availableNode.element, actionOpts);
    await waitForDomSettled(240, 1100);

    return {
      step: 'plan',
      status: isPrimary ? 'success' : 'fallback',
      detail: isPrimary
        ? `已選取優先方案：${availableNode.text}`
        : `${skippedReasons.join('、')} → 已備援切換：${availableNode.text}`,
      matchedText: availableNode.text,
    };
  }

  return {
    step: 'plan',
    status: 'not_found',
    detail: `所有偏好方案／座位皆無空位或未找到（${skippedReasons.join('、')}）`,
  };
}

export interface TimeSlotCandidate {
  time: string;
  text: string;
  available: boolean;
  reason?: string;
  element: HTMLElement;
}

const MEAL_PERIOD_RANGES: Array<{
  keywords: string[];
  startMin: number;
  endMin: number;
}> = [
  { keywords: ['中午', '午餐', '中餐', 'lunch'], startMin: 11 * 60, endMin: 14 * 60 + 29 },
  { keywords: ['下午茶', '下午餐', '下午', 'afternoon'], startMin: 14 * 60 + 30, endMin: 16 * 60 + 59 },
  { keywords: ['晚餐', '晚上', '晚間', 'dinner'], startMin: 17 * 60, endMin: 23 * 60 + 59 },
  { keywords: ['早餐', '早上', 'breakfast'], startMin: 6 * 60, endMin: 10 * 60 + 59 },
];

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function normalizeTimeStr(raw: string): string | null {
  const m = (raw || '').match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function isMutedGrayColor(colorStr: string): boolean {
  const match = (colorStr || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!match) return false;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  const avg = (r + g + b) / 3;
  return spread <= 18 && avg >= 135;
}

function inspectTimeSlotAvailability(
  el: HTMLElement,
  text: string,
  selectors: EztableSelectorConfig
): { available: boolean; reason?: string } {
  if (isElementDisabled(el)) {
    return { available: false, reason: 'disabled' };
  }

  const dataDisabled = el.getAttribute('data-disabled');
  const dataAvailable = el.getAttribute('data-available');
  const dataFull = el.getAttribute('data-full');
  if (dataDisabled === 'true' || dataAvailable === 'false' || dataFull === 'true') {
    return { available: false, reason: 'data-attribute-unavailable' };
  }

  const cls = (el.getAttribute('class') || '').toLowerCase();
  if (/\b(full|waitlist|booked|closed|cannot|strike|line-through|muted)\b/.test(cls)) {
    return { available: false, reason: 'unavailable-class' };
  }

  const aria = (el.getAttribute('aria-label') || '').trim();
  const title = (el.getAttribute('title') || '').trim();
  if (isUnavailableText(`${text} ${aria} ${title}`, selectors)) {
    return { available: false, reason: 'unavailable-keyword' };
  }

  if (el.querySelector('s, del')) {
    return { available: false, reason: 'strikethrough-tag' };
  }

  const nodesToCheck: HTMLElement[] = [
    el,
    ...Array.from(el.querySelectorAll<HTMLElement>('span, p, div, a, strong')),
  ];
  for (const node of nodesToCheck) {
    const style = window.getComputedStyle(node);
    const deco = `${style.textDecorationLine || ''} ${style.textDecoration || ''}`.toLowerCase();
    if (deco.includes('line-through')) {
      return { available: false, reason: 'line-through-style' };
    }
    if (style.cursor === 'not-allowed') {
      return { available: false, reason: 'cursor-not-allowed' };
    }
    const opacity = parseFloat(style.opacity || '1');
    if (Number.isFinite(opacity) && opacity < 0.7) {
      return { available: false, reason: 'low-opacity' };
    }
    if (deco.includes('underline') && isMutedGrayColor(style.color)) {
      return { available: false, reason: 'muted-underlined-slot' };
    }
  }

  return { available: true };
}

export function collectTimeSlotCandidates(
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): TimeSlotCandidate[] {
  const rawElements = queryAllVisible(selectors.timeSlotSelectors);
  const matched: Array<{ el: HTMLElement; time: string; text: string }> = [];

  for (const el of rawElements) {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 36) continue;

    const allTimeMatches = text.match(/\b\d{1,2}:\d{2}\b/g);
    if (!allTimeMatches || allTimeMatches.length !== 1) continue;

    const normalizedTime = normalizeTimeStr(allTimeMatches[0]);
    if (!normalizedTime) continue;

    matched.push({ el, time: normalizedTime, text });
  }

  const deduped = matched.filter((item) => {
    const hasInteractiveAncestor = matched.some(
      (other) =>
        other.el !== item.el &&
        other.el.contains(item.el) &&
        /^(BUTTON|A|LABEL)$/.test(other.el.tagName)
    );
    if (hasInteractiveAncestor) return false;

    const hasInteractiveDescendant = matched.some(
      (other) =>
        other.el !== item.el &&
        item.el.contains(other.el) &&
        !/^(BUTTON|A|LABEL)$/.test(item.el.tagName)
    );
    return !hasInteractiveDescendant;
  });

  return deduped.map(({ el, time, text }) => {
    const status = inspectTimeSlotAvailability(el, text, selectors);
    return {
      time,
      text,
      available: status.available,
      reason: status.reason,
      element: el,
    };
  });
}

function matchTimePreference(candidate: TimeSlotCandidate, pref: string): boolean {
  const normPrefTime = normalizeTimeStr(pref);
  if (normPrefTime) {
    return candidate.time === normPrefTime;
  }

  const lowerPref = pref.trim().toLowerCase();
  const mealRange = MEAL_PERIOD_RANGES.find((r) =>
    r.keywords.some((kw) => lowerPref.includes(kw))
  );
  if (mealRange) {
    const mins = timeToMinutes(candidate.time);
    return mins >= mealRange.startMin && mins <= mealRange.endMin;
  }

  return normalizeMatchText(candidate.text).includes(normalizeMatchText(pref));
}

async function selectPreferredTimeSlot(
  settings: EztableQuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<StepResult> {
  const prefs = settings.preferredTimes.filter(Boolean);
  const allowAutoFirst = settings.autoSelectFirstAvailableTime;

  if (prefs.length === 0 && !allowAutoFirst) {
    return {
      step: 'time',
      status: 'skipped',
      detail: '未指定時段偏好且已關閉自動選時段，交由手動挑選',
    };
  }

  let candidates = collectTimeSlotCandidates(selectors);
  if (candidates.length === 0) {
    callbacks.onStatus?.('⏳ 等待 EZTABLE 用餐時段載入...');
    await waitForVisibleElement(
      () => collectTimeSlotCandidates(selectors)[0]?.element ?? null,
      settings.humanPace ? 1800 : 120
    );
    candidates = collectTimeSlotCandidates(selectors);
  }

  if (candidates.length === 0) {
    return {
      step: 'time',
      status: prefs.length > 0 ? 'not_found' : 'skipped',
      detail:
        prefs.length > 0
          ? `找不到指定時段（${prefs.join(' / ')}）`
          : '頁面目前未出現用餐時段選項，已略過',
    };
  }

  const availableSlots = candidates.filter((c) => c.available);
  if (availableSlots.length === 0) {
    return {
      step: 'time',
      status: 'not_found',
      detail: `已找到 ${candidates.length} 個時段，但皆已額滿或不可選（${candidates.map((c) => c.time).join('、')}）`,
    };
  }

  for (let i = 0; i < prefs.length; i += 1) {
    const pref = prefs[i];
    const hit = availableSlots.find((c) => matchTimePreference(c, pref));
    if (hit) {
      callbacks.onStatus?.(`⏳ 選取用餐時段 ${hit.time}...`);
      await humanClick(hit.element, actionOpts);
      await waitForDomSettled(220, 1000);
      return {
        step: 'time',
        status: i === 0 ? 'success' : 'fallback',
        detail:
          i === 0
            ? `已選取優先時段：${hit.time}`
            : `前序偏好時段不可選 → 已備援選取：${hit.time}`,
        matchedText: hit.time,
      };
    }
  }

  if (allowAutoFirst) {
    const firstAvailable = availableSlots[0];
    callbacks.onStatus?.(`⏳ 自動選取可訂時段 ${firstAvailable.time}...`);
    await humanClick(firstAvailable.element, actionOpts);
    await waitForDomSettled(220, 1000);
    return {
      step: 'time',
      status: prefs.length === 0 ? 'success' : 'fallback',
      detail:
        prefs.length === 0
          ? `已自動選取第一個可訂時段：${firstAvailable.time}`
          : `指定時段（${prefs.join(' / ')}）皆不可選 → 已自動選取可訂時段：${firstAvailable.time}`,
      matchedText: firstAvailable.time,
    };
  }

  return {
    step: 'time',
    status: 'not_found',
    detail: `找不到指定時段（${prefs.join(' / ')}）`,
  };
}

interface DateEvaluationOutcome {
  blocked: boolean;
  blockerReason?: string;
  planRes: StepResult;
  timeRes: StepResult | null;
  hasAvailableSlot: boolean;
}

async function evaluateSelectedDate(
  settings: EztableQuickSelectSettings,
  actionOpts: HumanActionOptions,
  callbacks: RunProgressCallbacks,
  selectors: EztableSelectorConfig
): Promise<DateEvaluationOutcome> {
  await waitNaturalPause(240, 420, settings.humanPace);

  const postDateBlocker = detectSafetyBlocker();
  if (postDateBlocker.blocked) {
    const reason = postDateBlocker.reason || '偵測到驗證或付款步驟，已交由手動處理';
    return {
      blocked: true,
      blockerReason: reason,
      planRes: { step: 'plan', status: 'blocked', detail: reason },
      timeRes: null,
      hasAvailableSlot: false,
    };
  }

  let planRes = await selectPreferredPlan(settings, actionOpts, callbacks, selectors);
  let timeRes: StepResult | null = null;

  if (settings.preferredTimes.length > 0 || settings.autoSelectFirstAvailableTime) {
    await waitNaturalPause(220, 380, settings.humanPace);
    timeRes = await selectPreferredTimeSlot(settings, actionOpts, callbacks, selectors);

    // 若該餐廳先選時段才展開預訂方案／座位，補選一次方案
    if (
      planRes.status === 'not_found' &&
      (timeRes.status === 'success' || timeRes.status === 'fallback')
    ) {
      await waitNaturalPause(220, 360, settings.humanPace);
      const retryPlan = await selectPreferredPlan(settings, actionOpts, callbacks, selectors);
      if (retryPlan.status === 'success' || retryPlan.status === 'fallback') {
        planRes = retryPlan;
      }
    }
  }

  const timeMissing = timeRes !== null && timeRes.status === 'not_found';
  return {
    blocked: false,
    planRes,
    timeRes,
    hasAvailableSlot: !timeMissing,
  };
}

function formatShortDateLabel(raw: string | undefined): string {
  if (!raw) return '';
  const parsed = parseTargetDate(raw);
  if (parsed) return `${parsed.month}/${parsed.day}`;
  return raw;
}

/**
 * EZTABLE 單次手動觸發主流程：
 * 0. 合規安全檢查（CAPTCHA / 限流 / OTP / 信用卡表單即停）
 * 1. 若在 /channel/* 品牌頁，協助點擊設定的偏好分店進入訂位頁
 * 2. 選取用餐人數（與可選小孩數）
 * 3. 依模式選取日期（複選優先日期，或「只要有位置都可以」跨月掃描）
 * 4. 針對選中日期選取 EZTABLE 方案／座位（有設定時）與用餐時段（偏好或第一個可訂時段）
 * 5. 若某日期點了之後當日所有時段皆滿，自動試探下一個候選日期
 */
export async function executeEztableQuickSelectOnce(
  settings: EztableQuickSelectSettings,
  callbacks: RunProgressCallbacks = {},
  selectors: EztableSelectorConfig = EZTABLE_SELECTORS
): Promise<QuickSelectRunSummary> {
  const steps: StepResult[] = [];
  const actionOpts: HumanActionOptions = {
    humanPace: settings.humanPace,
    highlightTarget: settings.highlightTarget,
  };

  const initialBlocker = detectSafetyBlocker();
  if (initialBlocker.blocked) {
    const reason = initialBlocker.reason || '偵測到驗證或付款步驟，已交由手動處理';
    steps.push({ step: 'safety', status: 'blocked', detail: reason });
    return {
      ok: false,
      blocked: true,
      blockerReason: reason,
      steps,
      headline: '🛑 偵測到驗證／付款，已交由手動',
    };
  }

  // 若在 EZTABLE 品牌頻道頁（/channel/*），協助進入偏好分店
  if (isEztableChannelPage()) {
    if (settings.preferredBranch) {
      const branchLink = findMatchingBranchLink(settings.preferredBranch, selectors);
      if (branchLink) {
        const branchName = (branchLink.textContent || settings.preferredBranch).trim();
        callbacks.onStatus?.(`⏳ 前往分店：${branchName}...`);
        await humanClick(branchLink, actionOpts);
        steps.push({
          step: 'branch',
          status: 'success',
          detail: `已點擊進入分店：${branchName}`,
          matchedText: branchName,
        });
        return {
          ok: true,
          blocked: false,
          steps,
          headline: `✓ 已前往分店：${branchName}`,
        };
      }
      steps.push({
        step: 'branch',
        status: 'not_found',
        detail: `頻道頁找不到分店「${settings.preferredBranch}」，請手動點選分店`,
      });
      return {
        ok: false,
        blocked: false,
        steps,
        headline: '⚠️ 找不到指定分店',
      };
    }

    steps.push({
      step: 'branch',
      status: 'not_found',
      detail: '目前位於 EZTABLE 品牌頻道頁，請先點選分店（或於設定中填寫偏好分店名稱）',
    });
    return {
      ok: false,
      blocked: false,
      steps,
      headline: '⚠️ 請先進入分店訂位頁',
    };
  }

  // Step 1: 選取用餐人數
  callbacks.onStatus?.(`⏳ 選取人數 ${settings.people} 位...`);
  const peopleRes = await selectCountControl('people', settings.people, actionOpts, selectors);
  steps.push(peopleRes);
  await waitNaturalPause(220, 380, settings.humanPace);

  // Step 2: 若頁面有小孩人數欄位則選取
  const kidRes = await selectCountControl('kid', settings.kids, actionOpts, selectors);
  steps.push(kidRes);
  if (kidRes.status !== 'skipped') {
    await waitNaturalPause(220, 360, settings.humanPace);
  }

  // Step 3 + 4 + 5: 日期（複選優先 / 只要有位置都可以）＋ 方案 ＋ 時段
  const triedDateKeys = new Set<string>();
  const skippedDateReasons: string[] = [];
  const maxDateProbes = Math.max(1, settings.maxDateProbes || 6);
  let probesUsed = 0;

  let finalDateRes: StepResult | null = null;
  let finalPlanRes: StepResult | null = null;
  let finalTimeRes: StepResult | null = null;
  let lockedAvailableDate = false;

  const candidateDateStrings =
    settings.dateMode === 'specific'
      ? settings.targetDates.length > 0
        ? settings.targetDates
        : settings.targetDate
          ? [settings.targetDate]
          : []
      : [];

  for (let i = 0; i < candidateDateStrings.length; i += 1) {
    const rawDate = candidateDateStrings[i];
    const parsed = parseTargetDate(rawDate);
    if (!parsed) {
      skippedDateReasons.push(`${rawDate}（格式錯誤）`);
      continue;
    }

    const attempt = await trySelectSpecificDateOnCalendar(
      parsed,
      settings.maxMonthSteps,
      actionOpts,
      callbacks,
      selectors
    );

    if (attempt.status === 'blocked') {
      const reason = attempt.reason || '偵測到驗證或付款步驟';
      steps.push({ step: 'date', status: 'blocked', detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: '🛑 偵測到驗證／付款，已交由手動',
      };
    }

    if (attempt.key) triedDateKeys.add(attempt.key);
    if (attempt.status !== 'selected') {
      skippedDateReasons.push(attempt.reason || `${rawDate}（不可選）`);
      continue;
    }

    probesUsed += 1;
    const chosenLabel = attempt.label || rawDate;
    const evalOutcome = await evaluateSelectedDate(settings, actionOpts, callbacks, selectors);

    if (evalOutcome.blocked) {
      const reason = evalOutcome.blockerReason || '偵測到驗證或付款步驟';
      steps.push({ step: 'safety', status: 'blocked', detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: '🛑 偵測到驗證／付款，已交由手動',
      };
    }

    const isPrimaryDate = i === 0 && skippedDateReasons.length === 0;
    finalDateRes = {
      step: 'date',
      status: isPrimaryDate ? 'success' : 'fallback',
      detail: isPrimaryDate
        ? `已選取用餐日期：${chosenLabel}`
        : `${skippedDateReasons.join('、')} → 已改選優先日期：${chosenLabel}`,
      matchedText: chosenLabel,
    };
    finalPlanRes = evalOutcome.planRes;
    finalTimeRes = evalOutcome.timeRes;

    const hasMoreSpecificDates = i < candidateDateStrings.length - 1;
    const canProbeMore =
      probesUsed < maxDateProbes && (hasMoreSpecificDates || settings.fallbackToAnyAvailableDate);

    if (evalOutcome.hasAvailableSlot || !canProbeMore) {
      lockedAvailableDate = evalOutcome.hasAvailableSlot;
      break;
    }

    skippedDateReasons.push(`${chosenLabel}（當日無可訂時段）`);
  }

  const shouldScanAnyAvailable =
    !lockedAvailableDate &&
    (settings.dateMode === 'any_available' || settings.fallbackToAnyAvailableDate);

  if (shouldScanAnyAvailable) {
    while (probesUsed < maxDateProbes) {
      const attempt = await trySelectNextAnyAvailableDateOnCalendar(
        triedDateKeys,
        settings.maxMonthSteps,
        actionOpts,
        callbacks,
        selectors
      );

      if (attempt.status === 'blocked') {
        const reason = attempt.reason || '偵測到驗證或付款步驟';
        steps.push({ step: 'date', status: 'blocked', detail: reason });
        return {
          ok: false,
          blocked: true,
          blockerReason: reason,
          steps,
          headline: '🛑 偵測到驗證／付款，已交由手動',
        };
      }

      if (attempt.status !== 'selected') break;

      if (attempt.key) triedDateKeys.add(attempt.key);
      probesUsed += 1;

      const chosenLabel = attempt.label || '可訂日期';
      const evalOutcome = await evaluateSelectedDate(settings, actionOpts, callbacks, selectors);

      if (evalOutcome.blocked) {
        const reason = evalOutcome.blockerReason || '偵測到驗證或付款步驟';
        steps.push({ step: 'safety', status: 'blocked', detail: reason });
        return {
          ok: false,
          blocked: true,
          blockerReason: reason,
          steps,
          headline: '🛑 偵測到驗證／付款，已交由手動',
        };
      }

      const isAnyMode = settings.dateMode === 'any_available';
      finalDateRes = {
        step: 'date',
        status: isAnyMode ? 'success' : 'fallback',
        detail: isAnyMode
          ? skippedDateReasons.length > 0
            ? `${skippedDateReasons.join('、')} → 已自動選取有位日期：${chosenLabel}`
            : `已自動選取有位日期：${chosenLabel}`
          : skippedDateReasons.length > 0
            ? `${skippedDateReasons.join('、')} → 已自動備援有位日期：${chosenLabel}`
            : `已自動備援有位日期：${chosenLabel}`,
        matchedText: chosenLabel,
      };
      finalPlanRes = evalOutcome.planRes;
      finalTimeRes = evalOutcome.timeRes;

      if (evalOutcome.hasAvailableSlot) {
        lockedAvailableDate = true;
        break;
      }

      skippedDateReasons.push(`${chosenLabel}（當日無可訂時段）`);
    }
  }

  if (!finalDateRes) {
    finalDateRes = {
      step: 'date',
      status: 'not_found',
      detail:
        skippedDateReasons.length > 0
          ? `找不到可預訂日期（${skippedDateReasons.join('、')}）`
          : '在日曆範圍內找不到任何可預訂日期',
    };
    const fallbackEval = await evaluateSelectedDate(settings, actionOpts, callbacks, selectors);
    if (fallbackEval.blocked) {
      const reason = fallbackEval.blockerReason || '偵測到驗證或付款步驟';
      steps.push({ step: 'safety', status: 'blocked', detail: reason });
      return {
        ok: false,
        blocked: true,
        blockerReason: reason,
        steps,
        headline: '🛑 偵測到驗證／付款，已交由手動',
      };
    }
    finalPlanRes = fallbackEval.planRes;
    finalTimeRes = fallbackEval.timeRes;
  }

  steps.push(finalDateRes);
  if (finalPlanRes) steps.push(finalPlanRes);
  if (finalTimeRes) steps.push(finalTimeRes);

  const succeededCount = steps.filter(
    (s) => s.status === 'success' || s.status === 'fallback'
  ).length;
  const missingSteps = steps.filter((s) => s.status === 'not_found');
  const usedFallback = steps.some((s) => s.status === 'fallback');

  let headline = '✓ 快速選位完成';
  if (succeededCount === 0) {
    headline = '⚠️ 未找到可選目標';
  } else if (missingSteps.length > 0) {
    const labels: Record<StepResult['step'], string> = {
      safety: '驗證',
      branch: '分店',
      people: '人數',
      kids: '小孩',
      date: '日期',
      plan: '方案',
      time: '時段',
    };
    headline = `⚠️ 部分完成（未找到：${missingSteps.map((s) => labels[s.step]).join('、')}）`;
  } else if (usedFallback && finalDateRes.status === 'fallback' && finalDateRes.matchedText) {
    const dateShort = formatShortDateLabel(finalDateRes.matchedText);
    const timeSuffix = finalTimeRes?.matchedText ? `・${finalTimeRes.matchedText}` : '';
    const planSuffix = finalPlanRes?.matchedText ? `・${finalPlanRes.matchedText}` : '';
    headline = `✓ 已改選有位日期：${dateShort}${timeSuffix}${planSuffix}`;
  } else if (usedFallback && finalPlanRes?.matchedText && finalPlanRes.status === 'fallback') {
    const timeSuffix = finalTimeRes?.matchedText ? `・${finalTimeRes.matchedText}` : '';
    headline = `✓ 已改選備援：${finalPlanRes.matchedText}${timeSuffix}`;
  } else {
    const dateShort = formatShortDateLabel(finalDateRes.matchedText || settings.targetDate);
    const timeLabel = finalTimeRes?.matchedText ? `・${finalTimeRes.matchedText}` : '';
    const planLabel = finalPlanRes?.matchedText ? `・${finalPlanRes.matchedText}` : '';
    headline = `✓ ${settings.people}位・${dateShort}${timeLabel}${planLabel}`;
  }

  return {
    ok: succeededCount > 0 && missingSteps.length === 0,
    blocked: false,
    steps,
    headline,
  };
}
