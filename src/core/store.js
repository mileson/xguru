/*
 * 本地存储：chrome.storage.local，按账号 handle 分区。
 * 合并逻辑是纯函数（mergeOverview / mergeContent / mergeOcr），可在 Node 里测试。
 */
(function (root) {
  'use strict';

  const Radar = () => (root.XP && root.XP.radar) || (typeof require === 'function' ? require('./radar.js') : null);
  const Benchmarks = () => (root.XP && root.XP.benchmarks) || (typeof require === 'function' ? require('./benchmarks.js') : null);

  const KEEP_DAYS = 400;
  const KEEP_POST_DAYS = 120;
  const KEEP_SNAP_DAYS = 14;
  const SNAP_CARRY_MAX_MS = 18 * 3600000;
  const DAY = 86400000;

  function isoDay(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function emptyAccount(handle) {
    return {
      handle,
      displayName: null,
      analyticsLocked: false,
      daily: {},
      posts: [],
      postSnaps: {},
      todayTrace: {},
      verifiedFollowers: null,
      followers: null,
      ocr: null,
      articleTitles: {},
      syncTemplates: {},
      radarTemplates: {},
      gqlTemplates: {},
      radar: { items: [], updatedAt: 0, lastAutoSyncAt: 0 },
      benchmarks: { list: [], candidates: [], dismissed: [], updatedAt: 0, lastAutoSyncAt: 0 },
      copilot: { peekDay: '', peekCount: 0, lastPeekAt: 0, mutedUntil: 0, seenIds: [], adopted: [] },
      rateLimitUntil: 0,
      onboardStarted: false,
      onboardSpotlightDismissed: false,
      onboardCelebrated: false,
      onboardHomeHintPending: false,
      updated: { overview: 0, content: 0, ocr: 0, syncAttempt: 0 },
    };
  }

  function trimDaily(daily, now) {
    const cutoff = new Date(now - KEEP_DAYS * DAY).toISOString().slice(0, 10);
    const out = {};
    for (const k of Object.keys(daily)) if (k >= cutoff) out[k] = daily[k];
    return out;
  }

  function recordTodayTrace(acct, recent, now) {
    const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    acct.todayTrace = acct.todayTrace || {};
    for (const d of Object.keys(recent || {})) {
      if (recent[d] == null) continue;
      const total = Math.max(0, Number(recent[d]) || 0);
      const list = Array.isArray(acct.todayTrace[d]) ? acct.todayTrace[d] : (acct.todayTrace[d] = []);
      const last = list[list.length - 1];
      if (!last) {
        list.push({ ts, total });
      } else {
        const val = Math.max(last.total, total);
        const crossedHour = Math.floor(ts / 3600000) !== Math.floor(last.ts / 3600000);
        const elapsed = ts - last.ts;
        if (elapsed >= 4 * 60000 || crossedHour || (list.length === 1 && elapsed >= 30000 && val > last.total)) {
          list.push({ ts, total: val });
        } else if (val > last.total) {
          last.total = val;
          last.ts = ts;
        }
      }
      if (list.length > 96) {
        const tailStart = Math.max(1, list.length - 24);
        const thinned = [list[0]];
        for (let i = 1; i < tailStart; i++) {
          const prevKept = thinned[thinned.length - 1];
          if (Math.floor(list[i].ts / 3600000) !== Math.floor(prevKept.ts / 3600000)) {
            thinned.push(list[i]);
          }
        }
        for (let i = tailStart; i < list.length; i++) thinned.push(list[i]);
        acct.todayTrace[d] = thinned.length > 96 ? thinned.slice(thinned.length - 96) : thinned;
      }
    }
    const trimBefore = isoDay(ts - 2 * DAY);
    for (const k of Object.keys(acct.todayTrace)) {
      if (k < trimBefore) delete acct.todayTrace[k];
    }
    return acct;
  }

  function mergeOverview(acct, ov, now) {
    // 新数据覆盖同一天（当天和前一两天的数字会继续变化）
    acct.daily = trimDaily(Object.assign({}, acct.daily, ov.daily), now);
    acct.recent = ov.recent || {};
    acct.recentHourly = ov.recentHourly || {};
    recordTodayTrace(acct, ov.recent, now);
    if (ov.verifiedFollowers != null) acct.verifiedFollowers = ov.verifiedFollowers;
    if (ov.followers != null) acct.followers = ov.followers;
    if (ov.userId) acct.userId = ov.userId;
    if (ov.displayName) acct.displayName = ov.displayName;
    acct.analyticsLocked = false;
    acct.updated.overview = now;
    return acct;
  }

  function applyArticleTitles(posts, titleMap) {
    if (!Array.isArray(posts) || !titleMap) return;
    for (const p of posts) {
      if (!p || p.kind !== 'article') continue;
      const title = (p.articleId && titleMap[p.articleId]) || titleMap[p.id];
      if (!title) continue;
      p.title = title;
      if (!p.text) p.text = title;
    }
  }

  function mergeContent(acct, content, now) {
    acct.articleTitles = acct.articleTitles || {};
    const byId = new Map(acct.posts.map((p) => [p.id, p]));
    for (const p of content.posts) {
      const prev = byId.get(p.id);
      const merged = Object.assign({}, p, { seenAt: now });
      if (prev) {
        if (!merged.articleId && prev.articleId) merged.articleId = prev.articleId;
        if (!merged.title && prev.title) merged.title = prev.title;
        if (!merged.text && prev.text) merged.text = prev.text;
      }
      byId.set(p.id, merged);
    }
    const cutoff = now - KEEP_POST_DAYS * DAY;
    acct.posts = [...byId.values()].filter((p) => p.createdAt >= cutoff).sort((a, b) => b.createdAt - a.createdAt);
    applyArticleTitles(acct.posts, acct.articleTitles);
    recordPostSnaps(acct, acct.posts, now);
    if (content.userId && !acct.userId) acct.userId = content.userId;
    if (content.avatar) acct.avatar = content.avatar;
    if (content.displayName) acct.displayName = content.displayName;
    acct.analyticsLocked = false;
    acct.updated.content = now;
    return acct;
  }

  /**
   * 按 UTC 自然日记录每条内容的开盘基准（open）和最新累计曝光（last）：
   * - 新的一天且昨日快照离 UTC 0 点在 18 小时内时，沿用昨日 last 作为今日 open；
   * - 今日新发内容 open 固定为 0，其余首次见到且非今日发的内容 open 取当前曝光；
   * - 同一天内 open 不可变、last 单调不回退，避免多标签并发写串基准。
   */
  function recordPostSnaps(acct, posts, now) {
    const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    acct.postSnaps = acct.postSnaps || {};
    const day = isoDay(ts);
    const dayStartMs = Date.parse(day + 'T00:00:00Z');
    if (!acct.postSnaps[day]) {
      const prevDay = isoDay(dayStartMs - DAY);
      const prev = acct.postSnaps[prevDay];
      if (prev && prev.last && prev.lastAt && (dayStartMs - prev.lastAt) <= SNAP_CARRY_MAX_MS) {
        acct.postSnaps[day] = {
          openAt: ts,
          openSource: 'prev',
          openFromAt: prev.lastAt,
          lastAt: ts,
          open: Object.assign({}, prev.last),
          last: {},
        };
      } else {
        acct.postSnaps[day] = {
          openAt: ts,
          openSource: 'first',
          openFromAt: ts,
          lastAt: ts,
          open: {},
          last: {},
        };
      }
    }
    const bucket = acct.postSnaps[day];
    if (!bucket.open || typeof bucket.open !== 'object') bucket.open = {};
    if (!bucket.last || typeof bucket.last !== 'object') bucket.last = {};
    bucket.lastAt = Math.max(bucket.lastAt || 0, ts);
    for (const p of posts || []) {
      if (!p || !p.id) continue;
      const cur = Math.max(0, Number(p.impressions) || 0);
      const createdDay = Number.isFinite(p.createdAt) ? isoDay(p.createdAt) : '';
      bucket.last[p.id] = Math.max(bucket.last[p.id] || 0, cur);
      if (!Object.prototype.hasOwnProperty.call(bucket.open, p.id)) {
        bucket.open[p.id] = createdDay && createdDay >= day ? 0 : cur;
      }
    }
    const trimBefore = isoDay(ts - (KEEP_SNAP_DAYS - 1) * DAY);
    for (const k of Object.keys(acct.postSnaps)) {
      if (k < trimBefore) delete acct.postSnaps[k];
    }
    return acct;
  }

  function mergeArticleTitles(acct, data) {
    if (!data || !data.titles || typeof data.titles !== 'object') return acct;
    const merged = Object.assign({}, acct.articleTitles, data.titles);
    const keys = Object.keys(merged);
    if (keys.length > 400) {
      const trimmed = {};
      for (const k of keys.slice(keys.length - 400)) trimmed[k] = merged[k];
      acct.articleTitles = trimmed;
    } else {
      acct.articleTitles = merged;
    }
    applyArticleTitles(acct.posts, acct.articleTitles);
    return acct;
  }

  function mergeOcr(acct, ocr, now) {
    const prev = acct.ocr || { payouts: [] };
    const byDate = new Map(prev.payouts.map((p) => [p.date, p]));
    for (const p of ocr.payouts) byDate.set(p.date, p);
    acct.ocr = {
      status: ocr.status !== 'unknown' ? ocr.status : prev.status || 'unknown',
      total: ocr.total != null ? ocr.total : prev.total,
      nextPayoutDate: ocr.nextPayoutDate || prev.nextPayoutDate || null,
      payouts: [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1)),
      progress: ocr.progress.length ? ocr.progress : prev.progress || [],
    };
    const hasAnalyticsData = !!(acct.daily && Object.keys(acct.daily).length > 0) ||
      !!(acct.posts && acct.posts.length > 0) ||
      !!(acct.updated && acct.updated.content > 0);
    if (acct.ocr.status === 'enrolled' || ocr.needsPremium === false) {
      acct.analyticsLocked = false;
    } else if (ocr.needsPremium === true && !hasAnalyticsData) {
      acct.analyticsLocked = true;
    }
    acct.updated.ocr = now;
    return acct;
  }

  /* ---------- chrome.storage 封装（仅在扩展里用） ---------- */

  const key = (handle) => 'acct:' + String(handle).toLowerCase();
  const updateQueues = new Map();

  async function load(handle) {
    const k = key(handle);
    const r = await chrome.storage.local.get(k);
    return r[k] || emptyAccount(handle);
  }

  async function save(acct) {
    await chrome.storage.local.set({ [key(acct.handle)]: acct });
  }

  function update(handle, fn) {
    const k = key(handle);
    const prev = updateQueues.get(k) || Promise.resolve();
    const run = prev.catch(() => {}).then(async () => {
      const acct = await load(handle);
      fn(acct);
      await save(acct);
      return acct;
    });
    const tail = run.catch(() => {}).then(() => {
      if (updateQueues.get(k) === tail) updateQueues.delete(k);
    });
    updateQueues.set(k, tail);
    return run;
  }

  const DEFAULT_SETTINGS = {
    impressionTarget: 500000,
    followerTarget: 500,
    collapsed: false,
    pos: null, // {right, bottom}
    tab: 'post',
    range: 7,
    sortBy: 'impressions',
    autoSync: true,
    syncIntervalMin: 3,
    embedSidebar: true,
    lang: 'auto', // auto 跟随浏览器 | zh | en
    lastShareTemplate: null,
    panelTab: 'me',
    radarFilter: 'all',
    bmTrack: 'all',
    bmRange: 7,
    bmSort: 'views',
    copilotAutoPeek: true,
    copilotTemplate: 'contrarian',
    copilotPersona: '',
    aiProvider: 'x-grok',
    aiBaseUrl: '',
    aiModel: '',
  };

  async function loadAiKey() {
    const r = await chrome.storage.local.get('xguruAiKey');
    return String(r.xguruAiKey || '').trim();
  }

  async function saveAiKey(apiKey) {
    await chrome.storage.local.set({ xguruAiKey: String(apiKey || '').trim() });
  }

  async function loadSettings() {
    const r = await chrome.storage.local.get('settings');
    const s = Object.assign({}, DEFAULT_SETTINGS, r.settings || {});
    if (s.range !== 7 && s.range !== 30) s.range = 30; // 旧版的 28 天统一改为近 30 天
    s.autoSync = true;
    s.syncIntervalMin = 3;
    s.copilotPersona = String(s.copilotPersona || '').replace(/\r\n?/g, '\n').trim().slice(0, 2000);
    return s;
  }

  async function saveSettings(patch) {
    const s = Object.assign(await loadSettings(), patch);
    s.copilotPersona = String(s.copilotPersona || '').replace(/\r\n?/g, '\n').trim().slice(0, 2000);
    await chrome.storage.local.set({ settings: s });
    return s;
  }

  async function loadLastHandle() {
    const r = await chrome.storage.local.get('lastHandle');
    return r.lastHandle || null;
  }

  async function saveLastHandle(h) {
    if (h) await chrome.storage.local.set({ lastHandle: h });
  }

  async function clearAll() {
    await chrome.storage.local.clear();
  }

  function mergeRadarData(acct, incomingTweets, now) {
    const R = Radar();
    if (!R) return acct;
    acct.radar = R.mergeRadar(acct.radar, incomingTweets, acct.posts, acct.handle, now);
    const B = Benchmarks();
    if (B) B.ingestPassiveTweets(acct, incomingTweets, now);
    const bmList = acct.benchmarks && Array.isArray(acct.benchmarks.list) ? acct.benchmarks.list : [];
    const dismissed = acct.benchmarks && Array.isArray(acct.benchmarks.dismissed) ? acct.benchmarks.dismissed : [];
    const prevCand = acct.benchmarks && Array.isArray(acct.benchmarks.candidates) ? acct.benchmarks.candidates : [];
    acct.benchmarks = Object.assign(
      { list: [], candidates: [], dismissed: [], updatedAt: 0, lastAutoSyncAt: 0 },
      acct.benchmarks,
      { candidates: R.discoverCandidates(incomingTweets, bmList, acct.handle, prevCand, dismissed, now) }
    );
    return acct;
  }

  function mergeBenchmarkData(acct, handle, profile, tweets, now, opts) {
    const B = Benchmarks();
    if (!B) return acct;
    if (profile) B.mergeBenchmarkProfile(acct, handle, profile, now);
    if (Array.isArray(tweets)) B.mergeBenchmarkTweets(acct, handle, tweets, now, opts);
    return acct;
  }

  function updateRateLimit(acct, remaining, resetSec, status, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    if (status === 429) {
      const resetMs = Number(resetSec) > 0 ? Number(resetSec) * 1000 : ts + 15 * 60000;
      acct.rateLimitUntil = Math.max(acct.rateLimitUntil || 0, Math.min(ts + 30 * 60000, Math.max(ts + 60000, resetMs)));
      return acct;
    }
    const rem = Number(remaining);
    if (Number.isFinite(rem) && rem <= 2 && Number(resetSec) > 0) {
      acct.rateLimitUntil = Math.max(acct.rateLimitUntil || 0, Math.min(ts + 20 * 60000, Number(resetSec) * 1000));
    }
    return acct;
  }

  const api = {
    emptyAccount, mergeOverview, mergeContent, mergeArticleTitles, mergeOcr, recordPostSnaps, recordTodayTrace, mergeRadarData, mergeBenchmarkData, updateRateLimit, load, save, update, loadSettings, saveSettings, loadAiKey, saveAiKey, loadLastHandle, saveLastHandle, clearAll, DEFAULT_SETTINGS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { store: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
