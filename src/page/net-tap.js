/*
 * 运行在页面主环境（MAIN world）。
 * 1. 读取 X 页面自己发出的两个数据分析请求的响应副本与请求模板，转交给插件；
 * 2. 收到插件的同步指令时，用当前登录态同源重放已捕获的只读查询接口。
 */
(() => {
  'use strict';
  if (window.__xguruNetTap) return;
  window.__xguruNetTap = true;

  const ALLOWED_X_HOSTS = new Set(['x.com', 'twitter.com', 'api.x.com', 'api.twitter.com', 'www.x.com', 'mobile.x.com']);
  const GQL_PATH_RE = /(?:^|\/i\/api)\/graphql\/[^/]+\/([A-Za-z0-9_]+)(?:\/|$)/;
  const WATCH_OP_CANONICAL = {
    accountoverviewdailyquery: 'accountOverviewDailyQuery',
    contentpagequery: 'contentPageQuery',
    userarticlestweets: 'UserArticlesTweets',
    articleentitiesslice: 'ArticleEntitiesSlice',
  };
  const REPLAYABLE_OPS = new Set(['accountOverviewDailyQuery', 'contentPageQuery']);
  const IGNORE_GQL_LOG_OPS = new Set([
    'ViewerBadgeCounts',
    'DataSaverMode',
    'grokAccountJwtQuery',
    'GrokBotInXChatSettings',
    'useFetchProductSubscriptionsQuery',
    'ExploreSidebar',
    'SidebarUserRecommendations',
    'UsersByRestIds',
    'CreatorStudioTabBarItemQuery',
  ]);
  const ANALYTICS_OR_CREATOR_PATH = /^\/i\/(account_analytics|jf\/creators\/)/;
  const ACCOUNT_SETTINGS_RE = /\/1\.1\/account\/settings\.json(?:\?|$)/;
  const OCR_PATH = /^\/i\/jf\/creators\/original_content_rewards/;
  const OCR_JFAPI = /\/i\/jfapi\/creators\/original_content_rewards\b/;
  const OCR_API = /\/i\/(api|jf|jfapi)\//;
  const TAG = 'xguru:capture';
  const READY_MSG = 'xguru:ready';
  const ROUTE_MSG = 'xguru:route';
  const GQL_SEEN_MSG = 'xguru:gql-seen';
  const SYNC_REQ = 'xguru:sync-req';
  const SYNC_DONE = 'xguru:sync-done';
  const FETCH_ARTICLES_REQ = 'xguru:fetch-articles';
  const FETCH_ARTICLES_DONE = 'xguru:fetch-articles-done';
  const KEEP_HEADERS = new Set([
    'authorization',
    'content-type',
    'x-twitter-active-user',
    'x-twitter-auth-type',
    'x-twitter-client-language',
  ]);
  let lastAuth = null;
  let mainReady = false;
  const earlyQueue = [];
  const seenGqlOps = new Set();

  function parseXUrl(rawUrl) {
    if (!rawUrl) return null;
    try {
      const u = new URL(String(rawUrl), location.origin);
      const h = u.hostname.toLowerCase();
      if (!ALLOWED_X_HOSTS.has(h) && !h.endsWith('.x.com') && !h.endsWith('.twitter.com')) return null;
      return u;
    } catch (e) {
      return null;
    }
  }

  function extractGqlInfo(rawUrl) {
    const u = parseXUrl(rawUrl);
    if (!u) return null;
    const m = GQL_PATH_RE.exec(u.pathname);
    if (!m) return null;
    return { opName: m[1], host: u.hostname.toLowerCase() };
  }

  function matchOp(url) {
    const gql = extractGqlInfo(url);
    if (gql) {
      const canon = WATCH_OP_CANONICAL[gql.opName.toLowerCase()];
      if (canon) return canon;
    }
    if (ACCOUNT_SETTINGS_RE.test(String(url || ''))) return 'accountSettings';
    if (OCR_JFAPI.test(url)) return 'ocrApi';
    if (OCR_PATH.test(location.pathname) && OCR_API.test(url)) return 'ocrApi';
    return null;
  }

  function reportUnmatchedGql(url, method) {
    try {
      if (!ANALYTICS_OR_CREATOR_PATH.test(location.pathname)) return;
      const info = extractGqlInfo(url);
      if (!info) return;
      if (WATCH_OP_CANONICAL[info.opName.toLowerCase()] || IGNORE_GQL_LOG_OPS.has(info.opName)) return;
      const key = `${location.pathname}|${info.host}|${info.opName}`;
      if (seenGqlOps.has(key)) return;
      if (seenGqlOps.size >= 40) return;
      seenGqlOps.add(key);
      window.postMessage(
        {
          source: GQL_SEEN_MSG,
          opName: info.opName,
          host: info.host,
          method: method || 'GET',
          path: location.pathname,
        },
        location.origin
      );
    } catch (e) { /* 不影响页面 */ }
  }

  function isReplayableUrl(op, url) {
    if (!url) return false;
    if (op === 'ocrApi') return OCR_API.test(url);
    if (!REPLAYABLE_OPS.has(op)) return false;
    const gql = extractGqlInfo(url);
    return !!(gql && WATCH_OP_CANONICAL[gql.opName.toLowerCase()] === op);
  }

  function pickHeaders(raw) {
    const out = {};
    if (!raw) return out;
    if (typeof Headers !== 'undefined' && raw instanceof Headers) {
      raw.forEach((v, k) => {
        const lk = String(k).toLowerCase();
        if (KEEP_HEADERS.has(lk)) out[lk] = String(v);
      });
      return out;
    }
    if (Array.isArray(raw)) {
      for (const pair of raw) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const lk = String(pair[0]).toLowerCase();
        if (KEEP_HEADERS.has(lk)) out[lk] = String(pair[1]);
      }
      return out;
    }
    if (typeof raw === 'object') {
      for (const k of Object.keys(raw)) {
        const lk = String(k).toLowerCase();
        if (KEEP_HEADERS.has(lk)) out[lk] = String(raw[k]);
      }
    }
    return out;
  }

  function captureAuthFromHeaders(raw) {
    if (!raw) return;
    if (typeof Headers !== 'undefined' && raw instanceof Headers) {
      const a = raw.get('authorization');
      if (a) lastAuth = String(a);
      return;
    }
    if (Array.isArray(raw)) {
      for (const pair of raw) {
        if (Array.isArray(pair) && pair.length >= 2 && String(pair[0]).toLowerCase() === 'authorization' && pair[1]) {
          lastAuth = String(pair[1]);
        }
      }
      return;
    }
    if (typeof raw === 'object') {
      for (const k of Object.keys(raw)) {
        if (String(k).toLowerCase() === 'authorization' && raw[k]) lastAuth = String(raw[k]);
      }
    }
  }

  function readCt0() {
    const m = /(?:^|;\s*)ct0=([^;]+)/.exec(document.cookie || '');
    return m ? decodeURIComponent(m[1]) : null;
  }

  function bytesToBase64(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return btoa(bin);
  }

  function flushEarlyQueue() {
    while (earlyQueue.length) {
      window.postMessage(earlyQueue.shift(), location.origin);
    }
  }

  function postCapture(payload) {
    if (!mainReady) {
      if (earlyQueue.length >= 30) earlyQueue.shift();
      earlyQueue.push(payload);
      return;
    }
    window.postMessage(payload, location.origin);
  }

  function extractAccountScreenName(rawText) {
    try {
      const obj = JSON.parse(rawText);
      const sn = obj && typeof obj.screen_name === 'string' ? obj.screen_name.trim() : '';
      return /^[A-Za-z0-9_]{1,15}$/.test(sn) ? JSON.stringify({ screen_name: sn }) : null;
    } catch (e) {
      return null;
    }
  }

  function forward(url, body, tpl, forcedOp, encoding, fromReplay) {
    const op = forcedOp || matchOp(url);
    if (!op || !body) return;
    let safeBody = body;
    let safeTpl = tpl || null;
    if (op === 'accountSettings') {
      safeBody = extractAccountScreenName(body);
      if (!safeBody) return;
      safeTpl = null;
    }
    postCapture({
      source: TAG,
      op,
      url: String(url),
      body: safeBody,
      encoding: encoding || 'text',
      fromReplay: !!fromReplay,
      tpl: safeTpl,
    });
  }

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const p = origFetch.apply(this, arguments);
    try {
      const isReq = typeof Request !== 'undefined' && input instanceof Request;
      if (isReq) captureAuthFromHeaders(input.headers);
      if (init && init.headers) captureAuthFromHeaders(init.headers);
      const url = typeof input === 'string' ? input : input && input.url;
      const method = ((init && init.method) || (isReq && input.method) || 'GET').toUpperCase();
      const op = url ? matchOp(String(url)) : null;
      if (op) {
        const headers = Object.assign(
          {},
          isReq ? pickHeaders(input.headers) : {},
          init && init.headers ? pickHeaders(init.headers) : {}
        );
        const body = init && typeof init.body === 'string' ? init.body : null;
        const tpl = op === 'accountSettings' ? null : { url: String(url), method, headers, body };
        if (op === 'ocrApi' && OCR_JFAPI.test(String(url))) {
          p.then((res) => res.clone().arrayBuffer().then((buf) => forward(url, bytesToBase64(buf), tpl, op, 'base64'))).catch(() => {});
        } else {
          p.then((res) => res.clone().text().then((t) => forward(url, t, tpl, op, 'text'))).catch(() => {});
        }
      } else if (url) {
        reportUnmatchedGql(String(url), method);
      }
    } catch (e) {
      /* 不影响页面 */
    }
    return p;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      const sUrl = url ? String(url) : '';
      const mUpper = String(method || 'GET').toUpperCase();
      const op = sUrl ? matchOp(sUrl) : null;
      if (op) {
        this.__xguru = { op, url: sUrl, method: mUpper, headers: {}, body: null };
        this.addEventListener('load', () => {
          try {
            const tpl = op === 'accountSettings' ? null : (this.__xguru || null);
            if (this.responseType === '' || this.responseType === 'text') forward(sUrl, this.responseText, tpl, op, 'text');
            else if (this.responseType === 'json') forward(sUrl, JSON.stringify(this.response), tpl, op, 'text');
            else if (this.responseType === 'arraybuffer' && this.response instanceof ArrayBuffer) {
              forward(sUrl, bytesToBase64(this.response), tpl, op, 'base64');
            } else if (this.responseType === 'blob' && op === 'ocrApi' && this.response && typeof this.response.arrayBuffer === 'function') {
              this.response.arrayBuffer().then((buf) => forward(sUrl, bytesToBase64(buf), tpl, op, 'base64')).catch(() => {});
            }
          } catch (e) {
            /* 忽略 */
          }
        });
      } else {
        this.__xguru = null;
        if (sUrl) reportUnmatchedGql(sUrl, mUpper);
      }
    } catch (e) {
      /* 忽略 */
    }
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (name) {
        const lk = String(name).toLowerCase();
        if (lk === 'authorization' && value) lastAuth = String(value);
        if (this.__xguru && KEEP_HEADERS.has(lk)) this.__xguru.headers[lk] = String(value);
      }
    } catch (e) {
      /* 忽略 */
    }
    return origSetHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this.__xguru && typeof body === 'string') this.__xguru.body = body;
    } catch (e) {
      /* 忽略 */
    }
    return origSend.apply(this, arguments);
  };

  function findWebpackOp(opName) {
    const chunk = window.webpackChunk_twitter_responsive_web;
    if (!Array.isArray(chunk)) return null;
    const needle = `operationName:"${opName}"`;
    for (const entry of chunk) {
      const mods = entry && entry[1];
      if (!mods || typeof mods !== 'object') continue;
      for (const id of Object.keys(mods)) {
        const fn = mods[id];
        if (typeof fn !== 'function') continue;
        if (!String(fn).includes(needle)) continue;
        const m = {};
        try {
          fn(m);
          if (m.exports && m.exports.queryId) return m.exports;
        } catch (e) { /* 忽略 */ }
      }
    }
    return null;
  }

  let lastEmittedPath = location.pathname;
  function notifyRouteChange() {
    try {
      if (location.pathname === lastEmittedPath) return;
      lastEmittedPath = location.pathname;
      window.postMessage({ source: ROUTE_MSG, pathname: lastEmittedPath }, location.origin);
    } catch (e) { /* 不影响页面 */ }
  }

  for (const fnName of ['pushState', 'replaceState']) {
    try {
      const orig = history[fnName];
      if (typeof orig === 'function') {
        history[fnName] = function () {
          const ret = orig.apply(this, arguments);
          notifyRouteChange();
          return ret;
        };
      }
    } catch (e) { /* 不影响页面 */ }
  }
  window.addEventListener('popstate', notifyRouteChange);
  setTimeout(() => {
    if (!mainReady && earlyQueue.length) {
      mainReady = true;
      flushEarlyQueue();
    }
  }, 4000);

  /* 接收插件的同源只读同步指令与文章标题回填请求 */
  window.addEventListener('message', async (ev) => {
    if (ev.source !== window || !ev.data) return;
    if (ev.data.source === READY_MSG) {
      mainReady = true;
      flushEarlyQueue();
      return;
    }
    if (ev.data.source === FETCH_ARTICLES_REQ) {
      const reply = (payload) => window.postMessage(Object.assign({ source: FETCH_ARTICLES_DONE }, payload), location.origin);
      const { userId, auth } = ev.data;
      if (!userId || !auth) {
        reply({ ok: false, reason: !userId ? 'no_user_id' : 'no_sync_cred', status: 0 });
        return;
      }
      const opMeta = findWebpackOp('UserArticlesTweets');
      if (!opMeta || !opMeta.queryId) {
        const chunks = Array.isArray(window.webpackChunk_twitter_responsive_web)
          ? window.webpackChunk_twitter_responsive_web.length
          : -1;
        reply({ ok: false, reason: 'no_webpack_op', status: 0, chunks });
        return;
      }
      const ct0 = readCt0();
      if (!ct0) {
        reply({ ok: false, reason: 'no_ct0', status: 0, queryId: opMeta.queryId });
        return;
      }
      try {
        const features = {};
        for (const k of (opMeta.metadata && opMeta.metadata.featureSwitches) || []) features[k] = true;
        const fieldToggles = {};
        for (const k of (opMeta.metadata && opMeta.metadata.fieldToggles) || []) fieldToggles[k] = false;
        const q = new URLSearchParams({
          variables: JSON.stringify({ userId: String(userId), count: 40, includePromotedContent: false, withVoice: true }),
          features: JSON.stringify(features),
          fieldToggles: JSON.stringify(fieldToggles),
        });
        const url = `/i/api/graphql/${opMeta.queryId}/UserArticlesTweets?${q}`;
        const headers = {
          authorization: auth,
          'x-csrf-token': ct0,
          'x-twitter-active-user': 'yes',
          'x-twitter-auth-type': 'OAuth2Session',
        };
        const res = await origFetch.call(window, url, { credentials: 'include', headers });
        if (!res.ok) {
          reply({ ok: false, reason: 'http_error', status: res.status, queryId: opMeta.queryId });
          return;
        }
        const text = await res.text();
        forward(url, text, null, 'UserArticlesTweets');
        reply({ ok: true, status: res.status, queryId: opMeta.queryId, len: text.length });
      } catch (e) {
        reply({ ok: false, reason: 'network_error', status: 0, errName: e && e.name ? String(e.name) : 'Error' });
      }
      return;
    }
    if (ev.data.source !== SYNC_REQ) return;
    const { id, templates } = ev.data;
    const synced = [];
    const failed = [];
    const timings = [];
    const ct0 = readCt0();
    const entries = (templates && typeof templates === 'object' ? Object.entries(templates) : [])
      .filter(([op, tpl]) => tpl && isReplayableUrl(op, tpl.url));
    await Promise.all(entries.map(async ([op, tpl]) => {
      const t0 = Date.now();
      try {
        const headers = Object.assign({}, pickHeaders(tpl.headers));
        if (op === 'ocrApi' && !headers.authorization && lastAuth) headers.authorization = lastAuth;
        if (ct0) headers['x-csrf-token'] = ct0;
        const opts = { method: tpl.method || 'GET', headers, credentials: 'include' };
        if (tpl.body && opts.method !== 'GET' && opts.method !== 'HEAD') opts.body = tpl.body;
        const res = await origFetch.call(window, tpl.url, opts);
        timings.push({ op, status: res.status, ms: Date.now() - t0 });
        if (!res.ok) {
          failed.push({ op, status: res.status });
          return;
        }
        if (op === 'ocrApi' && OCR_JFAPI.test(tpl.url)) {
          const ct = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : '';
          if (/text\/html/i.test(ct)) {
            failed.push({ op, status: res.status || 401, reason: 'html_response' });
            return;
          }
          const buf = await res.arrayBuffer();
          forward(tpl.url, bytesToBase64(buf), tpl, op, 'base64', true);
          synced.push(op);
          return;
        }
        const text = await res.text();
        forward(tpl.url, text, tpl, op, 'text', true);
        synced.push(op);
      } catch (e) {
        timings.push({ op, status: 0, ms: Date.now() - t0 });
        failed.push({ op, status: 0 });
      }
    }));
    window.postMessage({ source: SYNC_DONE, id, synced, failed, timings }, location.origin);
  });
})();
