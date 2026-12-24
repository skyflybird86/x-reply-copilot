/**
 * 测试套件入口 —— 跑全部测试
 *
 * 用法：node tools/test/run-all.mjs
 * 或：npm test
 *
 * 注意：测试文件放在项目内 tools/test/，不要放 /tmp —— macOS 会定期清理 /tmp，
 * 测试会莫名其妙消失。
 */

import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

const SUITES = [
  ['extract-text.mjs', '正文提取（打分制、话题标签、引用隔离、多段合并）'],
  ['extract-article.mjs', 'X Articles 长文章页'],
  ['extract-media.mjs', '纯图片/视频帖（已知回归监控）'],
  ['extract-dom.mjs', 'DOM 抓取（详情页锁定、回复目标、引用排除）'],
  ['extract-fallback.mjs', '极端场景兜底'],
  ['extract-regression.mjs', '回归防护（普通推文不被误判为长文）'],
  ['diagnose.mjs', '诊断报告'],
  ['api.mjs', 'API 层（请求体、SSE、错误处理）'],
  ['fill.mjs', '填入回复框（React onChange）'],
  ['prompt.mjs', 'Prompt 引擎与输出解析'],
  ['usage.mjs', 'Token 用量统计'],
];

let total = 0;
let failed = 0;
const failures = [];

for (const [file, desc] of SUITES) {
  const full = path.join(DIR, file);
  if (!fs.existsSync(full)) {
    console.log(`⏭  ${file} —— 文件不存在，跳过`);
    continue;
  }
  process.stdout.write(`▶ ${file}  ${desc}\n`);
  try {
    const out = execFileSync(process.execPath, [full], {
      encoding: 'utf8',
      cwd: path.resolve(DIR, '../..'),
    });
    const lines = out.trim().split('\n');
    const summary = lines[lines.length - 1] || '';
    const m = summary.match(/(\d+)\s*项断言/);
    if (m) total += Number(m[1]);
    console.log(`  ${summary}\n`);
  } catch (e) {
    const out = (e.stdout || '') + (e.stderr || '');
    const lines = out.trim().split('\n');
    const summary = lines[lines.length - 1] || '执行失败';
    const m = summary.match(/(\d+)\s*项断言/);
    if (m) total += Number(m[1]);
    console.log(`  ❌ ${summary}`);
    console.log(out.split('\n').filter((l) => l.includes('❌')).slice(0, 5).join('\n'));
    console.log('');
    failed++;
    failures.push(file);
  }
}

console.log('='.repeat(56));
if (failed) {
  console.log(`❌ ${failed} 个测试文件失败：${failures.join(', ')}`);
  process.exit(1);
}
console.log(`✅ 全部通过（${total} 项断言）`);
