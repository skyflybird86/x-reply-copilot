/**
 * Token 用量统计测试
 */
import { ROOT, createAssert } from './helpers.mjs';
import path from 'path';
import { pathToFileURL } from 'url';

const t = createAssert();

// mock chrome.storage
const mem = {};
globalThis.chrome = {
  storage: {
    local: {
      get: async (k) => {
        let out = {};
        if (Array.isArray(k)) k.forEach((kk) => { if (mem[kk] !== undefined) out[kk] = mem[kk]; });
        else out = { ...mem };
        return out;
      },
      set: async (o) => { Object.assign(mem, o); },
    },
  },
};

const u = await import(pathToFileURL(path.join(ROOT, 'shared/usage.js')).href);

console.log('\n【1】读 usage 字段');
{
  const a = u.readUsage({ usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } });
  t.check('标准字段', a?.totalTokens === 150, JSON.stringify(a));
  const b = u.readUsage({ usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } });
  t.check('camelCase', b?.totalTokens === 15, JSON.stringify(b));
  const c = u.readUsage({ usage: { input_tokens: 7, output_tokens: 3 } });
  t.check('input/output 命名', c?.totalTokens === 10, JSON.stringify(c));
  t.check('裸 usage 对象', u.readUsage({ promptTokens: 1, completionTokens: 2, totalTokens: 3 })?.totalTokens === 3);
  t.check('无 usage 返回 null', u.readUsage({}) === null);
  t.check('undefined 返回 null', u.readUsage(undefined) === null);
}

console.log('\n【2】累加');
{
  await u.resetUsage();
  await u.addUsage({ usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }, model: 'deepseek-chat' });
  await u.addUsage({ usage: { prompt_tokens: 200, completion_tokens: 100, total_tokens: 300 }, model: 'deepseek-chat' });
  const total = await u.getUsage();
  t.check('2 次请求 = 450 tokens', total.totalTokens === 450, JSON.stringify(total));
  t.check('请求数 = 2', total.requests === 2);
  t.check('记录了模型', total.lastModel === 'deepseek-chat');
  t.check('输入输出分别累加', total.promptTokens === 300 && total.completionTokens === 150,
    JSON.stringify(total));
}

console.log('\n【3】无 usage 时本地估算');
{
  await u.resetUsage();
  await u.addUsage({ usage: null, model: 'm', promptText: '这是一段中文测试文本用来估算 token 数量', completionText: '短回复' });
  const total = await u.getUsage();
  t.check('估算计入总量', total.totalTokens > 0, JSON.stringify(total));
  t.check('标记了估算量', total.estimatedTokens > 0, String(total.estimatedTokens));
}

console.log('\n【4】费用估算');
{
  const cost = u.estimateCost({ promptTokens: 1000000, completionTokens: 1000000 }, 'deepseek-chat');
  t.check('deepseek 1M+1M = $0.42', Math.abs(cost - 0.42) < 0.01, String(cost));
  t.check('未知模型返回 null', u.estimateCost({ promptTokens: 100, completionTokens: 100 }, 'unknown-model') === null);
}

console.log('\n【5】格式化');
{
  t.check('0', u.formatTokens(0) === '0');
  t.check('999', u.formatTokens(999) === '999');
  t.check('1500 → 1.5K', u.formatTokens(1500) === '1.5K');
  t.check('2500000 → 2.5M', u.formatTokens(2500000) === '2.5M');
}

console.log('\n【6】清零');
{
  await u.addUsage({ usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, model: 'm' });
  await u.resetUsage();
  const after = await u.getUsage();
  t.check('清零后归零', after.totalTokens === 0 && after.requests === 0, JSON.stringify(after));
}

delete globalThis.chrome;
process.exit(t.summary());
