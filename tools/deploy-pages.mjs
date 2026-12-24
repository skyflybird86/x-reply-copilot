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

const privacy = fs.readFileSync(path.join(ROOT, 'store', 'privacy-policy.html'), 'utf8');
fs.writeFileSync(path.join(DOCS, 'index.html'), privacy);
fs.writeFileSync(path.join(DOCS, 'privacy-policy.html'), privacy);

// 2. 加一个跳转页，方便别人用 /privacy-policy.html 直接访问
fs.writeFileSync(
  path.join(DOCS, 'README.md'),
  `# 隐私政策\n\n- [隐私政策（中文）](./index.html)\n\n这是 GitHub Pages 的发布目录，由 \`store/privacy-policy.html\` 自动同步生成。\n`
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
let ok = false;
for (let i = 0; i < 20; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (res.ok) {
      const html = await res.text();
      if (html.includes('隐私政策')) {
        ok = true;
        break;
      }
    }
  } catch (_) {}
  process.stdout.write('.');
}
console.log('');

if (ok) {
  console.log('\n✅ 部署成功');
  console.log('   隐私政策 URL:', url);
  console.log('   备用 URL    :', url + 'privacy-policy.html');
  console.log('\n把这个 URL 填到 Chrome Web Store 后台的「隐私政策」字段。');
} else {
  console.log('\n⚠️  还没能访问。GitHub Pages 首次构建通常需要 1~3 分钟，稍后再试。');
  console.log('   目标 URL:', url);
  console.log('   如果一直没生效，检查：仓库 → Settings → Pages → Source 选 main 分支 /docs 目录');
}
