/**
 * Content Script —— 现在只做一件事：把页面内的自定义事件转发给侧边栏
 *
 * 抓取逻辑全部搬到了 extractor.js（纯 DOM，无 chrome.* 依赖），
 * 由 sidepanel 通过 chrome.scripting.executeScript 直接调用并取返回值。
 *
 * 这样做的好处：
 *   1. 不经过 chrome.runtime 消息通道 → 页面上残留的旧版 content script 抢不走响应
 *   2. 扩展更新后无需刷新页面，executeScript 每次都执行最新代码
 *   3. content script 挂了也不影响抓取（executeScript 会自动注入）
 */

(() => {
  // 版本号守卫：扩展更新后旧 bridge 仍在页面里，新 bridge 需要能装上。
  // 用不同变量名（__XRC_BRIDGE__）而不是复用旧版的 __XRC_CONTENT_READY__，
  // 否则旧标记会让新代码早退，事件转发就断了。
  const BRIDGE_VERSION = '3';
  if (window.__XRC_BRIDGE_VERSION__ === BRIDGE_VERSION) return;
  window.__XRC_BRIDGE_VERSION__ = BRIDGE_VERSION;

  function forward(type, detail) {
    try {
      chrome.runtime.sendMessage({ type, detail }, () => void chrome.runtime.lastError);
    } catch (_) {
      /* 扩展重载后上下文失效，忽略 */
    }
  }

  // extractor.js 派发的自定义事件 → 转发给侧边栏
  window.addEventListener('xrc:route-changed', (e) => {
    forward('ROUTE_CHANGED', e.detail);
  });
  window.addEventListener('xrc:reply-target', (e) => {
    forward('REPLY_TARGET_CHANGED', e.detail);
  });

  // 侧边栏可能问「extractor 在不在」（用于判断是否需要注入）
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request || !request.action) return;
    if (request.action === 'BRIDGE_PING') {
      sendResponse({ success: true, hasExtractor: !!window.__XRC_EXTRACT__ });
      return true;
    }
  });
})();
