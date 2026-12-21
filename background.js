/**
 * Service Worker
 * 职责：点击图标打开侧边栏 + 打开扩展设置页
 */

// 点击扩展图标 → 自动打开右侧边栏（Chrome 114+）
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error('[XRC] setPanelBehavior failed:', error));

// 安装后给一次提示，避免新手装完不知道往哪点
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    try {
      const tab = await chrome.tabs.create({
        url: chrome.runtime.getURL('options.html'),
        active: true,
      });
      await chrome.windows.update(tab.windowId, { focused: true });
    } catch (e) {
      console.error('[XRC] open options failed:', e);
    }
  }
});
