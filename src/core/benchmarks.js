/*
 * 对标账号库：
 * 1. 内置赛道预设对标包（解决冷启动与破圈）；
 * 2. 支持手动/刷推顺手收录、候选博主一键加入、按账号归档近期推文；
 * 3. 计算 7/30 天爆款 Top N 与特征摘要，并提供后台低频轮转拉取选择器。
 */
(function (root) {
  'use strict';

  const DAY_MS = 86400000;
  const HOUR_MS = 3600000;
  const KEEP_BENCH_DAYS = 30;
  const MAX_POSTS_PER_BM = 60;
  const CACHE_TTL_MS = 6 * HOUR_MS;

  const PRESET_TRACKS = [
    { id: 'ai_tools', zh: 'AI 工具', en: 'AI Tools' },
    { id: 'indie', zh: '独立出海', en: 'Indie & SaaS' },
    { id: 'growth', zh: '蓝V运营', en: 'X Growth' },
    { id: 'ai_global', zh: '英文 AI 源头', en: 'Global AI' },
  ];

  const PRESET_CREATORS = [
    { handle: 'op7418', name: '归藏', track: 'ai_tools', avatar: 'https://pbs.twimg.com/profile_images/1636981205504786434/xDl77JIw_bigger.jpg', bioZh: 'AI 工具与工作流实测', bioEn: 'AI tools & workflows' },
    { handle: 'dotey', name: '宝玉', track: 'ai_tools', avatar: 'https://pbs.twimg.com/profile_images/561086911561736192/6_g58vEs_bigger.jpeg', bioZh: 'AI 前沿翻译与深度拆解', bioEn: 'AI insights & engineering' },
    { handle: 'oran_ge', name: 'Orange', track: 'ai_tools', avatar: 'https://pbs.twimg.com/profile_images/1760074488073629696/ceSsuVCY_bigger.png', bioZh: 'AI 产品与提示词工程', bioEn: 'AI products & prompts' },
    { handle: 'Vista8', name: '向阳乔木', track: 'ai_tools', avatar: 'https://pbs.twimg.com/profile_images/1960882043249942533/h4J39ERy_bigger.jpg', bioZh: 'AI 效率工具与开源实践', bioEn: 'AI productivity & open source' },
    { handle: 'levelsio', name: 'Pieter Levels', track: 'indie', avatar: 'https://pbs.twimg.com/profile_images/2077111020305162240/PwddgOau_bigger.jpg', bioZh: '独立开发与高收入微产品', bioEn: 'Indie maker & profitable apps' },
    { handle: 'marc_louvion', name: 'Marc Lou', track: 'indie', avatar: '', bioZh: '快速上线与出海增长实操', bioEn: 'Ship fast & SaaS growth' },
    { handle: 'tdinh_me', name: 'Tony Dinh', track: 'indie', avatar: 'https://pbs.twimg.com/profile_images/1995658612677771266/TPla_3lg_bigger.jpg', bioZh: '一人公司工具与变现复盘', bioEn: 'Solo founder & SaaS metrics' },
    { handle: 'gregisenberg', name: 'Greg Isenberg', track: 'indie', avatar: 'https://pbs.twimg.com/profile_images/1577116785656139776/5mi0qgTz_bigger.jpg', bioZh: '细分需求与产品选题点子', bioEn: 'Startup ideas & internet niches' },
    { handle: 'Mileson07', name: '超级峰', track: 'growth', avatar: 'https://pbs.twimg.com/profile_images/2092152764868816896/IcyU8-cQ_bigger.jpg', bioZh: 'AI 自动化与蓝V内容增长', bioEn: 'AI automation & X growth' },
    { handle: 'EXM7777', name: 'EXM7777', track: 'growth', avatar: 'https://pbs.twimg.com/profile_images/1922574051580563456/-OFXIxnm_bigger.jpg', bioZh: 'AI 长帖爆款结构拆解', bioEn: 'AI threads & viral hooks' },
    { handle: 'bentossell', name: 'Ben Tossell', track: 'growth', avatar: 'https://pbs.twimg.com/profile_images/1878086921726943233/vOx1kjeP_bigger.jpg', bioZh: 'AI 工具简报与社群分发', bioEn: 'AI creator curation & growth' },
    { handle: 'karpathy', name: 'Andrej Karpathy', track: 'ai_global', avatar: 'https://pbs.twimg.com/profile_images/1296667294148382721/9Pr6XrPB_bigger.jpg', bioZh: '大模型底层原理与编程实践', bioEn: 'LLM fundamentals & coding' },
    { handle: 'swyx', name: 'swyx', track: 'ai_global', avatar: 'https://pbs.twimg.com/profile_images/2073162797354217472/hNny55eF_bigger.jpg', bioZh: 'AI Engineer 趋势与工程实战', bioEn: 'AI engineering trends' },
    { handle: 'rowancheung', name: 'Rowan Cheung', track: 'ai_global', avatar: 'https://pbs.twimg.com/profile_images/2074937954930163712/OhHIBRV7_bigger.jpg', bioZh: '全球每日 AI 动态高频速递', bioEn: 'Daily global AI breakthroughs' },
  ];

  /** 从输入串或 x.com URL 提取合法 @handle */
  function normalizeHandle(raw) {
    let s = String(raw || '').trim();
    if (!s) return null;
    s = s.replace(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i, '');
    s = s.split(/[/?#]/)[0].replace(/^@+/, '').trim();
    return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
  }

  function trackLabel(trackId, lang) {
    const hit = PRESET_TRACKS.find((t) => t.id === trackId);
    if (hit) return lang === 'en' ? hit.en : hit.zh;
    return lang === 'en' ? 'Custom' : '自定义';
  }

  function ensureBenchmarksState(acct) {
    if (!acct.benchmarks || typeof acct.benchmarks !== 'object') {
      acct.benchmarks = { list: [], candidates: [], dismissed: [], updatedAt: 0, lastAutoSyncAt: 0 };
    }
    const b = acct.benchmarks;
    if (!Array.isArray(b.list)) b.list = [];
    if (!Array.isArray(b.candidates)) b.candidates = [];
    if (!Array.isArray(b.dismissed)) b.dismissed = [];
    if (!Number.isFinite(b.updatedAt)) b.updatedAt = 0;
    if (!Number.isFinite(b.lastAutoSyncAt)) b.lastAutoSyncAt = 0;
    return b;
  }

  function findBenchmark(acct, handle) {
    const b = ensureBenchmarksState(acct);
    const low = String(handle || '').toLowerCase();
    return b.list.find((item) => item && String(item.handle || '').toLowerCase() === low) || null;
  }

  function addBenchmark(acct, item, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const b = ensureBenchmarksState(acct);
    const h = normalizeHandle(item && item.handle);
    if (!h) return null;
    const low = h.toLowerCase();
    const preset = PRESET_CREATORS.find((p) => p.handle.toLowerCase() === low);

    b.candidates = b.candidates.filter((c) => String(c && c.handle || '').toLowerCase() !== low);
    b.dismissed = b.dismissed.filter((d) => String(d || '').toLowerCase() !== low);

    let existing = findBenchmark(acct, h);
    if (existing) {
      if (item.name && (!existing.name || existing.name === existing.handle)) existing.name = item.name;
      if (item.avatar && !existing.avatar) existing.avatar = item.avatar;
      if (item.userId && !existing.userId) existing.userId = item.userId;
      if (item.track && (!existing.track || existing.track === 'custom')) existing.track = item.track;
      b.updatedAt = ts;
      return existing;
    }

    const entry = {
      handle: preset ? preset.handle : h,
      name: String((item && item.name) || (preset && preset.name) || h),
      avatar: String((item && item.avatar) || (preset && preset.avatar) || ''),
      userId: String((item && item.userId) || ''),
      track: String((item && item.track) || (preset && preset.track) || 'custom'),
      followers: Number(item && item.followers) || 0,
      addedAt: ts,
      updatedAt: 0,
      posts: [],
      maxViews7d: 0,
      lastError: null,
    };
    b.list.unshift(entry);
    b.updatedAt = ts;
    return entry;
  }

  function addPresetTrack(acct, trackId, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const targets = PRESET_CREATORS.filter((p) => p.track === trackId);
    let added = 0;
    for (const p of targets) {
      const existed = !!findBenchmark(acct, p.handle);
      const res = addBenchmark(acct, p, ts);
      if (res && !existed) added++;
    }
    return added;
  }

  function removeBenchmark(acct, handle) {
    const b = ensureBenchmarksState(acct);
    const low = String(handle || '').toLowerCase();
    const before = b.list.length;
    b.list = b.list.filter((item) => item && String(item.handle || '').toLowerCase() !== low);
    return b.list.length !== before;
  }

  function dismissCandidate(acct, handle) {
    const b = ensureBenchmarksState(acct);
    const low = String(handle || '').toLowerCase();
    if (!low) return;
    b.candidates = b.candidates.filter((c) => String(c && c.handle || '').toLowerCase() !== low);
    if (!b.dismissed.some((d) => String(d || '').toLowerCase() === low)) {
      b.dismissed.push(low);
      if (b.dismissed.length > 200) b.dismissed = b.dismissed.slice(-200);
    }
  }

  function mergeBenchmarkProfile(acct, handle, profile, now) {
    const bm = findBenchmark(acct, handle);
    if (!bm || !profile) return null;
    if (profile.userId) bm.userId = String(profile.userId);
    if (profile.name) bm.name = String(profile.name);
    if (profile.avatar) bm.avatar = String(profile.avatar);
    if (Number.isFinite(Number(profile.followers)) && Number(profile.followers) > 0) {
      bm.followers = Number(profile.followers);
    }
    if (Number.isFinite(now)) bm.profileUpdatedAt = now;
    return bm;
  }

  function computeMaxViews7d(posts, now) {
    const cutoff7d = now - 7 * DAY_MS;
    let maxV = 0;
    for (const p of Array.isArray(posts) ? posts : []) {
      if (p && p.createdAt >= cutoff7d && (p.views || 0) > maxV) maxV = p.views;
    }
    return maxV;
  }

  /** 将抓取或被动观测到的某账号推文归档入该对标账号 */
  function mergeBenchmarkTweets(acct, handle, tweets, now, opts) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const bm = findBenchmark(acct, handle);
    if (!bm) return null;
    const low = String(bm.handle).toLowerCase();
    const cutoff = ts - KEEP_BENCH_DAYS * DAY_MS;
    const byId = new Map();

    for (const p of Array.isArray(bm.posts) ? bm.posts : []) {
      if (!p || !p.id || p.createdAt < cutoff) continue;
      byId.set(p.id, Object.assign({}, p));
    }

    for (const t of Array.isArray(tweets) ? tweets : []) {
      if (!t || !t.id || t.isRetweet || t.isReply) continue;
      if (String(t.authorHandle || '').toLowerCase() !== low) continue;
      if (t.createdAt < cutoff) continue;
      if (!bm.userId && t.authorUserId) bm.userId = String(t.authorUserId);
      if (t.authorName && (!bm.name || bm.name === bm.handle)) bm.name = t.authorName;
      if (t.authorAvatar && !bm.avatar) bm.avatar = t.authorAvatar;
      if (t.authorFollowers && !bm.followers) bm.followers = t.authorFollowers;

      const prev = byId.get(t.id);
      const hasNewTrans = !!(t && t.translatedText);
      const compact = {
        id: t.id,
        text: String(t.text || '').slice(0, 600),
        translatedText: String((hasNewTrans ? t.translatedText : (prev && prev.translatedText)) || '').slice(0, 600),
        translatedLang: String((hasNewTrans ? t.translatedLang : (prev && prev.translatedLang)) || ''),
        sourceLang: String((hasNewTrans ? t.sourceLang : (prev && prev.sourceLang)) || ''),
        views: Math.max(prev ? prev.views || 0 : 0, t.views || 0),
        likes: Math.max(prev ? prev.likes || 0 : 0, t.likes || 0),
        retweets: Math.max(prev ? prev.retweets || 0 : 0, t.retweets || 0),
        replies: Math.max(prev ? prev.replies || 0 : 0, t.replies || 0),
        bookmarks: Math.max(prev ? prev.bookmarks || 0 : 0, t.bookmarks || 0),
        media: t.media || 'none',
        isArticle: !!t.isArticle,
        createdAt: t.createdAt,
        url: t.url || `https://x.com/${bm.handle}/status/${t.id}`,
      };
      byId.set(t.id, compact);
    }

    bm.posts = [...byId.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_POSTS_PER_BM);
    bm.maxViews7d = computeMaxViews7d(bm.posts, ts);
    if (!opts || opts.passive !== true) {
      bm.updatedAt = ts;
      bm.lastError = null;
      acct.benchmarks.updatedAt = ts;
    }
    return bm;
  }

  /** 将时间线被动观测到的已收录对标博主推文顺手沉淀到本地 */
  function ingestPassiveTweets(acct, tweets, now) {
    const b = ensureBenchmarksState(acct);
    if (!b.list.length || !Array.isArray(tweets) || !tweets.length) return 0;
    const byHandle = new Map();
    for (const bm of b.list) {
      if (bm && bm.handle) byHandle.set(bm.handle.toLowerCase(), []);
    }
    for (const t of tweets) {
      if (!t || !t.authorHandle || t.isRetweet || t.isReply) continue;
      const bucket = byHandle.get(t.authorHandle.toLowerCase());
      if (bucket) bucket.push(t);
    }
    let updated = 0;
    for (const [low, list] of byHandle.entries()) {
      if (!list.length) continue;
      mergeBenchmarkTweets(acct, low, list, now, { passive: true });
      updated++;
    }
    return updated;
  }

  function buildFeatureSummary(top, lang) {
    if (!top || !top.length) return '';
    const n = top.length;
    const withMedia = top.filter((p) => p.media && p.media !== 'none').length;
    const withList = top.filter((p) => /\n\s*(?:\d+[.)、]|[-*•])/.test(p.text || '')).length;
    const avgLen = Math.round(top.reduce((s, p) => s + [...String(p.text || '')].length, 0) / n);
    const parts = [];
    if (withMedia >= Math.ceil(n * 0.6)) {
      parts.push(lang === 'en' ? `${withMedia}/${n} with media` : `${n} 篇里 ${withMedia} 篇带图或视频`);
    } else if (withMedia === 0 && n >= 3) {
      parts.push(lang === 'en' ? 'text-only focus' : '全部为纯文字表达');
    }
    if (withList >= Math.max(2, Math.floor(n / 2))) {
      parts.push(lang === 'en' ? 'structured lists' : '多为分点清单体');
    }
    if (avgLen > 0) {
      parts.push(lang === 'en' ? `avg ${avgLen} chars` : `平均 ${avgLen} 字`);
    }
    return parts.join(' · ');
  }

  /** 获取单个对标账号在指定天数窗口与排序方式下的近期爆款 */
  function getBenchmarkTopPosts(bm, opts) {
    const o = opts || {};
    const now = Number.isFinite(o.now) ? o.now : Date.now();
    const rangeDays = o.rangeDays === 30 ? 30 : 7;
    const sortBy = o.sortBy === 'velocity' ? 'velocity' : 'views';
    const limit = Math.max(1, Number(o.limit) || 5);
    const lang = o.lang === 'en' ? 'en' : 'zh';
    const cutoff = now - rangeDays * DAY_MS;

    const pool = (bm && Array.isArray(bm.posts) ? bm.posts : [])
      .filter((p) => p && p.createdAt >= cutoff)
      .map((p) => {
        const hours = Math.max((now - p.createdAt) / HOUR_MS, 0.1);
        const views = Math.max(0, Number(p.views) || 0);
        const eng = (p.likes || 0) + (p.retweets || 0) + (p.replies || 0);
        return Object.assign({}, p, {
          velocity: views / hours,
          engRate: views > 0 ? eng / views : 0,
        });
      });

    pool.sort((a, b) => (sortBy === 'velocity' ? b.velocity - a.velocity : b.views - a.views) || b.createdAt - a.createdAt);
    const top = pool.slice(0, limit);
    return {
      totalCount: pool.length,
      top,
      summary: buildFeatureSummary(top, lang),
    };
  }

  /** 选择最久未更新的 1–2 个对标账号，供后台低频轮转同步 */
  function pickNextStaleBenchmarks(acct, now, opts) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const b = ensureBenchmarksState(acct);
    const staleMs = (opts && opts.staleMs) || HOUR_MS;
    const maxCount = Math.max(1, Number(opts && opts.maxCount) || 2);
    return b.list
      .filter((item) => item && item.handle && (!item.updatedAt || ts - item.updatedAt >= staleMs))
      .slice()
      .sort((a, bItem) => (a.updatedAt || 0) - (bItem.updatedAt || 0))
      .slice(0, maxCount);
  }

  function isCacheFresh(bm, now) {
    if (!bm || !bm.updatedAt) return false;
    return (Number.isFinite(now) ? now : Date.now()) - bm.updatedAt < CACHE_TTL_MS;
  }

  const api = {
    CACHE_TTL_MS,
    PRESET_TRACKS,
    PRESET_CREATORS,
    normalizeHandle,
    trackLabel,
    ensureBenchmarksState,
    findBenchmark,
    addBenchmark,
    addPresetTrack,
    removeBenchmark,
    dismissCandidate,
    mergeBenchmarkProfile,
    mergeBenchmarkTweets,
    ingestPassiveTweets,
    getBenchmarkTopPosts,
    pickNextStaleBenchmarks,
    isCacheFresh,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { benchmarks: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
