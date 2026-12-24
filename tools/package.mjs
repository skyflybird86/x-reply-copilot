#!/usr/bin/env node
/**
 * 打包成 Chrome Web Store 可上传的 zip
 *
 * 用法：
 *   node tools/package.mjs           # 检查 + 打包
 *   node tools/package.mjs --skip-check   # 跳过检查（不推荐）
 *
 * 产物：dist/x-reply-copilot-<version>.zip
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

// 打包要包含的文件
const INCLUDE = [
  'manifest.json',
  'background.js',
  'extractor.js',
  'content.js',
  'sidepanel.html',
  'sidepanel.js',
  'options.html',
  'options.js',
  'styles.css',
  'shared/config.js',
  'shared/prompt.js',
  'shared/permissions.js',
  'shared/usage.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

// 明确排除的（防止误打包）
const EXCLUDE_PATTERNS = [/^dist\//, /^store\//, /^tools\//, /^docs\//, /node_modules/, /\.git/, /\.DS_Store/];

const skipCheck = process.argv.includes('--skip-check');

// ── 1. 前置检查 ──
if (!skipCheck) {
  console.log('▶ 运行打包前检查…\n');
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'prepublish-check.mjs')], {
      stdio: 'inherit',
    });
  } catch (e) {
    console.error('\n❌ 检查未通过，已中止打包。');
    process.exit(1);
  }
  console.log('\n');
}

// ── 2. 校验版本号 ──
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const version = manifest.version;
const zipName = `x-reply-copilot-${version}.zip`;

// ── 3. 清理旧产物 ──
fs.mkdirSync(DIST, { recursive: true });
for (const f of fs.readdirSync(DIST)) {
  if (f.endsWith('.zip')) fs.unlinkSync(path.join(DIST, f));
}

// ── 4. 检查要打包的文件都在 ──
const missing = INCLUDE.filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (missing.length) {
  console.error('❌ 缺少文件：\n' + missing.map((m) => '   ' + m).join('\n'));
  process.exit(1);
}

// ── 5. 检查不该出现的文件 ──
function walk(dir, base = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.relative(base, path.join(dir, e.name));
    if (EXCLUDE_PATTERNS.some((p) => p.test(rel))) continue;
    if (e.isDirectory()) walk(path.join(dir, e.name), base, acc);
    else acc.push(rel);
  }
  return acc;
}
const onDisk = walk(ROOT);
const extra = onDisk.filter((f) => !INCLUDE.includes(f) && !f.startsWith('README'));
if (extra.length) {
  console.log('⚠️  这些文件不在打包清单里，确认是否需要加：');
  extra.forEach((f) => console.log('   ' + f));
  console.log('   （改 INCLUDE 数组即可加入）');
}

// ── 6. 打包 ──
const zipPath = path.join(DIST, zipName);
// 用系统 zip，保留目录结构
const fileList = INCLUDE.join('\n');
const tmpList = path.join(DIST, '.filelist');
fs.writeFileSync(tmpList, fileList);

try {
  execFileSync('zip', ['-X', '-q', zipPath, '-@'], {
    cwd: ROOT,
    input: fileList,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
} catch (e) {
  console.error('❌ zip 失败：' + e.message);
  console.error('   macOS/Linux 用 zip，Windows 用 7z 或手动打包');
  process.exit(1);
} finally {
  if (fs.existsSync(tmpList)) fs.unlinkSync(tmpList);
}

// ── 7. 校验产物 ──
const size = fs.statSync(zipPath).size;
console.log('✅ 打包完成');
console.log('   文件:', zipName);
console.log('   大小:', (size / 1024).toFixed(1), 'KB');
console.log('   路径:', zipPath);
console.log('\n下一步：');
console.log('  1. 打开 https://chrome.google.com/webstore/devconsole');
console.log('  2. 「添加新商品」→「上传已解压的扩展程序」或直接上传这个 zip');
console.log('  3. 填写 store/listing.md 里的文案');
console.log('  4. 隐私政策 URL 填 store/privacy-policy.html 的公网地址');
console.log('  5. 截图放 store/screenshots/（1280x800）');
