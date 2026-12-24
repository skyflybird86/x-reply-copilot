/**
 * Token 用量统计
 *
 * 目的：让用户知道花了多少钱 / 用了多少 token。
 * 数据来源：API 响应的 usage 字段（OpenAI 格式兼容）
 *  - 非流式：json.usage
 *  - 流式：每个 chunk 里可能有 usage（需累加），最后一个 chunk 通常带完整值
 *
 * 注意：有些服务（如部分中转站）不返回 usage，这时用本地估算兜底。
 */

import { USAGE_KEY } from './config.js';

/** 空统计 */
export function emptyUsage() {
  return {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    lastModel: '',
    lastAt: 0,
  };
}

/**
 * 本地估算 token 数（当 API 不返回 usage 时兜底）
 * 中文约 1 字 ≈ 0.6 token，英文约 1 词 ≈ 1.3 token
 * 粗略但比没有强
 */
export function estimateTokens(text = '') {
  const s = String(text);
  const cjk = (s.match(/[一-龥]/g) || []).length;
  const other = s.length - cjk;
  return Math.ceil(cjk * 0.6 + other * 0.25);
}

/**
 * 从响应对象里读 usage（兼容各种字段命名与嵌套层级）
 *
 * 支持两种入参：
 *  - 完整响应：{ usage: { prompt_tokens, ... } }
 *  - 裸 usage：{ prompt_tokens, ... }
 */
export function readUsage(obj) {
  if (!obj) return null;
  // 如果本身就是 usage 对象（没有嵌套），直接用它
  const u = obj.usage || obj.token_usage || obj.usageMetadata || obj;

  const prompt = Number(
    u.prompt_tokens ?? u.promptTokens ?? u.input_tokens ?? u.inputTokens ?? 0
  );
  const completion = Number(
    u.completion_tokens ?? u.completionTokens ?? u.output_tokens ?? u.outputTokens ?? 0
  );
  // 注意：?? 和 || 不能直接混用，必须加括号（否则语法错误）
  const total = Number(
    u.total_tokens ?? u.totalTokens ?? (prompt + completion || 0)
  );

  if (!prompt && !completion && !total) return null;
  return { promptTokens: prompt, completionTokens: completion, totalTokens: total };
}

/** 累加一次请求的用量到总账 */
export async function addUsage({ usage, model, promptText, completionText }) {
  let increment = readUsage(usage);

  // API 没给 usage → 本地估算
  if (!increment) {
    const p = estimateTokens(promptText);
    const c = estimateTokens(completionText);
    increment = {
      promptTokens: p,
      completionTokens: c,
      totalTokens: p + c,
      estimated: true,
    };
  }

  const stored = await chrome.storage.local.get(USAGE_KEY);
  const cur = stored[USAGE_KEY] || emptyUsage();

  const next = {
    requests: (cur.requests || 0) + 1,
    promptTokens: (cur.promptTokens || 0) + increment.promptTokens,
    completionTokens: (cur.completionTokens || 0) + increment.completionTokens,
    totalTokens: (cur.totalTokens || 0) + increment.totalTokens,
    estimatedTokens: (cur.estimatedTokens || 0) + (increment.estimated ? increment.totalTokens : 0),
    lastModel: model || cur.lastModel || '',
    lastAt: Date.now(),
  };

  await chrome.storage.local.set({ [USAGE_KEY]: next });
  return next;
}

/** 读取总用量 */
export async function getUsage() {
  const stored = await chrome.storage.local.get(USAGE_KEY);
  return stored[USAGE_KEY] || emptyUsage();
}

/** 清空用量统计 */
export async function resetUsage() {
  await chrome.storage.local.set({ [USAGE_KEY]: emptyUsage() });
  return emptyUsage();
}

/**
 * 粗略估算费用（美元）
 * 单价按每百万 token 计，不同服务差异很大，这里给个粗略参考
 */
export function estimateCost(usage, model = '') {
  const PRICES = {
    'deepseek-chat': { in: 0.14, out: 0.28 },
    'deepseek-reasoner': { in: 0.55, out: 2.19 },
    'gpt-4o-mini': { in: 0.15, out: 0.6 },
    'gpt-4o': { in: 2.5, out: 10 },
    'gemini-2.0-flash': { in: 0.1, out: 0.4 },
    'qwen2.5-7b-instruct': { in: 0.07, out: 0.14 },
    'moonshot-v1-8k': { in: 0.2, out: 2 },
  };
  const key = Object.keys(PRICES).find((k) => model.toLowerCase().includes(k));
  if (!key) return null;
  const p = PRICES[key];
  return (
    ((usage.promptTokens || 0) / 1e6) * p.in +
    ((usage.completionTokens || 0) / 1e6) * p.out
  );
}

/** 格式化 token 数（1234 → 1.2K） */
export function formatTokens(n = 0) {
  const v = Number(n) || 0;
  if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
  if (v >= 1000) return (v / 1000).toFixed(1) + 'K';
  return String(v);
}
