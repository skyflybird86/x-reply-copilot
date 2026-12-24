/**
 * 诊断报告测试
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

console.log('\n【1】候选分析');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><div lang="zh"><span>胖叔说AI</span></div></div>
      <div lang="zh" class="whitespace-pre-wrap text-body"><span>这是真正的推文正文内容。</span></div>
      <a href="/pangshu/status/123"><time>2h</time></a>
    </article>`, 'https://x.com/pangshu/status/123');
  const d = w.__XRC_EXTRACT__.diagnose();

  console.log('   候选数:', d.candidates?.length);
  console.log('   第一名:', JSON.stringify(d.candidates?.[0]));
  t.check('有候选列表', (d.candidates || []).length > 0);
  t.check('候选按分排序', d.candidates[0].score >= d.candidates[d.candidates.length - 1].score);
  t.check('标出用户信息区', d.candidates.some((c) => c.inUserInfo === true));
  t.check('正文候选分高于用户信息候选',
    d.candidates.find((c) => c.text.includes('真正的推文正文'))?.score >
    d.candidates.find((c) => c.inUserInfo)?.score);
  t.check('有 DOM 骨架', typeof d.skeleton === 'string' && d.skeleton.includes('<article'));
  t.check('骨架里含正文类名', d.skeleton.includes('whitespace-pre-wrap'));
}

console.log('\n【2】骨架压缩长文本');
{
  const long = 'X'.repeat(100);
  const w = loadExtractor(`<article role="article"><div lang="zh"><span>${long}</span></div></article>`,
    'https://x.com/a/status/1');
  const d = w.__XRC_EXTRACT__.diagnose();
  t.check('长文本被压成省略号', d.skeleton.includes('…'), d.skeleton.slice(0, 150));
}

console.log('\n【3】策略命中统计');
{
  const w = loadExtractor(`
    <article data-testid="tweet">
      <div data-testid="User-Name"><a href="/a">A</a></div>
      <div data-testid="tweetText">正文内容在这里。</div>
      <a href="/a/status/1">·</a>
    </article>`, 'https://x.com/a/status/1');
  const d = w.__XRC_EXTRACT__.diagnose();
  t.check('统计了各选择器命中数', !!d.strategyCounts?.articles);
  t.check('记录了推文容器数量', d.articleCount === 1, String(d.articleCount));
  t.check('记录了容器用的选择器', !!d.articleSelectorUsed);
  t.check('有页面文本长度', typeof d.bodyTextLen === 'number');
  t.check('有 lang 节点线索', Array.isArray(d.langNodes));
}

process.exit(t.summary());
