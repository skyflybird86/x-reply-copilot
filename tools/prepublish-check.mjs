#!/usr/bin/env node
/**
 * 打包前检查 —— 在生成 zip 之前跑一遍，避免把坏代码传到商店
 *
 * 检查项：
 *  1. 所有 JS 用 ESM 语法解析（node --check 按 CJS 解析，会漏掉一部分错误）
 *  2. manifest.json 合法且字段齐全
 *  3. manifest 引用的文件都存在
 *  4. HTML 里引用的脚本都存在
 *  5. JS 里的 import 路径都能解析
 *  6. 没有远程代码加载（eval / new Function / 远程 script src）
 *  7. 没有声明了却没用的 permission
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let errors = 0;
let warnings = 0;

const err = (m) => { console.log('  ❌ ' + m); errors++; };
const warn = (m) => { console.log('  ⚠️  ' + m); warnings++; };
const ok = (m) => console.log('  ✅ ' + m);

/** 递归找所有 js 文件（排除 node_modules / tools） */
function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'tools' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (e.name.endsWith('.js')) acc.push(p);
  }
  return acc;
}

const jsFiles = walk(ROOT);
const rel = (p) => path.relative(ROOT, p);

console.log('\n【1】JS 语法（用 Node 的 ESM 解析器）');
for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  try {
    // 用 Node 真正的 ESM 解析器检查（node --check 默认按 CommonJS，会漏掉 ESM 专属语法错误）
    const { execFileSync } = await import('child_process');
    execFileSync(process.execPath, ['--input-type=module', '--check'], {
      input: src,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    ok(rel(f));
  } catch (e) {
    const msg = (e.stderr || Buffer.from('')).toString().split('\n').filter(Boolean).slice(0, 3).join(' | ');
    err(`${rel(f)} → ${msg || e.message}`);
  }
}

console.log('\n【2】manifest.json');
let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  ok('JSON 格式合法');
} catch (e) {
  err('JSON 解析失败: ' + e.message);
  process.exit(1);
}

const required = ['manifest_version', 'name', 'version', 'description', 'icons'];
for (const k of required) {
  manifest[k] ? ok(`含 ${k}`) : err(`缺少 ${k}`);
}
if (manifest.manifest_version !== 3) err('manifest_version 必须是 3');
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) err(`版本号格式非法: ${manifest.version}`);
if (manifest.name.length > 75) err(`名称超 75 字符: ${manifest.name.length}`);
if (manifest.description.length > 132) err(`描述超 132 字符: ${manifest.description.length}`);

console.log('\n【3】manifest 引用的文件');
const mfiles = [manifest.background?.service_worker, manifest.side_panel?.default_path, manifest.options_ui?.page];
for (const cs of manifest.content_scripts || []) mfiles.push(...(cs.js || []));
mfiles.push(...Object.values(manifest.icons || {}));
for (const f of mfiles.filter(Boolean)) {
  fs.existsSync(path.join(ROOT, f)) ? ok(f) : err(`文件不存在: ${f}`);
}

console.log('\n【4】HTML 引用');
for (const html of jsFiles.length ? fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')) : []) {
  const src = fs.readFileSync(path.join(ROOT, html), 'utf8');
  const refs = [...src.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const r of refs) {
    if (r.startsWith('http') || r.startsWith('#') || r.startsWith('data:')) continue;
    fs.existsSync(path.join(ROOT, r)) ? ok(`${html} → ${r}`) : err(`${html} 引用了不存在的 ${r}`);
  }
}

console.log('\n【5】import 路径可解析');
for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const imp of imports) {
    if (!imp.startsWith('.')) continue;
    const target = path.resolve(path.dirname(f), imp);
    fs.existsSync(target) ? ok(`${rel(f)} → ${imp}`) : err(`${rel(f)} 引用了不存在的 ${imp}`);
  }
}

console.log('\n【6】无远程代码加载');
const BANNED = [
  { re: /\beval\s*\(/, why: 'eval()' },
  { re: /new\s+Function\s*\(/, why: 'new Function()' },
  { re: /document\.write\s*\(/, why: 'document.write()' },
  { re: /importScripts\s*\(\s*['"]https?:/, why: '远程 importScripts' },
  { re: /<script[^>]+src=["']https?:/i, why: 'HTML 远程 script' },
];
for (const f of [...jsFiles, ...fs.readdirSync(ROOT).filter((x) => x.endsWith('.html')).map((x) => path.join(ROOT, x))]) {
  const src = fs.readFileSync(f, 'utf8');
  for (const b of BANNED) {
    if (b.re.test(src)) err(`${rel(f)} 含 ${b.why}（商店禁止）`);
  }
}
if (!errors) ok('未发现远程代码加载');

console.log('\n【7】权限使用核对');
const allSrc = jsFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const htmlSrc = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const PERM_USAGE = {
  sidePanel: /chrome\.sidePanel|side_panel/,
  storage: /chrome\.storage/,
  activeTab: /activeTab/,
  scripting: /chrome\.scripting/,
};
for (const p of manifest.permissions || []) {
  if (PERM_USAGE[p] && !PERM_USAGE[p].test(allSrc + htmlSrc)) err(`permission "${p}" 在代码里找不到使用`);
  else ok(`permission "${p}" 有对应使用`);
}

console.log('\n【8】宽泛 host 权限检查');
const broad = (manifest.host_permissions || []).filter((h) => /^\*:\/\/\*\/\*$|^https:\/\/\*\/\*$|^http:\/\/\*\/\*$/.test(h));
if (broad.length) err(`host_permissions 含通配 ${broad.join(', ')} → 会触发人工深度审核`);
else ok('host_permissions 无通配符');
const optBroad = (manifest.optional_host_permissions || []).filter((h) => /^\*:\/\/\*\/\*$/.test(h));
if (optBroad.length) warn(`optional_host_permissions 含 ${optBroad.join(', ')}（可接受，但按需申请更好）`);

console.log('\n' + '='.repeat(52));
console.log(errors ? `❌ ${errors} 个错误，${warnings} 个警告` : `✅ 检查通过（${warnings} 个警告）`);
process.exit(errors ? 1 : 0);
