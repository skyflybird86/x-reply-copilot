/**
 * X Articles 长文章页抓取测试
 *
 * 背景：2026 年 X 的 Articles 页面 DOM 与普通推文完全不同，
 * 通用 article 选择器会抓到侧栏「相关用户」卡片。
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

// 模拟真实结构：左边长文 + 右边「相关用户」卡片（干扰项）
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
  const w = loadExtractor(ARTICLE_PAGE, 'https://x.com/i/article/1234567890');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   抓到:', JSON.stringify(r.text?.slice(0, 100)));
  console.log('   策略:', r.mainTweet?.textStrategy);
  t.check('抓取成功', r.success === true, JSON.stringify(r).slice(0, 150));
  t.check('抓到了文章标题', r.text?.includes('How to Make Actual'), JSON.stringify(r.text?.slice(0, 80)));
  t.check('抓到了正文段落', r.text?.includes('$514,453.62 since April'), JSON.stringify(r.text?.slice(0, 80)));
  t.check('抓到了引用块', r.text?.includes('boring: do the thing'), JSON.stringify(r.text?.slice(0, 80)));
  t.check('没抓到侧栏的「·」列表', !r.text?.includes('· I help business owners'), JSON.stringify(r.text?.slice(0, 120)));
  t.check('用了 Articles 专用策略', r.mainTweet?.textStrategy === 'ARTICLE:longform', r.mainTweet?.textStrategy);
  t.check('标题没重复', (r.text?.match(/How to Make Actual/g) || []).length === 1,
    String((r.text?.match(/How to Make Actual/g) || []).length));
}

console.log('\n【2】URL 形态：/<user>/article/<id>');
{
  const w = loadExtractor(ARTICLE_PAGE, 'https://x.com/densancar/article/987654321');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('另一种 URL 也能识别', r.success === true && r.text?.includes('How to Make Actual'));
}

console.log('\n【3】URL 变了但 DOM 是 Articles（靠容器识别）');
{
  const w = loadExtractor(ARTICLE_PAGE, 'https://x.com/some/unknown/path');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('靠 DOM 容器也能识别', r.success === true && r.text?.includes('How to Make Actual'),
    JSON.stringify(r.text?.slice(0, 80)));
}

console.log('\n【4】普通推文页不受影响');
{
  const w = loadExtractor(`
    <article data-testid="tweet">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <div data-testid="tweetText">这是一条普通推文的正文内容。</div>
      <a href="/u/status/123"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/123');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('普通推文照常抓取', r.text === '这是一条普通推文的正文内容。', JSON.stringify(r.text));
  t.check('普通推文不用 Articles 策略', r.mainTweet?.textStrategy === '[data-testid="tweetText"]',
    r.mainTweet?.textStrategy);
}

console.log('\n【5】Articles 页但没有 longform 块（退到通用方式）');
{
  const w = loadExtractor(`
    <div data-testid="twitterArticleReadView">
      <h1 data-testid="twitter-article-title">简单文章标题</h1>
      <p>这是第一段正文内容，讲的是一些具体的事情。</p>
      <p>这是第二段正文内容，继续往下说。</p>
    </div>`, 'https://x.com/i/article/111');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   抓到:', JSON.stringify(r.text));
  t.check('退到通用方式也能抓', r.success === true && r.text?.includes('第一段'), JSON.stringify(r.text?.slice(0, 80)));
  t.check('两段都在', r.text?.includes('第二段'), JSON.stringify(r.text?.slice(0, 100)));
}

console.log('\n【6】诊断报告标记文章页');
{
  const w = loadExtractor(ARTICLE_PAGE, 'https://x.com/i/article/123');
  const d = w.__XRC_EXTRACT__.diagnose();
  t.check('诊断报告标记出是文章页', d.isArticlePage === true, JSON.stringify({ isArticlePage: d.isArticlePage }));
  t.check('诊断报告带文章标题', typeof d.articleTitle === 'string' && d.articleTitle.length > 0, d.articleTitle);
}

process.exit(t.summary());
