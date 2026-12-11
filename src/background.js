/*
 * 扩展后台 Service Worker：
 * 点击工具栏扩展图标时，若当前标签页不在 x.com / twitter.com 域名下，
 * 则在新标签页打开 https://x.com/home。
 */
(function (root) {
  'use strict';

  const X_HOME_URL = 'https://x.com/home';

  function isXDomainUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    let u;
    try {
      u = new URL(rawUrl);
    } catch (e) {
      return false;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com');
  }

  function handleActionClick(tab, tabsApi) {
    const url = tab && (tab.url || tab.pendingUrl);
    if (isXDomainUrl(url)) return false;
    if (tabsApi && typeof tabsApi.create === 'function') {
      tabsApi.create({ url: X_HOME_URL });
    }
    return true;
  }

  if (typeof chrome !== 'undefined' && chrome.action && chrome.action.onClicked) {
    chrome.action.onClicked.addListener((tab) => {
      handleActionClick(tab, chrome.tabs);
    });
  }

  const api = { X_HOME_URL, isXDomainUrl, handleActionClick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { background: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
