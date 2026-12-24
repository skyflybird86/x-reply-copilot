/**
 * 配置页逻辑
 */

import {
  STORAGE_KEY,
  DEFAULT_CONFIG,
  DEFAULT_PERSONA,
  API_PRESETS,
  PERSONA_PRESETS,
} from './shared/config.js';
import { buildSystemPrompt } from './shared/prompt.js';
import {
  requestPermissionFor,
  revokePermissionFor,
  listGrantedOrigins,
  revokeAllExtra,
  hasPermissionFor,
  endpointToPattern,
} from './shared/permissions.js';
import { getUsage, resetUsage, estimateCost, formatTokens } from './shared/usage.js';

const $ = (id) => document.getElementById(id);

let config = { ...DEFAULT_CONFIG, persona: { ...DEFAULT_PERSONA } };

document.addEventListener('DOMContentLoaded', async () => {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  if (stored[STORAGE_KEY]) {
    config = {
      ...DEFAULT_CONFIG,
      ...stored[STORAGE_KEY],
      persona: { ...DEFAULT_PERSONA, ...(stored[STORAGE_KEY].persona || {}) },
    };
  }
  fillUI();
  buildPresetList();
  buildPersonaPresetList();
  bind();
  refreshPermissionList();
  refreshUsage();
});

/** 填人设模板下拉 */
function buildPersonaPresetList() {
  const sel = $('personaPreset');
  PERSONA_PRESETS.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', () => {
    const preset = PERSONA_PRESETS.find((p) => p.id === sel.value);
    if (!preset) return;
    $('presetDesc').textContent = preset.desc || '';
    if (preset.persona) {
      // 应用模板内容
      $('pIdentity').value = preset.persona.identity;
      $('pExperience').value = preset.persona.experience;
      $('pFocus').value = preset.persona.focus;
      $('pTone').value = preset.persona.tone;
      config.personaPresetId = preset.id;
      updatePreview();
      setTip('模板已套用，可以在下面改。改完记得点保存。');
    } else {
      $('presetDesc').textContent = preset.desc || '';
      setTip('保留你当前填写的内容');
    }
    // 展开编辑区，方便用户看到并修改
    $('personaEditBox').open = true;
  });
}

function fillUI() {
  $('apiEndpoint').value = config.apiEndpoint || '';
  $('apiKey').value = config.apiKey || '';
  $('modelName').value = config.modelName || '';
  $('extraHeaders').value = config.extraHeaders || '';
  $('streamEnabled').checked = config.streamEnabled !== false;
  $('pIdentity').value = config.persona.identity || '';
  $('pExperience').value = config.persona.experience || '';
  $('pFocus').value = config.persona.focus || '';
  $('pTone').value = config.persona.tone || '';
  $('extraRules').value = config.extraRules || '';

  // 选中当前人设模板
  const presetId = config.personaPresetId || 'custom';
  if ($('personaPreset')) $('personaPreset').value = presetId;
  const preset = PERSONA_PRESETS.find((p) => p.id === presetId);
  if ($('presetDesc')) {
    $('presetDesc').textContent = preset ? preset.desc : '';
  }

  updatePreview();
}

function buildPresetList() {
  const sel = $('presetSelect');
  API_PRESETS.forEach((p, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = p.name;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', () => {
    const p = API_PRESETS[Number(sel.value)];
    if (!p) return;
    $('apiEndpoint').value = p.endpoint;
    $('modelName').value = p.model;
    setTip('已填入预设，记得填 Key 再保存');
  });
}

function bind() {
  $('saveBtn').addEventListener('click', save);
  $('grantPermBtn').addEventListener('click', async () => {
    const cfg = collect();
    const r = await requestPermissionFor(cfg.apiEndpoint);
    if (r.ok) {
      setTip('✓ 权限已授予');
      await refreshPermissionList();
    } else {
      setTip(r.error);
      $('saveTip').className = 'opt-tip tip-error';
    }
  });
  $('revokeAllBtn').addEventListener('click', async () => {
    const n = await revokeAllExtra();
    setTip(n ? `已撤销 ${n} 个接口权限` : '当前没有额外的接口权限');
    await refreshPermissionList();
  });
  $('resetPersonaBtn').addEventListener('click', () => {
    $('pIdentity').value = DEFAULT_PERSONA.identity;
    $('pExperience').value = DEFAULT_PERSONA.experience;
    $('pFocus').value = DEFAULT_PERSONA.focus;
    $('pTone').value = DEFAULT_PERSONA.tone;
    setTip('人设已重置，点保存生效');
  });

  $('toggleKeyBtn').addEventListener('click', () => {
    const inp = $('apiKey');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $('toggleKeyBtn').textContent = show ? '隐藏' : '显示';
  });

  $('exportPersonaBtn').addEventListener('click', exportPersona);
  $('importPersonaBtn').addEventListener('click', () => $('importFileInput').click());
  $('importFileInput').addEventListener('change', importPersona);

  $('testBtn').addEventListener('click', testConnection);

  ['apiEndpoint', 'modelName', 'pIdentity', 'pExperience', 'pFocus', 'pTone', 'extraRules'].forEach(
    (id) => $(id).addEventListener('input', updatePreview)
  );
  $('apiEndpoint').addEventListener('input', refreshPermissionList);

  // 人设被手动改动 → 标记为"自定义"（不再声称用的是模板）
  ['pIdentity', 'pExperience', 'pFocus', 'pTone'].forEach((id) => {
    $(id).addEventListener('input', () => {
      if (config.personaPresetId && config.personaPresetId !== 'custom') {
        config.personaPresetId = 'custom';
        if ($('personaPreset')) $('personaPreset').value = 'custom';
        if ($('presetDesc')) {
          $('presetDesc').textContent = '你已手动修改，当前为「自定义」。';
        }
      }
      updatePreview();
    });
  });

  $('resetUsageBtn').addEventListener('click', async () => {
    await resetUsage();
    await refreshUsage();
    setTip('用量统计已清零');
  });
}

/** 刷新 token 用量面板 */
async function refreshUsage() {
  const u = await getUsage();
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };

  set('uTotal', formatTokens(u.totalTokens));
  set('uPrompt', formatTokens(u.promptTokens));
  set('uCompletion', formatTokens(u.completionTokens));
  set('uRequests', String(u.requests || 0));
  set('uModel', u.lastModel || '—');

  const cost = estimateCost(u, u.lastModel || config.modelName);
  set('uCost', cost != null ? `约 $${cost.toFixed(4)}` : '未知（该模型无参考价）');

  if (u.lastAt) {
    const d = new Date(u.lastAt);
    set('uLast', `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  } else {
    set('uLast', '—');
  }

  const note = $('uNote');
  if (note) {
    note.textContent = u.estimatedTokens
      ? `其中 ${u.estimatedTokens} tokens 为本地估算（你的接口不返回 usage 字段）。估算方式：中文约 0.6 token/字。`
      : '用量数据来自接口返回的 usage 字段。';
  }
}

/** 刷新权限状态显示 */
async function refreshPermissionList() {
  const endpoint = $('apiEndpoint').value.trim();
  const el = $('permApiState');
  if (!el) return;
  if (!endpoint) {
    el.textContent = '未填写 Endpoint';
    el.className = 'perm-state';
    return;
  }
  const pattern = endpointToPattern(endpoint);
  const granted = await hasPermissionFor(endpoint);
  el.textContent = granted
    ? `✓ 已授予（${pattern}）`
    : `未授予（需要 ${pattern}）`;
  el.className = granted ? 'perm-ok' : 'perm-state';
}

function collect() {
  return {
    ...config,
    apiEndpoint: $('apiEndpoint').value.trim(),
    apiKey: $('apiKey').value.trim(),
    modelName: $('modelName').value.trim(),
    extraHeaders: $('extraHeaders').value.trim(),
    streamEnabled: $('streamEnabled').checked,
    extraRules: $('extraRules').value.trim(),
    personaPresetId: $('personaPreset')?.value || config.personaPresetId || 'custom',
    persona: {
      identity: $('pIdentity').value.trim(),
      experience: $('pExperience').value.trim(),
      focus: $('pFocus').value.trim(),
      tone: $('pTone').value.trim(),
    },
  };
}

async function save() {
  const prevEndpoint = config.apiEndpoint;
  config = collect();

  // 先存配置 —— 用户填的内容不能白填
  await chrome.storage.local.set({ [STORAGE_KEY]: config });

  // 换接口了 → 撤掉旧接口的权限
  if (prevEndpoint && prevEndpoint !== config.apiEndpoint) {
    await revokePermissionFor(prevEndpoint);
  }

  updatePreview();
  await refreshPermissionList();

  // 主流 API（DeepSeek/OpenAI/硅基流动/OpenRouter/Gemini）都支持 CORS，
  // 不需要 host permission 就能直连 → 默认不打扰用户
  // 只有自建服务/老版本 Ollama 这类不支持 CORS 的才需要额外授权
  const granted = await hasPermissionFor(config.apiEndpoint);
  if (granted) {
    setTip('✓ 已保存');
    return;
  }

  const perm = await requestPermissionFor(config.apiEndpoint);
  if (perm.ok) {
    setTip('✓ 已保存，并已授权接口访问');
    await refreshPermissionList();
  } else {
    setTip('✓ 配置已保存' + (perm.timeout ? '' : '（未获得接口权限，多数主流 API 无需授权也能用）'));
    $('saveTip').className = 'opt-tip';
  }
}

function setTip(msg) {
  const el = $('saveTip');
  el.textContent = msg;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.textContent = ''), 3000);
}

function updatePreview() {
  try {
    $('promptPreview').textContent = buildSystemPrompt(collect());
  } catch (e) {
    $('promptPreview').textContent = '（预览失败：' + e.message + '）';
  }
}

function exportPersona() {
  const data = { persona: collect().persona, extraRules: collect().extraRules };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'x-reply-persona.json';
  a.click();
  URL.revokeObjectURL(a.href);
  setTip('已导出');
}

function importPersona(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const p = data.persona || data;
      if (p.identity) $('pIdentity').value = p.identity;
      if (p.experience) $('pExperience').value = p.experience;
      if (p.focus) $('pFocus').value = p.focus;
      if (p.tone) $('pTone').value = p.tone;
      if (data.extraRules) $('extraRules').value = data.extraRules;
      updatePreview();
      setTip('已导入，点保存生效');
    } catch (err) {
      setTip('导入失败：' + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

async function testConnection() {
  const tip = $('testTip');
  const cfg = collect();
  if (!cfg.apiKey) {
    tip.textContent = '先填 API Key';
    tip.className = 'opt-tip tip-error';
    return;
  }
  tip.textContent = '测试中…';
  tip.className = 'opt-tip';

  // 先直连（多数主流 API 支持 CORS，无需授权）
  try {
    const resp = await fetch(cfg.apiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.modelName,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 5,
      }),
    });
    if (resp.ok) {
      tip.textContent = '✓ 连通正常';
      tip.className = 'opt-tip tip-ok';
      return;
    }
    let d = '';
    try {
      const j = await resp.json();
      d = j?.error?.message || '';
    } catch (_) {}
    tip.textContent = `✗ ${resp.status}${d ? '：' + d.slice(0, 120) : ''}`;
    tip.className = 'opt-tip tip-error';
  } catch (err) {
    // 直连失败 → 可能是 CORS，需要授权
    const isCors = /Failed to fetch|NetworkError|Load failed/i.test(err.message || '');
    if (isCors) {
      tip.textContent = '直连被拦截，可能需要授权该域名权限…';
      const perm = await requestPermissionFor(cfg.apiEndpoint);
      if (perm.ok) {
        tip.textContent = '✓ 已授权，再点一次测试';
        tip.className = 'opt-tip tip-ok';
        await refreshPermissionList();
      } else {
        tip.textContent = '✗ ' + (perm.error || err.message);
        tip.className = 'opt-tip tip-error';
      }
      return;
    }
    tip.textContent = '✗ ' + err.message;
    tip.className = 'opt-tip tip-error';
  }
}
