/*
 * 公共 AI 大脑（Shared AI Brain）：
 * 统一封装「免费 X Grok / XGuru Pro 云端 / 自定义 OpenAI 兼容 API」调度与错误归一化，
 * 供小精灵写稿、爆款拆解、公式解读、风格卡提炼与评论区巡检共同调用，支持注册扩展更多引擎。
 */
(function (root) {
  'use strict';

  const BUILTIN_PROVIDERS = [
    { id: 'x-grok', zh: 'X Grok', en: 'X Grok', kind: 'free' },
    { id: 'xguru-pro', zh: 'Pro 云端', en: 'Pro Cloud', kind: 'hosted' },
    { id: 'openai-compatible', zh: '自定义 API', en: 'Custom API', kind: 'byok' },
  ];

  const defaultRegistry = new Map();
  for (const meta of BUILTIN_PROVIDERS) {
    defaultRegistry.set(meta.id, Object.assign({}, meta));
  }

  function registerProvider(id, adapter) {
    const key = String(id || '').trim();
    if (!key) throw new Error('Provider id is required');
    const prev = defaultRegistry.get(key) || { id: key };
    const next = Object.assign({}, prev, adapter || {}, { id: key });
    defaultRegistry.set(key, next);
    return next;
  }

  function getProvider(id) {
    const key = String(id || '').trim();
    return defaultRegistry.get(key) || null;
  }

  function listProviders() {
    return [...defaultRegistry.values()].map((p) => Object.assign({}, p));
  }

  function resolveProviderId(settings, registry) {
    const raw = settings && typeof settings.aiProvider === 'string' ? settings.aiProvider.trim() : '';
    const map = registry || defaultRegistry;
    if (raw && map.has(raw)) return raw;
    if (raw === 'openai-compatible' || raw === 'xguru-pro' || raw === 'x-grok') return raw;
    return 'x-grok';
  }

  function isProviderReady(settings) {
    const id = resolveProviderId(settings);
    if (id === 'xguru-pro') return Boolean(settings && settings.proActive);
    if (id === 'openai-compatible') return Boolean(settings && settings.aiBaseUrl && String(settings.aiBaseUrl).trim());
    return true;
  }

  function createBrain(transport) {
    const t = transport || {};
    const L = typeof t.L === 'function' ? t.L : (zh, en) => (en || zh);
    const localRegistry = new Map();
    for (const [k, v] of defaultRegistry.entries()) localRegistry.set(k, Object.assign({}, v));

    function registerLocalProvider(id, adapter) {
      const key = String(id || '').trim();
      if (!key) throw new Error('Provider id is required');
      const prev = localRegistry.get(key) || { id: key };
      const next = Object.assign({}, prev, adapter || {}, { id: key });
      localRegistry.set(key, next);
      return next;
    }

    async function runXguruPro(prompt, settings) {
      if (typeof t.loadProToken !== 'function' || typeof t.sendRuntimeMessage !== 'function') {
        return { ok: false, provider: 'xguru-pro', error: L('当前环境不支持读取 Pro Token', 'Pro token storage unavailable') };
      }
      try {
        const token = await t.loadProToken();
        if (!token) {
          return {
            ok: false,
            provider: 'xguru-pro',
            code: 'missing_pro_token',
            error: L('未连接 XGuru Pro，请先在设置填 Token 或切回免费 X Grok', 'Connect Pro Token in Settings or switch to free X Grok'),
          };
        }
        const res = await t.sendRuntimeMessage({
          type: 'xguru:pro-generate',
          token,
          payload: { prompt },
        });
        if (!res || !res.ok) {
          const code = (res && res.error) || 'pro_request_failed';
          const msg = code === 'hosted_ai_not_configured'
            ? L('云端托管 AI 正在配置中，可先切回免费的 X Grok 或自定义 API', 'Hosted Pro AI is being provisioned; switch to free X Grok or Custom API meanwhile')
            : (code === 'daily_quota_exceeded'
              ? L('今日 Pro 云端额度已用完，可先切回免费 X Grok 或明日重置', 'Daily Pro AI quota reached — switch to free X Grok or try tomorrow')
              : (res && res.error) || L('Pro 云端请求失败，可先切回免费 X Grok', 'Pro AI request failed — try free X Grok'));
          return { ok: false, provider: 'xguru-pro', code, error: msg };
        }
        return { ok: true, provider: 'xguru-pro', text: String(res.text || '') };
      } catch (e) {
        return { ok: false, provider: 'xguru-pro', error: (e && e.message) || L('Pro 调用失败', 'Pro AI error') };
      }
    }

    async function runOpenAiCompat(prompt, settings) {
      if (typeof t.loadAiKey !== 'function' || typeof t.sendRuntimeMessage !== 'function') {
        return { ok: false, provider: 'openai-compatible', error: L('当前环境不支持自定义 API', 'Custom API storage unavailable') };
      }
      try {
        const apiKey = await t.loadAiKey();
        const s = settings || {};
        const res = await t.sendRuntimeMessage({
          type: 'xguru:byok-generate',
          payload: { baseUrl: s.aiBaseUrl || '', model: s.aiModel || '', apiKey, prompt },
        });
        if (!res || !res.ok) {
          return {
            ok: false,
            provider: 'openai-compatible',
            code: (res && res.code) || 'byok_failed',
            error: (res && res.error) || L('自定义 API 请求失败', 'Custom API request failed'),
          };
        }
        return { ok: true, provider: 'openai-compatible', text: String(res.text || '') };
      } catch (e) {
        return { ok: false, provider: 'openai-compatible', error: (e && e.message) || L('API 调用失败', 'API error') };
      }
    }

    async function runGrok(prompt, opts) {
      if (typeof t.callGrok !== 'function') {
        return { ok: false, provider: 'x-grok', error: L('当前页面无法访问 X Grok', 'X Grok client unavailable') };
      }
      try {
        const res = await t.callGrok(prompt, opts || {});
        if (!res || !res.ok) {
          return Object.assign({ provider: 'x-grok' }, res || { ok: false, error: L('Grok 调用失败', 'Grok request failed') });
        }
        return Object.assign({ provider: 'x-grok' }, res, { text: String(res.text || '') });
      } catch (e) {
        return { ok: false, provider: 'x-grok', error: (e && e.message) || L('Grok 调用失败', 'Grok request failed') };
      }
    }

    registerLocalProvider('x-grok', { generate: (prompt, _s, opts) => runGrok(prompt, opts) });
    registerLocalProvider('xguru-pro', { generate: (prompt, s, opts) => runXguruPro(prompt, s, opts) });
    registerLocalProvider('openai-compatible', { generate: (prompt, s, opts) => runOpenAiCompat(prompt, s, opts) });

    async function generate(prompt, opts) {
      const o = opts || {};
      const settings = o.settings || (typeof t.getSettings === 'function' ? t.getSettings() : {}) || {};
      const providerId = o.providerId && localRegistry.has(o.providerId)
        ? o.providerId
        : resolveProviderId(settings, localRegistry);
      const adapter = localRegistry.get(providerId) || localRegistry.get('x-grok');
      if (!adapter || typeof adapter.generate !== 'function') {
        return { ok: false, provider: providerId, error: L('未配置可用的 AI 引擎', 'No AI provider configured') };
      }
      const res = await adapter.generate(String(prompt || ''), settings, o);
      if (res && typeof res === 'object') {
        return Object.assign({ provider: providerId }, res);
      }
      return { ok: false, provider: providerId, error: L('AI 返回格式异常', 'Invalid AI response') };
    }

    return {
      generate,
      resolveProviderId: (s) => resolveProviderId(s, localRegistry),
      isProviderReady,
      listProviders: () => [...localRegistry.values()].map((p) => Object.assign({}, p)),
      registerProvider: registerLocalProvider,
    };
  }

  const api = {
    BUILTIN_PROVIDERS,
    registerProvider,
    getProvider,
    listProviders,
    resolveProviderId,
    isProviderReady,
    createBrain,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { aiBrain: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
