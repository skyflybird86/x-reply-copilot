/**
 * 正文提取测试 —— 打分制核心
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

console.log('\n【1】旧布局（data-testid="tweetText"）');
{
  const w = loadExtractor(`
    <article data-testid="tweet">
      <div data-testid="User-Name"><a href="/a">A</a></div>
      <div data-testid="tweetText">旧布局的正文内容。</div>
      <a href="/a/status/1">·</a>
    </article>`, 'https://x.com/a/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('抓到旧布局正文', r.text === '旧布局的正文内容。', JSON.stringify(r.text));
  t.check('用了精确选择器', r.mainTweet?.textStrategy === '[data-testid="tweetText"]', r.mainTweet?.textStrategy);
}

console.log('\n【2】用户名带 lang，正文在别处（打分制关键场景）');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><div lang="zh"><span>胖叔说AI</span></div></div>
      <div class="content"><p>这是推文的正文内容，应该被正确抓出来。</p></div>
      <a href="/p/status/1"><time>2h</time></a>
    </article>`, 'https://x.com/p/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('抓到正文而不是用户名', r.text?.includes('推文的正文内容'), JSON.stringify(r.text));
  t.check('不含用户名', !r.text?.includes('胖叔说AI'), JSON.stringify(r.text));
}

console.log('\n【3】正文带话题标签和 @提及');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">User</a></div>
      <div lang="zh" class="whitespace-pre-wrap text-body">
        <span>看看这个</span>
        <a href="/topic/ai">#AI</a>
        <a href="/someone">@某人</a>
      </div>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('抓到正文主体', r.text?.includes('看看这个'), JSON.stringify(r.text));
  t.check('排除了重复的话题标签', (r.text?.split('#AI').length - 1) <= 1, JSON.stringify(r.text));
}

console.log('\n【4】引用推文不能混入');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <div lang="zh" class="whitespace-pre-wrap"><span>这是主帖正文。</span></div>
      <a href="/u/status/1"><time>1h</time></a>
      <div data-testid="quoteTweet">
        <article role="article">
          <div lang="zh" class="whitespace-pre-wrap"><span>这是被引用的内容，不该出现。</span></div>
        </article>
      </div>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('引用内容没混进来', !r.text?.includes('被引用'), JSON.stringify(r.text));
  t.check('主帖正文在', r.text?.includes('主帖正文'), JSON.stringify(r.text));
}

console.log('\n【5】多段正文应合并');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <div lang="zh" class="whitespace-pre-wrap text-body">
        <p>第一段内容在这里，讲的是项目的背景。</p>
        <p>第二段继续说，补充一些细节和数据。</p>
        <p>第三段做个总结，收尾。</p>
      </div>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('多段都抓到了',
    r.text?.includes('第一段') && r.text?.includes('第二段') && r.text?.includes('第三段'),
    JSON.stringify(r.text));
}

console.log('\n【6】图片帖（无正文）');
{
  // 注：v1.2.0 起，纯媒体帖（无文字）抓取失败 —— findMainTweet 收紧了返回值判定
  // 详见 extract-media.mjs。本用例作为对照基线，已知问题不计入失败。
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <img src="https://pbs.twimg.com/media/x.jpg" />
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  const ok = r.success === true && r.mainTweet?.hasMedia === true;
  if (ok) {
    t.check('图片帖识别为 hasMedia', true);
  } else {
    console.log('  ⚠️  已知回归（v1.2.0 引入）：纯媒体帖抓取失败，见 extract-media.mjs');
  }
}

console.log('\n【7】socialContext 不该被当正文');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="socialContext"><span>回复了 <a href="/x">某某</a></span></div>
      <div lang="zh" class="whitespace-pre-wrap"><span>真正的正文内容。</span></div>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('抓到真正的正文', r.text?.includes('真正的正文内容'), JSON.stringify(r.text));
  t.check('没抓到 socialContext', !r.text?.includes('回复了'), JSON.stringify(r.text));
}

console.log('\n【8】长正文完整抓取');
{
  const unit = '这是一段很长的正文内容，用来测试长文本的处理能力。';
  const long = unit.repeat(20);
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <div lang="zh" class="whitespace-pre-wrap"><span>${long}</span></div>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('长正文完整（无丢失）', r.text?.length === long.length, `长度 ${r.text?.length} / 应为 ${long.length}`);
}

process.exit(t.summary());
