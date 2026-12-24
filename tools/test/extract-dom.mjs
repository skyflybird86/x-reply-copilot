/**
 * DOM 抓取测试 —— 详情页锁定、回复目标、引用排除
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

const OLD_TWEET = (handle, name, id, text) => `
  <article data-testid="tweet" role="article">
    <div data-testid="User-Name"><a href="/${handle}">${name}</a></div>
    <div data-testid="tweetText" lang="zh">${text}</div>
    <a href="/${handle}/status/${id}">·</a>
    <div data-testid="reply" role="button">回复</div>
  </article>`;

const NEW_TWEET = (handle, name, id, text, cls) => `
  <article role="article">
    <div class="flex items-center"><a href="/${handle}" class="hover:underline"><span>${name}</span></a></div>
    <div lang="zh" class="whitespace-pre-wrap ${cls || 'text-body'}"><span>${text}</span></div>
    <a href="/${handle}/status/${id}"><time datetime="2026-12-21">1h</time></a>
    <button aria-label="Reply" role="button">Reply</button>
  </article>`;

console.log('\n【1】旧布局：详情页锁定主帖');
{
  const w = loadExtractor(
    OLD_TWEET('pangshu', '胖叔', '111', '旧布局主帖正文内容。') +
    OLD_TWEET('alice', 'Alice', '222', '旧布局回复一。'),
    'https://x.com/pangshu/status/111'
  );
  const r = w.__XRC_EXTRACT__.grab();
  t.check('锁定主帖 id=111', r.mainTweet?.id === '111', String(r.mainTweet?.id));
  t.check('正文正确', r.text?.includes('旧布局主帖正文'));
  t.check('作者正确', r.mainTweet?.handle === 'pangshu');
  t.check('source = auto', r.source === 'auto');
}

console.log('\n【2】新布局：详情页锁定主帖');
{
  const w = loadExtractor(
    NEW_TWEET('pangshu', '胖叔', '111', '新布局主帖正文，抓得到吗。') +
    NEW_TWEET('alice', 'Alice', '222', '新布局回复一。'),
    'https://x.com/pangshu/status/111'
  );
  const r = w.__XRC_EXTRACT__.grab();
  t.check('新布局能抓主帖', r.success === true && r.text?.includes('新布局主帖'), JSON.stringify(r.text));
  t.check('锁对 id=111', r.mainTweet?.id === '111', String(r.mainTweet?.id));
  t.check('用了新布局选择器', r.mainTweet?.textStrategy === 'div[lang].whitespace-pre-wrap', r.mainTweet?.textStrategy);
}

console.log('\n【3】新布局详情页：主帖被 display:contents 包裹');
{
  const w = loadExtractor(`
    <div style="display:contents">${NEW_TWEET('pangshu', '胖叔', '111', '详情页主帖 text-lead。', 'text-lead')}</div>
    <div style="display:contents">${NEW_TWEET('alice', 'Alice', '222', '详情页回复。', 'text-lead')}</div>`,
    'https://x.com/pangshu/status/111'
  );
  const r = w.__XRC_EXTRACT__.grab();
  t.check('新布局详情页锁主帖', r.mainTweet?.id === '111', String(r.mainTweet?.id));
  t.check('详情页正文正确', r.text?.includes('text-lead'));
}

console.log('\n【4】新布局：点 Reply 锁定回复目标');
{
  const w = loadExtractor(
    NEW_TWEET('pangshu', '胖叔', '111', '主帖。') +
    NEW_TWEET('alice', 'Alice', '222', '回复一目标。') +
    NEW_TWEET('bob', 'Bob', '333', '回复二目标。'),
    'https://x.com/pangshu/status/111'
  );
  const arts = w.document.querySelectorAll('article[role="article"]');
  arts[2].querySelector('button[aria-label="Reply"]').dispatchEvent(
    new w.MouseEvent('click', { bubbles: true })
  );
  const r = w.__XRC_EXTRACT__.grab();
  t.check('锁定回复目标 id=333', r.replyContext?.id === '333', String(r.replyContext?.id));
  t.check('source = reply', r.source === 'reply');
}

console.log('\n【5】新布局：嵌套 article（引用推文）不混入');
{
  const w = loadExtractor(`
    <article role="article">
      <a href="/pangshu" class="hover:underline"><span>胖叔</span></a>
      <div lang="zh" class="whitespace-pre-wrap text-body"><span>这是主帖自己的正文。</span></div>
      <a href="/pangshu/status/111"><time>1h</time></a>
      <div class="quote">
        <article role="article">
          <a href="/carol"><span>Carol</span></a>
          <div lang="zh" class="whitespace-pre-wrap text-body"><span>这是被引用的内容，不该混进来。</span></div>
          <a href="/carol/status/999"><time>2h</time></a>
        </article>
      </div>
    </article>`, 'https://x.com/pangshu/status/111');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('引用内容没混进主帖', !r.text?.includes('被引用'), JSON.stringify(r.text));
  t.check('主帖正文完整', r.text?.includes('主帖自己的正文'));
}

console.log('\n【6】时间线页（无 status id）');
{
  const w = loadExtractor(
    OLD_TWEET('a', 'A', '1', '第一条时间线推文。') +
    OLD_TWEET('b', 'B', '2', '第二条时间线推文。'),
    'https://x.com/home'
  );
  const r = w.__XRC_EXTRACT__.grab();
  t.check('时间线也能抓到内容', r.success === true && r.text?.length > 0, JSON.stringify(r).slice(0, 100));
}

console.log('\n【7】页面没有推文');
{
  const w = loadExtractor('<div>空空如也</div>', 'https://x.com/home');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('返回失败而不是崩溃', r.success === false);
  t.check('给了可读提示', typeof r.error === 'string' && r.error.length > 0);
  t.check('附带诊断', !!r.debug);
}

console.log('\n【8】选中的文字优先');
{
  const w = loadExtractor(
    OLD_TWEET('a', 'A', '1', '主帖正文。'),
    'https://x.com/a/status/1'
  );
  const sel = w.getSelection();
  const range = w.document.createRange();
  range.selectNodeContents(w.document.querySelector('[data-testid="tweetText"]'));
  sel.removeAllRanges();
  sel.addRange(range);
  const r = w.__XRC_EXTRACT__.grab();
  t.check('source = selection', r.source === 'selection', String(r.source));
}

process.exit(t.summary());
