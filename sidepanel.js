/**
 * Side Panel 主逻辑
 * 纯前端，无后端：API Key 只存在本地 chrome.storage.local
 */

import {
  STORAGE_KEY,
  DEFAULT_CONFIG,
  DEFAULT_PERSONA,
  STANCES,
  AI_TONE_WORDS,
  LEN_MIN,
  LEN_MAX,
  REPLY_COUNTS,
  countChars,
} from './shared/config.js';
import { buildSystemPrompt, buildUserPrompt, parseResults, detectToneIssues } from './shared/prompt.js';
import { hasPermissionFor, endpointToPattern } from './shared/permissions.js';
import { addUsage, getUsage, formatTokens, estimateCost, readUsage } from './shared/usage.js';

const $ = (id) => document.getElementById(id);

let config = { ...DEFAULT_CONFIG, persona: { ...DEFAULT_PERSONA } };
let lastContext = null; // 当前抓到的上下文，用于「填入回复框」定位目标帖
let lastResults = [];
let generating = false;

// ---------- 初始化 ----------
document.addEventListener('DOMContentLoaded', async () => {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  if (stored[STORAGE_KEY]) {
    config = {
      ...DEFAULT_CONFIG,
      ...stored[STORAGE_KEY],
      persona: { ...DEFAULT_PERSONA, ...(stored[STORAGE_KEY].persona || {}) },
    };
  }
  syncStanceUI();
  bindEvents();
  autoGrab();
  refreshUsage();
});

/** 刷新侧边栏的 token 用量芯片 */
async function refreshUsage() {
  const u = await getUsage();
  updateUsageDisplay(u);
}

function updateUsageDisplay(u) {
  const chip = $('usageChip');
  if (!chip) return;
  if (!u || !u.requests) {
    chip.textContent = '用量 —';
    chip.title = '还没有生成过。点此查看用量明细';
    return;
  }
  const cost = estimateCost(u, u.lastModel || config.modelName);
  chip.textContent = `${formatTokens(u.totalTokens)} tokens · ${u.requests} 次`;
  chip.title =
    `累计 ${u.totalTokens} tokens（输入 ${u.promptTokens} / 输出 ${u.completionTokens}）\n` +
    `共 ${u.requests} 次请求${cost != null ? `\n约 $${cost.toFixed(4)}` : ''}\n` +
    (u.estimatedTokens ? `其中 ${u.estimatedTokens} tokens 为本地估算（接口未返回 usage）\n` : '') +
    '点此查看明细';
}

function bindEvents() {
  $('grabBtn').addEventListener('click', () => grabTweet(true));
  $('diagBtn').addEventListener('click', () => runDiagnose());
  $('generateBtn').addEventListener('click', () => generate());
  $('regenBtn').addEventListener('click', () => generate(true));
  $('ctxCloseBtn').addEventListener('click', () => {
    $('ctxCard').classList.add('hidden');
    lastContext = null;
  });
  $('debugCloseBtn').addEventListener('click', () => $('debugBox').classList.add('hidden'));
  $('debugCopyBtn').addEventListener('click', async (e) => {
    await copyText($('debugText').textContent || '');
    e.target.textContent = '已复制 ✓';
    setTimeout(() => (e.target.textContent = '复制'), 1600);
  });
  $('openOptionsBtn').addEventListener('click', () => chrome.runtime.openOptionsPage());

  $('tweetInput').addEventListener('input', updateCharHint);

  // 互动倾向胶囊
  $('stanceBar').addEventListener('click', async (e) => {
    const btn = e.target.closest('.tag');
    if (!btn) return;
    config.stance = btn.dataset.stance;
    syncStanceUI();
    await saveConfig();
  });

  // 生成条数
  $('countBar').addEventListener('click', async (e) => {
    const btn = e.target.closest('.tag');
    if (!btn) return;
    config.replyCount = Number(btn.dataset.count) || 3;
    syncStanceUI();
    await saveConfig();
  });

  // 用量芯片 → 打开设置页看明细
  $('usageChip').addEventListener('click', () => chrome.runtime.openOptionsPage());

  // 页面内容变化时提示可重新抓取
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'ROUTE_CHANGED') {
      setTip('页面已切换，点「抓取当前帖子」更新', false);
      autoGrab();
    }
    if (msg.type === 'REPLY_TARGET_CHANGED') {
      setTip('已锁定回复目标，点「抓取当前帖子」取回', false);
    }
  });
}

function syncStanceUI() {
  $('stanceBar')
    .querySelectorAll('.tag')
    .forEach((t) => t.classList.toggle('active', t.dataset.stance === config.stance));
  const s = STANCES[config.stance];
  $('stanceHint').textContent = s ? s.guide : '';

  // 条数
  const cnt = Number(config.replyCount) || 3;
  $('countBar')
    .querySelectorAll('.tag')
    .forEach((t) => t.classList.toggle('active', Number(t.dataset.count) === cnt));
  const c = REPLY_COUNTS.find((x) => x.value === cnt);
  $('countHint').textContent = c ? c.desc : '';
  $('generateBtn').textContent = `✨ 生成 ${cnt} 条回复`;
}

async function saveConfig() {
  await chrome.storage.local.set({ [STORAGE_KEY]: config });
}

// ---------- 抓取 ----------
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isXPage(url = '') {
  return /^https?:\/\/(www\.)?(x|twitter)\.com\//i.test(url);
}

async function autoGrab() {
  const tab = await getActiveTab();
  if (!tab || !isXPage(tab.url || '')) return;
  await grabTweet(false);
}

async function grabTweet(loud) {
  const tip = $('grabTip');
  try {
    const tab = await getActiveTab();
    if (!tab || !isXPage(tab.url || '')) {
      setTip('请切到 X 页面再用', true);
      return;
    }

    // 用 executeScript 直调页面里的提取器：
    // 不走消息通道，页面上残留的旧版 content script 抢不走响应；
    // 且每次执行的都是最新代码，扩展更新后不用刷新页面。
    const res = await callExtractor(tab.id, 'grab');

    if (!res || !res.success) {
      setTip(res?.error || '抓取失败，请手动粘贴', true);
      showDebug(res?.debug);
      return;
    }

    lastContext = res;
    $('tweetInput').value = res.text || '';
    updateCharHint();

    // 长文章提示：正文太长会截断后送给模型
    if (res.mainTweet?.isArticle && countChars(res.text || '') > 4000) {
      setTip(`长文章 ${countChars(res.text || '')} 字，生成时会保留开头结尾各一段`, false);
    }

    // 上下文卡片
    const mt = res.mainTweet;
    if (mt && mt.text) {
      $('ctxCard').classList.remove('hidden');
      $('ctxAuthor').textContent = mt.author || '';
      // 文章页：标题单独显示，正文摘要（长文会撑爆卡片）
      if (mt.isArticle) {
        $('ctxTitle').textContent = mt.title || '';
        $('ctxTitle').classList.remove('hidden');
        $('ctxText').textContent = truncate(res.text, 160);
      } else {
        $('ctxTitle').classList.add('hidden');
        $('ctxText').textContent = res.text;
      }
      const tagMap = { selection: '选中片段', reply: '回复目标', auto: '主帖' };
      $('ctxTag').textContent = mt.isArticle ? '长文章' : tagMap[res.source] || '主帖';
    } else {
      $('ctxCard').classList.add('hidden');
    }

    if (loud) {
      const map = { selection: '已抓取选中内容', reply: '已抓取回复目标', auto: '已抓取主帖' };
      setTip(mt?.isArticle ? '已抓取长文章正文' : map[res.source] || '已抓取', false);
    }
  } catch (e) {
    setTip('抓取异常：' + e.message, true);
  }
}

/**
 * 在目标标签页里执行 extractor.js 的某个方法并取回结果
 * 关键：每次都先注入最新代码，保证扩展更新后立即生效
 */
async function callExtractor(tabId, method, args = {}) {
  // 1) 注入最新 extractor（覆盖页面里可能存在的旧版本）
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['extractor.js'],
    });
  } catch (e) {
    throw new Error('无法注入脚本：' + e.message + '（请刷新 X 页面并确认扩展已启用）');
  }

  // 2) 直接调用并取返回值
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (m, a) => {
      try {
        const api = window.__XRC_EXTRACT__;
        if (!api || typeof api[m] !== 'function') {
          return { success: false, error: '提取器未就绪' };
        }
        return api[m](a);
      } catch (err) {
        return { success: false, error: '执行出错：' + err.message };
      }
    },
    args: [method, args],
  });

  const res = results && results[0] && results[0].result;
  if (!res) throw new Error('页面没有返回结果');
  return res;
}

function sendToTab(tabId, msg) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(res);
    });
  });
}

function setTip(msg, isError) {
  const el = $('grabTip');
  el.textContent = msg;
  el.classList.toggle('tip-error', !!isError);
  clearTimeout(el._t);
  el._t = setTimeout(() => {
    el.textContent = '';
  }, 4000);
}

function updateCharHint() {
  const n = countChars($('tweetInput').value.trim());
  const el = $('charHint');
  el.textContent = n ? `${n} 字` : '';
  el.classList.toggle('tip-warn', n > 0 && n > 600);
}

/** 截断长文本 */
function truncate(str = '', max = 160) {
  const s = String(str || '');
  if (s.length <= max) return s;
  return s.slice(0, max) + '…';
}

// ---------- 生成 ----------
async function generate(isRegen = false) {
  if (generating) return;
  const tweetText = $('tweetInput').value.trim();
  if (!tweetText) {
    showError('先抓取或粘贴帖子内容');
    return;
  }
  if (!config.apiKey) {
    showError('还没填 API Key，点右上角 ⚙ 去设置');
    return;
  }

  generating = true;
  $('loading').classList.remove('hidden');
  $('regenBtn').classList.add('hidden');
  $('generateBtn').textContent = isRegen ? '🔄 换一批…' : '✨ 生成中…';
  hideError();

  const systemPrompt = buildSystemPrompt(config);
  const userPrompt = buildUserPrompt(tweetText, lastContext?.replyContext?.text || '');

  try {
    const raw = await callAPI(systemPrompt, userPrompt);
    const results = parseResults(raw);
    lastResults = results;
    renderResults(results);
    $('regenBtn').classList.remove('hidden');
  } catch (e) {
    showError(e.message || '请求失败');
  } finally {
    generating = false;
    $('loading').classList.add('hidden');
    syncStanceUI(); // 恢复按钮文案（带条数）
  }
}

/**
 * 调用 OpenAI 兼容接口
 * - 支持 SSE 流式（体验更好：能看着字一个个出来）
 * - 流式失败自动降级为一次性返回
 * - 兼容 deepseek-reasoner（不支持 temperature）等特殊模型
 */
async function callAPI(systemPrompt, userPrompt) {
  const url = (config.apiEndpoint || '').trim();
  if (!url) throw new Error('API Endpoint 没填');

  const isReasoner = /reasoner|thinking|o1|o3/i.test(config.modelName || '');
  const body = {
    model: config.modelName || 'deepseek-chat',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    stream: !!config.streamEnabled,
  };
  if (!isReasoner) body.temperature = 0.9;
  body.max_tokens = 800;

  let resp;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
        ...(config.extraHeaders ? parseHeaders(config.extraHeaders) : {}),
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    // 典型的 CORS 拦截 —— 多数情况是接口不支持跨域，需要用户授权该域名
    const isCors = /Failed to fetch|NetworkError|Load failed/i.test(e.message || '');
    if (isCors) {
      const pattern = endpointToPattern(url);
      const granted = await hasPermissionFor(url);
      if (!granted && pattern) {
        throw new Error(
          `连不上 ${pattern}。这个接口可能不支持跨域调用，需要授权访问权限：` +
            `到设置页点「保存配置」授权，或点地址栏右侧扩展图标手动允许。`
        );
      }
    }
    throw new Error('网络请求失败：' + e.message);
  }

  if (!resp.ok) {
    let detail = '';
    try {
      const j = await resp.json();
      detail = j?.error?.message || j?.message || '';
    } catch (_) {
      detail = await resp.text().catch(() => '');
    }
    throw new Error(`接口报错 ${resp.status}${detail ? '：' + detail.slice(0, 200) : ''}`);
  }

  if (body.stream) {
    let text = '';
    let streamError = null;
    let usage = null;
    try {
      const r = await readSSE(resp);
      text = r.text;
      usage = r.usage;
    } catch (e) {
      streamError = e;
    }

    // 流式拿到内容 → 直接用（不要因为流式过程中出过小错就白跑一次）
    if (text && text.trim()) {
      await recordUsage({ usage, model: body.model, promptText: systemPrompt + userPrompt, completionText: text });
      return text;
    }

    // 流式没产出内容 → 用非流式重试一次（兼容不支持流式的接口）
    try {
      const retry = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
          ...(config.extraHeaders ? parseHeaders(config.extraHeaders) : {}),
        },
        body: JSON.stringify({ ...body, stream: false }),
      });
      if (!retry.ok) {
        let d = '';
        try {
          const j = await retry.json();
          d = j?.error?.message || '';
        } catch (_) {}
        throw new Error(`接口报错 ${retry.status}${d ? '：' + d.slice(0, 200) : ''}`);
      }
      const j = await retry.json();
      const content = j?.choices?.[0]?.message?.content || '';
      if (content) {
        await recordUsage({ usage: j?.usage, model: body.model, promptText: systemPrompt + userPrompt, completionText: content });
        return content;
      }
      throw new Error(streamError ? streamError.message : '接口返回内容为空');
    } catch (e) {
      if (e && /^接口报错/.test(e.message || '')) throw e;
      throw new Error(streamError ? streamError.message : e.message || '请求失败');
    }
  }

  const j = await resp.json();
  const content = j?.choices?.[0]?.message?.content || '';
  await recordUsage({ usage: j?.usage, model: body.model, promptText: systemPrompt + userPrompt, completionText: content });
  return content;
}

function parseHeaders(str) {
  try {
    const obj = JSON.parse(str);
    return obj && typeof obj === 'object' ? obj : {};
  } catch (_) {
    return {};
  }
}

/**
 * 读 SSE 流，边读边拼
 * 返回 { text, usage } —— usage 可能来自流中的 chunk，也可能为空
 */
async function readSSE(resp) {
  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let full = '';
  let usage = null;

  const handleChunk = (json) => {
    const delta =
      json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.message?.content ?? '';
    if (delta) full += delta;
    // 收集 usage：有的服务每 chunk 都带（增量），有的只在最后一个带（全量）
    if (json?.usage) {
      const u = readUsage(json);
      if (u) {
        // 取累计最大值，避免重复累加
        usage = {
          promptTokens: Math.max(usage?.promptTokens || 0, u.promptTokens),
          completionTokens: Math.max(usage?.completionTokens || 0, u.completionTokens),
          totalTokens: Math.max(usage?.totalTokens || 0, u.totalTokens),
        };
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t || !t.startsWith('data:')) continue;
      const data = t.slice(5).trim();
      if (data === '[DONE]') return { text: full, usage };
      try {
        handleChunk(JSON.parse(data));
      } catch (_) {
        /* 忽略解析不了的行 */
      }
    }
  }
  return { text: full, usage };
}

/** 记录一次请求的 token 用量，并刷新侧边栏显示 */
async function recordUsage({ usage, model, promptText, completionText }) {
  try {
    const next = await addUsage({ usage, model, promptText, completionText });
    updateUsageDisplay(next);
  } catch (_) {
    /* 统计失败不影响主流程 */
  }
}

// ---------- 渲染 ----------
function renderResults(results) {
  const box = $('results');
  box.innerHTML = '';
  if (!results.length) {
    box.innerHTML = '<div class="empty">没解析出内容，换个角度再试试</div>';
    return;
  }

  results.forEach((r, i) => {
    const card = document.createElement('div');
    card.className = 'card';

    const issues = detectToneIssues(r.text, AI_TONE_WORDS);
    const len = countChars(r.text);
    // 字数只做柔性提示：太短提醒（可能被截断），太长才重点提示
    const lenShort = len < LEN_MIN;
    const lenLong = len > LEN_MAX;

    card.innerHTML = `
      <div class="card-head">
        <span class="card-angle"></span>
        <span class="card-meta"></span>
      </div>
      <div class="card-text"></div>
      <div class="card-foot">
        <button class="mini-btn copy-btn">复制</button>
        <button class="mini-btn fill-btn">填入回复框</button>
        <span class="card-warn"></span>
      </div>
    `;
    // 用 textContent 赋值，避免模型输出的尖括号被当成 HTML
    card.querySelector('.card-angle').textContent = r.angle;
    card.querySelector('.card-text').textContent = r.text;

    const meta = card.querySelector('.card-meta');
    meta.textContent = `${len} 字`;
    if (lenLong) meta.classList.add('len-warn');
    else if (lenShort) meta.classList.add('len-soft');

    const warn = card.querySelector('.card-warn');
    if (issues.length) {
      const hard = issues.filter((x) => x.level === 'hard');
      const soft = issues.filter((x) => x.level !== 'hard');
      if (hard.length) {
        warn.textContent = `⚠ AI味：${hard.map((x) => x.word).join('、')}`;
        warn.classList.add('warn-on');
      } else if (soft.length) {
        warn.textContent = `留意：${soft.map((x) => x.word).join('、')}`;
        warn.classList.add('warn-soft');
      }
    }

    card.querySelector('.copy-btn').addEventListener('click', async (e) => {
      await copyText(r.text);
      e.target.textContent = '已复制 ✓';
      setTimeout(() => (e.target.textContent = '复制'), 1600);
    });

    card.querySelector('.fill-btn').addEventListener('click', (e) => {
      fillToComposer(r.text, e.target);
    });

    box.appendChild(card);
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    // 降级：临时 textarea + execCommand
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (__) {}
    document.body.removeChild(ta);
    return true;
  }
}

async function fillToComposer(text, btn) {
  const tab = await getActiveTab();
  if (!tab || !isXPage(tab.url || '')) {
    showError('请在 X 页面上使用');
    return;
  }
  const res = await callExtractor(tab.id, 'fill', {
    text,
    targetId: lastContext?.mainTweet?.id || null,
  });
  if (res?.success) {
    btn.textContent = '已填入 ✓';
    setTimeout(() => (btn.textContent = '填入回复框'), 1800);
  } else {
    showError(res?.error || '填入失败');
    if (res?.debug) showDebug(res.debug);
  }
}

function showError(msg) {
  const box = $('errorBox');
  box.textContent = msg;
  box.classList.remove('hidden');
  setTimeout(hideError, 6000);
}
function hideError() {
  $('errorBox').classList.add('hidden');
}

/**
 * 诊断：X 改版导致抓不到时，把真实 DOM 情况带出来
 * 用户复制这段发给我，我就能直接改选择器，不用来回猜
 */
async function runDiagnose() {
  const tip = $('grabTip');
  tip.textContent = '诊断中…';
  tip.classList.remove('tip-error');

  try {
    const tab = await getActiveTab();
    if (!tab || !isXPage(tab.url || '')) {
      tip.textContent = '请切到 X 页面再诊断';
      tip.classList.add('tip-error');
      return;
    }

    const res = await callExtractor(tab.id, 'diagnose');
    if (!res || !res.success) {
      tip.textContent = '诊断失败：' + (res?.error || '未知错误');
      tip.classList.add('tip-error');
      return;
    }

    showDebug(res.debug);
    tip.textContent = '报告已生成，复制发我';
  } catch (e) {
    tip.textContent = '诊断异常：' + e.message;
    tip.classList.add('tip-error');
  }
}

function showDebug(debug) {
  const box = $('debugBox');
  if (!debug) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  $('debugText').textContent = formatDebug(debug);
}

function formatDebug(d) {
  const lines = [];
  lines.push('页面: ' + (d.url || '未知'));
  lines.push('详情页: ' + (d.isDetailPage ? `是 (id=${d.detailId})` : '否'));
  lines.push('页面文本长度: ' + (d.bodyTextLen ?? '-') + (d.bodyTextLen < 50 ? '  ← 可能是登录墙/空白页' : ''));
  lines.push('');
  lines.push('【选择器命中情况】');
  const sc = d.strategyCounts || {};
  for (const [group, sels] of Object.entries(sc)) {
    const hits = Object.entries(sels).filter(([, n]) => n > 0);
    if (!hits.length) {
      lines.push(`${group}: 全部未命中`);
      continue;
    }
    lines.push(`${group}:`);
    for (const [sel, n] of hits) lines.push(`    ${n}x  ${sel}`);
  }

  // 结论：一眼看出问题在哪
  const arts = sc.articles ? Object.entries(sc.articles).filter(([, n]) => n > 0) : [];
  const txts = sc.texts ? Object.entries(sc.texts).filter(([, n]) => n > 0) : [];
  lines.push('');
  lines.push('【结论】');
  if (d.bodyTextLen < 50) {
    lines.push('页面几乎没有文本 → 可能是：① 没登录 ② X 挡住了访问 ③ 页面还没加载完');
    lines.push('先确认 Chrome 里这个 X 页面能正常看到推文，再来诊断。');
  } else if (!arts.length && !txts.length) {
    lines.push('页面有内容但一个推文节点都没找到 → X 又改了结构');
    lines.push('把下面的 lang 节点线索发我，我加新选择器。');
  } else if (arts.length && !txts.length) {
    lines.push('找到推文容器但找不到正文 → 正文选择器失效');
    lines.push('把 lang 节点线索发我。');
  } else {
    lines.push('选择器有命中，理论上应该能抓。');
    lines.push('如果还是失败，说明命中的是别的元素，把报告发我。');
  }

  lines.push('');
  lines.push('---- 前 3 条推文 ----');
  (d.samples || []).forEach((s, i) => {
    lines.push(`[${i + 1}] id=${s.statusId} @${s.handle} via=${s.textStrategy}`);
    lines.push('    ' + (s.textPreview || '(空)'));
  });

  // 正文候选分析 —— 抓错时最关键的一段
  if ((d.candidates || []).length) {
    lines.push('');
    lines.push('---- 正文候选（按得分排序，第一名就是被选中的）----');
    d.candidates.forEach((c, i) => {
      lines.push(
        `#${i + 1} 分${c.score} ${c.tag}${c.testid ? ' testid=' + c.testid : ''}` +
          `${c.inUserInfo ? ' [用户信息区]' : ''} len=${c.len}`
      );
      lines.push(`    via ${c.selector}`);
      if (c.cls) lines.push(`    class="${c.cls}"`);
      lines.push(`    ${c.text}`);
    });
  }

  if (d.skeleton) {
    lines.push('');
    lines.push('---- DOM 骨架（第一条推文）----');
    lines.push(d.skeleton);
  }

  if ((d.langNodes || []).length) {
    lines.push('');
    lines.push('---- 页面 lang 节点（新布局正文线索）----');
    d.langNodes.forEach((n) => {
      lines.push(`<${n.tag} lang=${n.lang} testid=${n.testid} class="${(n.className || '').slice(0, 70)}">`);
      lines.push('    ' + (n.text || ''));
    });
  }
  return lines.join('\n');
}
