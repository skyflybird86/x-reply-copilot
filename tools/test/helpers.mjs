/**
 * 测试公共工具
 */
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** 在 jsdom 里加载 extractor.js，返回窗口对象 */
export function loadExtractor(html, url = 'https://x.com/home') {
  const src = fs.readFileSync(path.join(ROOT, 'extractor.js'), 'utf8');
  const dom = new JSDOM(`<html><body>${html}</body></html>`, {
    url,
    pretendToBeVisual: true,
    runScripts: 'dangerously',
  });
  const { window } = dom;
  window.chrome = {
    runtime: {
      lastError: null,
      sendMessage: (m, cb) => { if (cb) cb(); },
      onMessage: { addListener: (fn) => { window.__h = fn; } },
    },
  };
  const el = window.document.createElement('script');
  el.textContent = src;
  window.document.head.appendChild(el);
  return window;
}

/** 断言收集器 */
export function createAssert() {
  let pass = 0;
  let fail = 0;
  const failures = [];
  return {
    check(name, cond, extra = '') {
      if (cond) {
        pass++;
        console.log('  ✅', name);
      } else {
        fail++;
        failures.push(name);
        console.log('  ❌', name, extra);
      }
    },
    get pass() { return pass; },
    get fail() { return fail; },
    get failures() { return failures; },
    summary() {
      console.log('');
      console.log('='.repeat(50));
      console.log(
        fail === 0
          ? `✅ 全部通过 (${pass} 项断言)`
          : `❌ ${fail} 项失败 / 共 ${pass + fail}`
      );
      if (fail) {
        console.log('失败项:');
        failures.forEach((f) => console.log('  - ' + f));
      }
      return fail;
    },
  };
}
