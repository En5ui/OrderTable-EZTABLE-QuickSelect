import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseTargetDate } from '../src/config';
import {
  executeEztableQuickSelectOnce,
  parseCalendarMonthHeader,
} from '../src/eztableSelectors';
import {
  detectSafetyBlocker,
  humanClick,
  humanSelect,
  humanType,
} from '../src/humanActions';
import { bootstrapEztableQuickSelect, type BootstrapHandle } from '../src/index';
import {
  MIN_MONITOR_INTERVAL_MS,
  computeNextGentleDelayMs,
  createGentleMonitor,
} from '../src/monitor';
import { BAR_ID, findQuickFillAnchor } from '../src/ui';

describe('Date and month parsers', () => {
  it('parses ISO and Chinese dates', () => {
    expect(parseTargetDate('2027-02-06')).toMatchObject({
      year: 2027,
      month: 2,
      day: 6,
      isoDate: '2027-02-06',
    });
    expect(parseTargetDate('2月6日')).toMatchObject({
      year: null,
      month: 2,
      day: 6,
      isoDate: null,
    });
  });

  it('parses Chinese and English calendar month headers', () => {
    expect(parseCalendarMonthHeader('2027年2月')).toEqual({ year: 2027, month: 2 });
    expect(parseCalendarMonthHeader('February 2027')).toEqual({ year: 2027, month: 2 });
  });
});

describe('humanActions & EZTABLE safety guard', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('dispatches complete pointer/mouse/focus/click event chain in humanClick', async () => {
    const btn = document.createElement('button');
    btn.textContent = '11:30';
    const scrollSpy = vi.fn();
    btn.scrollIntoView = scrollSpy;
    document.body.appendChild(btn);

    const events: string[] = [];
    for (const ev of [
      'pointerover',
      'mouseover',
      'pointerdown',
      'mousedown',
      'focus',
      'pointerup',
      'mouseup',
      'click',
    ]) {
      btn.addEventListener(ev, () => events.push(ev));
    }

    await humanClick(btn, { humanPace: false, highlightTarget: true, highlightMs: 10 });

    expect(scrollSpy).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
      inline: 'nearest',
    });
    expect(events).toEqual([
      'pointerover',
      'mouseover',
      'pointerdown',
      'mousedown',
      'focus',
      'pointerup',
      'mouseup',
      'click',
    ]);
  });

  it('types naturally with keydown/input/keyup/change/blur in humanType', async () => {
    const input = document.createElement('input');
    input.scrollIntoView = vi.fn();
    document.body.appendChild(input);

    const log: string[] = [];
    input.addEventListener('keydown', (e) => log.push(`kd:${e.key}`));
    input.addEventListener('input', () => log.push(`in:${input.value}`));
    input.addEventListener('keyup', (e) => log.push(`ku:${e.key}`));
    input.addEventListener('change', () => log.push('change'));
    input.addEventListener('blur', () => log.push('blur'));

    await humanType(input, '09', { humanPace: false, highlightTarget: false });

    expect(input.value).toBe('09');
    expect(log).toEqual(['kd:0', 'in:0', 'ku:0', 'kd:9', 'in:09', 'ku:9', 'change', 'blur']);
  });

  it('syncs native <select> with input/change/blur in humanSelect', async () => {
    const sel = document.createElement('select');
    sel.scrollIntoView = vi.fn();
    sel.innerHTML = `<option value="1">1人</option><option value="4">4人</option>`;
    document.body.appendChild(sel);

    const fired: string[] = [];
    sel.addEventListener('input', () => fired.push('input'));
    sel.addEventListener('change', () => fired.push('change'));
    sel.addEventListener('blur', () => fired.push('blur'));

    const res = await humanSelect(sel, (o) => o.value === '4', {
      humanPace: false,
      highlightTarget: false,
    });

    expect(res).toEqual({ selected: true, label: '4人', value: '4' });
    expect(sel.value).toBe('4');
    expect(fired).toEqual(['input', 'change', 'blur']);
  });

  it('does NOT falsely block on EZTABLE deposit description text, but DOES block on credit card input or rate-limit/CAPTCHA', () => {
    document.body.innerHTML = `<p>本方案需預付訂金 NT$500/人，訂位完成後折抵餐費。</p>`;
    expect(detectSafetyBlocker().blocked).toBe(false);

    document.body.innerHTML = `<input type="text" placeholder="請輸入信用卡卡號" />`;
    expect(detectSafetyBlocker().category).toBe('payment');

    document.body.innerHTML = `<div class="cf-turnstile">verify</div>`;
    expect(detectSafetyBlocker().category).toBe('captcha');

    document.body.innerHTML = `<div>Error 1015 - Too Many Requests</div>`;
    expect(detectSafetyBlocker().category).toBe('rate_limit');
  });
});

describe('UI mounting above OrderTable-QuickFill (Alt+Q)', () => {
  let handle: BootstrapHandle | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    handle?.dispose();
    handle = null;
  });

  it('inserts EZTABLE QuickSelect bar directly above QuickFill bar inside #ordertable-tm-root', () => {
    document.body.innerHTML = `
      <div id="ordertable-tm-root">
        <div id="qf-panel" style="display:none;"></div>
        <div id="qf-bar">
          <button type="button">⚡ 一鍵填表 (Alt+Q)</button>
          <button type="button">⚙️</button>
        </div>
      </div>
    `;

    handle = bootstrapEztableQuickSelect();

    const tmRoot = document.getElementById('ordertable-tm-root')!;
    const qsBar = document.getElementById(BAR_ID)!;
    const qfBar = document.getElementById('qf-bar')!;

    expect(qsBar.parentElement).toBe(tmRoot);
    expect(qsBar.nextElementSibling).toBe(qfBar);
    expect(document.querySelectorAll(`#${BAR_ID}`).length).toBe(1);
  });

  it('relocates cleanly without duplicates when #ordertable-tm-root renders late', () => {
    handle = bootstrapEztableQuickSelect();
    expect(findQuickFillAnchor().mode).toBe('standalone');

    const tmRoot = document.createElement('div');
    tmRoot.id = 'ordertable-tm-root';
    tmRoot.innerHTML = `<div id="qf-bar"><button type="button">⚡ 一鍵填表 (Alt+Q)</button></div>`;
    document.body.appendChild(tmRoot);

    expect(handle.ui.mountOrRelocate().mode).toBe('tm_root');
    expect(document.querySelectorAll(`#${BAR_ID}`).length).toBe(1);
  });
});

describe('executeEztableQuickSelectOnce on simulated EZTABLE booking pages', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  function mountSimulatedEztableRestaurant(options: { firstPlanFull?: boolean } = {}) {
    document.body.innerHTML = `
      <main>
        <h1>旭集 和食集錦 - 信義店</h1>
        <select name="people">
          <option value="1">1人</option>
          <option value="2">2人</option>
          <option value="4">4人</option>
        </select>
        <button data-testid="date-picker" type="button">選擇日期</button>
        <div class="DayPicker" style="display:none;">
          <div class="DayPicker-Caption">2027年1月</div>
          <button class="DayPicker-NavButton--next" type="button">下一月</button>
          <div id="days-grid">
            <button class="DayPicker-Day" data-date="2027-01-20" type="button" disabled>20</button>
          </div>
        </div>
        <div data-testid="quota-list">
          <button type="button" id="plan-lunch" ${options.firstPlanFull ? 'disabled' : ''}>
            ${options.firstPlanFull ? '平日午餐 (已售完)' : '平日午餐'}
          </button>
          <button type="button" id="plan-afternoon">平日下午餐</button>
        </div>
        <div id="slots-box"></div>
      </main>
    `;

    const cal = document.querySelector<HTMLElement>('.DayPicker')!;
    const caption = document.querySelector<HTMLElement>('.DayPicker-Caption')!;
    const daysGrid = document.getElementById('days-grid')!;
    const slotsBox = document.getElementById('slots-box')!;

    document.querySelector('[data-testid="date-picker"]')!.addEventListener('click', () => {
      cal.style.display = 'block';
    });

    document.querySelector('.DayPicker-NavButton--next')!.addEventListener('click', () => {
      caption.textContent = '2027年2月';
      daysGrid.innerHTML = `
        <button class="DayPicker-Day" data-date="2027-02-05" type="button">5</button>
        <button class="DayPicker-Day" data-date="2027-02-06" type="button">6</button>
      `;
    });

    document.body.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const d = el.getAttribute('data-date');
      if (d === '2027-02-05') {
        slotsBox.innerHTML = `
          <button type="button" id="slot-full" class="time-slot" disabled>11:30</button>
        `;
      } else if (d === '2027-02-06') {
        slotsBox.innerHTML = `
          <button type="button" id="slot-1130" class="time-slot">
            <span style="color: rgb(176, 176, 176); text-decoration: underline;">11:30</span>
          </button>
          <button type="button" id="slot-1430" class="time-slot">14:30</button>
        `;
      }
    });
  }

  it('selects people, navigates cross-month, skips date with full slots (2/5), falls back to 2/6, falls back plan, and auto-picks 14:30 skipping gray-underlined 11:30', async () => {
    mountSimulatedEztableRestaurant({ firstPlanFull: true });

    let clickedPlan = '';
    let clickedSlot = '';
    document.body.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('button');
      if (!el) return;
      if (el.id.startsWith('plan-')) clickedPlan = el.id;
      if (el.id.startsWith('slot-')) clickedSlot = el.id;
    });

    const summary = await executeEztableQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      people: 4,
      dateMode: 'specific',
      targetDates: ['2027-02-05', '2027-02-06'],
      targetDate: '2027-02-05',
      planPreferences: ['平日午餐', '平日下午餐'],
      preferredTimes: [],
      autoSelectFirstAvailableTime: true,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect((document.querySelector('select[name="people"]') as HTMLSelectElement).value).toBe('4');
    expect(clickedPlan).toBe('plan-afternoon');
    expect(clickedSlot).toBe('slot-1430');
    expect(summary.steps.find((s) => s.step === 'date')?.matchedText).toBe('2027-02-06');
    expect(summary.steps.find((s) => s.step === 'time')?.matchedText).toBe('14:30');
  });

  it('scans across months in any_available mode and picks the first date with open slots', async () => {
    mountSimulatedEztableRestaurant({ firstPlanFull: false });

    let clickedSlot = '';
    document.body.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('button');
      if (el && el.id.startsWith('slot-')) clickedSlot = el.id;
    });

    const summary = await executeEztableQuickSelectOnce({
      ...DEFAULT_SETTINGS,
      people: 2,
      dateMode: 'any_available',
      targetDates: [],
      targetDate: '',
      planPreferences: [],
      preferredTimes: ['下午餐'],
      autoSelectFirstAvailableTime: true,
      humanPace: false,
      highlightTarget: false,
    });

    expect(summary.ok).toBe(true);
    expect(clickedSlot).toBe('slot-1430');
    expect(summary.steps.find((s) => s.step === 'date')?.matchedText).toBe('2027-02-06');
  });
});

describe('Gentle long-interval monitor guardrails', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.sessionStorage.clear();
  });

  it('strictly enforces >= 2 minutes interval and adds 0-35% jitter', () => {
    expect(computeNextGentleDelayMs(0, () => 0)).toBeGreaterThanOrEqual(MIN_MONITOR_INTERVAL_MS);
    expect(computeNextGentleDelayMs(1, () => 0)).toBe(120_000);
    expect(computeNextGentleDelayMs(3, () => 0)).toBe(180_000);
    expect(computeNextGentleDelayMs(3, () => 1)).toBe(Math.round(180_000 * 1.35));
  });

  it('stops and alerts immediately once an EZTABLE open slot is found', async () => {
    const onAlertFound = vi.fn();
    const reloadSpy = vi.fn();

    const monitor = createGentleMonitor({
      runCheck: async () => ({
        ok: true,
        blocked: false,
        headline: '✓ 2位・2/6・14:30',
        steps: [
          { step: 'people', status: 'success', detail: '2人' },
          { step: 'date', status: 'success', detail: '2027-02-06', matchedText: '2027-02-06' },
          { step: 'time', status: 'success', detail: '14:30', matchedText: '14:30' },
        ],
      }),
      onStateChange: () => {},
      onAlertFound,
      onStoppedWithReason: () => {},
      reloadPage: reloadSpy,
    });

    await monitor.start();

    expect(onAlertFound).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(monitor.getSnapshot().active).toBe(false);
    expect(monitor.getSnapshot().phase).toBe('found');
    monitor.dispose();
  });
});
