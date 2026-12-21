/**
 * 权限管理 —— 按需申请 API 域名的 host 权限
 *
 * 为什么要这么做：
 *   manifest 里如果写死通配的 https 域名，Chrome Web Store 会标记为"广泛站点访问"，
 *   触发人工深度审核（可能拖到几周），而且用户安装时会看到 scary permission 警告。
 *   改成 optional_host_permissions 后：安装只申请 x.com，
 *   用户填 API Endpoint 时再按需申请那一个域名的权限 —— 通过率高得多。
 */

const STORAGE_KEY = 'xrc_config';

/** 从 Endpoint 提取 origin 形式的权限模式 */
export function endpointToPattern(endpoint) {
  const raw = String(endpoint || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    return `${u.protocol}//${u.host}/*`;
  } catch (_) {
    return null;
  }
}

/**
 * 检查某 Endpoint 是否已有 host 权限
 */
export async function hasPermissionFor(endpoint) {
  const pattern = endpointToPattern(endpoint);
  if (!pattern) return false;
  try {
    return await chrome.permissions.contains({ origins: [pattern] });
  } catch (_) {
    return false;
  }
}

/**
 * 实测结论（Chrome 真实行为）：
 *   - 支持 CORS 的 API（DeepSeek / OpenAI / 硅基流动 / OpenRouter / Gemini 全部支持）
 *     → 扩展页面可以直连，**不需要 host permission**
 *   - 不支持 CORS 的 API（部分自建服务、Ollama 老版本）
 *     → 没有 host permission 会被浏览器拦截
 *
 * 所以策略是：先直连，失败了再申请权限。这样安装时保持干净，
 * 审核通过率高；只有真正需要的用户才会拿到额外权限。
 */
export async function tryDirectFetch(endpoint, options = {}) {
  const { timeout = 60000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey || ''}`,
        ...(options.extraHeaders || {}),
      },
      body: JSON.stringify(options.body || {}),
      signal: controller.signal,
    });
    return { ok: true, status: resp.status, resp };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 为 Endpoint 申请 host 权限
 * 必须在用户手势（点击保存/测试）里调用，否则 Chrome 会拒绝弹窗
 *
 * 注意：permissions.request 在某些情况下可能既不 resolve 也不 reject
 * （用户忽略弹窗、弹窗被其他窗口遮挡）。必须加超时兜底，否则调用方会永远卡住。
 */
export async function requestPermissionFor(endpoint) {
  const pattern = endpointToPattern(endpoint);
  if (!pattern) {
    return { ok: false, error: 'Endpoint 格式不对，请填完整地址，例如 https://api.deepseek.com/v1/chat/completions' };
  }

  try {
    const granted = await withTimeout(
      chrome.permissions.request({ origins: [pattern] }),
      15000,
      '权限申请超时'
    );
    if (granted) return { ok: true, pattern };
    return {
      ok: false,
      error: `没有获得 ${pattern} 的访问权限，无法调用该接口。请在浏览器地址栏右侧的扩展图标里手动允许，或换一个已授权的接口。`,
      pattern,
      denied: true,
    };
  } catch (e) {
    const msg = String(e?.message || e);
    if (msg.includes('超时')) {
      return {
        ok: false,
        error: `等待权限确认超时。你可以点浏览器地址栏右侧的扩展图标，在「网站访问权限」里手动允许 ${pattern}，然后回来点「保存配置」。`,
        pattern,
        timeout: true,
      };
    }
    return { ok: false, error: '权限申请失败：' + msg, pattern };
  }
}

/** 给任意 Promise 加超时保护 */
function withTimeout(promise, ms, msg) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg)), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

/** 撤销某 Endpoint 的权限（用户换接口时清理旧的） */
export async function revokePermissionFor(endpoint) {
  const pattern = endpointToPattern(endpoint);
  if (!pattern) return false;
  try {
    return await chrome.permissions.remove({ origins: [pattern] });
  } catch (_) {
    return false;
  }
}

/** 列出当前已授予的额外域名权限（给设置页展示） */
export async function listGrantedOrigins() {
  try {
    const all = await chrome.permissions.getAll();
    return (all.origins || []).filter((o) => !/x\.com|twitter\.com/.test(o));
  } catch (_) {
    return [];
  }
}

/** 一次性撤掉所有额外的 API 域名权限 */
export async function revokeAllExtra() {
  const list = await listGrantedOrigins();
  for (const o of list) {
    try {
      await chrome.permissions.remove({ origins: [o] });
    } catch (_) {}
  }
  return list.length;
}

export { STORAGE_KEY };
