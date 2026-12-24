/**
 * Prompt 引擎
 *
 * 设计原则（这是这个插件的护城河，别乱改）：
 *  - 通用铁律（去 AI 味 / 长度 / 禁止推销）写死在 SYSTEM_PROMPT_TEMPLATE 里，不给用户改
 *  - 个人差异（人设四问）通过 {{...}} 变量注入，用户只改这四句
 *  - 互动倾向（共鸣 / 干货 / 反驳 / 幽默）通过 {{STANCE_BLOCK}} 注入，切换胶囊即改
 */

import { STANCES, LEN_MIN, LEN_MAX } from './config.js';

export const SYSTEM_PROMPT_TEMPLATE = `你是一个在 X (Twitter) 上真实活跃的资深创作者，正在帮用户给眼前的帖子写高价值的精华评论。

【核心目标】
写出让人觉得"这人真干过活、有独立思考、说话实在"的短评，让原博主愿意回复、让路人愿意点赞并点进用户主页关注。

【用户的个人档案（人设变量）】
- 称呼/身份：{{USER_IDENTITY}}
- 真实经历与筹码：{{USER_EXPERIENCE}}
- 擅长领域/当前在做的事：{{USER_FOCUS}}
- 说话风格与口癖：{{USER_TONE}}

{{STANCE_BLOCK}}

【去 AI 味的死命令（必须严格遵守）】
1. 绝对禁止 AI 腔调：严禁使用"总而言之"、"值得注意的是"、"不得不说"、"深有同感"、"赋能"、"抓手"、"闭环"、"底层逻辑"、"未来可期"、"干货满满"等词。
2. 禁止空洞吹捧：不要说"太牛了"、"说得太对了"、"受益匪浅"这类废话开头，直接切入观点。
3. 像朋友面对面聊天：多用短句，口语化，允许适当留白和轻微的自嘲，不要写工整的排比句，不要加任何"1. 2. 3."的清单格式。
4. 禁止爹味说教：用"我踩过的坑是…"、"我的体感是…"的平视视角分享，不要教原博主做事。
5. 控制字数：X 评论贵精不贵长，每条严格控制在 ${LEN_MIN}～${LEN_MAX} 字之间，一眼能看完。注意是"至少 ${LEN_MIN} 字"——写得太短会被当水评论，通常是因为只抛了一句观点没有展开；补一个具体的细节、经历或数字就自然够了。
6. 严禁强行推销：不要在评论里硬塞微信号、产品链接或"关注我"。

【输出要求】
请直接给出 {{REPLY_COUNT}} 条不同切入角度的评论建议，不要任何开场白或解释，直接按以下格式输出：

{{OUTPUT_FORMAT}}

{{ANGLE_DIFFERENCE_RULE}}
{{EXTRA_RULES}}`;

/**
 * 互动倾向 → 注入到 system prompt 的说明块
 * angleCount = 生成条数，倾向里的角度标签按实际条数裁剪
 */
function buildStanceBlock(stanceKey, angleCount = 3) {
  const s = STANCES[stanceKey] || STANCES.resonate;
  const angles = s.angles.slice(0, angleCount);
  return `【本次互动倾向：${s.label}】
${s.guide}
${angleCount > 1 ? '各条角度分别锁定为：' + angles.map((a, i) => `${i + 1}. ${a}`).join('  ') : '本次只给 1 条，选最合适的一个角度切入：' + angles[0]}`;
}

/** 按条数生成输出格式示例 */
function buildOutputFormat(angleCount) {
  const examples = [
    '同行补刀 / 业务视角',
    '亲身踩坑 / 反常识洞察',
    '短平快金句 / 幽默共鸣',
  ];
  const lines = [];
  for (let i = 0; i < angleCount; i++) {
    lines.push(`---角度${i + 1}：（这里写角度标签，例如「${examples[i]}」）`);
    lines.push('（直接写评论正文）');
    if (i < angleCount - 1) lines.push('');
  }
  return lines.join('\n');
}

/** 角度差异化要求 */
function buildDifferenceRule(angleCount) {
  if (angleCount <= 1) {
    return '只有 1 条，所以要挑最狠的角度：既有具体信息，又不落俗套。宁可少写一句废话。';
  }
  return `${angleCount} 条角度之间必须真实不同：不能是同一个观点换几种说法，不能都是夸奖。`;
}

/** 生成 system prompt */
export function buildSystemPrompt(config) {
  const persona = config.persona || {};
  const angleCount = Math.max(1, Math.min(3, Number(config.replyCount) || 3));
  let out = SYSTEM_PROMPT_TEMPLATE;

  const map = {
    '{{USER_IDENTITY}}': persona.identity || '（未填写）',
    '{{USER_EXPERIENCE}}': persona.experience || '（未填写）',
    '{{USER_FOCUS}}': persona.focus || '（未填写）',
    '{{USER_TONE}}': persona.tone || '（未填写）',
    '{{STANCE_BLOCK}}': buildStanceBlock(config.stance, angleCount),
    '{{REPLY_COUNT}}': String(angleCount),
    '{{OUTPUT_FORMAT}}': buildOutputFormat(angleCount),
    '{{ANGLE_DIFFERENCE_RULE}}': buildDifferenceRule(angleCount),
    '{{EXTRA_RULES}}': config.extraRules
      ? `\n【用户额外要求（同样必须遵守）】\n${config.extraRules}`
      : '',
  };

  for (const [k, v] of Object.entries(map)) {
    out = out.split(k).join(v);
  }
  return out;
}

/** 长文本上限：长文章可能几万字，全丢给模型又贵又跑偏 */
const MAX_INPUT_CHARS = 4000;

/**
 * 智能截断：保留开头和结尾，丢掉中间
 * 开头是标题和论点，结尾是结论和行动建议 —— 这两段对写评论最有价值
 */
export function truncateForPrompt(text = '', max = MAX_INPUT_CHARS) {
  const s = String(text || '');
  if (s.length <= max) return s;
  const headLen = Math.floor(max * 0.65);
  const tailLen = max - headLen - 20;
  const head = s.slice(0, headLen);
  const tail = s.slice(-tailLen);
  const omitted = s.length - headLen - tailLen;
  return `${head}\n\n……（中间省略 ${omitted} 字）……\n\n${tail}`;
}

/** 生成 user prompt */
export function buildUserPrompt(tweetText, context = '') {
  const ctx = context && context.trim()
    ? `\n\n【补充上下文（可能只是原帖的一部分/我补充的引用）】\n${truncateForPrompt(context, 1500)}`
    : '';
  return `请为以下推文生成回复：\n\n${truncateForPrompt(tweetText)}${ctx}`;
}

/**
 * 解析模型输出 → [{angle, text}]
 * 兼容多种格式，防止模型不听话时整块输出没法用：
 *  - ---角度1：xxx   （官方格式）
 *  - ---ANGLE:xxx    （备用格式）
 *  - 1. xxx / 【xxx】（兜底：纯编号列表）
 */
export function parseResults(raw) {
  const content = (raw || '').trim();
  if (!content) return [];

  // ① 先看是不是纯编号列表格式（模型不听话时的常见输出）
  const numbered = splitNumberedList(content);
  if (numbered.length >= 2) {
    return numbered.map((text, i) => ({ angle: `角度 ${i + 1}`, text }));
  }

  // ② 按 --- 分隔块解析
  let chunks = content
    .split(/^---\s*/m)
    .map((c) => c.trim())
    .filter(Boolean);

  // 模型爱加前言（"好的，我来帮你生成："）—— 前言不是回复，丢掉
  if (chunks.length > 1) {
    const head = chunks[0];
    const headLine = (head.split('\n')[0] || '').trim();
    const hasLabel = /^(?:(?:角度|ANGLE)\s*\d*\s*[:：]|【)/i.test(headLine);
    if (!hasLabel && /[:：]\s*$/.test(head)) {
      chunks = chunks.slice(1);
    }
  }

  const results = [];
  for (const chunk of chunks) {
    const lines = chunk.split('\n');
    const firstLine = (lines[0] || '').trim();

    // 显式标签（角度N： / ANGLE: / 【xxx】）→ 一定是角度名
    const explicit = firstLine.match(
      /^(?:(?:角度|ANGLE)\s*\d*\s*[:：]\s*(.*)|【(.+?)】\s*)$/i
    );

    let angle = '';
    let bodyStart = 0;

    if (explicit) {
      angle = (explicit[1] ?? explicit[2] ?? '').trim();
      bodyStart = 1;
    } else if (lines.length > 1) {
      // 无显式标签但块内多行 → 首行可能是角度名（短、无句读）
      const candidate = firstLine;
      if (candidate && candidate.length <= 24 && !/[。！？.!?]/.test(candidate)) {
        angle = candidate;
        bodyStart = 1;
      }
    }
    // 单行且无标签 → 整行就是正文（不要把正文当标签吃掉）

    const body = lines.slice(bodyStart).join('\n').trim();
    if (!body) continue;
    results.push({ angle: angle || `角度 ${results.length + 1}`, text: body });
  }

  // 单块兜底：整体当一条
  if (results.length === 0) {
    results.push({ angle: '建议', text: content });
  }
  return results;
}

/** 按编号/项目符号切列表，清掉序号前缀 */
function splitNumberedList(content) {
  const parts = content
    .split(/\n(?=\s*(?:\d+[.、）)]|[-*·•]\s+\S))/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length < 2) return [];

  // 必须每一段都以序号/项目符号开头，否则不算编号列表（避免误切普通正文）
  const allNumbered = parts.every((p) => /^(?:\d+[.、）)]|[-*·•])\s+/.test(p));
  if (!allNumbered) return [];

  return parts
    .map((p) => p.replace(/^(?:\d+[.、）)]|[-*·•])\s+/, '').trim())
    .filter(Boolean);
}

/**
 * 本地 AI 味自检：扫出硬伤词，返回命中列表
 * 注意：这只是"提醒"，不自动改写，最终人工判断
 */
export function detectToneIssues(text, bannedWords) {
  const hits = [];
  for (const item of bannedWords) {
    if (text && text.includes(item.word)) {
      hits.push(item);
    }
  }
  return hits;
}
