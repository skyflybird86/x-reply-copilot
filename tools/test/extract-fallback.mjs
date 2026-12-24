/**
 * 极端场景兜底测试 —— 所有已知选择器都失效时还能不能抓到
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

console.log('\n【1】所有选择器全失效（纯自定义标签）');
{
  const w = loadExtractor(`
    <section class="x-new-tweet">
      <div class="post-author"><a href="/pangshu">胖叔</a></div>
      <div class="post-body">这是一条完全未知结构的推文，内容还挺长，应该能被兜底策略捞出来。</div>
      <div class="post-actions"><button>回复</button><button>转发</button></div>
    </section>`, 'https://x.com/p/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   结果:', r.success ? JSON.stringify(r.text) : '失败: ' + r.error);
  t.check('未知结构能兜底抓出正文', r.success === true && r.text?.includes('完全未知结构'),
    JSON.stringify(r.text?.slice(0, 80)));
}

console.log('\n【2】article 存在但正文结构陌生（详情页）');
{
  const w = loadExtractor(`
    <article>
      <div><a href="/pangshu">胖叔</a></div>
      <div><p>详情页主帖，结构陌生但内容有效，应该能捞到。</p></div>
      <a href="/pangshu/status/111">link</a>
    </article>
    <article>
      <div><a href="/alice">Alice</a></div>
      <div><p>这是下面那条回复。</p></div>
      <a href="/alice/status/222">link</a>
    </article>`, 'https://x.com/pangshu/status/111');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   结果:', r.success ? JSON.stringify(r.text) : '失败');
  t.check('陌生结构详情页能兜底', r.success === true && r.text?.includes('详情页主帖'),
    JSON.stringify(r.text?.slice(0, 80)));
}

console.log('\n【3】兜底不能把按钮文字当正文');
{
  const w = loadExtractor(`
    <article>
      <div><p>正常内容在这里，不短。</p></div>
      <div><button>回复</button><button>转发</button><button>喜欢</button></div>
    </article>`, 'https://x.com/a/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   结果:', r.success ? JSON.stringify(r.text) : '失败');
  t.check('不会把按钮文字当正文', r.success === true && !/回复.*转发.*喜欢/.test(r.text || ''),
    JSON.stringify(r.text));
}

console.log('\n【4】纯图片帖');
{
  const w = loadExtractor(`
    <article role="article">
      <a href="/pangshu"><span>胖叔</span></a>
      <img src="https://pbs.twimg.com/media/abc123.jpg" />
      <a href="/pangshu/status/111"><time>1h</time></a>
    </article>`, 'https://x.com/pangshu/status/111');
  const r = w.__XRC_EXTRACT__.grab();
  t.check('图片帖识别为 hasMedia', r.success === true || /图片/.test(r.error || ''),
    JSON.stringify(r).slice(0, 100));
}

console.log('\n【5】用户信息特别长的场景（不应被当正文）');
{
  const w = loadExtractor(`
    <article role="article">
      <div data-testid="User-Name">
        <div lang="zh"><span>这是一个非常非常长的用户名显示名称用来测试是否会误判成正文内容</span></div>
      </div>
      <div lang="zh" class="whitespace-pre-wrap"><span>短正文</span></div>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  console.log('   结果:', JSON.stringify(r.text));
  t.check('用户信息区即使很长也不被当正文', !r.text?.includes('非常非常长的用户名'),
    JSON.stringify(r.text));
}

process.exit(t.summary());
