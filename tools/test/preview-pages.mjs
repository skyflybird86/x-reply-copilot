/**
 * 本地预览 docs/ 下的页面并截图（自起服务，不依赖外部进程）
 *
 * 用法：node tools/test/preview-pages.mjs
 * 产物：/tmp/xrc-test-shots/*.png
 */
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DOCS = path.join(ROOT, 'docs');
const OUT = '/tmp/xrc-test-shots';
const PORT = 18972;

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.png': 'image/png', '.css': 'text/css', '.js': 'text/javascript' };
const srv = http.createServer((req, res) => {
  const p = path.join(DOCS, decodeURIComponent((req.url || '/').split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404);
    return res.end('not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'text/plain' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(PORT, r));

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewportSize({ width: 1000, height: 1400 });

for (const [file, out] of [['home.html', '22-home.png'], ['support.html', '23-support.png'], ['privacy-policy.html', '24-privacy.png']]) {
  await page.goto(`http://127.0.0.1:${PORT}/${file}`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, out), fullPage: true });
  const broken = await page.evaluate(() =>
    Array.from(document.images).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src)
  );
  const title = await page.title();
  console.log(`${file} → ${out}  标题「${title}」  裂图 ${broken.length}${broken.length ? ' ' + broken.join(',') : ''}`);
}

await browser.close();
srv.close();
console.log(`\n截图目录: ${OUT}`);
