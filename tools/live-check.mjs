#!/usr/bin/env node
/**
 * X 真实页面自检 —— 在你自己的 Chrome 里跑一遍抓取逻辑
 *
 * 用法：
 *   node live-check.mjs                        # 打开 x.com/home
 *   node live-check.mjs "https://x.com/xx/status/123"
 *
 * 原理：
 *   1. 启动你本机 Chrome（复用登录态，不改动任何数据）
 *   2. 注入扩展的 extractor.js
 *   3. 调用 grab / diagnose，把真实 DOM 情况打印出来
 *
 * 前提：先关掉正在运行的 Chrome（用户数据目录被锁会启动失败）
 * 只读操作，不会点赞/转发/发帖。
 */

import { chromium } from 'playwright';
import fs from 'fs';
import os from 'os';
import path from 'path';

const url = process.argv[2] || 'https://x.com/home';
const EXT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// Chrome 用户数据目录
const candidates = [
  path.join(os.homedir(), 'Library/Application Support/Google/Chrome'),
  path.join(os.homedir(), '.config/google-chrome'),
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application'),
];
const chromeDir = candidates.find((d) => fs.existsSync(d));
if (!chromeDir) {
  console.error('❌ 找不到 Chrome 用户数据目录，候选：\n' + candidates.join('\n'));
  process.exit(1);
}

const extractorSrc = fs.readFileSync(path.join(EXT, 'extractor.js'), 'utf8');

console.log('Chrome 目录:', chromeDir);
console.log('目标页面:', url);
console.log('提示：脚本会启动一个独立 Chrome 窗口，请保持窗口打开直到输出完成。\n');

let browser;
try {
  browser = await chromium.launchPersistentContext(chromeDir, {
    headless: false,
    channel: 'chrome',
    args: ['--no-sandbox', '--no-first-run', '--disable-features=DialMediaRouteProvider'],
  });
} catch (e) {
  console.error('❌ 启动失败：' + e.message);
  console.error('   多半是 Chrome 正在运行。请完全退出 Chrome 后重试。');
  process.exit(1);
}

const page = await browser.newPage();
try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  // 等推文渲染出来（新版是流式 SSR，可能要几秒）
  await page.waitForTimeout(8000);

  await page.evaluate((src) => {
    const el = document.createElement('script');
    el.textContent = src;
    document.head.appendChild(el);
  }, extractorSrc);
  await page.waitForTimeout(500);

  const out = await page.evaluate(() => {
    const api = window.__XRC_EXTRACT__;
    if (!api) return { error: 'extractor 未注入成功' };
    return { grab: api.grab(), diag: api.diagnose() };
  });

  console.log('════════ 抓取结果 ════════');
  if (out.error) {
    console.log('❌', out.error);
  } else if (out.grab?.success) {
    console.log('✅ 抓取成功');
    console.log('   来源:', out.grab.source);
    console.log('   作者:', out.grab.mainTweet?.author, '| id:', out.grab.mainTweet?.id);
    console.log('   正文选择器:', out.grab.mainTweet?.textStrategy);
    console.log('   回复框已打开:', out.grab.composerOpen);
    console.log('   正文:', JSON.stringify(out.grab.text));
  } else {
    console.log('❌ 抓取失败:', out.grab?.error);
  }

  const d = out.diag || {};
  console.log('\n════════ 诊断报告 ════════');
  console.log('页面:', d.url);
  console.log('详情页:', d.isDetailPage ? `是 (id=${d.detailId})` : '否');
  console.log('页面文本长度:', d.bodyTextLen, d.bodyTextLen < 50 ? '  ← 可能是登录墙/空白页' : '');
  console.log('\n【选择器命中】');
  for (const [group, sels] of Object.entries(d.strategyCounts || {})) {
    const hits = Object.entries(sels).filter(([, n]) => n > 0);
    if (!hits.length) { console.log(`${group}: 全部未命中`); continue; }
    console.log(`${group}:`);
    for (const [sel, n] of hits) console.log(`    ${n}x  ${sel}`);
  }
  console.log('\n【前 3 条推文】');
  (d.samples || []).forEach((s, i) => {
    console.log(`[${i + 1}] id=${s.statusId} @${s.handle} via=${s.textStrategy}`);
    console.log('    ' + (s.textPreview || '(空)'));
  });
  if ((d.langNodes || []).length) {
    console.log('\n【lang 节点（新布局正文线索）】');
    d.langNodes.forEach((n) => {
      console.log(`<${n.tag} lang=${n.lang} testid=${n.testid} class="${(n.className || '').slice(0, 70)}">`);
      console.log('    ' + (n.text || ''));
    });
  }
  console.log('\n把这段输出发给我，我直接改选择器。');
} catch (e) {
  console.error('运行失败:', e.message);
} finally {
  await browser.close();
}
