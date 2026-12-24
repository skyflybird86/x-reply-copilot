#!/usr/bin/env node
/**
 * 部署隐私政策到 GitHub Pages
 *
 * 做法：把 store/privacy-policy.html 复制成 docs/index.html，
 *      再把仓库的 Pages source 设为 docs/ 分支根目录。
 *      这样公开地址是：
 *        https://skyflybird86.github.io/x-reply-copilot/
 *      （同时保留 /privacy-policy.html 这个路径，两个都能用）
 *
 * 用法：node tools/deploy-pages.mjs
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');

const REPO = 'skyflybird86/x-reply-copilot';
const PAGES_URL = `https://skyflybird86.github.io/x-reply-copilot/`;

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
}

// 1. 生成 docs/
fs.mkdirSync(DOCS, { recursive: true });

// 隐私政策（从 store/ 同步，源头唯一）
const privacy = fs.readFileSync(path.join(ROOT, 'store', 'privacy-policy.html'), 'utf8');
fs.writeFileSync(path.join(DOCS, 'privacy-policy.html'), privacy);

// 项目主页 + 支持页（手写，docs/ 是它们的源头）
for (const f of ['home.html', 'support.html']) {
  const src = path.join(DOCS, f);
  if (!fs.existsSync(src)) continue;
}

// 首页 = 项目主页（商店后台的「首页网址」指向这里）
if (fs.existsSync(path.join(DOCS, 'home.html'))) {
  fs.copyFileSync(path.join(DOCS, 'home.html'), path.join(DOCS, 'index.html'));
}

// 图标（主页引用）
const iconsOut = path.join(DOCS, 'icons');
if (!fs.existsSync(iconsOut)) fs.mkdirSync(iconsOut, { recursive: true });
for (const f of ['icon128.png', 'icon48.png', 'icon16.png']) {
  const src = path.join(ROOT, 'icons', f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(iconsOut, f));
}

// 2. 目录说明
fs.writeFileSync(
  path.join(DOCS, 'README.md'),
  `# X Reply Copilot 官网（GitHub Pages）\n\n` +
    `- [项目主页](./index.html) —— 商店后台的「首页网址」填 https://skyflybird86.github.io/x-reply-copilot/\n` +
    `- [使用支持](./support.html) —— 商店后台的「支持信息页面网址」\n` +
    `- [隐私政策](./privacy-policy.html) —— 商店后台的「隐私政策」\n\n` +
    `这些页面由 \`tools/deploy-pages.mjs\` 部署。\n`
);

// 3. 提交并推送
run('git', ['add', 'docs']);
const status = run('git', ['status', '--short', 'docs']);
if (status.trim()) {
  run('git', ['commit', '-m', 'docs: 部署隐私政策到 GitHub Pages']);
}
run('git', ['push', 'origin', 'main']);

// 4. 开启 Pages
console.log('开启 GitHub Pages…');
// 注意：GitHub API 的 path 必须是 /docs 或 / 这种带斜杠的形式
const setSource = (method) =>
  run('gh', [
    'api',
    '--method',
    method,
    `repos/${REPO}/pages`,
    '-f',
    'source[branch]=main',
    '-f',
    'source[path]=/docs',
    '--silent',
  ]);

try {
  const out = setSource('POST');
  console.log('  ', out || '已创建');
} catch (e) {
  // 已经存在就更新
  console.log('  Pages 已存在，尝试更新 source…');
  try {
    setSource('PUT');
    console.log('   已更新');
  } catch (e2) {
    console.error('   ⚠️  自动配置失败：' + (e2.stderr || e2.message).split('\n')[0]);
    console.log('   请手动：仓库 → Settings → Pages → Source 选 main 分支 /docs 目录');
  }
}

// 5. 等构建并验证
console.log('等待 Pages 构建…');
const url = PAGES_URL;
const PAGES_TO_CHECK = [
  { path: '', must: 'X Reply Copilot', label: '主页' },
  { path: 'privacy-policy.html', must: '隐私政策', label: '隐私政策' },
  { path: 'support.html', must: '使用支持', label: '支持页' },
];

let okCount = 0;
for (let i = 0; i < 20; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  let allOk = true;
  for (const p of PAGES_TO_CHECK) {
    try {
      const res = await fetch(url + p.path, { redirect: 'follow' });
      if (!res.ok) { allOk = false; continue; }
      const html = await res.text();
      if (!html.includes(p.must)) { allOk = false; continue; }
    } catch (_) {
      allOk = false;
    }
  }
  if (allOk) { okCount = PAGES_TO_CHECK.length; break; }
  process.stdout.write('.');
}
console.log('');

if (okCount) {
  console.log('\n✅ 部署成功');
  console.log('');
  console.log('   商店后台字段对应关系：');
  console.log('   ┌ 隐私政策         → ' + url + 'privacy-policy.html');
  console.log('   ├ 首页网址         → ' + url);
  console.log('   └ 支持信息页面网址 → ' + url + 'support.html');
  console.log('');
  console.log('   ⚠️  「官方网址」需要的是已在 Google 注册的网站（Search Console 验证过），');
  console.log('      github.io 子域不算 —— 见 PUBLISH.md 的说明。');
} else {
  console.log('\n⚠️  还没能访问。GitHub Pages 首次构建通常需要 1~3 分钟，稍后再试。');
  console.log('   目标 URL:', url);
  console.log('   如果一直没生效，检查：仓库 → Settings → Pages → Source 选 main 分支 /docs 目录');
}
