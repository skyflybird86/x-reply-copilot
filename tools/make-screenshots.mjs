/**
 * 生成 Chrome Web Store 商店截图（1280x800）
 * 场景：左边是模拟的 X 页面，右边是扩展侧边栏（真实渲染）
 */
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const EXT = '/Users/liuyi/code/x-reply-copilot';
const OUT = path.join(EXT, 'store', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const p = path.join(EXT, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'text/plain', 'Cache-Control': 'no-store' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(18940, r));

const MOCK = `
window.chrome = {
  runtime: {
    lastError: null, openOptionsPage: () => {},
    onMessage: { addListener: () => {} }, sendMessage: (m, cb) => cb && cb(),
  },
  storage: { local: {
    get: (k, cb) => { const d = { xrc_config: {
      apiEndpoint: 'https://api.deepseek.com/v1/chat/completions', apiKey: 'sk-demo',
      modelName: 'deepseek-chat',
      persona: { identity:'40岁、在广州的 AI 前线部署工程师（FDE）& 独立开发者。',
        experience:'15 年传统企业数字化实战经验。', focus:'AI 真实业务落地、大模型应用交付。',
        tone:'接地气、实在、带点过来人的通透感和轻微自嘲。' },
      stance: 'resonate', extraRules: '', streamEnabled: true } };
      if (cb) { cb(d); return; } return Promise.resolve(d); },
    set: (o, cb) => { if (cb) { cb(); return; } return Promise.resolve(); } } },
  permissions: {
    contains: async () => true, request: async () => true,
    getAll: async () => ({ origins: ['https://api.deepseek.com/*'] }), remove: async () => true,
  },
  scripting: { executeScript: async (opts) => {
    if (opts.files) return [{ result: null }];
    const m = opts.args?.[0];
    if (m === 'grab') return [{ result: { success:true, source:'auto',
      text:'我们给零售客户上线 AI Agent，最费时间的从来不是模型，是把 12 个系统的数据口径对齐。那两周基本没写代码，全在跟业务吵架。',
      mainTweet:{ id:'123', author:'@pangshu', text:'我们给零售客户上线 AI Agent，最费时间的从来不是模型，是把 12 个系统的数据口径对齐。' },
      replyContext:null, composerOpen:false } }];
    if (m === 'diagnose') return [{ result: { success:true, debug:{
      url:'https://x.com/pangshu/status/123', isDetailPage:true, detailId:'123',
      articleCount:3, articleSelectorUsed:'article[role="article"]',
      composerFound:true, composerSelectorUsed:'[data-testid^="tweetTextarea_"]',
      bodyTextLen:1200, strategyCounts:{ articles:{'article[role="article"]':3}, texts:{'div[lang].whitespace-pre-wrap':3} },
      strategyHits:{'TEXT:div[lang].whitespace-pre-wrap':3},
      samples:[{statusId:'123',handle:'pangshu',textPreview:'我们给零售客户上线 AI Agent…',textStrategy:'div[lang].whitespace-pre-wrap'}],
      langNodes:[{tag:'DIV',lang:'zh',testid:null,className:'whitespace-pre-wrap text-body',text:'我们给零售客户上线 AI Agent'}] }}}];
    return [{ result: { success:true } }];
  }},
  tabs: { query: (q, cb) => { const t=[{id:1,url:'https://x.com/pangshu/status/123'}];
    if (cb) { cb(t); return; } return Promise.resolve(t); },
    sendMessage: (id,msg,cb)=> cb && cb({success:true}) },
};
`;

/** 侧边栏 HTML 片段（带标题栏，模拟真实 Chrome 侧边栏） */
const PANEL_FRAME = (inner) => `
<div style="width:400px;height:800px;background:#0f1419;display:flex;flex-direction:column;
            border-left:1px solid #2f3336;font-family:-apple-system,'PingFang SC',sans-serif">
  <div style="height:36px;background:#16181c;display:flex;align-items:center;padding:0 12px;
              font-size:12px;color:#71767b;flex-shrink:0;border-bottom:1px solid #2f3336">
    <span style="font-size:13px">𝕏</span>
    <span style="margin-left:8px">X Reply Copilot</span>
    <span style="margin-left:auto">— □ ✕</span>
  </div>
  <div style="flex:1;overflow:hidden">${inner}</div>
</div>`;

const FAKE_X = `
<div style="flex:1;background:#000;color:#e7e9ea;padding:36px 56px;font-family:-apple-system,'PingFang SC',sans-serif">
  <div style="font-size:19px;font-weight:800;margin-bottom:24px">𝕏 首页</div>
  <div style="border-bottom:1px solid #2f3336;padding:15px 0">
    <div style="font-weight:700;margin-bottom:6px">胖叔说AI <span style="color:#71767b;font-weight:400">· 2h</span></div>
    <div style="font-size:15px;line-height:1.6">我们给零售客户上线 AI Agent，最费时间的从来不是模型，是把 12 个系统的数据口径对齐。那两周基本没写代码，全在跟业务吵架。</div>
  </div>
  <div style="border-bottom:1px solid #2f3336;padding:15px 0">
    <div style="font-weight:700;margin-bottom:6px">王五 <span style="color:#71767b;font-weight:400">· 5h</span></div>
    <div style="font-size:15px;line-height:1.6">Agent 落地最大的成本从来不是推理费用，是脏数据。</div>
  </div>
  <div style="border-bottom:1px solid #2f3336;padding:15px 0">
    <div style="font-weight:700;margin-bottom:6px">李四 <span style="color:#71767b;font-weight:400">· 8h</span></div>
    <div style="font-size:15px;line-height:1.6">有没有实测过不同模型在长上下文里的表现？</div>
  </div>
  <div style="padding:15px 0">
    <div style="font-weight:700;margin-bottom:6px">张三 <span style="color:#71767b;font-weight:400">· 11h</span></div>
    <div style="font-size:15px;line-height:1.6">中小企业上 AI，预算到底该先给模型还是先给数据？</div>
  </div>
</div>`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

/** 先在真实侧边栏页面里操作，再把渲染结果搬进商店画布 */
async function renderPanel(interactions) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 } });
  await ctx.addInitScript(MOCK);
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:18940/sidepanel.html');
  await page.waitForTimeout(700);
  if (interactions) await interactions(page);
  await page.waitForTimeout(500);
  const html = await page.evaluate(() => document.body.innerHTML);
  const css = fs.readFileSync(path.join(EXT, 'styles.css'), 'utf8');
  await ctx.close();
  return { html, css };
}

async function shoot(name, inner, css) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;display:flex;height:800px;overflow:hidden}
    ${css}
  </style></head><body>${FAKE_X}${PANEL_FRAME(inner)}</body></html>`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, name) });
  console.log('✅', name);
  await ctx.close();
}

// 图1：抓到推文
{
  const { html, css } = await renderPanel(async (page) => {
    await page.click('#grabBtn');
    await page.waitForTimeout(500);
  });
  await shoot('01-main.png', html, css);
}

// 图2：生成 3 条回复
{
  const { html, css } = await renderPanel(async (page) => {
    await page.click('#grabBtn');
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.fetch = async () => ({
        ok: true, status: 200,
        json: async () => ({ choices: [{ message: { content: 'x' } }] }),
        body: { getReader() {
          const c = [
            '---角度1：同行补刀\n','给零售做 Agent 落地，返工最多的不是模型，','是数据口径对不齐。我们那次两周全耗在跟业务吵字段。',
            '\n\n---角度2：亲身踩坑\n','我交付过的制造业客户，模型只占两成工作量，','剩下八成都在收拾数据。跑不通的 PPT 都是废话。',
            '\n\n---角度3：金句\n','别问 AI 能不能干，先问你们的数据能不能对得上。',
          ];
          let i = 0;
          return { read: async () => i < c.length
            ? { done:false, value: new TextEncoder().encode(c[i++]) }
            : { done:true, value:undefined } };
        }},
      });
    });
    await page.click('#generateBtn');
    await page.waitForTimeout(1000);
  });
  await shoot('02-results.png', html, css);
}

// 图3：温和反驳模式
{
  const { html, css } = await renderPanel(async (page) => {
    await page.click('#grabBtn');
    await page.waitForTimeout(300);
    await page.click('.tag[data-stance="counter"]');
    await page.waitForTimeout(400);
  });
  await shoot('03-stances.png', html, css);
}

// 图4：诊断报告
{
  const { html, css } = await renderPanel(async (page) => {
    await page.click('#diagBtn');
    await page.waitForTimeout(800);
  });
  await shoot('04-diagnose.png', html, css);
}

// 图5：配置页（整页）
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(MOCK);
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:18940/options.html');
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, '05-options.png') });
  console.log('✅ 05-options.png');
  await ctx.close();
}

await browser.close();
srv.close();
console.log('\n截图目录:', OUT);
