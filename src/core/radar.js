/*
 * 个人圈层 24h 热点雷达：
 * 1. 从 X 时间线 / 探索 / 搜索 GraphQL 响应中提取推文（在 entry 层提前剔除广告）；
 * 2. 按曝光流速与综合互动指标打分，维持 24 小时滚动热帖池；
 * 3. 与当前创作者历史高表现内容做主题匹配，并从被动观测中发现潜在对标博主。
 */
(function (root) {
  'use strict';

  const HOUR_MS = 3600000;
  const DAY_MS = 86400000;
  const RADAR_WINDOW_MS = DAY_MS;
  const RADAR_MAX_ITEMS = 40;
  const RADAR_MIN_VIEWS = 500;
  const CANDIDATE_MAX = 8;

  const EN_STOPWORDS = new Set([
    'the', 'and', 'for', 'that', 'with', 'this', 'you', 'your', 'are', 'was', 'were',
    'from', 'have', 'has', 'had', 'not', 'but', 'can', 'will', 'just', 'like', 'about',
    'what', 'when', 'how', 'why', 'who', 'all', 'out', 'more', 'one', 'use', 'using',
    'into', 'than', 'then', 'they', 'their', 'them', 'been', 'being', 'here', 'there',
    'http', 'https', 'com', 'www',
  ]);

  const ZH_STOPWORDS = new Set([
    '这个', '那个', '我们', '你们', '他们', '自己', '就是', '不是', '可以', '一个', '一种',
    '还是', '因为', '所以', '如果', '但是', '然后', '或者', '已经', '现在', '今天', '最近',
    '其实', '真的', '觉得', '知道', '时候', '什么', '怎么', '为什么', '这样', '那样', '没有',
    '很多', '一些', '所有', '大家', '东西', '问题', '情况', '地方', '工作', '方式',
  ]);

  /** 判断 timeline entry / itemContent 是否为广告或推广帖 */
  function promotedTweetIdFrom(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const itemContent = (obj.content && obj.content.itemContent) || obj.itemContent || obj;
    const isPromoted = /^promoted-/i.test(String(obj.entryId || '')) ||
      !!(itemContent && (itemContent.promotedMetadata || itemContent.promoted_metadata)) ||
      !!obj.promotedMetadata ||
      !!obj.promoted_metadata;
    if (!isPromoted) return null;
    const res = (itemContent && (
      (itemContent.tweet_results && itemContent.tweet_results.result) ||
      (itemContent.tweetResult && itemContent.tweetResult.result) ||
      (itemContent.tweetResults && itemContent.tweetResults.result)
    )) || null;
    const tw = res && (res.tweet || res);
    const id = tw && (tw.rest_id || (tw.legacy && tw.legacy.id_str));
    return id ? String(id) : '';
  }

  function unwrapUser(tweet) {
    const uRes = tweet && (
      (tweet.core && tweet.core.user_results && tweet.core.user_results.result) ||
      (tweet.core && tweet.core.userResult && tweet.core.userResult.result) ||
      (tweet.author && tweet.author.result)
    );
    if (!uRes || typeof uRes !== 'object') return {};
    const legacy = uRes.legacy || {};
    const core = uRes.core || {};
    const avatar = (uRes.avatar && (uRes.avatar.image_url || uRes.avatar.imageUrl)) ||
      legacy.profile_image_url_https || legacy.profile_image_url || '';
    return {
      userId: String(uRes.rest_id || uRes.id || ''),
      handle: String(legacy.screen_name || core.screen_name || core.screenName || '').trim(),
      name: String(legacy.name || core.name || '').trim(),
      avatar: typeof avatar === 'string' && avatar.startsWith('http') ? avatar : '',
      verified: !!(uRes.is_blue_verified || legacy.verified),
      followers: Number(legacy.followers_count) || 0,
    };
  }

  function parseTweetCreatedAt(legacy, id) {
    if (legacy && legacy.created_at) {
      const ms = Date.parse(legacy.created_at);
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (/^\d{15,20}$/.test(String(id || ''))) {
      try {
        return Number((BigInt(id) >> 22n) + 1288834974657n);
      } catch (e) { /* ignore */ }
    }
    return 0;
  }

  function detectMedia(legacy) {
    const list = (legacy && legacy.extended_entities && legacy.extended_entities.media) ||
      (legacy && legacy.entities && legacy.entities.media) || [];
    if (!Array.isArray(list) || !list.length) return 'none';
    if (list.some((m) => m && (m.type === 'video' || m.type === 'animated_gif'))) return 'video';
    return 'image';
  }

  function cleanTweetBody(raw) {
    return String(raw || '').replace(/https:\/\/t\.co\/\w+/g, '').trim();
  }

  /** 提取 X 平台内置 Grok 自动翻译结果（兼容 snake_case 与 Relay camelCase） */
  function extractTweetTranslation(tweet, originalText) {
    const trBox = (tweet && (tweet.grok_translated_post_with_availability || tweet.grokTranslatedPostWithAvailability)) || null;
    if (!trBox || typeof trBox !== 'object') {
      return { translatedText: '', translatedLang: '', sourceLang: '' };
    }
    const avail = trBox.is_available !== undefined ? trBox.is_available : trBox.isAvailable;
    if (avail === false) {
      return { translatedText: '', translatedLang: '', sourceLang: '' };
    }
    const data = (trBox.data && typeof trBox.data === 'object') ? trBox.data : trBox;
    const rawTrans = data.translation || data.preview_translation || data.previewTranslation || '';
    const translatedText = cleanTweetBody(rawTrans);
    if (!translatedText || translatedText === originalText) {
      return { translatedText: '', translatedLang: '', sourceLang: '' };
    }
    const translatedLang = String(data.destination_language || data.destinationLanguage || '').trim();
    const sourceLang = String(data.source_language || data.sourceLanguage || '').trim();
    return { translatedText, translatedLang, sourceLang };
  }

  /** 按当前界面语言挑选最适合展示的推文文本（优先使用 X 原生翻译，不匹配或无翻译时回退原文） */
  function pickDisplayText(tweet, lang) {
    if (!tweet) return '';
    const orig = String(tweet.text || '');
    const tr = String(tweet.translatedText || '').trim();
    if (!tr) return orig;
    const want = String(lang || 'zh').toLowerCase().startsWith('en') ? 'en' : 'zh';
    const dst = String(tweet.translatedLang || '').toLowerCase();
    if (!dst || dst.startsWith(want)) return tr;
    return orig;
  }

  /** 从单个 tweet_results.result 提取归一化推文结构 */
  function extractTweetResult(result) {
    if (!result || typeof result !== 'object') return null;
    const tweet = result.tweet || result;
    const legacy = tweet.legacy;
    if (!legacy || !legacy.id_str) return null;
    if (legacy.promotedMetadata || tweet.promotedMetadata) return null;

    const isRetweet = !!(legacy.retweeted_status_result || legacy.retweeted_status_id_str || /^RT\s+@/i.test(legacy.full_text || ''));
    const viewsRaw = tweet.views && tweet.views.count != null ? parseInt(tweet.views.count, 10) : NaN;
    const views = Number.isFinite(viewsRaw) && viewsRaw > 0 ? viewsRaw : 0;
    if (!views) return null;

    const user = unwrapUser(tweet);
    const id = String(legacy.id_str);
    const createdAt = parseTweetCreatedAt(legacy, id);
    if (!createdAt) return null;

    const noteText = tweet.note_tweet && tweet.note_tweet.note_tweet_results && tweet.note_tweet.note_tweet_results.result && tweet.note_tweet.note_tweet_results.result.text;
    const artRes = tweet.article && tweet.article.article_results && tweet.article.article_results.result;
    const articleTitle = artRes ? String(artRes.title || artRes.preview_text || '').trim() : '';
    const isArticle = !!artRes;
    const rawText = cleanTweetBody(noteText || legacy.full_text || articleTitle || '');
    const text = isArticle && articleTitle && !rawText.includes(articleTitle)
      ? `${articleTitle}${rawText ? ' — ' + rawText : ''}`
      : rawText;
    const tr = extractTweetTranslation(tweet, text);

    const likes = Math.max(0, Number(legacy.favorite_count) || 0);
    const retweets = Math.max(0, Number(legacy.retweet_count) || 0);
    const replies = Math.max(0, Number(legacy.reply_count) || 0);
    const bookmarks = Math.max(0, Number(legacy.bookmark_count) || 0);
    const isReply = !!(legacy.in_reply_to_status_id_str || legacy.in_reply_to_user_id_str);
    const authorHandle = user.handle || '';
    const url = authorHandle ? `https://x.com/${authorHandle}/status/${id}` : `https://x.com/i/web/status/${id}`;

    return {
      id,
      authorHandle,
      authorName: user.name || authorHandle,
      authorAvatar: user.avatar || '',
      authorVerified: !!user.verified,
      authorUserId: user.userId || '',
      authorFollowers: user.followers || 0,
      views,
      likes,
      retweets,
      replies,
      bookmarks,
      createdAt,
      text,
      translatedText: tr.translatedText,
      translatedLang: tr.translatedLang,
      sourceLang: tr.sourceLang,
      media: detectMedia(legacy),
      isReply,
      isRetweet,
      isArticle,
      url,
    };
  }

  /**
   * 递归从任意 X GraphQL 响应中提取非广告推文列表。
   * 在 timeline entry 层先检查 promotedMetadata，防止推广帖混入池中。
   */
  function extractTimelineTweets(json) {
    const byId = new Map();
    const promotedIds = new Set();

    function walk(obj) {
      if (!obj || typeof obj !== 'object') return;
      const promotedId = promotedTweetIdFrom(obj);
      if (promotedId !== null) {
        if (promotedId) {
          promotedIds.add(promotedId);
          byId.delete(promotedId);
        }
        return;
      }

      const res = (obj.tweet_results && obj.tweet_results.result) ||
        (obj.tweetResult && obj.tweetResult.result) ||
        (obj.tweetResults && obj.tweetResults.result) ||
        (obj.quoted_status_result && obj.quoted_status_result.result);
      if (res) {
        const item = extractTweetResult(res);
        if (item && !promotedIds.has(item.id)) {
          const prev = byId.get(item.id);
          if (!prev || item.views >= prev.views) byId.set(item.id, item);
        }
      }

      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length; i++) walk(obj[i]);
      } else {
        const keys = Object.keys(obj);
        for (let i = 0; i < keys.length; i++) {
          const v = obj[keys[i]];
          if (v && typeof v === 'object') walk(v);
        }
      }
    }

    walk(json);
    return [...byId.values()];
  }

  /** 计算推文的曝光流速（views/h）与综合爆款分（0–100） */
  function scoreTweet(t, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const createdAt = Number(t && t.createdAt) || ts;
    const hours = Math.max((ts - createdAt) / HOUR_MS, 0.1);
    const views = Math.max(0, Number(t && t.views) || 0);
    const likes = Math.max(0, Number(t && t.likes) || 0);
    const retweets = Math.max(0, Number(t && t.retweets) || 0);
    const replies = Math.max(0, Number(t && t.replies) || 0);
    const bookmarks = Math.max(0, Number(t && t.bookmarks) || 0);

    const velocity = views / hours;
    const velocityScore = Math.min(velocity / 50000, 1) * 40;
    const engagements = likes + retweets + replies;
    const engRate = views > 0 ? engagements / views : 0;
    const engagementScore = Math.min(engRate / 0.1, 1) * 25;
    const rtRatio = likes > 0 ? retweets / likes : 0;
    const rtScore = Math.min(rtRatio / 0.5, 1) * 20;
    const bmRatio = likes > 0 ? bookmarks / likes : 0;
    const bmScore = Math.min(bmRatio / 0.3, 1) * 15;
    const score = Math.min(100, Math.round(velocityScore + engagementScore + rtScore + bmScore));

    return { velocity, engRate, score };
  }

  function tokenizeText(text) {
    const s = String(text || '').toLowerCase();
    const tokens = new Set();
    const enMatches = s.match(/[a-z][a-z0-9_+-]{1,20}/g) || [];
    for (const w of enMatches) {
      if (!EN_STOPWORDS.has(w) && w.length >= 2) tokens.add(w);
    }
    const zhRuns = s.match(/[\u4e00-\u9fff]{2,}/g) || [];
    for (const run of zhRuns) {
      if (run.length <= 4 && !ZH_STOPWORDS.has(run)) tokens.add(run);
      for (let len = 2; len <= 3; len++) {
        for (let i = 0; i <= run.length - len; i++) {
          const gram = run.slice(i, i + len);
          if (!ZH_STOPWORDS.has(gram)) tokens.add(gram);
        }
      }
    }
    return tokens;
  }

  function detectDominantLang(text) {
    const s = String(text || '');
    const zhCount = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    const enCount = (s.match(/[A-Za-z]/g) || []).length;
    return zhCount >= 6 || zhCount * 3 >= enCount ? 'zh' : 'en';
  }

  /** 从用户历史高曝光/高互动原创帖提炼关键词与语言画像 */
  function extractCreatorProfile(myPosts) {
    const originals = (Array.isArray(myPosts) ? myPosts : [])
      .filter((p) => p && p.kind !== 'reply' && String(p.text || '').trim().length >= 8)
      .slice()
      .sort((a, b) => ((Number(b.impV) || Number(b.impressions) || 0) - (Number(a.impV) || Number(a.impressions) || 0)))
      .slice(0, 15);

    if (!originals.length) return { keywords: [], keywordWeights: {}, lang: 'zh' };

    const weights = new Map();
    let zhVotes = 0;
    originals.forEach((p, idx) => {
      const w = Math.max(1, 15 - idx);
      if (detectDominantLang(p.text) === 'zh') zhVotes++;
      for (const tok of tokenizeText(p.text)) {
        weights.set(tok, (weights.get(tok) || 0) + w);
      }
    });

    const sorted = [...weights.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 48);
    const keywordWeights = {};
    const keywords = [];
    for (const [k, v] of sorted) {
      keywordWeights[k] = v;
      keywords.push(k);
    }
    return {
      keywords,
      keywordWeights,
      lang: zhVotes >= Math.ceil(originals.length / 2) ? 'zh' : 'en',
    };
  }

  /** 计算单条热点帖与创作者历史方向的匹配度 */
  function matchRelevance(tweet, profile) {
    if (!profile || !profile.keywords || !profile.keywords.length) {
      return { matchScore: 0, isHighMatch: false, matchedTerms: [] };
    }
    const toks = tokenizeText(tweet && tweet.text);
    if (tweet && tweet.translatedText) {
      for (const tk of tokenizeText(tweet.translatedText)) toks.add(tk);
    }
    const matched = [];
    let weightSum = 0;
    for (const tok of toks) {
      const w = profile.keywordWeights[tok];
      if (w) {
        weightSum += w;
        if (matched.length < 4 && !matched.some((m) => m.includes(tok) || tok.includes(m))) {
          matched.push(tok);
        }
      }
    }
    const langMatch = detectDominantLang((tweet && (tweet.translatedText || tweet.text)) || '') === profile.lang;
    const matchScore = Math.min(100, Math.round(weightSum * 1.4 + (langMatch && matched.length ? 12 : 0)));
    const isHighMatch = matched.length >= 2 || matchScore >= 24;
    return { matchScore, isHighMatch, matchedTerms: matched };
  }

  /** 将新拦截到的时间线推文合并入 24h 本地热帖池 */
  function mergeRadar(prevRadar, incomingTweets, myPosts, myHandle, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const cutoff = ts - RADAR_WINDOW_MS;
    const selfLower = String(myHandle || '').toLowerCase();
    const profile = extractCreatorProfile(myPosts);
    const byId = new Map();

    const prevItems = prevRadar && Array.isArray(prevRadar.items) ? prevRadar.items : [];
    for (const item of prevItems) {
      if (!item || !item.id) continue;
      if (item.createdAt < cutoff) continue;
      if (selfLower && String(item.authorHandle || '').toLowerCase() === selfLower) continue;
      byId.set(item.id, Object.assign({}, item));
    }

    for (const raw of Array.isArray(incomingTweets) ? incomingTweets : []) {
      if (!raw || !raw.id) continue;
      if (raw.isRetweet || raw.isReply) continue;
      if (!raw.authorHandle || !raw.text) continue;
      if (selfLower && raw.authorHandle.toLowerCase() === selfLower) continue;
      if (raw.createdAt < cutoff || raw.views < RADAR_MIN_VIEWS) continue;

      const prev = byId.get(raw.id);
      if (prev) {
        const hasNewTrans = !!(raw && raw.translatedText);
        const merged = Object.assign({}, prev, raw, {
          views: Math.max(prev.views || 0, raw.views || 0),
          likes: Math.max(prev.likes || 0, raw.likes || 0),
          retweets: Math.max(prev.retweets || 0, raw.retweets || 0),
          replies: Math.max(prev.replies || 0, raw.replies || 0),
          bookmarks: Math.max(prev.bookmarks || 0, raw.bookmarks || 0),
          translatedText: hasNewTrans ? raw.translatedText : (prev.translatedText || ''),
          translatedLang: hasNewTrans ? (raw.translatedLang || '') : (prev.translatedLang || ''),
          sourceLang: hasNewTrans ? (raw.sourceLang || '') : (prev.sourceLang || ''),
          seenAt: ts,
        });
        byId.set(raw.id, merged);
      } else {
        byId.set(raw.id, Object.assign({}, raw, { seenAt: ts }));
      }
    }

    const scored = [...byId.values()].map((t) => {
      const sc = scoreTweet(t, ts);
      const rel = matchRelevance(t, profile);
      return Object.assign({}, t, sc, rel);
    });

    scored.sort((a, b) => {
      const rankA = a.velocity * (a.isHighMatch ? 1.15 : 1);
      const rankB = b.velocity * (b.isHighMatch ? 1.15 : 1);
      return rankB - rankA || b.score - a.score;
    });

    return {
      items: scored.slice(0, RADAR_MAX_ITEMS),
      updatedAt: ts,
      lastAutoSyncAt: (prevRadar && prevRadar.lastAutoSyncAt) || 0,
    };
  }

  /** 从时间线被动观测中筛选“同频高爆款博主”作为候选对标推荐 */
  function discoverCandidates(tweets, benchmarks, myHandle, prevCandidates, dismissed, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const selfLower = String(myHandle || '').toLowerCase();
    const bmSet = new Set(
      (Array.isArray(benchmarks) ? benchmarks : [])
        .map((b) => String(b && b.handle || '').toLowerCase())
        .filter(Boolean)
    );
    const dismissedSet = new Set(
      (Array.isArray(dismissed) ? dismissed : [])
        .map((h) => String(h || '').toLowerCase())
        .filter(Boolean)
    );
    const byHandle = new Map();

    for (const c of Array.isArray(prevCandidates) ? prevCandidates : []) {
      if (!c || !c.handle) continue;
      const key = c.handle.toLowerCase();
      if (key === selfLower || bmSet.has(key) || dismissedSet.has(key)) continue;
      if (c.updatedAt && ts - c.updatedAt > 7 * DAY_MS) continue;
      byHandle.set(key, Object.assign({}, c));
    }

    for (const t of Array.isArray(tweets) ? tweets : []) {
      if (!t || t.isRetweet || t.isReply || !t.authorHandle) continue;
      const key = t.authorHandle.toLowerCase();
      if (key === selfLower || bmSet.has(key) || dismissedSet.has(key)) continue;
      const sc = scoreTweet(t, ts);
      if (sc.velocity < 1000 && (t.views || 0) < 10000) continue;

      const cur = byHandle.get(key) || {
        handle: t.authorHandle,
        name: t.authorName || t.authorHandle,
        avatar: t.authorAvatar || '',
        userId: t.authorUserId || '',
        maxViews: 0,
        maxVelocity: 0,
        hitIds: [],
        updatedAt: ts,
      };
      if (t.authorName) cur.name = t.authorName;
      if (t.authorAvatar) cur.avatar = t.authorAvatar;
      if (t.authorUserId) cur.userId = t.authorUserId;
      cur.maxViews = Math.max(cur.maxViews || 0, t.views || 0);
      cur.maxVelocity = Math.max(cur.maxVelocity || 0, Math.round(sc.velocity));
      cur.hitIds = Array.isArray(cur.hitIds) ? cur.hitIds : [];
      if (!cur.hitIds.includes(t.id)) cur.hitIds.push(t.id);
      if (cur.hitIds.length > 10) cur.hitIds = cur.hitIds.slice(-10);
      cur.hits = cur.hitIds.length;
      cur.updatedAt = ts;
      byHandle.set(key, cur);
    }

    return [...byHandle.values()]
      .sort((a, b) => (b.hits || 1) - (a.hits || 1) || (b.maxVelocity || 0) - (a.maxVelocity || 0))
      .slice(0, CANDIDATE_MAX);
  }

  const api = {
    RADAR_WINDOW_MS,
    RADAR_MAX_ITEMS,
    RADAR_MIN_VIEWS,
    promotedTweetIdFrom,
    extractTweetTranslation,
    pickDisplayText,
    extractTweetResult,
    extractTimelineTweets,
    scoreTweet,
    extractCreatorProfile,
    matchRelevance,
    mergeRadar,
    discoverCandidates,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { radar: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
