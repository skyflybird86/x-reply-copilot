/**
 * API 层测试 —— 请求体格式、SSE 流式、错误处理
 * 用本地 mock server，不需要真实 API Key
 */
import http from 'http';
import { createAssert } from './helpers.mjs';

const t = createAssert();
const PORT = 18980;

let lastReq = null;
let mode = 'sse';

const srv = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    lastReq = { headers: req.headers, body: JSON.parse(body || '{}') };
    if (req.url.includes('/error')) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: 'Incorrect API key provided' } }));
    }
    const text = '---角度1：同行补刀\n给零售做 Agent 落地，返工最多的不是模型，是数据口径对不齐。';
    if (mode === 'sse') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunks = text.match(/[\s\S]{1,20}/g) || [];
      let i = 0;
      const timer = setInterval(() => {
        if (i >= chunks.length) {
          clearInterval(timer);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: chunks[i++] } }] }) + '\n\n');
      }, 5);
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: text } }] }));
    }
  });
});
await new Promise((r) => srv.listen(PORT, r));

// 复刻 sidepanel.js 的 readSSE + 请求逻辑
async function readSSE(resp) {
  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let full = '';
  let usage = null;
  const handleChunk = (json) => {
    const delta = json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.message?.content ?? '';
    if (delta) full += delta;
    if (json?.usage) {
      usage = {
        promptTokens: Math.max(usage?.promptTokens || 0, json.usage.prompt_tokens || 0),
        completionTokens: Math.max(usage?.completionTokens || 0, json.usage.completion_tokens || 0),
        totalTokens: Math.max(usage?.totalTokens || 0, json.usage.total_tokens || 0),
      };
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const tt = line.trim();
      if (!tt || !tt.startsWith('data:')) continue;
      const data = tt.slice(5).trim();
      if (data === '[DONE]') return { text: full, usage };
      try { handleChunk(JSON.parse(data)); } catch (_) {}
    }
  }
  return { text: full, usage };
}

async function callAPI(payload, stream) {
  const resp = await fetch(`http://127.0.0.1:${PORT}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sk-test' },
    body: JSON.stringify({ ...payload, stream }),
  });
  if (!resp.ok) {
    let d = '';
    try { const j = await resp.json(); d = j?.error?.message || ''; } catch (_) {}
    throw new Error(`接口报错 ${resp.status}${d ? '：' + d.slice(0, 200) : ''}`);
  }
  if (stream) {
    const r = await readSSE(resp);
    return r.text;
  }
  const j = await resp.json();
  return j?.choices?.[0]?.message?.content || '';
}

const basePayload = {
  model: 'deepseek-chat',
  messages: [
    { role: 'system', content: '你是系统提示' },
    { role: 'user', content: '请为以下推文生成回复：\n\n测试推文' },
  ],
  temperature: 0.9,
  max_tokens: 800,
};

console.log('\n【1】SSE 流式');
{
  const text = await callAPI(basePayload, true);
  t.check('内容完整拼接', text.includes('数据口径对不齐'), JSON.stringify(text?.slice(0, 60)));
}

console.log('\n【2】请求体格式');
{
  await callAPI(basePayload, true);
  t.check('model 字段', lastReq.body.model === 'deepseek-chat');
  t.check('messages 双角色', lastReq.body.messages.length === 2 && lastReq.body.messages[0].role === 'system');
  t.check('stream=true 已传', lastReq.body.stream === true);
  t.check('temperature 已传', lastReq.body.temperature === 0.9);
  t.check('max_tokens 已传', lastReq.body.max_tokens === 800);
  t.check('Authorization 头', lastReq.headers.authorization === 'Bearer sk-test');
  t.check('Content-Type 头', lastReq.headers['content-type'] === 'application/json');
}

console.log('\n【3】非流式');
{
  mode = 'nostream';
  const text = await callAPI(basePayload, false);
  t.check('非流式拿到内容', text.includes('数据口径对不齐'));
}

console.log('\n【4】错误处理');
{
  try {
    await fetch(`http://127.0.0.1:${PORT}/error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then(async (r) => {
      if (!r.ok) {
        let d = '';
        try { const j = await r.json(); d = j?.error?.message || ''; } catch (_) {}
        throw new Error(`接口报错 ${r.status}${d ? '：' + d.slice(0, 200) : ''}`);
      }
    });
    t.check('应该抛错但没抛', false);
  } catch (e) {
    t.check('状态码透出', e.message.includes('401'), e.message);
    t.check('接口报错文案透出', e.message.includes('Incorrect API key'), e.message);
  }
}

console.log('\n【5】reasoner 模型不带 temperature');
{
  const isReasoner = /reasoner|thinking|o1|o3/i.test('deepseek-reasoner');
  t.check('识别为 reasoner', isReasoner);
  const body = { model: 'deepseek-reasoner', messages: basePayload.messages };
  if (!isReasoner) body.temperature = 0.9;
  t.check('未传 temperature', body.temperature === undefined);
}

console.log('\n【6】流式 usage 收集');
{
  mode = 'sse';
  const resp = await fetch(`http://127.0.0.1:${PORT}/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  const r = await readSSE(resp);
  t.check('无 usage 时返回 null', r.usage === null, JSON.stringify(r.usage));
}

srv.close();
process.exit(t.summary());
