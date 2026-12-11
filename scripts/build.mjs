import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8'));

const USERSCRIPT_BANNER = `// ==UserScript==
// @name         OrderTable EZTABLE 快速選位與長間隔提醒助手 (QuickSelect)
// @namespace    https://github.com/En5ui/OrderTable-EZTABLE-QuickSelect
// @version      ${pkg.version}
// @description  在 EZTABLE 訂位頁面的「一鍵填表 (Alt+Q)」正上方新增「⚡ 快速選位」與溫和長間隔空位提醒按鈕，以貼近人類操作節奏依序選取人數、複選／不限日期、預訂方案或座位備援與用餐時段，找到空位立即播放提醒音效與桌面通知。絕不繞過驗證或高頻刷單。
// @author       En5ui
// @match        https://*.eztable.com/restaurant/*
// @match        https://*.eztable.com/channel/*
// @match        https://eztable.com/restaurant/*
// @match        https://eztable.com/channel/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_notification
// @updateURL    https://raw.githubusercontent.com/En5ui/OrderTable-EZTABLE-QuickSelect/main/src/userscript.user.js
// @downloadURL  https://raw.githubusercontent.com/En5ui/OrderTable-EZTABLE-QuickSelect/main/src/userscript.user.js
// @run-at       document-idle
// ==/UserScript==
`;

const watchMode = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const buildOptions = {
  entryPoints: [resolve(rootDir, 'src/index.ts')],
  outfile: resolve(rootDir, 'src/userscript.user.js'),
  bundle: true,
  format: 'iife',
  target: ['chrome110', 'firefox115', 'safari16'],
  charset: 'utf8',
  minify: false,
  legalComments: 'inline',
  banner: {
    js: USERSCRIPT_BANNER,
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
};

if (watchMode) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log('[OrderTable-EZTABLE-QuickSelect] Watching src/**/*.ts -> src/userscript.user.js ...');
} else {
  await esbuild.build(buildOptions);
  console.log('[OrderTable-EZTABLE-QuickSelect] Built src/userscript.user.js successfully.');
}
