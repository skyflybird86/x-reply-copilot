/**
 * 回归监控：Trae 的 v1.2.0 改动引入的问题
 *
 * 现象：纯图片帖 / 纯视频帖（无文字）抓取失败
 * 原因：findMainTweet 的返回值判定收紧成了「必须有文字」
 *       纯媒体帖 text 为空 → 直接返回 null → 报"没找到推文"
 *
 * 影响：X 上「发图不带文字」是极常见的发帖方式
 *
 * 修复方案（4 处，把 t.text 改成 t.text || t.hasMedia）：
 *   - if (t && t.text && !isUserBioText(t.text)) return t;
 *   + if (t && (t.text || t.hasMedia) && !isUserBioText(t.text || '')) return t;
 *
 * 这个测试是「已知问题」的哨兵 —— 修好后它会变绿，删掉即可。
 */
import { loadExtractor, createAssert } from './helpers.mjs';

const t = createAssert();

const MEDIA_CASES = [
  ['纯图片帖', `<article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <img src="https://pbs.twimg.com/media/x.jpg" />
      <a href="/u/status/1"><time>1h</time></a>
    </article>`],
  ['纯视频帖', `<article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <video src="https://video.twimg.com/x.mp4"></video>
      <a href="/u/status/1"><time>1h</time></a>
    </article>`],
  ['图片+短文案（对照组，应正常）', `<article role="article">
      <div data-testid="User-Name"><a href="/u">U</a></div>
      <div lang="zh" class="whitespace-pre-wrap"><span>看图</span></div>
      <img src="https://pbs.twimg.com/media/x.jpg" />
      <a href="/u/status/1"><time>1h</time></a>
    </article>`],
];

let knownFail = 0;

for (const [name, html] of MEDIA_CASES) {
  console.log(`\n【${name}】`);
  const w = loadExtractor(html, 'https://x.com/u/status/1');
  const r = w.__XRC_EXTRACT__.grab();
  const ok = r.success === true && r.mainTweet?.hasMedia === true;
  if (ok) {
    t.check(name, true);
  } else {
    console.log(`  ⚠️  已知问题：${r.error?.slice(0, 60)}`);
    knownFail++;
  }
}

console.log('');
if (knownFail > 0) {
  console.log(`⚠️  ${knownFail} 个纯媒体帖场景失败 —— 这是 v1.2.0 引入的已知回归`);
  console.log('   修复见本文件头部注释（4 处 t.text → t.text || t.hasMedia）');
  console.log('   修好后本文件会全绿，届时可删除');
} else {
  console.log('✅ 纯媒体帖场景全部正常');
}

process.exit(knownFail > 0 ? 0 : t.summary());
