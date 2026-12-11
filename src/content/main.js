/*
 * 内容脚本（插件环境）：
 * 1. 接收 net-tap.js 转来的数据分析接口响应，解析后存本地；
 * 2. 在原创内容奖励页读页面文字，解析收益；
 * 3. 在 x.com 页面右下角渲染浮层。
 */
(() => {
  'use strict';
  if (window.__xguruMain) return;
  window.__xguruMain = true;

  const { parse: P, store: S, view: V, log: Log } = window.XP;
  const OCR_PATH = /^\/i\/jf\/creators\/original_content_rewards/;
  const PAYWALL_PATH = /^\/i\/jf\/creators\/analytics_paywall/;
  const CREATOR_PATH = /^\/i\/jf\/creators\//;
  const ANALYTICS_PATH = /^\/i\/account_analytics/;
  const CONTENT_PATH = /^\/i\/account_analytics\/content/;
  const HOME_PATH = /^\/home\/?$/;
  const DEFAULT_OCR_URL = 'https://x.com/i/jfapi/creators/original_content_rewards';

  let handle = null;
  let settings = null;
  let acct = null;
  const ui = {
    collapsed: false,
    showSettings: false,
    syncing: false,
    syncNote: '',
    exportNote: '',
    dismissOnboard: false,
    onboardModal: false,
    dismissSpotlight: false,
    celebrateModal: false,
    exposureModal: null,
    onSetupPage: false,
  };
  let host = null;
  let shadow = null;
  let isEmbedded = false;
  let isModalHost = false;
  let draggedSincePress = false;
  let positionSave = Promise.resolve();
  let scrollLocked = false;
  let prevOverflow = null;
  let mountObserver = null;
  let bootAt = Date.now();
  const startedAt = Date.now();
  let lastHtml = '';
  let pending = []; // handle 识别前收到的数据
  let syncSeq = 0;
  let activeSync = null;
  let syncNoteTimer = null;
  let exportNoteTimer = null;
  let onboardingSyncLock = false;
  const articleFetchAttempted = new Set();
  const articleSkipLogged = new Set();
  let articleWebpackRetries = 0;
  let articleRetryTimer = null;
  let pendingArticleKeys = [];

  function logEvent(level, event, data) {
    if (Log && typeof Log.record === 'function') Log.record(level, event, data);
  }

  const seenGqlLog = new Set();

  /* ---------- 当前账号 ---------- */

  const RESERVED_X_PATHS = new Set([
    'home', 'explore', 'notifications', 'messages', 'settings', 'compose',
    'search', 'i', 'jobs', 'lists', 'bookmarks', 'communities', 'premium',
    'grok', 'tos', 'privacy', 'login', 'logout', 'signup', 'intent',
    'share', 'download', 'about', 'help', 'money', 'calls', 'chat',
    'articles', 'history', 'verified', 'creators',
  ]);

  const GENERIC_AVATAR_ALT_RE = /^(?:avatar|profile|account|user|头像|頭像|账号|帳號|个人资料|個人資料|アカウント|プロフィール)$/i;
  const AVATAR_IMG_SEL = 'img[src*="pbs.twimg.com/profile_images/"]';

  function findAccountSwitcherBtn(currentHandle) {
    const byTestId = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    if (byTestId) return byTestId;
    const targetAt = currentHandle ? '@' + String(currentHandle).toLowerCase() : null;
    const buttons = document.querySelectorAll('header button, nav button, [role="navigation"] button');
    for (const btn of buttons) {
      if (btn.closest && btn.closest('main, [data-testid="primaryColumn"]')) continue;
      const txt = btn.textContent || '';
      if (targetAt) {
        if (txt.toLowerCase().includes(targetAt)) return btn;
      } else if (/@([A-Za-z0-9_]{1,15})\b/.test(txt)) {
        return btn;
      }
    }
    const menuBtns = document.querySelectorAll(
      'button[aria-label="Account menu" i], button[aria-label="账号菜单"], button[aria-label="帳戶選單"], button[aria-label="アカウントメニュー"], header button[aria-haspopup], nav button[aria-haspopup]'
    );
    let fallbackMenu = null;
    for (const btn of menuBtns) {
      if (btn.querySelector(AVATAR_IMG_SEL)) return btn;
      if (!fallbackMenu) fallbackMenu = btn;
    }
    for (const btn of buttons) {
      if (btn.querySelector(AVATAR_IMG_SEL)) return btn;
    }
    return fallbackMenu;
  }

  function extractSingleSegmentHandle(href) {
    const m = /^\/([A-Za-z0-9_]{1,15})(?:\/|$)/.exec(String(href || '').trim());
    if (!m) return null;
    return RESERVED_X_PATHS.has(m[1].toLowerCase()) ? null : m[1];
  }

  function detectHandle() {
    const btn = findAccountSwitcherBtn(null);
    const m = btn && /@([A-Za-z0-9_]{1,15})/.exec(btn.textContent || '');
    if (m) return m[1];
    const prof = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
    const h = prof && extractSingleSegmentHandle(prof.getAttribute('href'));
    if (h) return h;
    const ariaLinks = document.querySelectorAll(
      'nav a[aria-label="Profile" i], nav a[aria-label="个人资料"], nav a[aria-label="個人資料"], nav a[aria-label="プロフィール"], nav a[aria-label="Perfil" i], nav a[aria-label="Profil" i], nav a[aria-label="프로필"]'
    );
    for (const a of ariaLinks) {
      const ah = extractSingleSegmentHandle(a.getAttribute('href'));
      if (ah) return ah;
    }
    // x-web 无 aria-label/多语言兜底：从含 /home 的主导航中提取单段个人主页链接
    const navs = document.querySelectorAll('nav, [role="navigation"]');
    for (const nav of navs) {
      if (!nav.querySelector('a[href="/home"], a[href="/explore"]')) continue;
      for (const a of nav.querySelectorAll('a[href]')) {
        const href = String(a.getAttribute('href') || '').trim();
        if (!/^\/[A-Za-z0-9_]{1,15}$/.test(href)) continue;
        const cand = extractSingleSegmentHandle(href);
        if (cand) return cand;
      }
    }
    return null;
  }

  function readNodeText(el) {
    let out = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3) out += n.nodeValue || '';
      else if (n.nodeType === 1) {
        if (n.tagName === 'IMG' && /emoji/i.test(n.getAttribute('src') || '')) out += n.getAttribute('alt') || '';
        else out += readNodeText(n);
      }
    }
    return out.trim();
  }

  function detectDisplayName(currentHandle) {
    const btn = findAccountSwitcherBtn(currentHandle);
    if (!btn) return null;
    // 移除头像容器，彻底排除第三方插件挂在头像上的排名等徽章
    const clone = btn.cloneNode(true);
    clone.querySelectorAll('[data-testid^="UserAvatar-Container-"]').forEach((el) => el.remove());
    const blocks = [...clone.querySelectorAll('div[dir="ltr"]')];
    const lines = [];
    if (blocks.length) {
      for (const el of blocks) {
        const t = readNodeText(el);
        if (t && lines[lines.length - 1] !== t) lines.push(t);
      }
    }
    if (!lines.length) {
      const walk = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walk.nextNode())) {
        const t = (node.nodeValue || '').trim();
        if (t && lines[lines.length - 1] !== t) lines.push(t);
      }
    }
    const fromText = P.extractDisplayNameFromLines(lines, currentHandle);
    if (fromText) return fromText;
    const avatarImg = btn.querySelector(AVATAR_IMG_SEL) || document.querySelector(`header ${AVATAR_IMG_SEL}, nav ${AVATAR_IMG_SEL}`);
    const alt = avatarImg ? (avatarImg.getAttribute('alt') || '').trim() : '';
    if (alt && currentHandle && !alt.startsWith('@') && !GENERIC_AVATAR_ALT_RE.test(alt)) {
      return P.extractDisplayNameFromLines([alt, '@' + currentHandle], currentHandle);
    }
    return null;
  }

  async function syncOnboardingState() {
    if (!handle || !acct || onboardingSyncLock) return;
    if (acct.analyticsLocked) return;
    const hasOverview = !!(acct.daily && Object.keys(acct.daily).length > 0);
    const hasContentSynced = !!(acct.posts && acct.posts.length > 0) || !!(acct.updated && acct.updated.content > 0);
    const hasOcr = !!(acct.ocr && acct.ocr.status && acct.ocr.status !== 'unknown');
    if ((!hasOverview || !hasContentSynced || !hasOcr) && !acct.onboardStarted) {
      onboardingSyncLock = true;
      try {
        acct = await S.update(handle, (a) => { a.onboardStarted = true; });
        logEvent('info', 'onboard.started', { hasOverview, hasContentSynced, hasOcr });
      } finally {
        onboardingSyncLock = false;
      }
      return;
    }
    if (acct.onboardStarted && !acct.onboardCelebrated && hasOverview && hasContentSynced && hasOcr && !ui.celebrateModal) {
      ui.celebrateModal = true;
      ui.dismissSpotlight = true;
      hideSpotlight();
      logEvent('info', 'onboard.celebrate_show', { path: location.pathname });
    }
  }

  async function setHandle(h, fromCache) {
    if (!h || h === handle) return;
    handle = h;
    logEvent('info', 'handle.set', { handle: h, fromCache: !!fromCache });
    if (!fromCache) S.saveLastHandle(handle).catch(() => {});
    acct = await S.load(handle);
    const queued = pending;
    pending = [];
    for (const msg of queued) await ingest(msg);
    await syncOnboardingState();
    await syncProfileMeta();
    watchAnalyticsPaywall();
    maybeFetchArticleTitles();
    render();
    setTimeout(checkAutoSync, 3000);
  }

  function logArticleSkip(reason, extra) {
    const key = (handle ? handle.toLowerCase() : '') + ':' + reason;
    if (articleSkipLogged.has(key)) return;
    articleSkipLogged.add(key);
    logEvent('info', 'articles.fetch_skip', Object.assign({ reason }, extra));
  }

  function maybeFetchArticleTitles() {
    if (!handle || !acct) return;
    const prefix = handle.toLowerCase() + ':';
    const missing = (acct.posts || []).filter(
      (p) => p && p.kind === 'article' && !p.text && !articleFetchAttempted.has(prefix + (p.articleId || p.id))
    );
    if (!missing.length) return;
    const templates = acct.syncTemplates || {};
    const articleTpl = templates.UserArticlesTweets || templates.ArticleEntitiesSlice || null;
    if (!acct.userId && !articleTpl) {
      logArticleSkip('no_user_id', { missing: missing.length });
      return;
    }
    let auth = null;
    for (const tpl of Object.values(templates)) {
      if (tpl && tpl.headers && tpl.headers.authorization) {
        auth = tpl.headers.authorization;
        break;
      }
    }
    if (!auth) {
      logArticleSkip('no_sync_cred', { missing: missing.length, ops: Object.keys(templates) });
      return;
    }
    pendingArticleKeys = missing.map((p) => prefix + (p.articleId || p.id));
    for (const k of pendingArticleKeys) articleFetchAttempted.add(k);
    logEvent('info', 'articles.fetch_start', { missing: missing.length, retry: articleWebpackRetries, path: location.pathname });
    window.postMessage({ source: 'xguru:fetch-articles', userId: acct.userId || null, auth, tpl: articleTpl }, location.origin);
  }

  /* ---------- 采集：数据分析接口 ---------- */

  function safeUrlPath(rawUrl) {
    try {
      return new URL(String(rawUrl || ''), location.origin).pathname;
    } catch (e) {
      return '';
    }
  }

  function findAuthHeader(templates) {
    for (const tpl of Object.values(templates || {})) {
      if (tpl && tpl.headers && tpl.headers.authorization) return tpl.headers.authorization;
    }
    return null;
  }

  function buildReplayTemplates(a, now) {
    const src = (a && a.syncTemplates) || {};
    const out = {};
    const dailyCount = a && a.daily ? Object.keys(a.daily).length : 0;
    for (const [op, tpl] of Object.entries(src)) {
      if (!tpl || !tpl.url) continue;
      const opts = op === 'accountOverviewDailyQuery' ? { minSpanDays: dailyCount < 60 ? 90 : 0 } : undefined;
      const refreshed = typeof P.refreshTemplate === 'function'
        ? P.refreshTemplate(op, tpl, now, opts)
        : Object.assign({}, tpl, { url: typeof P.refreshTemplateUrl === 'function' ? P.refreshTemplateUrl(op, tpl.url, now, opts) : tpl.url });
      out[op] = refreshed;
    }
    const hasAnyTpl = Object.keys(out).length > 0;
    const hasOcrRecord = !!(a && ((a.ocr && a.ocr.status && a.ocr.status !== 'unknown') || (a.updated && a.updated.ocr > 0)));
    if (!out.ocrApi && (hasAnyTpl || hasOcrRecord)) {
      const auth = findAuthHeader(out);
      out.ocrApi = {
        url: DEFAULT_OCR_URL,
        method: 'GET',
        headers: Object.assign(
          { 'x-twitter-active-user': 'yes', 'x-twitter-auth-type': 'OAuth2Session' },
          auth ? { authorization: auth } : {}
        ),
        body: null,
      };
    }
    return out;
  }

  async function ingest(msg) {
    const now = Date.now();
    if (msg.op === 'accountSettings' || msg.op === 'viewerProfile') {
      let info;
      try {
        info = JSON.parse(msg.body);
      } catch (e) {
        return;
      }
      const sn = info && typeof info.screen_name === 'string' ? info.screen_name.trim() : '';
      if (sn && !handle) await setHandle(sn, false);
      if (sn && handle && acct && sn.toLowerCase() === handle.toLowerCase()) {
        const netName = typeof info.name === 'string' ? info.name.trim() : '';
        const netAvatar = typeof info.avatar === 'string' && info.avatar.startsWith('https://pbs.twimg.com/')
          ? info.avatar.replace('_normal.', '_bigger.')
          : '';
        const needName = !!(netName && !acct.displayName);
        const needAvatar = !!(netAvatar && !acct.avatar);
        if (needName || needAvatar) {
          acct = await S.update(handle, (a) => {
            if (needName) a.displayName = netName;
            if (needAvatar) a.avatar = netAvatar;
          });
          if (settings) renderSoon();
        }
      }
      return;
    }
    if (msg.op === 'ocrApi') {
      let ocr = null;
      let format = 'json';
      if (msg.encoding === 'base64') {
        format = 'jetfuel';
        ocr = P.parseOcrJetfuel(msg.body);
      } else {
        let json;
        try {
          json = JSON.parse(msg.body);
        } catch (e) {
          logEvent('warn', 'ingest.json_error', { op: msg.op, path: safeUrlPath(msg.url) });
          return;
        }
        ocr = P.parseOcrJson(json);
      }
      if (!ocr || ocr.status === 'unknown') {
        logEvent('info', 'ingest.ocr_ignored', {
          format,
          path: safeUrlPath(msg.url),
          status: ocr ? ocr.status : 'null',
          len: msg.body ? msg.body.length : 0,
        });
        return;
      }
      if (!handle) return void pending.push(msg);
      acct = await S.update(handle, (a) => {
        S.mergeOcr(a, ocr, now);
        if (msg.tpl && (!msg.fromReplay || !a.syncTemplates || !a.syncTemplates[msg.op])) {
          a.syncTemplates = Object.assign({}, a.syncTemplates, { ocrApi: msg.tpl });
        }
      });
      logEvent('info', 'ingest.ocr_api_ok', {
        format,
        status: ocr.status,
        payouts: ocr.payouts ? ocr.payouts.length : 0,
        progress: ocr.progress ? ocr.progress.length : 0,
      });
      await syncOnboardingState();
      renderSoon();
      return;
    }

    let json;
    try {
      json = JSON.parse(msg.body);
    } catch (e) {
      logEvent('warn', 'ingest.json_error', { op: msg.op });
      return;
    }
    if (msg.op === 'accountOverviewDailyQuery') {
      const ov = P.parseOverview(json);
      if (!ov) {
        logEvent('warn', 'ingest.overview_empty', { op: msg.op });
        return;
      }
      if (!handle && ov.handle) await setHandle(ov.handle, false);
      if (!handle) return void pending.push(msg);
      acct = await S.update(handle, (a) => {
        S.mergeOverview(a, ov, now);
        if (msg.tpl && (!msg.fromReplay || !a.syncTemplates || !a.syncTemplates[msg.op])) {
          a.syncTemplates = Object.assign({}, a.syncTemplates, { [msg.op]: msg.tpl });
        }
      });
      const ovDays = Object.keys(ov.daily || {}).sort();
      const recentVals = Object.values(ov.recent || {});
      const recentSum = recentVals.reduce((s, v) => s + (Number(v) || 0), 0);
      logEvent('info', 'ingest.overview_ok', {
        days: ovDays.length,
        recent: recentVals.length,
        dataTo: ovDays.length ? ovDays[ovDays.length - 1] : null,
        recentSum,
      });
    } else if (msg.op === 'contentPageQuery') {
      const c = P.parseContent(json);
      if (!c) {
        logEvent('warn', 'ingest.content_empty', { op: msg.op });
        return;
      }
      const h = c.handle || handle;
      if (!h) return void pending.push(msg);
      if (!handle) await setHandle(h);
      if (h.toLowerCase() !== handle.toLowerCase()) {
        logEvent('warn', 'ingest.content_handle_mismatch', { got: h, expected: handle });
        return; // 不是当前登录账号的数据
      }
      acct = await S.update(handle, (a) => {
        S.mergeContent(a, c, now);
        if (msg.tpl && (!msg.fromReplay || !a.syncTemplates || !a.syncTemplates[msg.op])) {
          a.syncTemplates = Object.assign({}, a.syncTemplates, { [msg.op]: msg.tpl });
        }
      });
      const allPosts = acct.posts || [];
      const articlePosts = allPosts.filter((p) => p && p.kind === 'article');
      logEvent('info', 'ingest.content_ok', {
        posts: c.posts ? c.posts.length : 0,
        total: allPosts.length,
        articles: articlePosts.length,
        untitledArticles: articlePosts.filter((p) => !p.text).length,
        hasUserId: !!acct.userId,
      });
    } else if (msg.op === 'UserArticlesTweets' || msg.op === 'ArticleEntitiesSlice') {
      const parsed = P.parseArticleTitles(json);
      if (!parsed) {
        logEvent('warn', 'ingest.article_titles_empty', {
          op: msg.op,
          dataKeys: json && json.data ? Object.keys(json.data) : [],
        });
        return;
      }
      if (!handle) return void pending.push(msg);
      const untitledBefore = (acct && acct.posts ? acct.posts : []).filter((p) => p && p.kind === 'article' && !p.text).length;
      acct = await S.update(handle, (a) => {
        S.mergeArticleTitles(a, parsed);
        if (msg.tpl && (!msg.fromReplay || !a.syncTemplates || !a.syncTemplates[msg.op])) {
          a.syncTemplates = Object.assign({}, a.syncTemplates, { [msg.op]: msg.tpl });
        }
      });
      const remainingUntitled = (acct && acct.posts ? acct.posts : []).filter((p) => p && p.kind === 'article' && !p.text).length;
      logEvent('info', 'ingest.article_titles_ok', {
        op: msg.op,
        parsedCount: Object.keys(parsed.titles).length,
        untitledBefore,
        remainingUntitled,
      });
    }
    if (msg.op === 'contentPageQuery' || msg.op === 'accountOverviewDailyQuery') {
      maybeFetchArticleTitles();
    }
    await syncOnboardingState();
    renderSoon();
  }

  function showSyncNote(text) {
    clearTimeout(syncNoteTimer);
    ui.syncNote = text;
    renderSoon();
    syncNoteTimer = setTimeout(() => {
      ui.syncNote = '';
      renderSoon();
    }, 4000);
  }

  function finishSync(res) {
    if (!activeSync) return;
    const { startedAt, timeout, reason } = activeSync;
    clearTimeout(timeout);
    activeSync = null;
    const elapsed = Date.now() - startedAt;
    const wait = reason === 'manual' ? Math.max(0, 500 - elapsed) : 0;
    setTimeout(() => {
      ui.syncing = false;
      const synced = res && Array.isArray(res.synced) ? res.synced : [];
      const failed = res && Array.isArray(res.failed) ? res.failed : [];
      logEvent(
        failed.length ? 'warn' : 'info',
        'sync.done',
        { reason, synced, failed, timings: res && res.timings ? res.timings : undefined }
      );
      if (failed.length && !synced.length) {
        showSyncNote(V.L('自动同步暂未成功，打开分析页可重新同步', 'Auto sync failed; open Analytics to resync'));
      } else if (reason === 'manual' && !synced.includes('ocrApi') && !OCR_PATH.test(location.pathname)) {
        showSyncNote(V.L('已同步曝光；打开一次「收益」页后可同步收益', 'Views synced; open Rewards once to sync earnings'));
      } else {
        renderSoon();
      }
      if (reason === 'manual') maybeFetchArticleTitles();
    }, wait);
  }

  async function triggerSync(reason) {
    if (ui.syncing || !handle || !acct) return;
    if (reason === 'manual') {
      const prefix = handle.toLowerCase() + ':';
      for (const k of [...articleFetchAttempted]) {
        if (k.startsWith(prefix)) articleFetchAttempted.delete(k);
      }
      articleSkipLogged.clear();
      articleWebpackRetries = 0;
    }
    const templates = acct.syncTemplates || {};
    const replayTemplates = buildReplayTemplates(acct, Date.now());
    const hasTpl = Object.keys(replayTemplates).length > 0;
    const onOcr = OCR_PATH.test(location.pathname);
    if (!hasTpl && !onOcr) {
      logEvent('info', 'sync.skip_no_tpl', { reason, path: location.pathname });
      if (reason === 'manual') showSyncNote(V.L('请先打开一次「分析」页以建立自动同步', 'Open Analytics once to enable auto sync'));
      return;
    }
    logEvent('info', 'sync.start', {
      reason,
      ops: Object.keys(replayTemplates),
      onOcr,
      synthesizedOcr: !templates.ocrApi && !!replayTemplates.ocrApi,
    });
    ui.syncing = true;
    ui.syncNote = '';
    renderSoon();

    const now = Date.now();
    acct = await S.update(handle, (a) => {
      a.updated = Object.assign({ overview: 0, content: 0, ocr: 0, syncAttempt: 0 }, a.updated, { syncAttempt: now });
    });

    if (onOcr) watchOcrPage();
    if (!hasTpl) {
      activeSync = { id: 0, startedAt: now, timeout: setTimeout(() => finishSync({ synced: ['ocr'], failed: [] }), 750) };
      return;
    }

    const id = ++syncSeq;
    const timeout = setTimeout(() => finishSync({ synced: [], failed: [{ op: 'timeout', status: 0 }] }), 20000);
    activeSync = { id, startedAt: now, timeout, reason, hadOcrReq: !!replayTemplates.ocrApi };
    window.postMessage({ source: 'xguru:sync-req', id, templates: replayTemplates }, location.origin);
  }

  function checkAutoSync() {
    if (!handle || !acct || !settings || ui.syncing || ui.showSettings) return;
    if (settings.autoSync === false) return;
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    const templates = acct.syncTemplates || {};
    const replayTemplates = buildReplayTemplates(acct, now);
    if (!Object.keys(replayTemplates).length) return;
    const intervalMs = Math.max(3, Number(settings.syncIntervalMin) || 3) * 60000;
    const u = acct.updated || {};
    const lastAttempt = u.syncAttempt || 0;
    const lastCore = Math.max(u.overview || 0, u.content || 0, lastAttempt);
    const needOcrBackfill = !templates.ocrApi && !!replayTemplates.ocrApi && u.ocr > 0 && now - u.ocr >= 10 * 60000 && now - lastAttempt >= 30000;
    if (needOcrBackfill || now - lastCore >= intervalMs) triggerSync('auto');
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data) return;
    if (ev.data.source === 'xguru:tap-ready') {
      window.postMessage({ source: 'xguru:ready' }, location.origin);
      return;
    }
    if (ev.data.source === 'xguru:capture') ingest(ev.data);
    else if (ev.data.source === 'xguru:route') handleRouteChange();
    else if (ev.data.source === 'xguru:gql-seen') {
      const { opName, host: gqlHost, method, path } = ev.data;
      const k = `${path}|${gqlHost}|${opName}`;
      if (!seenGqlLog.has(k) && seenGqlLog.size < 40) {
        seenGqlLog.add(k);
        logEvent('info', 'net.gql_unmatched', { opName, host: gqlHost, method, path });
      }
    } else if (ev.data.source === 'xguru:sync-done' && activeSync && ev.data.id === activeSync.id) {
      finishSync(ev.data);
    } else if (ev.data.source === 'xguru:fetch-articles-done') {
      const d = ev.data;
      logEvent(d.ok ? 'info' : 'warn', 'articles.fetch_done', {
        ok: !!d.ok,
        reason: d.reason || null,
        status: d.status || 0,
        queryId: d.queryId || null,
        len: d.len || 0,
        chunks: d.chunks != null ? d.chunks : null,
        errName: d.errName || null,
      });
      if (!d.ok && d.reason === 'no_webpack_op' && articleWebpackRetries < 2) {
        for (const k of pendingArticleKeys) articleFetchAttempted.delete(k);
        articleWebpackRetries++;
        clearTimeout(articleRetryTimer);
        articleRetryTimer = setTimeout(maybeFetchArticleTitles, 3500);
      }
    }
  });
  window.postMessage({ source: 'xguru:ready' }, location.origin);

  /* ---------- 采集：原创内容奖励页文字 ---------- */

  let ocrTimer = null;
  let ocrDomPending = false;

  /** 检查原创内容奖励页中“订阅 X 蓝V”门槛行左侧图标（已勾选 met / 未满足打叉 unmet / 未知 unknown） */
  function detectOcrPremiumStatus(root) {
    if (!root || typeof document === 'undefined' || !document.createTreeWalker) return 'unknown';
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walk.nextNode())) {
      const txt = (node.nodeValue || '').trim();
      if (!txt || !P.isOcrPremiumRow(txt)) continue;
      let el = node.parentElement;
      for (let depth = 0; depth < 6 && el && el !== root.parentElement; depth++, el = el.parentElement) {
        const svgs = el.querySelectorAll('svg');
        if (svgs.length > 3) break; // 限制在单个门槛行容器内，避免跨行误读其他门槛的对勾图标
        for (const svg of svgs) {
          const paths = [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d') || '');
          const st = P.classifyOcrRequirementIcon(paths);
          if (st === 'met' || st === 'unmet') return st;
        }
      }
    }
    return 'unknown';
  }

  function watchOcrPage() {
    clearInterval(ocrTimer);
    if (!OCR_PATH.test(location.pathname)) {
      ocrDomPending = false;
      return;
    }
    ocrDomPending = true;
    let tries = 0;
    let lastSig = '';
    let checking = false;
    const checkOcr = async () => {
      if (checking) return;
      checking = true;
      try {
        tries++;
        if (!OCR_PATH.test(location.pathname) || tries > 30) {
          ocrDomPending = false;
          clearInterval(ocrTimer);
          scheduleSpotlight();
          return;
        }
        const main = document.querySelector('main[role="main"]') || document.querySelector('main');
        if (!main || !handle) return;
        const primary = main.querySelector('[data-testid="primaryColumn"]') || main;
        const lines = (primary.innerText || '').split('\n');
        const ocr = P.parseOcrLines(lines);
        if (ocr.status === 'unknown') return;
        const premStatus = detectOcrPremiumStatus(primary);
        if (premStatus === 'unmet') ocr.needsPremium = true;
        else if (premStatus === 'met') ocr.needsPremium = false;
        if (ocr.status === 'enrolled' || premStatus !== 'unknown' || tries >= 4) {
          ocrDomPending = false;
        }
        const sig = JSON.stringify(ocr);
        if (sig === lastSig) {
          ocrDomPending = false;
          clearInterval(ocrTimer); // 连续两次一致，页面已稳定
          scheduleSpotlight();
          return;
        }
        lastSig = sig;
        acct = await S.update(handle, (a) => S.mergeOcr(a, ocr, Date.now()));
        if (acct.analyticsLocked) {
          ui.onboardModal = false;
          hideSpotlight();
        }
        logEvent('info', 'ocr.dom_parsed', {
          status: ocr.status,
          payouts: ocr.payouts.length,
          progress: ocr.progress.length,
          needsPremium: ocr.needsPremium != null ? ocr.needsPremium : null,
        });
        await syncOnboardingState();
        renderSoon();
      } finally {
        checking = false;
      }
    };
    checkOcr();
    ocrTimer = setInterval(checkOcr, 700);
  }

  /* ---------- 识别：非蓝V付费墙拦截 ---------- */

  let paywallTimer = null;
  function watchAnalyticsPaywall() {
    clearInterval(paywallTimer);
    if (!PAYWALL_PATH.test(location.pathname) && !ANALYTICS_PATH.test(location.pathname)) return;
    let tries = 0;
    const check = async () => {
      tries++;
      if ((!PAYWALL_PATH.test(location.pathname) && !ANALYTICS_PATH.test(location.pathname)) || tries > 15) {
        clearInterval(paywallTimer);
        return;
      }
      if (!handle || !acct) return;
      const hasOverview = !!(acct.daily && Object.keys(acct.daily).length > 0);
      const hasContentSynced = !!(acct.posts && acct.posts.length > 0) || !!(acct.updated && acct.updated.content > 0);
      const isEnrolled = !!(acct.ocr && acct.ocr.status === 'enrolled');
      if (hasOverview || hasContentSynced || isEnrolled) {
        clearInterval(paywallTimer);
        return;
      }
      const main = document.querySelector('main[role="main"]') || document.querySelector('main');
      const texts = [...document.querySelectorAll('[role="dialog"]')].map((d) => d.innerText || '');
      if (main) texts.push(main.innerText || '');
      if (!P.isAnalyticsPaywall(location.pathname, texts)) return;
      clearInterval(paywallTimer);
      if (!acct.analyticsLocked) {
        acct = await S.update(handle, (a) => { a.analyticsLocked = true; });
        ui.onboardModal = false;
        hideSpotlight();
        logEvent('info', 'analytics.paywall_detected', { path: location.pathname });
        renderSoon();
      }
    };
    check();
    paywallTimer = setInterval(check, 700);
  }

  /* ---------- SPA 路由 ---------- */

  /* 头像与昵称：读左下角账号按钮（跳过头像区第三方徽章） */
  async function syncProfileMeta() {
    if (!handle || !acct) return;
    const btn = findAccountSwitcherBtn(handle);
    const img = (btn && btn.querySelector(AVATAR_IMG_SEL)) ||
      document.querySelector(`header button ${AVATAR_IMG_SEL}, nav button ${AVATAR_IMG_SEL}`) ||
      document.querySelector(`nav a[href="/${CSS && CSS.escape ? CSS.escape(handle) : handle}"] ${AVATAR_IMG_SEL}`);
    const src = img && /^https:\/\/pbs\.twimg\.com\//.test(img.src) ? img.src.replace('_normal.', '_bigger.') : null;
    const name = detectDisplayName(handle);
    const needAvatar = !!(src && src !== acct.avatar);
    const needName = !!(name && name !== acct.displayName);
    if (needAvatar || needName) {
      acct = await S.update(handle, (a) => {
        if (needAvatar) a.avatar = src;
        if (needName) a.displayName = name;
      });
      if (settings) render();
    }
  }

  let lastPath = location.pathname;
  function handleRouteChange() {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    logEvent('info', 'route.change', { path: lastPath, allowed: isPanelAllowed() });
    bootAt = Date.now();
    watchOcrPage();
    watchAnalyticsPaywall();
    if (!isPanelAllowed()) {
      hidePanelUi();
      return;
    }
    startMountObserver();
    if (handle && acct && settings) render();
  }

  setInterval(() => {
    const detected = detectHandle();
    if (detected && detected !== handle) setHandle(detected, false);
    else if (handle) syncProfileMeta();
    handleRouteChange();
    if (!isPanelAllowed()) {
      hidePanelUi();
      return;
    }
    if (handle && acct && settings) {
      if ((ui.onboardModal || ui.celebrateModal) && host && host.isConnected) return;
      const hostVisible = host && host.isConnected && host.getBoundingClientRect().width >= 200;
      if (!hostVisible || (settings.embedSidebar !== false && !isEmbedded)) {
        render();
      } else if (isEmbedded) {
        applyEmbedMetrics();
      }
    }
  }, 800);

  /* ---------- 浮层 ---------- */

  /*
   * X 刷新时先显示启动页：<body style="background-color:#000"> + #placeholder（黑底 X 标志），
   * 应用加载完才换成真正的主题背景。启动页期间不显示面板，也不按它的黑底判断深浅色，
   * 否则面板会先黑一下再变亮。
   */
  function appReady() {
    if (document.getElementById('placeholder')) return false;
    if (document.querySelector('[data-testid="primaryColumn"], main[role="main"], main')) return true;
    return Date.now() - startedAt > 10000; // 兜底：结构变化时最多等 10 秒
  }

  let readyObserver = null;
  function waitAppReady() {
    if (readyObserver || !document.documentElement) return;
    readyObserver = new MutationObserver(() => {
      if (!appReady()) return;
      readyObserver.disconnect();
      readyObserver = null;
      if (handle && acct && settings) render();
    });
    readyObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function isDark() {
    if (document.body && appReady()) {
      const bg = getComputedStyle(document.body).backgroundColor;
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(bg || '');
      if (m && (m[4] == null || Number(m[4]) > 0)) {
        const dark = 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3] < 128;
        if (settings && settings.lastDark !== dark) {
          settings.lastDark = dark;
          S.saveSettings({ lastDark: dark }).catch(() => {});
        }
        return dark;
      }
    }
    const cs = document.documentElement && document.documentElement.style && document.documentElement.style.colorScheme;
    if (cs === 'dark') return true;
    if (cs === 'light') return false;
    return !!(settings && settings.lastDark);
  }

  function isNoSidebarRoute() {
    return /^\/(messages|i\/account_analytics|i\/jf\/|settings\/)/.test(location.pathname);
  }

  function isPanelAllowed() {
    return P.isAllowedPanelRoute(location.pathname, handle);
  }

  function hidePanelUi() {
    hideTip();
    hideSpotlight();
    closeExposureModal();
    stopMountObserver();
    setScrollLock(false);
    if (host && host.parentElement) host.remove();
    isEmbedded = false;
    isModalHost = false;
    lastHtml = '';
  }

  let obsRaf = 0;
  function startMountObserver() {
    if (mountObserver || !document.documentElement) return;
    if (!isPanelAllowed()) return;
    if (settings && settings.embedSidebar === false) return;
    mountObserver = new MutationObserver(() => {
      if (obsRaf) return;
      obsRaf = requestAnimationFrame(() => {
        obsRaf = 0;
        if (!handle || !acct || !settings) return;
        if (!isPanelAllowed()) {
          hidePanelUi();
          return;
        }
        if (ui.onboardModal || ui.celebrateModal) return;
        if (settings.embedSidebar === false) return stopMountObserver();
        const hostOk = host && host.isConnected && host.getBoundingClientRect().width >= 200;
        if (isEmbedded && hostOk) return;
        if (findSidebarSlot()) render();
      });
    });
    mountObserver.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => {
      if (handle && acct && settings && isPanelAllowed()) {
        const hostOk = host && host.isConnected && host.getBoundingClientRect().width >= 200;
        if (!hostOk) render();
      }
      stopMountObserver();
    }, 8000);
  }

  function stopMountObserver() {
    if (!mountObserver) return;
    mountObserver.disconnect();
    mountObserver = null;
  }

  /*
   * X 右侧栏结构：sidebarColumn > … > 粘性容器(position:sticky，X 用 JS 把 top 设成负值，
   * 让整列滚到底部对齐后停住) > 卡片栈。搜索框是卡片栈里 position:fixed 的第一项，后面跟一个等高占位块。
   * 面板如果夹在卡片中间，就会随整列被推出可视区、或滑到搜索框底下被盖住。
   * 所以把面板放在搜索框占位块之后（卡片栈第一张卡片位置），并用 position:sticky 吸附在搜索框下方，
   * X 原生卡片滚动时从面板下方经过，面板始终在最上层可见。
   */
  function findSearchBar(col) {
    const form = col.querySelector('form[role="search"]') || col.querySelector('[data-testid="SearchBox_Search_Input"]');
    if (!form) return null;
    let el = form;
    while (el && el !== col) {
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed') return el;
      if (pos === 'sticky') {
        const r = el.getBoundingClientRect();
        if (r.height >= 24 && r.height <= 120) return el;
      }
      el = el.parentElement;
    }
    // x-web 中搜索框可能为普通流式块（不固定），沿父链找 col 内与其它卡片同级的搜索栏容器
    let candidate = null;
    el = form;
    while (el && el !== col) {
      const p = el.parentElement;
      if (p && p.children.length >= 2 && p.getBoundingClientRect().width >= 240) {
        const r = el.getBoundingClientRect();
        if (r.height >= 24 && r.height <= 120) candidate = el;
      }
      el = p;
    }
    return candidate;
  }

  function findSidebarColumn() {
    const byTestId = document.querySelector('[data-testid="sidebarColumn"]');
    if (byTestId) return byTestId;
    if (typeof window === 'undefined' || window.innerWidth < 980) return null;
    const primary = document.querySelector('[data-testid="primaryColumn"]');
    const header = document.querySelector('header');
    const seeds = [...document.querySelectorAll('aside, [role="complementary"], form[role="search"], [data-testid="SearchBox_Search_Input"]')];
    for (const seed of seeds) {
      if ((header && header.contains(seed)) || (primary && primary.contains(seed))) continue;
      if (seed.closest && seed.closest('nav')) continue;
      const seedMain = seed.closest && seed.closest('main');
      if (seedMain && seedMain.getBoundingClientRect().width <= 760) continue;
      let el = seed;
      let best = null;
      while (el && el.tagName !== 'MAIN' && el !== document.body && el !== document.documentElement) {
        const r = el.getBoundingClientRect();
        if (r.width >= 260 && r.width <= 480 && r.left >= window.innerWidth * 0.5) {
          best = el;
        }
        el = el.parentElement;
      }
      if (best) return best;
    }
    return null;
  }

  const EMBED_GAP = 12;
  function embedTop() {
    const col = findSidebarColumn();
    const bar = col && findSearchBar(col);
    const pos = bar ? getComputedStyle(bar).position : '';
    const pinned = pos === 'fixed' || pos === 'sticky';
    const rawBottom = pinned && bar ? bar.getBoundingClientRect().bottom : 0;
    const bottom = rawBottom > 0 && rawBottom <= 160 ? rawBottom : 0;
    return Math.round(bottom) + EMBED_GAP;
  }

  /* 吸附位置与最大高度：随搜索框高度、窗口高度变化 */
  function applyEmbedMetrics() {
    if (!host || !isEmbedded) return;
    const top = embedTop();
    const maxH = Math.max(240, window.innerHeight - top - 16);
    if (host.style.top !== top + 'px') host.style.top = top + 'px';
    if (host.style.getPropertyValue('--xp-max-h') !== maxH + 'px') host.style.setProperty('--xp-max-h', maxH + 'px');
  }

  function findSidebarSlot() {
    const col = findSidebarColumn();
    if (!col || !col.isConnected) return null;
    const colRect = col.getBoundingClientRect();
    if (colRect.width < 260) return null;

    // 首选：搜索框（及其占位块）正下方
    const bar = findSearchBar(col);
    if (bar && bar.parentElement && bar.parentElement.getBoundingClientRect().width >= 240) {
      let after = bar;
      const next = bar.nextElementSibling;
      if (next && next !== host && next.children.length === 0) after = next; // 搜索框的占位块
      return { container: bar.parentElement, after };
    }

    // 优先定位 sidebarColumn 内带 position:sticky 的滚动跟随容器，保证随右侧栏一起跟随滚动
    const stickyRoot = [...col.querySelectorAll('div')].find((d) => {
      const pos = getComputedStyle(d).position;
      return pos === 'sticky' && d.getBoundingClientRect().width >= 240;
    }) || col;

    // 只匹配顶层卡片（aside / section / article），避免误匹配卡片内部的 UserCell/trend
    const cards = stickyRoot.querySelectorAll('aside, section, article');
    let firstCard = null;
    for (const c of cards) {
      if (c !== col && c.getBoundingClientRect().width >= 200) {
        firstCard = c;
        break;
      }
    }
    if (firstCard) {
      // 在 stickyRoot 内部向上找到卡片所在的纵向 flex 列表，把面板插在第一张卡片正上方（搜索框下方）
      let best = null;
      let el = firstCard;
      while (el && el.parentElement && el.parentElement !== col) {
        const p = el.parentElement;
        if (stickyRoot !== col && !stickyRoot.contains(p)) break;
        if (p.children.length >= 2) {
          const cs = getComputedStyle(p);
          if (cs.display === 'flex' && cs.flexDirection === 'column' && p.getBoundingClientRect().width >= 240) {
            best = { container: p, before: el };
          }
        }
        el = p;
      }
      if (best) return best;
      if (firstCard.parentElement && firstCard.parentElement.getBoundingClientRect().width >= 240) {
        return { container: firstCard.parentElement, before: firstCard };
      }
    }

    // x-web 兜底：当 <aside> 内卡片均为纯 div 时，定位纵向容器并在搜索栏后（或首张卡片前）插入
    const stack = [stickyRoot, ...stickyRoot.querySelectorAll('div')].find((d) => {
      if (d === host) return false;
      const cs = getComputedStyle(d);
      if (cs.display !== 'flex' || cs.flexDirection !== 'column') return false;
      if (d.getBoundingClientRect().width < 240) return false;
      return [...d.children].some((ch) => ch !== host && ch.getBoundingClientRect().height >= 24);
    }) || stickyRoot;
    const firstChild = [...stack.children].find((ch) => ch !== host && ch.getBoundingClientRect().height >= 24 && ch.getBoundingClientRect().width >= 200);
    if (!firstChild) return null;
    if (firstChild.querySelector && firstChild.querySelector('form[role="search"], [data-testid="SearchBox_Search_Input"], input[type="search"]')) {
      return { container: stack, after: firstChild };
    }
    return { container: stack, before: firstChild };
  }

  function shouldShowOnboardModal() {
    if (!document.body || !acct || !settings || ui.dismissOnboard || ui.showSettings) return false;
    if (!isPanelAllowed()) return false;
    if (acct.analyticsLocked) return false;
    if (ANALYTICS_PATH.test(location.pathname) || CREATOR_PATH.test(location.pathname)) return false;
    const hasOcr = !!(acct.ocr && acct.ocr.status && acct.ocr.status !== 'unknown');
    const hasOverview = acct.daily && Object.keys(acct.daily).length > 0;
    const hasContentSynced = !!(acct.posts && acct.posts.length > 0) || !!(acct.updated && acct.updated.content > 0);
    return !hasOcr && !hasOverview && !hasContentSynced;
  }

  function setScrollLock(locked) {
    if (locked === scrollLocked) return;
    const html = document.documentElement;
    const body = document.body;
    if (locked) {
      prevOverflow = {
        html: html ? html.style.overflow : '',
        body: body ? body.style.overflow : '',
      };
      if (html) html.style.overflow = 'hidden';
      if (body) body.style.overflow = 'hidden';
      scrollLocked = true;
    } else {
      if (html) html.style.overflow = prevOverflow ? prevOverflow.html : '';
      if (body) body.style.overflow = prevOverflow ? prevOverflow.body : '';
      prevOverflow = null;
      scrollLocked = false;
    }
  }

  function syncScrollLock() {
    const locked = !!ui.onboardModal || (!!ui.celebrateModal && !ui.showSettings) || !!ui.exposureModal;
    setScrollLock(locked);
  }

  function syncMount() {
    if (!host) return;
    const onboard = shouldShowOnboardModal();
    ui.onboardModal = onboard;
    const modal = onboard || (!!ui.celebrateModal && !ui.showSettings);
    syncScrollLock();
    if (modal) {
      hideSpotlight();
      if (host.parentElement !== document.documentElement && document.documentElement) {
        hideTip();
        document.documentElement.appendChild(host);
      }
      isEmbedded = false;
      isModalHost = true;
      host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483000;';
      if (shadow) {
        const wrap = shadow.querySelector('.wrap');
        if (wrap) wrap.classList.remove('embedded');
      }
      return;
    }

    const wantEmbed = settings ? settings.embedSidebar !== false : true;

    // 已稳定嵌入在可见的 sidebarColumn 内时保持原位，避免滚动导致卡片虚拟化时误跳回浮层
    if (wantEmbed && isEmbedded && host.isConnected) {
      const col = findSidebarColumn();
      if (col && col.contains(host) && col.getBoundingClientRect().width >= 260) {
        // 搜索框后出现时（先挂在了备用位置），仍需挪到搜索框正下方
        const bar = findSearchBar(col);
        const prev = host.previousElementSibling;
        const atTop = !bar || prev === bar || (prev && prev.previousElementSibling === bar && prev.children.length === 0);
        if (atTop) {
          applyEmbedMetrics();
          return;
        }
      }
    }

    const slot = wantEmbed ? findSidebarSlot() : null;
    if (slot) {
      const needMove = host.parentElement !== slot.container || !host.isConnected ||
        (slot.after && host.previousElementSibling !== slot.after);
      if (needMove) {
        hideTip();
        if (slot.after && slot.after.parentElement === slot.container) {
          slot.container.insertBefore(host, slot.after.nextSibling);
        } else if (slot.before && slot.before.parentElement === slot.container) {
          slot.container.insertBefore(host, slot.before);
        } else {
          slot.container.prepend(host);
        }
      }
      if (!isEmbedded || isModalHost || needMove) {
        isEmbedded = true;
        isModalHost = false;
        // sticky + z-index:1：吸附在搜索框下方，盖在 X 原生卡片之上；搜索框(z-index:2)及其下拉仍在面板之上
        host.style.cssText = 'all:initial;display:block;position:sticky;z-index:1;width:100%;margin:0 0 16px 0;box-sizing:border-box;';
        if (shadow) {
          const wrap = shadow.querySelector('.wrap');
          if (wrap) wrap.classList.add('embedded');
        }
      }
      applyEmbedMetrics();
    } else {
      // 嵌入模式下页面刚加载前 2.5 秒等待右侧栏出现，避免先在右下角闪烁
      if (wantEmbed && !isNoSidebarRoute() && Date.now() - bootAt < 2500) {
        startMountObserver();
        return;
      }
      const needMove = host.parentElement !== document.documentElement || !host.isConnected;
      if (needMove && document.documentElement) {
        hideTip();
        document.documentElement.appendChild(host);
      }
      const wasModal = isModalHost;
      isModalHost = false;
      if (isEmbedded || wasModal || needMove) {
        isEmbedded = false;
        host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;right:96px;bottom:20px;';
        applyPos();
        if (shadow) {
          const wrap = shadow.querySelector('.wrap');
          if (wrap) wrap.classList.remove('embedded');
        }
      }
    }
  }

  function ensureHost() {
    if (!host) {
      host = document.createElement('div');
      host.id = 'xguru-root';
      host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;right:96px;bottom:20px;';
      shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>${window.XP.styles}</style><div class="wrap"></div>`;
      shadow.addEventListener('click', onClick);
      shadow.addEventListener('mouseover', onTipOver);
      shadow.addEventListener('mouseout', onTipOut);
      shadow.addEventListener('focusin', onTipOver);
      shadow.addEventListener('focusout', onTipOut);
      shadow.addEventListener('scroll', () => {
        hideTip();
        scheduleSpotlight();
      }, true);
      shadow.addEventListener('wheel', (ev) => {
        const sc = ev.target && ev.target.closest && ev.target.closest('.chart-scroll');
        if (!sc || sc.scrollWidth <= sc.clientWidth) return;
        if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
        const prev = sc.scrollLeft;
        sc.scrollLeft += ev.deltaY;
        if (sc.scrollLeft !== prev) {
          ev.preventDefault();
          hideTip();
        }
      }, { passive: false });
      shadow.addEventListener('mousedown', onDragStart);
      shadow.addEventListener('keydown', (ev) => {
        const t = ev.target;
        if ((ev.key === 'Enter' || ev.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button' && t.dataset.act) {
          ev.preventDefault();
          t.click();
        }
      });
    }
    syncMount();
  }

  function isFloatingHost() {
    return !!(host && shadow && !isEmbedded && !isModalHost);
  }

  function measureFloatingSize() {
    const wrap = shadow && shadow.querySelector('.wrap');
    const target = (wrap && wrap.firstElementChild) || host;
    if (!target) return { width: 0, height: 0 };
    const r = target.getBoundingClientRect();
    return {
      width: r.width || target.offsetWidth || 0,
      height: r.height || target.offsetHeight || 0,
    };
  }

  function applyPos(overridePos) {
    if (!isFloatingHost()) return null;
    const desired = overridePos || (settings && settings.pos) || null;
    const clamped = V.clampFloatingPos(
      desired,
      measureFloatingSize(),
      { width: window.innerWidth, height: window.innerHeight },
      8
    );
    // 默认放在 X 右下角悬浮按钮（Grok、私信）的左侧，避免遮挡；仅修正显示坐标，不覆写用户偏好
    host.style.right = clamped.right + 'px';
    host.style.bottom = clamped.bottom + 'px';
    return clamped;
  }

  let raf = 0;
  function renderSoon() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      render();
    });
  }

  function render() {
    if (!handle || !acct || !settings) return;
    if (!isPanelAllowed()) {
      hidePanelUi();
      return;
    }
    if (!appReady()) return void waitAppReady();
    ui.onSetupPage = OCR_PATH.test(location.pathname) || ANALYTICS_PATH.test(location.pathname);
    ensureHost();
    if (!host) return;
    const wrap = shadow.querySelector('.wrap');
    wrap.className = 'wrap' + (isDark() ? ' dark' : '') + (isEmbedded ? ' embedded' : '');
    const model = V.buildModel(acct, settings, Date.now());
    // 输入框或下拉框聚焦时不重绘，避免打断输入
    const activeTag = shadow.activeElement && shadow.activeElement.tagName;
    if (ui.showSettings && (activeTag === 'INPUT' || activeTag === 'SELECT')) return;
    const html = V.render(model, ui);
    if (html === lastHtml) {
      if (isFloatingHost()) applyPos();
      if (ui.exposureModal) renderExposureModal(model);
      scheduleSpotlight();
      return;
    }
    lastHtml = html;
    // 重绘会重建面板内部的滚动区，先记下滚动位置再还原，切换 Tab / 筛选时停在原处
    const oldContent = wrap.querySelector('.content');
    const keepTop = oldContent ? oldContent.scrollTop : 0;
    const pageY = window.scrollY;
    hideTip();
    wrap.innerHTML = html;
    if (isFloatingHost()) applyPos();
    const newContent = wrap.querySelector('.content');
    if (newContent && keepTop) newContent.scrollTop = keepTop;
    if (window.scrollY !== pageY) window.scrollTo(window.scrollX, pageY);
    if (ui.exposureModal) renderExposureModal(model);
    scheduleSpotlight();
  }

  /* 曝光明细全屏遮罩弹窗（独立挂在页面根节点，避免被右侧栏容器裁切） */
  let modalPortal = null;
  let modalWrap = null;
  let lastModalViewKey = '';
  function ensureModal() {
    if (modalWrap) return modalWrap;
    modalPortal = document.createElement('div');
    modalPortal.id = 'xguru-modal';
    modalPortal.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483300;display:none;';
    const modalShadow = modalPortal.attachShadow({ mode: 'open' });
    modalShadow.appendChild(shadow.querySelector('style').cloneNode(true));
    modalWrap = document.createElement('div');
    modalWrap.className = 'wrap';
    modalShadow.addEventListener('click', (ev) => {
      const b = ev.target.closest && ev.target.closest('[data-act]');
      if (!b || !ui.exposureModal) return;
      const act = b.dataset.act;
      const v = b.dataset.v;
      if (act === 'close-exposure') {
        if (ev.target.closest('[data-stop]') && !b.classList.contains('exp-close')) return;
        closeExposureModal();
      } else if (act === 'exp-kind') {
        ui.exposureModal.kind = v;
        ui.exposureModal.page = 1;
        renderExposureModal();
      } else if (act === 'exp-mode') {
        ui.exposureModal.mode = v;
        ui.exposureModal.page = 1;
        renderExposureModal();
      } else if (act === 'exp-page') {
        const next = Number(v);
        if (Number.isFinite(next) && next >= 1) {
          ui.exposureModal.page = next;
          renderExposureModal();
        }
      } else if (act === 'exp-metric') {
        hideTip();
        ui.exposureModal.chartMetric = v === 'imp' ? 'imp' : 'impV';
        renderExposureModal();
      } else if (act === 'exp-share') {
        hideTip();
        if (window.XP.share) {
          window.XP.share.open(V.buildModel(acct, settings, Date.now()), {
            dark: isDark(),
            exposure: Object.assign({}, ui.exposureModal),
            onPosted: () => closeExposureModal(),
            onClose: () => syncScrollLock(),
          });
        }
      } else if (act === 'exp-sync') {
        triggerSync('manual');
        renderExposureModal();
      }
    });
    modalShadow.addEventListener('mouseover', onTipOver);
    modalShadow.addEventListener('mouseout', onTipOut);
    modalShadow.addEventListener('focusin', onTipOver);
    modalShadow.addEventListener('focusout', onTipOut);
    modalShadow.addEventListener('scroll', hideTip, true);
    modalShadow.appendChild(modalWrap);
    document.documentElement.appendChild(modalPortal);
    return modalWrap;
  }
  function renderExposureModal(model) {
    if (!ui.exposureModal || !acct || !settings) return;
    const w = ensureModal();
    w.className = 'wrap' + (isDark() ? ' dark' : '');
    const m = model || V.buildModel(acct, settings, Date.now());
    const viewKey = `${ui.exposureModal.scope}:${ui.exposureModal.kind}:${ui.exposureModal.mode || ''}:${ui.exposureModal.page || 1}`;
    const sameView = viewKey === lastModalViewKey;
    lastModalViewKey = viewKey;
    const existingModal = w.querySelector('.exp-modal');
    if (!existingModal) {
      w.innerHTML = V.renderExposureModal(m, ui.exposureModal, ui);
    } else {
      const oldList = existingModal.querySelector('.exp-list');
      const keepTop = sameView && oldList ? oldList.scrollTop : 0;
      existingModal.innerHTML = V.renderExposureModalInner(m, ui.exposureModal, ui);
      const newList = existingModal.querySelector('.exp-list');
      if (newList && keepTop) newList.scrollTop = keepTop;
    }
    modalPortal.style.display = '';
  }
  function openExposureModal(scope) {
    if (!acct || !settings) return;
    hideTip();
    hideSpotlight();
    lastModalViewKey = '';
    const m = V.buildModel(acct, settings, Date.now());
    const defMode = m.exposure && m.exposure.range7 && m.exposure.range7.delta && m.exposure.range7.delta.coveredDays >= 7
      ? 'delta'
      : 'published';
    ui.exposureModal = { scope: scope === 'today' ? 'today' : '7d', kind: 'all', mode: defMode, page: 1, chartMetric: 'impV' };
    renderExposureModal(m);
    syncScrollLock();
    if (ui.exposureModal.scope === 'today' && !ui.syncing && ((m.exposure && m.exposure.today && !m.exposure.today.hasSnap) || !(m.todayTrace && m.todayTrace.length))) {
      triggerSync('auto');
    }
  }
  function closeExposureModal() {
    if (!ui.exposureModal) return;
    hideTip();
    ui.exposureModal = null;
    lastModalViewKey = '';
    if (modalPortal) modalPortal.style.display = 'none';
    if (modalWrap) modalWrap.innerHTML = '';
    syncScrollLock();
    scheduleSpotlight();
  }

  /* 悬停卡片独立挂在页面根节点，避开 X 侧栏的裁切和层叠上下文。 */
  let tipFor = null;
  let tip = null;
  function ensureTip() {
    if (tip) return tip;
    const portal = document.createElement('div');
    portal.id = 'xguru-tooltip';
    portal.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483500;pointer-events:none;';
    const tipShadow = portal.attachShadow({ mode: 'open' });
    tipShadow.appendChild(shadow.querySelector('style').cloneNode(true));
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    tip = document.createElement('div');
    tip.className = 'tip-layer';
    wrap.appendChild(tip);
    tipShadow.appendChild(wrap);
    document.documentElement.appendChild(portal);
    return tip;
  }
  function hideTip() {
    if (!tipFor) return;
    tipFor = null;
    tip.classList.remove('show');
  }
  function onTipOver(ev) {
    const t = ev.target.closest && ev.target.closest('[data-tip]');
    if (!t || t === tipFor) return;
    const src = t.querySelector(':scope > .tip-src');
    if (!src) return;
    tipFor = t;
    const layer = ensureTip();
    layer.parentElement.classList.toggle('dark', shadow.querySelector('.wrap').classList.contains('dark'));
    layer.innerHTML = src.innerHTML;
    layer.classList.toggle('wide', t.dataset.tip === 'wide');
    layer.classList.remove('show');
    const r = t.getBoundingClientRect();
    const w = layer.offsetWidth;
    const h = layer.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const topRoom = r.top - 18;
    const bottomRoom = window.innerHeight - r.bottom - 18;
    const above = topRoom >= h || topRoom > bottomRoom;
    const top = Math.max(8, Math.min(window.innerHeight - h - 8, above ? r.top - h - 10 : r.bottom + 10));
    layer.style.left = left + 'px';
    layer.style.top = top + 'px';
    layer.dataset.side = above ? 'top' : 'bottom';
    layer.style.setProperty('--ax', Math.max(14, Math.min(w - 14, r.left + r.width / 2 - left)) + 'px');
    layer.classList.add('show');
  }
  function onTipOut(ev) {
    if (!tipFor) return;
    const to = ev.relatedTarget;
    if (to && tipFor.contains(to)) return;
    hideTip();
  }

  /* ---------- 遮罩聚焦引导（Spotlight Portal） ---------- */
  let spotPortal = null;
  let spotWrap = null;
  let spotRaf = 0;
  let activeSpotlightStep = null;

  function ensureSpotlight() {
    if (spotWrap) return spotWrap;
    spotPortal = document.createElement('div');
    spotPortal.id = 'xguru-spotlight';
    spotPortal.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483200;pointer-events:none;';
    const spotShadow = spotPortal.attachShadow({ mode: 'open' });
    spotShadow.appendChild(shadow.querySelector('style').cloneNode(true));
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.innerHTML = `<div class="spot-wrap">
      <div class="spot-dim"></div>
      <div class="spot-ring"></div>
      <div class="spot-tip" role="dialog" aria-live="polite">
        <div class="spot-badge"></div>
        <div class="spot-title"></div>
        <div class="spot-desc"></div>
        <div class="spot-foot">
          <a class="spot-hint" href="#"></a>
          <button type="button" class="spot-skip" data-act="dismiss-spotlight"></button>
        </div>
      </div>
    </div>`;
    spotShadow.addEventListener('click', (ev) => {
      if (ev.target.closest('.spot-dim') || ev.target.closest('[data-act="dismiss-spotlight"]')) {
        dismissSpotlight();
      }
    });
    spotShadow.appendChild(wrap);
    document.documentElement.appendChild(spotPortal);
    spotWrap = wrap.querySelector('.spot-wrap');
    return spotWrap;
  }

  function hideSpotlight() {
    activeSpotlightStep = null;
    if (spotWrap) spotWrap.classList.remove('show');
    if (spotPortal) spotPortal.style.display = 'none';
  }

  async function dismissSpotlight() {
    const step = activeSpotlightStep || getSpotlightStep();
    if (step === 'homeCard') {
      hideSpotlight();
      logEvent('info', 'onboard.home_hint_dismissed', {});
      if (handle && acct && acct.onboardHomeHintPending) {
        acct.onboardHomeHintPending = false;
        acct = await S.update(handle, (a) => { a.onboardHomeHintPending = false; });
      }
      return;
    }
    ui.dismissSpotlight = true;
    hideSpotlight();
    logEvent('info', 'onboard.spotlight_dismissed', { step });
    if (handle && acct && !acct.onboardSpotlightDismissed) {
      acct.onboardSpotlightDismissed = true;
      acct = await S.update(handle, (a) => { a.onboardSpotlightDismissed = true; });
    }
  }

  function getSpotlightStep() {
    if (!handle || !acct || !settings || !shadow) return null;
    if (!isPanelAllowed()) return null;
    if (ui.collapsed || ui.showSettings || ui.onboardModal || ui.celebrateModal || ui.exposureModal) return null;
    if (acct.onboardHomeHintPending && HOME_PATH.test(location.pathname)) {
      const wantEmbed = settings ? settings.embedSidebar !== false : true;
      if (host && host.isConnected && (!wantEmbed || isEmbedded || Date.now() - bootAt >= 2500)) {
        return 'homeCard';
      }
      return null;
    }
    if (ui.dismissSpotlight || acct.onboardSpotlightDismissed || acct.analyticsLocked) return null;
    if (ocrDomPending && OCR_PATH.test(location.pathname)) return null;
    const hasOverview = !!(acct.daily && Object.keys(acct.daily).length > 0);
    const hasContentSynced = !!(acct.posts && acct.posts.length > 0) || !!(acct.updated && acct.updated.content > 0);
    const hasOcr = !!(acct.ocr && acct.ocr.status && acct.ocr.status !== 'unknown');
    if (!hasOcr && !OCR_PATH.test(location.pathname)) return 'step1';
    if (hasOcr && !hasOverview && !ANALYTICS_PATH.test(location.pathname)) return 'step2';
    if (hasOcr && hasOverview && !hasContentSynced && !CONTENT_PATH.test(location.pathname)) return 'stepContent';
    return null;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function syncSpotlight() {
    const step = getSpotlightStep();
    if (!step) return hideSpotlight();
    const target = step === 'homeCard'
      ? shadow.querySelector('.card')
      : shadow.querySelector(`[data-onboard-target="${step}"]`);
    if (!target) return hideSpotlight();
    const firstShow = activeSpotlightStep !== step;
    if (firstShow && step !== 'homeCard') {
      const contentEl = shadow.querySelector('.content');
      if (contentEl) {
        const cr = contentEl.getBoundingClientRect();
        const tr = target.getBoundingClientRect();
        if (tr.top < cr.top || tr.bottom > cr.bottom) {
          target.scrollIntoView({ block: 'nearest' });
        }
      }
    }
    const r = target.getBoundingClientRect();
    if (r.width < 10 || r.height < 10 || r.bottom <= 0 || r.top >= window.innerHeight) {
      return hideSpotlight();
    }
    const sw = ensureSpotlight();
    spotPortal.style.display = '';
    sw.parentElement.classList.toggle('dark', shadow.querySelector('.wrap').classList.contains('dark'));

    const pad = 4;
    const left = Math.max(0, Math.round(r.left - pad));
    const top = Math.max(0, Math.round(r.top - pad));
    const right = Math.min(window.innerWidth, Math.round(r.right + pad));
    const bottom = Math.min(window.innerHeight, Math.round(r.bottom + pad));
    const w = Math.max(0, right - left);
    const h = Math.max(0, bottom - top);
    if (!w || !h) return hideSpotlight();

    const dimEl = sw.querySelector('.spot-dim');
    dimEl.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px)`;
    const ringEl = sw.querySelector('.spot-ring');
    ringEl.style.left = left + 'px';
    ringEl.style.top = top + 'px';
    ringEl.style.width = w + 'px';
    ringEl.style.height = h + 'px';

    V.setLang(V.resolveLang(settings && settings.lang));
    const hintEl = sw.querySelector('.spot-hint');
    const skipBtn = sw.querySelector('.spot-skip');
    if (step === 'homeCard') {
      sw.querySelector('.spot-badge').textContent = V.L('引导完成', 'All set');
      sw.querySelector('.spot-title').textContent = V.L('以后就在这里看数据', 'Your dashboard lives right here');
      sw.querySelector('.spot-desc').textContent = isEmbedded
        ? V.L('蓝V大神已嵌入主页右侧栏，以后打开 X 就能直接在这里看收益和爆款。', 'XGuru is pinned in your right sidebar—just check right here whenever you open X.')
        : V.L('蓝V大神已常驻在页面右下角，以后打开 X 就能直接在这里看收益和爆款。', 'XGuru stays right here at the bottom-right—check earnings and top posts anytime you open X.');
      hintEl.style.display = 'none';
      hintEl.removeAttribute('href');
      skipBtn.textContent = V.L('知道了', 'Got it');
      skipBtn.classList.add('primary');
    } else {
      const cfg = step === 'step2'
        ? {
            badge: V.L('第 2/3 步', 'Step 2 of 3'),
            title: V.L('点这里同步曝光趋势', 'Click to sync Analytics'),
            desc: V.L('打开一次数据分析页，即可读取每日曝光与蓝V占比趋势', 'Open X Analytics once to load daily views and verified share'),
            hint: V.L('直接点击高亮卡片 →', 'Click highlighted card →'),
            href: V.LINKS.analytics,
          }
        : step === 'stepContent'
          ? {
              badge: V.L('第 3/3 步', 'Step 3 of 3'),
              title: V.L('点这里同步近期爆款', 'Click to sync top posts'),
              desc: V.L('打开一次「数据分析 › 内容」页，即可抓取近期爆款榜', 'Open Analytics › Content once to load your top posts'),
              hint: V.L('去内容页同步 →', 'Open Content page →'),
              href: V.LINKS.content,
            }
          : {
              badge: V.L('第 1/3 步', 'Step 1 of 3'),
              title: V.L('点这里同步收益页', 'Click to sync Rewards'),
              desc: V.L('打开一次原创内容奖励页，即可确认开通状态与收益/进度', 'Open Creator Rewards once to check enrollment and rewards or progress'),
              hint: V.L('直接点击高亮卡片 →', 'Click highlighted card →'),
              href: V.LINKS.rewards,
            };
      sw.querySelector('.spot-badge').textContent = cfg.badge;
      sw.querySelector('.spot-title').textContent = cfg.title;
      sw.querySelector('.spot-desc').textContent = cfg.desc;
      hintEl.style.display = '';
      hintEl.textContent = cfg.hint;
      hintEl.href = target.getAttribute('href') || cfg.href;
      skipBtn.textContent = V.L('稍后再说', 'Later');
      skipBtn.classList.remove('primary');
    }

    const tipEl = sw.querySelector('.spot-tip');
    const tipW = tipEl.offsetWidth || 268;
    const tipH = tipEl.offsetHeight || 126;
    let side = 'left';
    let tipLeft = 12;
    let tipTop = 12;
    if (left >= tipW + 20) {
      side = 'left';
      tipLeft = left - tipW - 14;
      tipTop = clamp(Math.round(top + h / 2 - tipH / 2), 12, Math.max(12, window.innerHeight - tipH - 12));
      tipEl.style.setProperty('--ay', clamp(Math.round(top + h / 2 - tipTop), 18, tipH - 18) + 'px');
    } else if (window.innerWidth - right >= tipW + 20) {
      side = 'right';
      tipLeft = right + 14;
      tipTop = clamp(Math.round(top + h / 2 - tipH / 2), 12, Math.max(12, window.innerHeight - tipH - 12));
      tipEl.style.setProperty('--ay', clamp(Math.round(top + h / 2 - tipTop), 18, tipH - 18) + 'px');
    } else if (top >= tipH + 20) {
      side = 'top';
      tipTop = top - tipH - 14;
      tipLeft = clamp(Math.round(left + w / 2 - tipW / 2), 12, Math.max(12, window.innerWidth - tipW - 12));
      tipEl.style.setProperty('--ax', clamp(Math.round(left + w / 2 - tipLeft), 18, tipW - 18) + 'px');
    } else {
      side = 'bottom';
      tipTop = Math.min(window.innerHeight - tipH - 12, bottom + 14);
      tipLeft = clamp(Math.round(left + w / 2 - tipW / 2), 12, Math.max(12, window.innerWidth - tipW - 12));
      tipEl.style.setProperty('--ax', clamp(Math.round(left + w / 2 - tipLeft), 18, tipW - 18) + 'px');
    }
    tipEl.dataset.side = side;
    tipEl.style.left = tipLeft + 'px';
    tipEl.style.top = tipTop + 'px';

    if (firstShow) {
      activeSpotlightStep = step;
      logEvent('info', 'onboard.spotlight_show', { step, path: location.pathname });
    }
    sw.classList.add('show');
  }

  function scheduleSpotlight() {
    if (spotRaf) return;
    spotRaf = requestAnimationFrame(() => {
      spotRaf = 0;
      syncSpotlight();
    });
  }

  async function exportDiagnosticLog() {
    if (!Log) return;
    const logs = await Log.loadLogs();
    let version = '';
    try {
      version = (chrome.runtime && chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '';
    } catch (e) { /* 忽略 */ }
    const model = acct && settings ? V.buildModel(acct, settings, Date.now()) : null;
    const report = Log.buildDiagnosticReport({
      version,
      lang: settings ? settings.lang : 'auto',
      ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      path: location.pathname,
      settings,
      acct,
      model,
      logs,
      now: Date.now(),
    });
    const d = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xguru-diagnostic-${stamp}.json`;
    (document.body || document.documentElement).appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    logEvent('info', 'log.exported', { count: logs.length });
    clearTimeout(exportNoteTimer);
    ui.exportNote = V.L('诊断日志已导出', 'Diagnostic log exported');
    render();
    exportNoteTimer = setTimeout(() => {
      ui.exportNote = '';
      if (ui.showSettings) render();
    }, 4000);
  }

  async function onClick(ev) {
    // 同一次按压越过拖动阈值后，松手产生的点击不再执行面板操作。
    if (draggedSincePress && ev.detail > 0) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const v = b.dataset.v;
    if (act === 'collapse' || act === 'expand') {
      ui.collapsed = act === 'collapse';
      await positionSave;
      settings = await S.saveSettings({ collapsed: ui.collapsed });
    } else if (act === 'sync-now') {
      if (ui.showSettings) ui.showSettings = false;
      triggerSync('manual');
      return;
    } else if (act === 'settings') {
      ui.showSettings = !ui.showSettings;
      if (!ui.showSettings) ui.exportNote = '';
    } else if (act === 'open-exposure') {
      openExposureModal(v);
      return;
    } else if (act === 'share') {
      if (window.XP.share) window.XP.share.open(V.buildModel(acct, settings, Date.now()), { dark: isDark() });
      return;
    } else if (act === 'settings-back') {
      ui.showSettings = false;
      ui.exportNote = '';
    } else if (act === 'export-log') {
      await exportDiagnosticLog();
      return;
    } else if (act === 'dismiss-onboard') {
      if (ev.target.closest('[data-stop]') && !b.classList.contains('ob-close') && !b.classList.contains('ob-skip')) return;
      ui.dismissOnboard = true;
      ui.onboardModal = false;
      logEvent('info', 'onboard.modal_dismissed', {});
      syncMount();
    } else if (act === 'dismiss-celebrate' || act === 'celebrate-home') {
      if (act === 'dismiss-celebrate' && ev.target.closest('[data-stop]') && !b.classList.contains('ob-close') && !b.classList.contains('celeb-btn')) return;
      ui.celebrateModal = false;
      if (handle && acct && (!acct.onboardCelebrated || !acct.onboardHomeHintPending)) {
        acct = await S.update(handle, (a) => {
          a.onboardCelebrated = true;
          a.onboardHomeHintPending = true;
        });
      }
      logEvent('info', 'onboard.celebrate_done', { goHome: act === 'celebrate-home' });
      if (act === 'celebrate-home' && !HOME_PATH.test(location.pathname)) {
        location.assign('https://x.com/home');
        return;
      }
      syncMount();
    } else if (act === 'set-choice') {
      const grp = b.closest('[data-set-choice]');
      if (grp) {
        grp.dataset.val = v;
        grp.querySelectorAll('[data-act="set-choice"]').forEach((el) => el.classList.toggle('on', el === b));
      }
      return;
    } else if (act === 'set-mode') {
      const grp = b.closest('[data-set-mode]');
      if (grp) {
        grp.dataset.val = v;
        grp.querySelectorAll('.mode-card').forEach((el) => el.classList.toggle('on', el === b));
      }
      return;
    } else if (act === 'tab') settings = await S.saveSettings({ tab: v });
    else if (act === 'range') settings = await S.saveSettings({ range: Number(v) });
    else if (act === 'sort') settings = await S.saveSettings({ sortBy: v });
    else if (act === 'save-settings') {
      const patch = {};
      shadow.querySelectorAll('input[data-set]').forEach((i) => {
        let n = Number(i.value);
        if (!Number.isFinite(n) || n <= 0) return;
        if (i.dataset.set === 'syncIntervalMin') n = Math.min(30, Math.max(3, Math.round(n)));
        patch[i.dataset.set] = n;
      });
      shadow.querySelectorAll('[data-set-mode]').forEach((grp) => {
        if (grp.dataset.val) patch[grp.dataset.setMode] = grp.dataset.val === 'sidebar';
      });
      shadow.querySelectorAll('[data-set-choice]').forEach((grp) => {
        if (grp.dataset.val) patch[grp.dataset.setChoice] = grp.dataset.val;
      });
      shadow.querySelectorAll('input[data-set-bool]').forEach((cb) => {
        patch[cb.dataset.setBool] = !!cb.checked;
      });
      settings = await S.saveSettings(patch);
      ui.showSettings = false;
      syncMount();
    } else if (act === 'clear') {
      if (!confirm(V.L('清空 蓝V大神 在本机保存的所有数据？', 'Clear all XGuru data stored on this device?'))) return;
      await S.clearAll();
      if (Log && typeof Log.clearLogs === 'function') await Log.clearLogs();
      settings = await S.loadSettings();
      acct = await S.load(handle);
      ui.showSettings = false;
      ui.dismissOnboard = false;
      ui.dismissSpotlight = false;
      ui.celebrateModal = false;
      ui.exportNote = '';
      await syncOnboardingState();
    }
    render();
  }

  /* 拖动：按住标题栏（仅悬浮模式） */
  function onDragStart(ev) {
    if (ev.button !== 0) return;
    draggedSincePress = false;
    if (!isFloatingHost()) return;
    const head = ev.target.closest('[data-drag], .pill');
    if (!head || ev.target.closest('button[data-act]:not(.pill)')) return;
    const sx = ev.clientX;
    const sy = ev.clientY;
    const size = measureFloatingSize();
    const r0 = parseFloat(host.style.right) || 0;
    const b0 = parseFloat(host.style.bottom) || 0;
    const move = (e) => {
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!draggedSincePress) {
        if (Math.abs(dx) + Math.abs(dy) <= 3) return;
        draggedSincePress = true;
        hideTip();
      }
      const clamped = V.clampFloatingPos(
        { right: r0 - dx, bottom: b0 - dy },
        size,
        { width: window.innerWidth, height: window.innerHeight },
        8
      );
      host.style.right = clamped.right + 'px';
      host.style.bottom = clamped.bottom + 'px';
    };
    const finish = () => {
      window.removeEventListener('mousemove', move, true);
      window.removeEventListener('mouseup', finish, true);
      window.removeEventListener('blur', finish);
      if (!draggedSincePress) return;
      const pos = { right: parseFloat(host.style.right), bottom: parseFloat(host.style.bottom) };
      if (settings) settings = Object.assign({}, settings, { pos });
      positionSave = positionSave.then(async () => {
        settings = await S.saveSettings({ pos });
      }).catch(() => {});
    };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', finish, true);
    window.addEventListener('blur', finish);
  }

  /* 其他标签页或本页写入存储后同步刷新 */
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    if (changes.settings) settings = Object.assign({}, S.DEFAULT_SETTINGS, changes.settings.newValue || {});
    if (handle && changes['acct:' + handle.toLowerCase()]) {
      acct = changes['acct:' + handle.toLowerCase()].newValue || S.emptyAccount(handle);
      await syncOnboardingState();
    }
    renderSoon();
  });

  /* 时间相关文字（"N 分钟前"）每分钟刷新；每 30 秒检查一次自动同步 */
  setInterval(renderSoon, 60000);
  setInterval(checkAutoSync, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkAutoSync();
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') hideTip();
    if (ev.key === 'Escape' && ui.exposureModal) {
      closeExposureModal();
    } else if (ev.key === 'Escape' && ui.showSettings) {
      ui.showSettings = false;
      ui.exportNote = '';
      renderSoon();
    } else if (ev.key === 'Escape' && ui.celebrateModal) {
      ui.celebrateModal = false;
      if (handle && acct) {
        acct.onboardCelebrated = true;
        acct.onboardHomeHintPending = true;
        S.update(handle, (a) => {
          a.onboardCelebrated = true;
          a.onboardHomeHintPending = true;
        }).then((updated) => { acct = updated; });
      }
      syncMount();
      renderSoon();
    } else if (ev.key === 'Escape' && ui.onboardModal) {
      ui.dismissOnboard = true;
      ui.onboardModal = false;
      syncMount();
      renderSoon();
    } else if (ev.key === 'Escape' && activeSpotlightStep) {
      dismissSpotlight();
    }
  });

  window.addEventListener('resize', () => {
    hideTip();
    if (host) syncMount();
    if (isEmbedded) applyEmbedMetrics();
    else if (isFloatingHost()) applyPos();
    scheduleSpotlight();
  });
  window.addEventListener('scroll', () => {
    hideTip();
    scheduleSpotlight();
  }, true);

  document.addEventListener('DOMContentLoaded', () => {
    if (handle && acct && settings) render();
  });
  window.addEventListener('load', () => {
    if (handle && acct && settings) render();
  });

  (async () => {
    logEvent('info', 'boot', { path: location.pathname });
    const [s, cachedHandle] = await Promise.all([S.loadSettings(), S.loadLastHandle()]);
    settings = s;
    ui.collapsed = !!settings.collapsed;
    if (settings.embedSidebar !== false) startMountObserver();
    const detected = detectHandle();
    if (detected) await setHandle(detected, false);
    else if (cachedHandle) await setHandle(cachedHandle, true);
    watchOcrPage();
    watchAnalyticsPaywall();
  })();
})();
