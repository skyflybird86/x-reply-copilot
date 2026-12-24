/**
 * 复现：Trae 的 isArticlePage 第 3 条判据会误判普通推文页
 * 场景：推文页里有个 >15 字的标题（h1/h2），且没有 tweetText
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

console.log('\n【1】普通推文 + 长标题 → 不该被误判为文章页');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <h2>这是一段很长的标题文字超过十五个字符所以会被判定为长文标题</h2>
      <div lang="zh" class="whitespace-pre-wrap"><span>这是正常的推文正文内容，不该丢失。</span></div>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   结果:', r.success ? JSON.stringify(r.text) : '失败: ' + r.error);
  t.check('普通推文仍能抓到正文', r.success === true && r.text?.includes('正常的推文正文'),
    JSON.stringify(r.text?.slice(0, 80)));
}

console.log('\n【2】图片帖（无文字）+ 长标题');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <h2>这是一段很长的标题文字超过十五个字符所以会被判定为长文标题</h2>
      <img src="https://pbs.twimg.com/media/x.jpg" />
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   结果:', r.success ? '成功(media)' : '失败: ' + r.error);
  t.check('图片帖仍能识别为 hasMedia', r.success === true && r.mainTweet?.hasMedia === true,
    JSON.stringify(r).slice(0, 150));
}

console.log('\n【3】真文章页（无 tweetText，有 twitterArticleReadView）');
{
  const w = loadExtractor(`
    <div data-testid="twitterArticleReadView">
      <h1 data-testid="twitter-article-title">这是一篇真正的长文章标题内容足够长</h1>
      <div class="longform-unstyled">正文第一段，讲的是项目的背景和来龙去脉。</div>
    </div>`, 'https://x.com/i/article/123');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('真文章页正常抓取', r.success === true && r.text?.includes('正文第一段'),
    JSON.stringify(r.text?.slice(0, 80)));
}

process.exit(t.summary());
