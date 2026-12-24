/**
 * X Articles 长文章页的抓取测试
 * DOM 结构依据 x-article-exporter 的实测文档
 */
import { JSDOM } from 'jsdom';
import fs from 'fs';

const contentSrc = fs.readFileSync('/Users/liuyi/code/x-reply-copilot/extractor.js', 'utf8');

function makeDOM(bodyHTML, url) {
  const dom = new JSDOM(`<html><body>${bodyHTML}</body></html>`, {
    url, pretendToBeVisual: true, runScripts: 'dangerously',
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
  el.textContent = contentSrc;
  window.document.head.appendChild(el);
  return window;
}

let pass = 0, fail = 0;
const check = (n, c, e = '') => { c ? (pass++, console.log('  ✅', n)) : (fail++, console.log('  ❌', n, e)); };

// 模拟截图里的真实结构：左边长文 + 右边「相关用户」卡片
const ARTICLE_PAGE = `
<div data-testid="twitterArticleReadView">
  <h1 data-testid="twitter-article-title">How to Make Actual F*CK YOU Money With Claude in 2027 (Full Guide)</h1>
  <div class="longform-header-two">如何在 2027 年用 Claude 真正赚到"的钱（完整指南）</div>
  <div class="longform-unstyled">I help business owners put AI to work for a living.</div>
  <div class="longform-unstyled">Building (No. 1 App Store) - Cofounder (QFTT data) - Free builds &amp; prompt.</div>
  <div class="longform-unstyled">$514,453.62 since April THIS YEAR.</div>
  <div class="longform-unstyled">自今年四月以来，已累计 $514,453.62 美元。</div>
  <div class="longform-blockquote">The best AI arbitrage right now is boring: do the thing your clients hate doing.</div>
</div>

<!-- 侧栏：相关用户卡片（会干扰通用 article 选择器） -->
<div data-testid="UserCell">
  <article role="article">
    <div data-testid="User-Name"><a href="/densancar">Deniz Sancar</a></div>
    <div class="longform-unstyled">· I help business owners put AI to work (。</div>
    <div class="longform-unstyled">· Building (No. 1 App Store) - Cofounder (QFTT</div>
    <div class="longform-unstyled">data) - Free builds &amp; prompt) ✨</div>
  </article>
</div>
<div data-testid="UserCell">
  <article role="article">
    <div data-testid="User-Name"><a href="/someone">Someone</a></div>
    <div class="longform-unstyled">· 相关用户的简介，不该被抓</div>
  </article>
</div>`;

console.log('\n【1】Articles 页面：抓正文而不是侧栏');
{
  const w = makeDOM(ARTICLE_PAGE, 'https://x.com/i/article/1234567890');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   抓到:', JSON.stringify(r.text?.slice(0, 120)));
  console.log('   用了策略:', r.mainTweet?.textStrategy);
  check('抓取成功', r.success === true, JSON.stringify(r).slice(0, 150));
  check('抓到了文章标题', r.text?.includes('How to Make Actual'), JSON.stringify(r.text?.slice(0, 80)));
  check('抓到了正文段落', r.text?.includes('$514,453.62 since April'), JSON.stringify(r.text?.slice(0, 80)));
  check('抓到了引用块', r.text?.includes('boring: do the thing'), JSON.stringify(r.text?.slice(0, 80)));
  check('没抓到侧栏的「·」列表', !r.text?.includes('· I help business owners'), JSON.stringify(r.text?.slice(0, 120)));
  check('用了 Articles 专用策略', r.mainTweet?.textStrategy === 'ARTICLE:longform', r.mainTweet?.textStrategy);
  check('标题没重复', (r.text?.match(/How to Make Actual/g) || []).length === 1, String((r.text?.match(/How to Make Actual/g) || []).length));
}

console.log('\n【2】URL 形态：/<user>/article/<id>');
{
  const w = makeDOM(ARTICLE_PAGE, 'https://x.com/densancar/article/987654321');
  const r = w.__XRC_EXTRACT__.grab();
  check('另一种 URL 也能识别', r.success === true && r.text?.includes('How to Make Actual'));
}

console.log('\n【3】URL 变了但 DOM 是 Articles（靠容器识别）');
{
  const w = makeDOM(ARTICLE_PAGE, 'https://x.com/some/unknown/path');
  const r = w.__XRC_EXTRACT__.grab();
  check('靠 DOM 容器也能识别', r.success === true && r.text?.includes('How to Make Actual'), JSON.stringify(r.text?.slice(0, 80)));
}

console.log('\n【4】普通推文页不受影响');
{
  const tweetPage = `
    <article data-testid="tweet">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <div data-testid="tweetText">这是一条普通推文的正文内容。</div>
      <a href="/u/status/123"><time>1h</time></a>
    </article>`;
  const w = makeDOM(tweetPage, 'https://x.com/u/status/123');
  const r = w.__XRC_EXTRACT__.grab();
  check('普通推文照常抓取', r.text === '这是一条普通推文的正文内容。', JSON.stringify(r.text));
  check('普通推文不用 Articles 策略', r.mainTweet?.textStrategy === '[data-testid="tweetText"]', r.mainTweet?.textStrategy);
}

console.log('\n【5】Articles 页但没有 longform 块（退到通用方式）');
{
  const simple = `
    <div data-testid="twitterArticleReadView">
      <h1 data-testid="twitter-article-title">简单文章标题</h1>
      <p>这是第一段正文内容，讲的是一些具体的事情。</p>
      <p>这是第二段正文内容，继续往下说。</p>
    </div>`;
  const w = makeDOM(simple, 'https://x.com/i/article/111');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   抓到:', JSON.stringify(r.text));
  check('退到通用方式也能抓', r.success === true && r.text?.includes('第一段'), JSON.stringify(r.text?.slice(0, 80)));
  check('两段都在', r.text?.includes('第二段'), JSON.stringify(r.text?.slice(0, 100)));
}

console.log('\n【6】Articles 页诊断报告');
{
  const w = makeDOM(ARTICLE_PAGE, 'https://x.com/i/article/123');
  const d = w.__XRC_EXTRACT__.diagnose();
  check('诊断报告标记出是文章页', d.isArticlePage === true, JSON.stringify({ isArticlePage: d.isArticlePage }));
  check('诊断报告带文章标题', typeof d.articleTitle === 'string', typeof d.articleTitle);
}

console.log('\n' + '='.repeat(50));
console.log(fail === 0 ? `✅ 全部通过 (${pass} 项断言)` : `❌ ${fail} 项失败 / 共 ${pass + fail}`);
