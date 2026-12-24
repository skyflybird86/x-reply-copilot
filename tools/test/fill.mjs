/**
 * 填入回复框测试 —— 真实浏览器 + 模拟 React onChange
 *
 * 这是"填入回复框"能不能真用的分水岭：
 * 直接改 innerText 不触发 onChange，界面看着有字但发出去是空的。
 *
 * 注意：每个用例用独立页面 —— 页面里的全局变量和监听器会互相污染。
 */
import { chromium } from 'playwright';
import { createAssert } from './helpers.mjs';

const t = createAssert();

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

console.log('\n【1】contenteditable 型（React onChange 必须触发）');
{
  const page = await browser.newPage();
  await page.setContent(`
    <div data-testid="tweetTextarea_0" contenteditable="true" role="textbox"><br></div>
    <script>
      window.__rv = undefined;
      const el = document.querySelector('[data-testid="tweetTextarea_0"]');
      el.addEventListener('input', () => { window.__rv = el.innerText; });
    </script>`);
  const r = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="tweetTextarea_0"]');
    el.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('delete');
    document.execCommand('insertText', false, '这是一条要填进去的评论');
    return { innerText: el.innerText, reactValue: window.__rv };
  });
  console.log('   输入框:', JSON.stringify(r.innerText));
  console.log('   React 收到:', JSON.stringify(r.reactValue));
  t.check('文字进了输入框', r.innerText.trim() === '这是一条要填进去的评论', JSON.stringify(r.innerText));
  t.check('React onChange 被触发', r.reactValue === '这是一条要填进去的评论', JSON.stringify(r.reactValue));
  await page.close();
}

console.log('\n【2】textarea 型（新版 X compose）');
{
  const page = await browser.newPage();
  await page.setContent(`
    <div role="dialog"><textarea class="DraftEditor-root"></textarea></div>
    <script>
      window.__rv = undefined;
      const el = document.querySelector('textarea');
      el.addEventListener('input', () => { window.__rv = el.value; });
    </script>`);
  const r = await page.evaluate(() => {
    const el = document.querySelector('textarea');
    const proto = window.HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, 'textarea 型填入内容');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { value: el.value, reactValue: window.__rv };
  });
  console.log('   textarea:', JSON.stringify(r.value));
  console.log('   React 收到:', JSON.stringify(r.reactValue));
  t.check('textarea 拿到值', r.value === 'textarea 型填入内容', JSON.stringify(r.value));
  t.check('textarea 触发 input 事件', r.reactValue === 'textarea 型填入内容', JSON.stringify(r.reactValue));
  await page.close();
}

console.log('\n【3】重复填入应覆盖而非追加');
{
  const page = await browser.newPage();
  await page.setContent(`<div data-testid="tweetTextarea_0" contenteditable="true"><br></div>`);
  const r = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="tweetTextarea_0"]');
    const fill = (text) => {
      el.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('delete');
      document.execCommand('insertText', false, text);
    };
    fill('第一次内容');
    fill('第二次内容');
    return el.innerText;
  });
  console.log('   结果:', JSON.stringify(r));
  t.check('覆盖旧内容', r.trim() === '第二次内容', JSON.stringify(r));
  await page.close();
}

console.log('\n【4】空内容不写入');
{
  const page = await browser.newPage();
  await page.setContent(`<div data-testid="tweetTextarea_0" contenteditable="true"><br></div>`);
  const r = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="tweetTextarea_0"]');
    el.focus();
    document.execCommand('insertText', false, '');
    return el.innerText.trim();
  });
  t.check('空内容不产生文本', r === '', JSON.stringify(r));
  await page.close();
}

await browser.close();
process.exit(t.summary());
