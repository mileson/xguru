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

  async function callOpenAiCompat(payload) {
    const baseUrl = String((payload && payload.baseUrl) || '').trim().replace(/\/+$/, '');
    const model = String((payload && payload.model) || '').trim() || 'gpt-4o-mini';
    const apiKey = String((payload && payload.apiKey) || '').trim();
    const prompt = String((payload && payload.prompt) || '').trim();
    if (!baseUrl) throw new Error('请先在设置中填写 API Base URL');
    if (!prompt) throw new Error('提示词为空');
    const url = `${baseUrl}/chat/completions`;
    const headers = { 'content-type': 'application/json' };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`API 请求失败 (${res.status})${detail ? `: ${detail.slice(0, 120)}` : ''}`);
      }
      const data = await res.json();
      const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!text) throw new Error('API 返回内容为空');
      return String(text);
    } finally {
      clearTimeout(timer);
    }
  }

  const PRO_API_ORIGIN = 'https://xguru.org';

  async function callXguruProApi(path, opts) {
    const o = opts || {};
    const token = String(o.token || '').trim();
    if (!token) throw new Error('Missing XGuru Pro token');
    const url = `${PRO_API_ORIGIN}${path}`;
    const headers = { authorization: `Bearer ${token}` };
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(o.timeoutMs) || 30000);
    try {
      const res = await fetch(url, {
        method: o.method || 'GET',
        headers,
        signal: controller.signal,
        body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        const err = new Error(data.error || `XGuru Pro request failed (${res.status})`);
        err.status = res.status;
        err.code = data.error || null;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchPublicPacksPreview(opts) {
    const o = opts || {};
    const url = `${PRO_API_ORIGIN}/api/packs/preview`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(o.timeoutMs) || 15000);
    try {
      const res = await fetch(url, { method: 'GET', signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        const err = new Error(data.error || `Official packs preview failed (${res.status})`);
        err.status = res.status;
        err.code = data.error || null;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  if (typeof chrome !== 'undefined' && chrome.action && chrome.action.onClicked) {
    chrome.action.onClicked.addListener((tab) => {
      handleActionClick(tab, chrome.tabs);
    });
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || !msg.type) return false;
      if (msg.type === 'xguru:byok-generate') {
        callOpenAiCompat(msg.payload)
          .then((text) => sendResponse({ ok: true, text }))
          .catch((err) => sendResponse({ ok: false, error: (err && err.message) || 'API 调用失败' }));
        return true;
      }
      if (msg.type === 'xguru:pro-status') {
        callXguruProApi('/api/pro/status', { token: msg.token })
          .then((data) => sendResponse({ ok: true, data }))
          .catch((err) => sendResponse({ ok: false, status: err.status || 0, error: (err && err.message) || 'Pro status check failed' }));
        return true;
      }
      if (msg.type === 'xguru:pro-sync-push') {
        callXguruProApi('/api/pro/sync', { method: 'PUT', token: msg.token, body: msg.payload })
          .then((data) => sendResponse({ ok: true, data }))
          .catch((err) => sendResponse({ ok: false, status: err.status || 0, error: (err && err.message) || 'Pro cloud backup failed' }));
        return true;
      }
      if (msg.type === 'xguru:pro-sync-pull') {
        callXguruProApi('/api/pro/sync', { method: 'GET', token: msg.token })
          .then((data) => sendResponse({ ok: true, data }))
          .catch((err) => sendResponse({ ok: false, status: err.status || 0, error: (err && err.message) || 'Pro cloud restore failed' }));
        return true;
      }
      if (msg.type === 'xguru:pro-generate') {
        callXguruProApi('/api/pro/ai/draft', {
          method: 'POST',
          token: msg.token,
          timeoutMs: 45000,
          body: { prompt: msg.payload && msg.payload.prompt },
        })
          .then((data) => sendResponse({ ok: true, text: data.text, dailyQuota: data.dailyQuota }))
          .catch((err) => sendResponse({ ok: false, status: err.status || 0, error: (err && err.message) || 'Pro AI draft failed' }));
        return true;
      }
      if (msg.type === 'xguru:pro-packs-list') {
        callXguruProApi('/api/pro/packs', { method: 'GET', token: msg.token })
          .then((data) => sendResponse({ ok: true, data }))
          .catch((err) => sendResponse({ ok: false, status: err.status || 0, error: (err && err.message) || 'Pro official packs failed' }));
        return true;
      }
      if (msg.type === 'xguru:packs-preview') {
        fetchPublicPacksPreview()
          .then((data) => sendResponse({ ok: true, data }))
          .catch((err) => sendResponse({ ok: false, status: err.status || 0, error: (err && err.message) || 'Official packs preview failed' }));
        return true;
      }
      return false;
    });
  }

  const api = { X_HOME_URL, isXDomainUrl, handleActionClick, callOpenAiCompat, callXguruProApi, fetchPublicPacksPreview };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { background: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
