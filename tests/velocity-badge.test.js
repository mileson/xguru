'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const R = require('../src/core/radar.js');
const C = require('../src/core/copilot.js');
const S = require('../src/core/store.js');
const V = require('../src/content/view.js');

const HOUR = 3600000;

function makeMockEl({ tagName = 'DIV', attrs = {}, textContent = '', children = [], ownerArticle = null } = {}) {
  const el = {
    tagName: String(tagName).toUpperCase(),
    textContent,
    children: children.slice(),
    _attrs: Object.assign({}, attrs),
    _ownerArticle: ownerArticle,
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null;
    },
    closest(sel) {
      if (sel && sel.includes('article')) return this._ownerArticle || this;
      return null;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const out = [];
      const walk = (node) => {
        for (const ch of node.children || []) {
          if (matchesAny(ch, parts)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    },
  };
  return el;
}

function matchesAny(el, selectors) {
  for (const s of selectors) {
    if (s === 'time[datetime]' && el.tagName === 'TIME' && el.getAttribute('datetime') != null) return true;
    if (s === 'a[aria-label]' && el.tagName === 'A' && el.getAttribute('aria-label') != null) return true;
    if (s === 'button[aria-label]' && el.tagName === 'BUTTON' && el.getAttribute('aria-label') != null) return true;
    if (s === 'a[href*="/analytics"]' && el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/analytics')) return true;
    const attrEq = s.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
    if (attrEq && el.getAttribute(attrEq[1]) === attrEq[2]) return true;
  }
  return false;
}

test('radar.classifyVelocityTier 与 formatVelocity 覆盖三档临界值与单位格式化', () => {
  assert.equal(R.VELOCITY_TIERS.length, 3);
  assert.equal(R.classifyVelocityTier(0), 'sprout');
  assert.equal(R.classifyVelocityTier(999.9), 'sprout');
  assert.equal(R.classifyVelocityTier(1000), 'surging');
  assert.equal(R.classifyVelocityTier(9999.9), 'surging');
  assert.equal(R.classifyVelocityTier(10000), 'viral');
  assert.equal(R.classifyVelocityTier(250000), 'viral');

  assert.equal(R.formatVelocity(0), '0/h');
  assert.equal(R.formatVelocity(341.4), '341/h');
  assert.equal(R.formatVelocity(1000), '1k/h');
  assert.equal(R.formatVelocity(1840), '1.8k/h');
  assert.equal(R.formatVelocity(24500), '24.5k/h');
  assert.equal(R.formatVelocity(128400), '128k/h');
  assert.equal(R.formatVelocity(1240000), '1.2M/h');
  assert.equal(R.formatVelocity(2000000), '2M/h');
});

test('radar.buildVelocityInsight 正确计算归因标签、档位情绪与中英文输出', () => {
  const now = Date.UTC(2026, 11, 11, 16, 0, 0);

  // 1. 干货收藏型（藏赞比 >= 35%）
  const saveHeavy = R.buildVelocityInsight({
    views: 3600, likes: 40, retweets: 4, replies: 2, bookmarks: 20, createdAt: now - 3 * HOUR,
  }, now, 'zh');
  assert.equal(saveHeavy.tier, 'surging');
  assert.equal(saveHeavy.velocityLabel, '1.2k/h');
  assert.match(saveHeavy.attribution, /干货收藏型 · 藏赞比 50%/);
  assert.equal(saveHeavy.tierMood, '正在起量，势头很猛');

  const saveHeavyEn = R.buildVelocityInsight({
    views: 3600, likes: 40, retweets: 4, replies: 2, bookmarks: 20, createdAt: now - 3 * HOUR,
  }, now, 'en');
  assert.match(saveHeavyEn.attribution, /Save-heavy · 50% save\/like/);
  assert.equal(saveHeavyEn.tierMood, 'Trending fast');

  // 2. 裂变传播型（转赞比 >= 28%）
  const rtHeavy = R.buildVelocityInsight({
    views: 15000, likes: 100, retweets: 35, replies: 5, bookmarks: 10, createdAt: now - 3 * HOUR,
  }, now, 'zh');
  assert.equal(rtHeavy.tier, 'surging');
  assert.match(rtHeavy.attribution, /裂变传播型 · 转赞比 35%/);

  // 3. 强讨论型（评赞比 >= 35%）
  const debate = R.buildVelocityInsight({
    views: 25000, likes: 50, retweets: 4, replies: 22, bookmarks: 3, createdAt: now - 2 * HOUR,
  }, now, 'zh');
  assert.equal(debate.tier, 'viral');
  assert.equal(debate.attribution, '强讨论型 · 评论活跃');

  // 4. 高互动拉动
  const highEng = R.buildVelocityInsight({
    views: 300, likes: 18, retweets: 1, replies: 1, bookmarks: 1, createdAt: now - 1 * HOUR,
  }, now, 'zh');
  assert.equal(highEng.tier, 'sprout');
  assert.match(highEng.attribution, /高互动拉动 · 互动率 6\.7%/);

  // 5. 算法强推中（>=2000/h 且非上述高比例）
  const algo = R.buildVelocityInsight({
    views: 10000, likes: 40, retweets: 2, replies: 1, bookmarks: 2, createdAt: now - 2 * HOUR,
  }, now, 'en');
  assert.equal(algo.tier, 'surging');
  assert.equal(algo.attribution, 'Algo boost · rapid reach');

  // 6. 发布初期（< 2h）
  const fresh = R.buildVelocityInsight({
    views: 120, likes: 2, retweets: 0, replies: 0, bookmarks: 0, createdAt: now - 0.5 * HOUR,
  }, now, 'zh');
  assert.equal(fresh.attribution, '发布初期 · 观察首波势能');

  // 7. 自然扩散兜底
  const organic = R.buildVelocityInsight({
    views: 400, likes: 3, retweets: 0, replies: 0, bookmarks: 0, createdAt: now - 5 * HOUR,
  }, now, 'en');
  assert.equal(organic.attribution, 'Steady organic pace');
});

test('radar.parseCompactMetricCount 与 extractDomTweetMetrics 支持缩写解析、Snowflake 反推并跳过嵌套引用', () => {
  assert.equal(R.parseCompactMetricCount('302 Views. View post analytics'), 302);
  assert.equal(R.parseCompactMetricCount('1.2K'), 1200);
  assert.equal(R.parseCompactMetricCount('3.5万 次查看'), 35000);
  assert.equal(R.parseCompactMetricCount('1,234 Likes'), 1234);
  assert.equal(R.parseCompactMetricCount('15 Bookmarks'), 15);
  assert.equal(R.parseCompactMetricCount('12 mentions'), 12);
  assert.equal(R.parseCompactMetricCount('0'), 0);

  // 构造一个经典推文容器，含嵌套引用推文节点（确保不会把引用帖的 999K 当成本帖数据）
  const snowflakeId = String((BigInt(Date.UTC(2026, 11, 11, 10, 0, 0) - 1288834974657) << 22n));
  const tweetContainer = makeMockEl({ tagName: 'ARTICLE' });
  const nestedArticle = makeMockEl({ tagName: 'ARTICLE' });
  nestedArticle._ownerArticle = nestedArticle;

  const nestedViews = makeMockEl({
    tagName: 'A',
    attrs: { href: '/someone/status/999/analytics', 'aria-label': '999K Views' },
    ownerArticle: nestedArticle,
  });
  nestedArticle.children.push(nestedViews);

  const ownViews = makeMockEl({
    tagName: 'A',
    attrs: { href: `/Mileson07/status/${snowflakeId}/analytics`, 'aria-label': '1.5K Views' },
    ownerArticle: tweetContainer,
  });
  const ownLike = makeMockEl({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'like', 'aria-label': '42 Likes. Like' },
    ownerArticle: tweetContainer,
  });
  const ownRt = makeMockEl({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'retweet', 'aria-label': '9 Reposts' },
    ownerArticle: tweetContainer,
  });
  const ownReply = makeMockEl({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'reply', 'aria-label': '6 Replies' },
    ownerArticle: tweetContainer,
  });
  const ownBm = makeMockEl({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'bookmark', 'aria-label': '15 Bookmarks' },
    ownerArticle: tweetContainer,
  });

  tweetContainer.children.push(nestedArticle, ownViews, ownLike, ownRt, ownReply, ownBm);

  const metrics = R.extractDomTweetMetrics({
    tweetContainer,
    linkInfo: { id: snowflakeId },
    timeEl: null,
  }, Date.UTC(2026, 11, 11, 12, 0, 0));

  assert.ok(metrics);
  assert.equal(metrics.id, snowflakeId);
  assert.equal(metrics.views, 1500);
  assert.equal(metrics.likes, 42);
  assert.equal(metrics.retweets, 9);
  assert.equal(metrics.replies, 6);
  assert.equal(metrics.bookmarks, 15);
  assert.equal(metrics.fromDom, true);
  assert.ok(Math.abs(metrics.createdAt - Date.UTC(2026, 11, 11, 10, 0, 0)) < 5);

  // 无曝光节点返回 null
  const noViewsContainer = makeMockEl({ tagName: 'ARTICLE', children: [ownLike] });
  assert.equal(R.extractDomTweetMetrics({ tweetContainer: noViewsContainer, linkInfo: { id: snowflakeId } }), null);
});

test('copilot.buildBreakdownPrompt 与 parseBreakdownResponse 结构化解析及非结构化兜底', () => {
  const promptZh = C.buildBreakdownPrompt({
    sourceTweet: { authorHandle: 'dotey', text: '把复杂工作流拆成 3 个动作，效率立刻翻倍。' },
    insight: { views: 42000, velocityLabel: '14K/h', score: 86, engRate: 0.062, likes: 1200, retweets: 320, replies: 80, bookmarks: 600, attribution: '干货收藏型 · 藏赞比 50%' },
    lang: 'zh',
  });
  assert.ok(promptZh.includes('@dotey'));
  assert.ok(promptZh.includes('14K/h'));
  assert.ok(promptZh.includes('[HOOK]'));
  assert.ok(promptZh.includes('[REUSE]'));

  const promptEn = C.buildBreakdownPrompt({
    sourceTweet: { authorHandle: 'levelsio', text: 'Shipped a tiny feature in 2 hours and revenue jumped.' },
    insight: { views: 88000, velocityLabel: '22K/h', score: 91, engRate: 0.045 },
    lang: 'en',
  });
  assert.ok(promptEn.includes('@levelsio'));
  assert.ok(promptEn.includes('22K/h'));
  assert.ok(promptEn.includes('Output ONLY these 4 tagged blocks in English'));

  const structured = C.parseBreakdownResponse([
    '```text',
    '[HOOK] 用“3 个动作翻倍”把抽象概念落成具体数字。',
    '[WHY] 读者刚好卡在流程太重，高收藏印证了工具清单需求。',
    '[FORMULA] 痛点一句话 + 3 步编号实操 + 可验证结果。',
    '[REUSE] 写一个你最近把繁琐流程砍掉一半的真实操作，只列 3 个步骤和前后耗时对比。',
    '```',
  ].join('\n'));
  assert.equal(structured.hook, '用“3 个动作翻倍”把抽象概念落成具体数字。');
  assert.equal(structured.why, '读者刚好卡在流程太重，高收藏印证了工具清单需求。');
  assert.equal(structured.formula, '痛点一句话 + 3 步编号实操 + 可验证结果。');
  assert.equal(structured.reuse, '写一个你最近把繁琐流程砍掉一半的真实操作，只列 3 个步骤和前后耗时对比。');

  const fallback = C.parseBreakdownResponse('这条推文靠反直觉结论和真实数字对比拿到了高转发。');
  assert.equal(fallback.hook, '');
  assert.equal(fallback.why, '这条推文靠反直觉结论和真实数字对比拿到了高转发。');
  assert.equal(fallback.raw, '这条推文靠反直觉结论和真实数字对比拿到了高转发。');
});

test('store.DEFAULT_SETTINGS 默认开启推文流速徽章，且设置页渲染中英文独立开关', () => {
  assert.equal(S.DEFAULT_SETTINGS.feedVelocityBadge, true);

  const now = Date.UTC(2026, 11, 11, 14, 0, 0);
  const acct = S.emptyAccount('Mileson07');

  const htmlZhOn = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { showSettings: true });
  const genStart = htmlZhOn.indexOf('data-set-pane="general"');
  const spiritStart = htmlZhOn.indexOf('data-set-pane="spirit"');
  const genPane = htmlZhOn.slice(genStart, spiritStart);
  assert.ok(genPane.includes('推文流速徽章'));
  assert.ok(genPane.includes('data-set-bool="feedVelocityBadge" checked'));
  assert.ok(genPane.includes('set-vel-stage'));
  assert.ok(genPane.includes('set-vel-mock'));
  assert.ok(genPane.includes('set-vel-live') && genPane.includes('2.8k/h'));
  assert.ok(genPane.includes('set-vel-tiers'));
  assert.ok(genPane.includes('xguru-vm-sprout') && genPane.includes('&lt;1k/h'));
  assert.ok(genPane.includes('xguru-vm-surging') && genPane.includes('1k–10k/h'));
  assert.ok(genPane.includes('xguru-vm-viral') && genPane.includes('10k+/h'));
  assert.ok(!/(示例|演示)/.test(genPane));

  const htmlZhOff = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', feedVelocityBadge: false }), now), { showSettings: true });
  assert.ok(htmlZhOff.includes('data-set-bool="feedVelocityBadge"'));
  assert.ok(!/data-set-bool="feedVelocityBadge"[^>]*checked/.test(htmlZhOff));

  const htmlEn = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { showSettings: true });
  const genEn = htmlEn.slice(htmlEn.indexOf('data-set-pane="general"'), htmlEn.indexOf('data-set-pane="spirit"'));
  assert.ok(genEn.includes('Tweet velocity badge'));
  assert.ok(genEn.includes('set-vel-stage'));
  assert.ok(genEn.includes('set-vel-mock'));
  assert.ok(genEn.includes('set-vel-live') && genEn.includes('2.8k/h'));
  assert.ok(genEn.includes('set-vel-tiers'));
  assert.ok(genEn.includes('xguru-vm-sprout') && genEn.includes('&lt;1k/h'));
  assert.ok(genEn.includes('xguru-vm-surging') && genEn.includes('1k–10k/h'));
  assert.ok(genEn.includes('xguru-vm-viral') && genEn.includes('10k+/h'));
  assert.ok(!/[\u4e00-\u9fff]/.test(genEn.replace(/简体中文/g, '')));

  const stylesCode = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.ok(stylesCode.includes('.set-vel-mock'));
  assert.ok(stylesCode.includes('.set-vel-tiers'));
  assert.ok(stylesCode.includes('.set-gen-toggles:has(input[data-set-bool="feedVelocityBadge"]:not(:checked)) .set-vel-live'));
});

test('view 渲染三档小精灵流速徽章、悬停迷你仪表盘与爆款拆解弹窗', () => {
  const now = Date.UTC(2026, 11, 11, 16, 0, 0);
  for (const tier of ['sprout', 'surging', 'viral']) {
    assert.ok(V.VELOCITY_MASCOT_SVGS[tier], `missing mascot SVG for ${tier}`);
    assert.ok(!V.VELOCITY_MASCOT_SVGS[tier].includes('<linearGradient'), `${tier} mascot should not embed duplicate gradient IDs`);
    const badgeHtml = V.renderVelocityBadgeInner({ tier, velocityLabel: '2.4K/h' });
    assert.ok(badgeHtml.includes(`xguru-vm-${tier}`));
    assert.ok(badgeHtml.includes('2.4K/h'));
  }
  assert.ok(V.VELOCITY_MASCOT_SVGS.sprout.includes('#4ade80') && V.VELOCITY_MASCOT_SVGS.sprout.includes('#16a34a'));
  assert.ok(V.VELOCITY_MASCOT_SVGS.surging.includes('#e2e8f0') && V.VELOCITY_MASCOT_SVGS.surging.includes('#ef4444') && V.VELOCITY_MASCOT_SVGS.surging.includes('#fde047'));
  assert.ok(V.VELOCITY_MASCOT_SVGS.viral.includes('#dc2626') && V.VELOCITY_MASCOT_SVGS.viral.includes('#f97316') && V.VELOCITY_MASCOT_SVGS.viral.includes('#fde047'));

  const tweet = {
    id: '555',
    authorHandle: 'op7418',
    views: 36000,
    likes: 820,
    retweets: 240,
    replies: 45,
    bookmarks: 390,
    createdAt: now - 3 * HOUR,
  };
  const insightZh = R.buildVelocityInsight(tweet, now, 'zh');
  const popZh = V.renderVelocityPopover(tweet, insightZh, 'zh');
  assert.ok(popZh.includes('12k/h'));
  assert.ok(popZh.includes('核爆级'));
  assert.ok(popZh.includes('爆款势能'));
  assert.ok(popZh.includes('data-act="vel-breakdown"'));
  assert.ok(popZh.includes('拆解这条'));
  assert.ok(!/(演示数据|测试数据|模拟数据|仅供展示)/.test(popZh));

  const insightEn = R.buildVelocityInsight(tweet, now, 'en');
  const popEn = V.renderVelocityPopover(tweet, insightEn, 'en');
  assert.ok(popEn.includes('Viral'));
  assert.ok(popEn.includes('Viral Score'));
  assert.ok(popEn.includes('Breakdown'));
  assert.ok(!/[\u4e00-\u9fff]/.test(popEn));

  // 悬停窗发布时间分段展示：<10s 刚刚 / <60s 秒前 / <1h 分钟前 / <24h 小时前（带精确悬浮时间），>=24h 直接展示年月日时分秒
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtLocalFull = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };
  const timeCases = [
    { ageMs: 5 * 1000, zh: '刚刚', en: 'Just now', rel: true },
    { ageMs: 42 * 1000, zh: '42秒前', en: '42s ago', rel: true },
    { ageMs: 15 * 60 * 1000, zh: '15分钟前', en: '15m ago', rel: true },
    { ageMs: 3 * HOUR, zh: '3小时前', en: '3h ago', rel: true },
    { ageMs: (23 * 3600 + 59 * 60) * 1000, zh: '23小时前', en: '23h ago', rel: true },
    { ageMs: 25 * HOUR, rel: false },
  ];
  for (const tc of timeCases) {
    const createdAt = now - tc.ageMs;
    const full = fmtLocalFull(createdAt);
    const tSample = Object.assign({}, tweet, { createdAt });
    const pZh = V.renderVelocityPopover(tSample, Object.assign({}, insightZh, { createdAt, ageMs: tc.ageMs }), 'zh');
    const pEn = V.renderVelocityPopover(tSample, Object.assign({}, insightEn, { createdAt, ageMs: tc.ageMs }), 'en');
    if (tc.rel) {
      assert.ok(pZh.includes(`data-tip="${full}"`), `zh missing data-tip for ageMs=${tc.ageMs}`);
      assert.ok(pZh.includes('xguru-vp-time-wrap is-rel'));
      assert.ok(pZh.includes(`>${tc.zh}<`), `zh expected ${tc.zh}`);
      assert.ok(pEn.includes(`data-tip="${full}"`), `en missing data-tip for ageMs=${tc.ageMs}`);
      assert.ok(pEn.includes('xguru-vp-time-wrap is-rel'));
      assert.ok(pEn.includes(`>${tc.en}<`), `en expected ${tc.en}`);
    } else {
      assert.ok(!pZh.includes('is-rel') && !pZh.includes('data-tip='));
      assert.ok(pZh.includes(`>${full}<`));
      assert.ok(!pEn.includes('is-rel') && !pEn.includes('data-tip='));
      assert.ok(pEn.includes(`>${full}<`));
    }
    assert.ok(!/[\u4e00-\u9fff]/.test(pEn));
  }

  const acct = S.emptyAccount('Mileson07');
  const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);

  // 加载态（小精灵施法）
  const bdLoading = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'breakdown',
      loading: true,
      source: { id: '555', authorHandle: 'op7418', text: '测试正文', sourceType: 'timeline' },
      insight: insightZh,
    },
  });
  assert.ok(bdLoading.includes('is-casting'));
  assert.ok(bdLoading.includes('爆款拆解 · @op7418'));
  assert.ok(bdLoading.includes('小精灵正在拆解爆款结构'));

  // 错误态
  const bdErr = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'breakdown',
      loading: false,
      error: 'Grok 超时',
      needWarmup: true,
      source: { id: '555', authorHandle: 'op7418', text: '正文', sourceType: 'timeline' },
      insight: insightZh,
    },
  });
  assert.ok(bdErr.includes('Grok 超时'));
  assert.ok(bdErr.includes('data-act="copilot-breakdown-regen"'));
  assert.ok(bdErr.includes('https://x.com/i/grok'));

  // 拆解完成态（中英文）
  const bdDoneZh = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'breakdown',
      loading: false,
      source: { id: '555', authorHandle: 'op7418', text: '实测 AI 自动化提效 3 倍', sourceType: 'timeline' },
      insight: insightZh,
      breakdown: {
        hook: '用具体倍数开头抓注意力',
        why: '踩中提效刚需与可复用步骤',
        formula: '数字结果 + 3 步实操 + 避坑',
        reuse: '写一个你本周省下 1 小时的具体工作流改进',
      },
    },
  });
  assert.ok(bdDoneZh.includes('开头钩子'));
  assert.ok(bdDoneZh.includes('爆点归因'));
  assert.ok(bdDoneZh.includes('结构公式'));
  assert.ok(bdDoneZh.includes('可复用切入'));
  assert.ok(bdDoneZh.includes('data-act="copilot-breakdown-copy"'));
  assert.ok(bdDoneZh.includes('data-act="copilot-breakdown-to-draft"'));
  assert.ok(bdDoneZh.includes('按这套路帮我写稿'));
  assert.ok(bdDoneZh.includes('cp-bd-src'));
  assert.ok(bdDoneZh.includes('cp-src-clamp'));
  assert.ok(bdDoneZh.includes('cp-foot-sub-end'));
  assert.ok(!bdDoneZh.includes('纯本地流速'));

  const seedZh = C.buildBreakdownIdeaSeed({
    hook: '两周四万刀收入开头',
    why: '时间线+真实收入制造对标差',
    formula: '大结果开头 -> 节点复盘 -> 归因收尾',
    reuse: '换成你自己的产品上线 7 天真实复盘',
  }, 'zh');
  assert.ok(seedZh.includes('按这条爆款套路来写：'));
  assert.ok(seedZh.includes('结构公式：大结果开头'));
  assert.ok(seedZh.includes('开头钩子：两周四万刀收入开头'));
  assert.ok(seedZh.includes('爆点归因：时间线+真实收入制造对标差'));
  assert.ok(seedZh.includes('切入建议：换成你自己的产品上线 7 天真实复盘'));
  assert.equal(C.buildBreakdownIdeaSeed({ raw: '备用拆解文本' }, 'zh'), '备用拆解文本');

  const seedEn = C.buildBreakdownIdeaSeed({
    hook: 'Time-saved hook',
    why: 'Actionable steps',
    formula: 'Result + 3 steps',
    reuse: 'Apply to your workflow',
  }, 'en');
  assert.ok(seedEn.includes('Follow this viral formula:'));
  assert.ok(seedEn.includes('- Formula: Result + 3 steps'));
  assert.ok(seedEn.includes('- Angle: Apply to your workflow'));

  const mEn = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  const bdDoneEn = V.renderCopilotBubble(mEn, {
    copilot: {
      open: true,
      mode: 'breakdown',
      loading: false,
      source: { id: '555', authorHandle: 'op7418', text: 'How I automated my workflow', sourceType: 'timeline' },
      insight: insightEn,
      breakdown: {
        hook: 'Concrete time-saved hook',
        why: 'Actionable steps drive saves',
        formula: 'Result + 3 steps',
        reuse: 'Share one manual task you automated this week',
      },
    },
  });
  assert.ok(bdDoneEn.includes('Viral Breakdown · @op7418'));
  assert.ok(bdDoneEn.includes('Draft with this formula'));
  assert.ok(!bdDoneEn.includes('Local velocity'));
  assert.ok(!/[\u4e00-\u9fff]/.test(bdDoneEn));

  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.ok(mainSrc.includes('C.buildBreakdownIdeaSeed'));
  assert.ok(mainSrc.includes('.xguru-vp-time-wrap[data-tip]::after'));
  assert.ok(mainSrc.includes('Date.now() - createdAt'));
  assert.ok(!mainSrc.includes('#16a34a, #ea580c 55%, #dc2626'));
  assert.ok(mainSrc.includes('.xguru-vp-card.t-sprout .xguru-vp-bar i'));
  assert.ok(mainSrc.includes('.xguru-vp-card.t-surging .xguru-vp-bar i'));
  assert.ok(mainSrc.includes('.xguru-vp-card.t-viral .xguru-vp-bar i'));
});

test('net-tap.js 与 main.js 接线完整：新增时间线拦截且保留 TweetDetail 上下文通道，双开关完全解耦', async () => {
  const rootDir = path.join(__dirname, '..');
  const netTapCode = fs.readFileSync(path.join(rootDir, 'src', 'page', 'net-tap.js'), 'utf8');
  const mainCode = fs.readFileSync(path.join(rootDir, 'src', 'content', 'main.js'), 'utf8');

  // 1. 沙盒验证 net-tap.js 路由：UserTweetsAndReplies / Bookmarks 走 timeline-capture，TweetDetail 走 tweet-ctx-capture
  const posted = [];
  const listeners = [];
  const fakeWin = {
    location: { origin: 'https://x.com', pathname: '/home', href: 'https://x.com/home' },
    document: { cookie: 'ct0=tok;' },
    history: { pushState: () => {}, replaceState: () => {} },
    performance: { getEntriesByType: () => [] },
    Request: function () {},
    Headers: class {
      constructor(init = {}) { this.map = new Map(Object.entries(init)); }
      get(k) { return this.map.get(k); }
      forEach(cb) { this.map.forEach((v, k) => cb(v, k)); }
    },
    XMLHttpRequest: { prototype: { open() {}, setRequestHeader() {}, send() {} } },
    addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
    postMessage(msg) {
      posted.push(msg);
      if (msg && msg.source === 'xguru:tap-ready') {
        for (const fn of listeners) fn({ source: fakeWin, data: { source: 'xguru:ready' } });
      }
    },
    fetch: async () => ({
      ok: true,
      status: 200,
      headers: new fakeWin.Headers(),
      clone() { return this; },
      async text() { return '{"ok":true}'; },
    }),
  };
  fakeWin.window = fakeWin;
  const ctx = vm.createContext({
    window: fakeWin,
    document: fakeWin.document,
    history: fakeWin.history,
    location: fakeWin.location,
    performance: fakeWin.performance,
    Request: fakeWin.Request,
    Headers: fakeWin.Headers,
    XMLHttpRequest: fakeWin.XMLHttpRequest,
    URL,
    URLSearchParams,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: () => 1,
    clearTimeout: () => {},
  });
  vm.runInContext(netTapCode, ctx);

  await fakeWin.fetch('https://x.com/i/api/graphql/q1/UserTweetsAndReplies', { method: 'GET' });
  await fakeWin.fetch('https://x.com/i/api/graphql/q2/Bookmarks', { method: 'GET' });
  await fakeWin.fetch('https://x.com/i/api/graphql/q3/TweetDetail', { method: 'GET' });
  await new Promise((r) => setTimeout(r, 15));

  assert.ok(posted.some((m) => m && m.source === 'xguru:timeline-capture' && m.op === 'UserTweetsAndReplies'));
  assert.ok(posted.some((m) => m && m.source === 'xguru:timeline-capture' && m.op === 'Bookmarks'));
  assert.ok(posted.some((m) => m && m.source === 'xguru:tweet-ctx-capture' && m.op === 'TweetDetail'));

  // 2. main.js 关键接线：ingestTimeline 先 recordFeedMetrics 再判 handle/acct、双开关解耦、转写稿清除 isReply
  const ingestIdx = mainCode.indexOf('async function ingestTimeline(msg)');
  const ingestBody = mainCode.slice(ingestIdx, ingestIdx + 600);
  const recPos = ingestBody.indexOf('recordFeedMetrics(tweets)');
  const acctGuardPos = ingestBody.indexOf('if (!handle || !acct || !R) return;');
  assert.ok(recPos > 0 && acctGuardPos > recPos, 'recordFeedMetrics must run before handle/acct guard');

  assert.ok(mainCode.includes('function injectFeedDecorations()'));
  assert.ok(mainCode.includes('settings.feedVelocityBadge === false'));
  assert.ok(mainCode.includes('settings.copilotFeedBtn === false'));
  assert.ok(mainCode.includes('cp.source = Object.assign({}, cp.source || {}, { isReply: false })'));

  // 3. 配色与无描边约束：对齐绿/橙/红三色、去描边、深色模式不使用高亮刺眼文字色
  const stylesCode = fs.readFileSync(path.join(rootDir, 'src', 'content', 'styles.js'), 'utf8');
  for (const src of [mainCode, stylesCode]) {
    assert.ok(src.includes('#0f6b32'));
    assert.ok(src.includes('#c2410c'));
    assert.ok(src.includes('#b91c1c'));
    assert.ok(src.includes('rgba(22, 163, 74, 0.25)'));
    assert.ok(src.includes('rgba(234, 88, 12, 0.25)'));
    assert.ok(src.includes('rgba(220, 38, 38, 0.25)'));
    assert.ok(!src.includes('#36e2a7'));
    assert.ok(!src.includes('#ffd24d'));
    assert.ok(!src.includes('#ff9472'));
  }
  assert.ok(/\.xguru-vel-badge\s*\{[\s\S]*border:\s*0;/.test(mainCode));
  assert.ok(/\.xguru-vel-badge\s*\{[\s\S]*font-family:\s*inherit;/.test(mainCode));
  assert.ok(/\.xguru-vel-badge\s*\{[\s\S]*font-weight:\s*700;/.test(mainCode));
  assert.ok(/\.xguru-vel-badge\s*\{[\s\S]*height:\s*20px;/.test(mainCode));
  assert.ok(/\.vel-pill\s*\{[\s\S]*border:\s*0;/.test(stylesCode));
  assert.ok(/\.vel-pill\s*\{[\s\S]*font-weight:\s*700;/.test(stylesCode));
  assert.ok(!stylesCode.includes('.wrap.dark .vel-calm'));
  assert.ok(/\.cp-bd-pill\s*\{[\s\S]*border:\s*0;/.test(stylesCode));
  assert.ok(/\.cp-bd-cards\s*\{[^}]*max-height:\s*calc\(100vh\s*-\s*230px\)/.test(stylesCode));
  assert.ok(!/\.cp-bd-cards\s*\{[^}]*max-height:\s*300px/.test(stylesCode));
});

test('爆款套路转写稿支持必填创作选题：标准化、Prompt注入、缓存键、UI门禁与接线验证', async () => {
  const rootDir = path.join(__dirname, '..');

  // 1. normalizeTopic 规范化空白与截断
  assert.equal(C.normalizeTopic('  GPT-6.3\r\n  发布   实测  '), 'GPT-6.3 发布 实测');
  assert.equal(C.normalizeTopic('a'.repeat(160)).length, C.MAX_TOPIC_LEN);

  // 2. buildDraftCacheKey 向后兼容 + topic 区分
  assert.equal(
    C.buildDraftCacheKey({ mode: 'post', voiceHandle: 'dotey', templateId: 'contrarian', idea: '公式' }),
    'post|dotey|contrarian|公式'
  );
  const kTopic1 = C.buildDraftCacheKey({ mode: 'post', voiceHandle: 'dotey', templateId: 'contrarian', idea: '公式', topic: 'GPT-6.3 发布' });
  const kTopic2 = C.buildDraftCacheKey({ mode: 'post', voiceHandle: 'dotey', templateId: 'contrarian', idea: '公式', topic: 'Claude 新版本' });
  assert.notEqual(kTopic1, kTopic2);
  assert.equal(kTopic1.split('|')[1], 'dotey');

  // 3. buildDraftPrompt：注入必填真实选题 + 保留参考原帖结构说明 + 保留自定义设定最高优先级
  const sourceTweet = { id: 'bd1', authorHandle: 'gefei55', text: '新站两周四万刀收入了！11月29日晚上上线…' };
  const dna = { avgLen: 140, samples: [{ text: '我的真实历史高赞帖子样本。' }] };
  const promptZh = C.buildDraftPrompt({
    sourceTweet,
    dna,
    mode: 'post',
    templateId: 'contrarian',
    lang: 'zh',
    topic: 'GPT-6.3 发布',
    idea: '按这条爆款套路来写：\n- 结构公式：大结果开头 -> 时间节点叙事 -> 归因收尾',
    customPrompt: '只输出短句，不要用感叹号',
  });
  assert.ok(promptZh.includes('【创作者本次要写的真实选题（必写核心主题）】'));
  assert.ok(promptZh.includes('GPT-6.3 发布'));
  assert.ok(promptZh.includes('绝对不要照搬原帖自己的主题'));
  assert.ok(promptZh.indexOf('【默认写作参考') < promptZh.indexOf('【用户自定义小精灵设定'));
  assert.ok(promptZh.indexOf('【用户自定义小精灵设定') < promptZh.indexOf('【输出格式要求'));

  const promptEn = C.buildDraftPrompt({
    sourceTweet: { id: 'bd2', authorHandle: 'levelsio', text: 'Hit $40k MRR in 2 weeks!' },
    dna,
    mode: 'post',
    templateId: 'contrarian',
    lang: 'en',
    topic: 'GPT-6.3 Launch',
    idea: 'Follow this viral formula:\n- Formula: Result hook -> Timeline -> Attribution',
  });
  assert.ok(promptEn.includes('[Target Topic — MANDATORY SUBJECT]'));
  assert.ok(promptEn.includes('GPT-6.3 Launch'));
  assert.ok(promptEn.includes('Structure & Pacing Reference ONLY'));

  // 不传 topic 时保持原模板行为
  const promptNoTopic = C.buildDraftPrompt({
    sourceTweet,
    dna,
    mode: 'post',
    templateId: 'contrarian',
    lang: 'zh',
    idea: '聊聊独立开发',
  });
  assert.ok(!promptNoTopic.includes('【创作者本次要写的真实选题（必写核心主题）】'));

  // 4. View 渲染门禁：fromBreakdown 空选题禁用开始写稿；填写后启用；普通信息流不渲染选题框
  const now = Date.now();
  const acct = S.emptyAccount('me');
  const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  V.setLang('zh');

  const emptyTopicHtml = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'post',
      fromBreakdown: true,
      topic: '',
      idea: '按这条爆款套路来写：\n- 结构公式：大结果开头',
      templateId: 'contrarian',
      source: Object.assign({ sourceType: 'timeline' }, sourceTweet),
    },
  });
  assert.ok(emptyTopicHtml.includes('cp-topic-box'));
  assert.ok(emptyTopicHtml.includes('创作选题'));
  assert.ok(emptyTopicHtml.includes('必填'));
  assert.ok(emptyTopicHtml.indexOf('cp-topic-box') < emptyTopicHtml.indexOf('cp-idea-box'));
  assert.ok(emptyTopicHtml.includes('data-act="copilot-start" disabled'));
  assert.ok(emptyTopicHtml.includes('data-act="copilot-topic-clear" style="display:none"'));

  const filledTopicHtml = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'post',
      fromBreakdown: true,
      topic: 'GPT-6.3 发布',
      idea: '按这条爆款套路来写：\n- 结构公式：大结果开头',
      templateId: 'contrarian',
      source: Object.assign({ sourceType: 'timeline' }, sourceTweet),
    },
  });
  assert.ok(filledTopicHtml.includes('value="GPT-6.3 发布"'));
  assert.ok(!filledTopicHtml.includes('data-act="copilot-start" disabled'));
  assert.ok(filledTopicHtml.includes('data-act="copilot-start"'));
  assert.ok(!filledTopicHtml.includes('data-act="copilot-topic-clear" style="display:none"'));

  const pendingTopicHtml = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'post',
      fromBreakdown: true,
      topic: 'GPT-6.3 真实对比',
      generatedTopic: 'GPT-6.3 发布',
      idea: '按这条爆款套路来写',
      generatedIdea: '按这条爆款套路来写',
      templateId: 'contrarian',
      generatedTemplateId: 'contrarian',
      drafts: ['草稿1', '草稿2', '草稿3'],
      text: '草稿1',
      source: Object.assign({ sourceType: 'timeline' }, sourceTweet),
    },
  });
  assert.ok(pendingTopicHtml.includes('创作选题已更新，点击重新生成'));

  // 英文模式零中文泄漏
  const mEn = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  V.setLang('en');
  const enTopicHtml = V.renderCopilotBubble(mEn, {
    copilot: {
      open: true,
      mode: 'post',
      fromBreakdown: true,
      topic: 'GPT-6.3 Launch',
      idea: 'Follow this viral formula',
      templateId: 'contrarian',
      source: { id: 'bd2', authorHandle: 'levelsio', text: 'Hit $40k MRR!', sourceType: 'timeline' },
    },
  });
  assert.ok(enTopicHtml.includes('Topic'));
  assert.ok(enTopicHtml.includes('Required'));
  assert.ok(!/[\u4e00-\u9fff]/.test(enTopicHtml));

  // 普通信息流写稿不受影响
  V.setLang('zh');
  const normalFeedHtml = V.renderCopilotBubble(mZh, {
    copilot: {
      open: true,
      mode: 'post',
      fromBreakdown: false,
      idea: '',
      templateId: 'contrarian',
      source: Object.assign({ sourceType: 'timeline' }, sourceTweet),
    },
  });
  assert.ok(!normalFeedHtml.includes('cp-topic-box'));
  assert.ok(!normalFeedHtml.includes('data-act="copilot-start" disabled'));

  // 5. main.js 控制器关键接线检查
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.ok(mainSrc.includes('cp.fromBreakdown = true;'));
  assert.ok(mainSrc.includes("t.classList.contains('cp-topic-inp')"));
  assert.ok(mainSrc.includes("act === 'copilot-topic-clear'"));
  assert.ok(mainSrc.includes('topic: topicClean'));
  assert.ok(mainSrc.includes('cp.generatedTopic = topicClean;'));
});

test('引用原帖流速支持：提取 quotedStatusId、定位 x-web/经典引用卡片并隔离外层徽章', () => {
  const now = Date.UTC(2026, 11, 11, 16, 0, 0);

  // 1. radar.extractTimelineTweets 提取 quotedStatusId 与 camelCase quotedStatusResult 内嵌推文
  const payload = {
    data: {
      home: {
        home_timeline_urt: {
          instructions: [{
            entries: [{
              entryId: 'tweet-8001',
              content: {
                itemContent: {
                  itemType: 'TimelineTweet',
                  tweet_results: {
                    result: {
                      rest_id: '8001',
                      views: { count: '500', state: 'EnabledWithCount' },
                      core: { user_results: { result: { legacy: { screen_name: 'Sunkeke_AI', name: '孙可可' } } } },
                      legacy: {
                        id_str: '8001',
                        full_text: '国内外信息差！',
                        created_at: new Date(now - HOUR).toUTCString(),
                        favorite_count: 10,
                        retweet_count: 1,
                        reply_count: 2,
                        bookmark_count: 3,
                        quoted_status_id_str: '9001',
                      },
                      quotedStatusResult: {
                        result: {
                          rest_id: '9001',
                          views: { count: '134400', state: 'EnabledWithCount' },
                          core: { user_results: { result: { legacy: { screen_name: 'Khazix0918', name: '数字生命卡兹克' } } } },
                          article: { article_results: { result: { title: '从0到1带你速通Google Antigravity' } } },
                          legacy: {
                            id_str: '9001',
                            full_text: '',
                            created_at: new Date(now - 14 * HOUR).toUTCString(),
                            favorite_count: 1200,
                            retweet_count: 310,
                            reply_count: 95,
                            bookmark_count: 860,
                          },
                        },
                      },
                    },
                  },
                },
              },
            }],
          }],
        },
      },
    },
  };

  const extracted = R.extractTimelineTweets(payload);
  assert.equal(extracted.length, 2);
  const outer = extracted.find((t) => t.id === '8001');
  const quoted = extracted.find((t) => t.id === '9001');
  assert.ok(outer && quoted);
  assert.equal(outer.quotedStatusId, '9001');
  assert.equal(quoted.authorHandle, 'Khazix0918');
  assert.equal(quoted.isArticle, true);
  assert.equal(quoted.views, 134400);

  // 2. findQuotedTweetTargets 兼容 x-web 嵌套 article 与经典 div[role="link"]，且不影响 findFeedTweetTargets
  function buildDomNode(tag, attrs = {}, children = [], text = '') {
    const matchOne = (el, s) => {
      const low = String(s || '').trim().toLowerCase();
      if (!low) return false;
      if (low === el.tagName.toLowerCase()) return true;
      if (low === 'a[href]' && el.tagName === 'A' && el.getAttribute('href') != null) return true;
      if (low === 'a[href*="/status/"]' && el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/status/')) return true;
      if (low === 'a[href*="/article/"]' && el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/article/')) return true;
      if (low === 'a[href*="/status/"] time' && el.tagName === 'TIME' && el.closest && el.closest('a[href*="/status/"]')) return true;
      if (low === '.x-middot-group' && String(el.getAttribute('class') || '').includes('x-middot-group')) return true;
      const attrEq = s.trim().match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
      if (attrEq && el.getAttribute(attrEq[1]) === attrEq[2]) return true;
      return false;
    };
    const node = {
      tagName: String(tag).toUpperCase(),
      _attrs: Object.assign({}, attrs),
      children: [],
      parentElement: null,
      textContent: text,
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      closest(sel) {
        const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
        let cur = this;
        while (cur) {
          if (parts.some((p) => matchOne(cur, p))) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
        const out = [];
        const walk = (n) => {
          for (const ch of n.children || []) {
            if (parts.some((p) => matchOne(ch, p))) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
    };
    for (const c of children) {
      c.parentElement = node;
      node.children.push(c);
    }
    return node;
  }

  // 场景 A：x-web 嵌套 article 引用（引用的是 /Khazix0918/article/2001）
  const outerTimeA = buildDomNode('time', { datetime: '2026-12-11T15:00:00Z' }, [], '1小时');
  const outerLinkA = buildDomNode('a', { href: '/Sunkeke_AI/status/8001' }, [outerTimeA]);
  const outerUserA = buildDomNode('div', { 'data-testid': 'User-Name' }, [outerLinkA]);
  const outerCaretA = buildDomNode('button', { 'data-testid': 'caret', 'aria-label': 'More' });
  const outerRightA = buildDomNode('div', {}, [outerCaretA]);
  const outerHeadA = buildDomNode('div', {}, [outerUserA, outerRightA]);

  const quotedTimeA = buildDomNode('time', { datetime: '2026-12-11T02:00:00Z' }, [], '14小时');
  const quotedUserA = buildDomNode('div', { 'data-testid': 'User-Name' }, [
    buildDomNode('span', {}, [], '数字生命卡兹克 @Khazix0918'),
    quotedTimeA,
  ]);
  const quotedHeadA = buildDomNode('div', {}, [quotedUserA]);
  const quotedArtLinkA = buildDomNode('a', { href: '/Khazix0918/article/2001' }, [], '从0到1带你速通Google Antigravity');
  const quotedCardA = buildDomNode('article', { 'role': 'article' }, [quotedHeadA, quotedArtLinkA]);
  const outerArtA = buildDomNode('article', { 'data-testid': 'tweet' }, [outerHeadA, quotedCardA]);

  // 场景 B：经典 div[role="link"] 引用卡片（无 status/article 链接，仅依赖外层 parentTweetId 反查）
  const outerTimeB = buildDomNode('time', { datetime: '2026-12-11T15:00:00Z' }, [], '1小时');
  const outerLinkB = buildDomNode('a', { href: '/alice/status/8002' }, [outerTimeB]);
  const outerUserB = buildDomNode('div', { 'data-testid': 'User-Name' }, [outerLinkB]);
  const outerCaretB = buildDomNode('button', { 'data-testid': 'caret', 'aria-label': 'More' });
  const outerRightB = buildDomNode('div', {}, [outerCaretB]);
  const outerHeadB = buildDomNode('div', {}, [outerUserB, outerRightB]);

  const quotedTimeB = buildDomNode('time', { datetime: '2026-12-11T05:00:00Z' }, [], '11小时');
  const quotedUserB = buildDomNode('div', { 'data-testid': 'User-Name' }, [buildDomNode('span', {}, [], '@bob'), quotedTimeB]);
  const quotedHeadB = buildDomNode('div', {}, [quotedUserB]);
  const quotedCardB = buildDomNode('div', { role: 'link' }, [quotedHeadB]);
  const outerArtB = buildDomNode('article', { 'data-testid': 'tweet' }, [outerHeadB, quotedCardB]);

  const mainEl = buildDomNode('main', {}, [outerArtA, outerArtB]);
  const fakeDoc = {
    querySelector(sel) { return sel === 'main' ? mainEl : null; },
    querySelectorAll(sel) { return mainEl.querySelectorAll(sel); },
  };
  const getStyle = () => ({ display: 'flex', flexDirection: 'row' });

  const feedTargets = C.findFeedTweetTargets(fakeDoc, getStyle, { pathname: '/home' });
  assert.equal(feedTargets.length, 2, 'findFeedTweetTargets should only match outer tweets');
  assert.deepEqual(feedTargets.map((t) => t.linkInfo.id), ['8001', '8002']);

  const quotedTargets = C.findQuotedTweetTargets(fakeDoc, getStyle, feedTargets);
  assert.equal(quotedTargets.length, 2);
  assert.equal(quotedTargets[0].isQuoted, true);
  assert.equal(quotedTargets[0].parentTweetId, '8001');
  assert.equal(quotedTargets[0].linkInfo.authorHandle, 'Khazix0918');
  assert.equal(quotedTargets[0].insertParent, quotedHeadA);

  assert.equal(quotedTargets[1].isQuoted, true);
  assert.equal(quotedTargets[1].parentTweetId, '8002');
  assert.equal(quotedTargets[1].linkInfo, null);
  assert.equal(quotedTargets[1].insertParent, quotedHeadB);

  // 3. main.js 引用推文流速接线与内外隔离检查
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.ok(mainSrc.includes('C.findQuotedTweetTargets'));
  assert.ok(mainSrc.includes('quotedStatusId'));
  assert.ok(mainSrc.includes('function findOwnVelocityBadge(target)'));
  assert.ok(mainSrc.includes('xguru-in-quoted'));
});
