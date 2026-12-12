'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../src/core/parse.js');
const E = require('../src/core/estimate.js');
const S = require('../src/core/store.js');
const Log = require('../src/core/log.js');
const V = require('../src/content/view.js');
const Share = require('../src/content/share.js');
const Bg = require('../src/background.js');
// 现有用例按简体中文断言；语言自动识别与英文另有用例
S.DEFAULT_SETTINGS.lang = 'zh';

const DAY = 86400000;
const t0 = Date.parse('2026-09-11T00:00:00Z');

/** 生成概览接口样例：days 天，每天认证曝光 impV、总曝光 imp */
function overviewFixture(days, impVFn, impFn) {
  const series = [];
  for (let i = 0; i < days; i++) {
    const ts = t0 + i * DAY;
    series.push({ count: impVFn(i), engagement_type: 'Displayed', is_engaging_user_verified: 'true', timestamp: ts });
    series.push({ count: impFn(i) - impVFn(i), engagement_type: 'Displayed', is_engaging_user_verified: 'false', timestamp: ts });
    series.push({ count: 7, engagement_type: 'Fav', is_engaging_user_verified: 'true', timestamp: ts });
  }
  return {
    data: { viewer_v2: { user_results: { result: {
      __typename: 'User', id: 'VXNlcjozNjI0OTA2MzI2', current_time_series: series,
      verified_follower_count: '612', relationship_counts: { followers: 13583 },
    } } } },
  };
}

test('parseOverview 汇总每日曝光与认证曝光', () => {
  const ov = P.parseOverview(overviewFixture(3, () => 100, () => 400));
  assert.deepEqual(ov.daily['2026-09-11'], { imp: 400, impV: 100 });
  assert.equal(Object.keys(ov.daily).length, 3);
  assert.equal(ov.verifiedFollowers, 612);
  assert.equal(ov.followers, 13583);
  assert.equal(ov.userId, '3624906326');
});

test('parseContent 区分短帖、回复、文章和媒体类型', () => {
  const tw = (id, extra) => Object.assign({
    __typename: 'Tweet', rest_id: id,
    details: { created_at_ms: t0, full_text: '内容 ' + id + ' https://t.co/abc' },
    media_entities2: [], url_entities: [],
    organic_metrics_total: [{ metric_type: 'Impressions', metric_value: 1000 }, { metric_type: 'Engagements', metric_value: 50 }, { metric_type: 'Likes' }],
  }, extra);
  const json = { data: { viewer_v2: { user_results: { result: { core: { screen_name: 'Someone', name: '某博主' }, tweets_results: [
    { result: tw('1') },
    { result: tw('2', { reply_to_results: { rest_id: '9' } }) },
    { result: tw('3', { url_entities: [{ expanded_url: 'https://x.com/i/article/123' }] }) },
    { result: tw('4', { media_entities2: [{ type: 'video' }] }) },
    { result: { __typename: 'TweetWithVisibilityResults' } },
  ] } } } } };
  const c = P.parseContent(json);
  assert.equal(c.handle, 'Someone');
  assert.equal(c.displayName, '某博主');
  assert.deepEqual(c.posts.map((p) => p.kind), ['post', 'reply', 'article', 'post']);
  assert.equal(c.posts[3].media, 'video');
  assert.equal(c.posts[0].text, '内容 1');
  assert.equal(c.posts[0].likes, 0);
  assert.equal(c.posts[0].engagements, 50);
});

test('parseOcrLines 解析已加入账号的收益页', () => {
  const lines = ['原创内容奖励', '', '$1,500.00', '', '累计收益发放', '', '付款', '', '下次发放日期', '', 'Dec 18, 2026', '', '$800.00', '', 'Dec 4, 2026', '', '$700.00', '', 'Nov 20, 2026', '推荐关注'];
  const r = P.parseOcrLines(lines);
  assert.equal(r.status, 'enrolled');
  assert.equal(r.total, 1500);
  assert.equal(r.nextPayoutDate, '2026-12-18');
  assert.deepEqual(r.payouts, [{ date: '2026-12-04', amount: 800 }, { date: '2026-11-20', amount: 700 }]);
});

test('parseOcrLines 解析未达标的进度', () => {
  const lines = ['原创内容奖励', '认证用户曝光', '41.2万 / 50万', '认证粉丝', '312', '/ 500', '订阅 Premium'];
  const r = P.parseOcrLines(lines);
  assert.equal(r.status, 'not_eligible');
  const c = P.classifyProgress(r.progress);
  assert.deepEqual([c.impressions.current, c.impressions.target], [412000, 500000]);
  assert.deepEqual([c.followers.current, c.followers.target], [312, 500]);

  // 真实 X 未达标页结构（ego lite 实测 @skillu_dev）
  const realEn = [
    'Check back later',
    "You're a few steps away from joining the Original Content Rewards Program and getting paid for posting original content. To enroll, you must:",
    'Subscribe to a paid X Subscription plan or Premium Business',
    'Be at least 18 years old',
    'Have at least 500 Verified followers',
    '0',
    'Have at least 500K Verified Home Timeline impressions in the last 90 days',
    '0',
    'Does not include replies',
  ];
  const rEn = P.parseOcrLines(realEn);
  assert.equal(rEn.status, 'not_eligible');
  const cEn = P.classifyProgress(rEn.progress);
  assert.deepEqual([cEn.followers.current, cEn.followers.target], [0, 500]);
  assert.deepEqual([cEn.impressions.current, cEn.impressions.target], [0, 500000]);

  // 等价中文未达标页结构
  const realZh = [
    '稍后再回来查看',
    '要加入原创内容奖励计划，你必须：',
    '至少拥有 500 名认证粉丝',
    '120',
    '过去 90 天内至少有 50万 次认证主页时间线曝光',
    '1.2万',
  ];
  const rZh = P.parseOcrLines(realZh);
  assert.equal(rZh.status, 'not_eligible');
  const cZh = P.classifyProgress(rZh.progress);
  assert.deepEqual([cZh.followers.current, cZh.followers.target], [120, 500]);
  assert.deepEqual([cZh.impressions.current, cZh.impressions.target], [12000, 500000]);
});

test('parseCount / parseDate', () => {
  assert.equal(P.parseCount('934.3万'), 9343000);
  assert.equal(P.parseCount('412.3K'), 412300);
  assert.equal(P.parseCount('3,343'), 3343);
  assert.equal(P.parseDate('2026年1月5日'), '2026-01-05');
  assert.equal(P.parseDate('Sept 3, 2026'), '2026-09-03');
});

test('rolling90 / trend7 / etaDays', () => {
  const { daily } = P.parseOverview(overviewFixture(90, () => 1000, () => 3000));
  const r = E.rolling90(daily, 'impV');
  assert.equal(r.value, 90000);
  assert.equal(r.coveredDays, 90);
  const t = E.trend7(daily, 'impV');
  assert.equal(t.sum, 7000);
  assert.equal(t.changePct, 0);
  // 每天进 1000、出 1000，永远到不了 10 万
  assert.equal(E.etaDays(daily, 100000), null);
  assert.deepEqual(E.etaDays(daily, 50000), { days: 0, rough: false });
  // 最近 7 天翻倍：每天净增 1000
  for (const k of Object.keys(daily).slice(-7)) daily[k].impV = 2000;
  assert.equal(E.rolling90(daily, 'impV').value, 97000);
  assert.equal(E.etaDays(daily, 100000).days, 3);
});

test('发放周期：每期在发放日前的周二截止，之后的曝光计入下一期', () => {
  assert.deepEqual(E.cycleWindow('2026-12-18'), { from: '2026-12-02', to: '2026-12-16' }); // 12/2–12/15
  assert.deepEqual(E.cycleWindow('2026-12-04'), { from: '2026-11-18', to: '2026-12-02' }); // 11/18–12/1
  // 12/4 发放后，12/2 起（含 12/4 当天）都在累计 12/18 那一期
  assert.equal(E.currentWindow('2026-12-04', '2026-12-04').payDate, '2026-12-18');
  assert.equal(E.currentWindow('2026-12-04', '2026-12-15').payDate, '2026-12-18');
  // 过了 12/15 周二截止，开始累计 1/1 那一期
  const w = E.currentWindow('2026-12-04', '2026-12-16');
  assert.equal(w.from, '2026-12-16');
  assert.equal(w.payDate, '2027-01-01');
});

test('calibrate 按周二截止的曝光期校准单价并估算下次发放', () => {
  // 每天认证曝光：11/4 前 20000，11/4–11/17 为 10000，之后 40000
  const daily = {};
  for (let i = 0; i < 90; i++) {
    const d = E.addDays('2026-09-11', i);
    daily[d] = { imp: 0, impV: d < '2026-11-04' ? 20000 : d < '2026-11-18' ? 10000 : 40000 };
  }
  // 发放 P 对应 P-16 至 P-3，单价 $3/千次
  const payouts = [
    { date: '2026-12-04', amount: (40000 * 14 * 3) / 1000 },
    { date: '2026-11-20', amount: (10000 * 14 * 3) / 1000 },
  ];
  const c = E.calibrate(daily, payouts);
  assert.equal(Math.round(c.rpm.mid * 100) / 100, 3);
  const e = E.earnings(daily, { total: 2100, nextPayoutDate: '2026-12-18', payouts });
  assert.equal(e.nextEst.from, '2026-12-02');
  assert.equal(e.nextEst.to, '2026-12-16');
  assert.equal(e.accrual.from, '2026-12-16');
  assert.equal(e.accrual.payDate, '2027-01-01');
});

test('topPosts 与爆款公式解读', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const mk = (id, imp, media, hour, kind, text) => ({
    id, kind: kind || 'post', createdAt: Date.parse(`2026-12-0${3 + (id % 5)}T${String(hour).padStart(2, '0')}:00:00`), text: text || 'x'.repeat(100),
    media, impressions: imp, engagements: imp / 50, likes: 1, bookmarks: 1,
  });
  const posts = [
    mk(1, 50000, 'image', 21), mk(2, 40000, 'image', 22), mk(3, 30000, 'image', 21), mk(4, 20000, 'none', 9), mk(5, 15000, 'image', 22),
    mk(6, 500, 'none', 9, 'post', 'x'.repeat(20)), mk(7, 400, 'none', 10, 'post', 'x'.repeat(20)), mk(8, 90000, 'none', 10, 'reply'),
  ];
  const { top, pool } = E.topPosts(posts, { kind: 'post', rangeDays: 7, sortBy: 'impressions', now });
  assert.deepEqual(top.map((p) => p.id), [1, 2, 3, 4, 5]);
  const ins = E.insights(top, pool, posts, 7, now);
  assert.ok(ins.some((s) => s.includes('4 篇带图或视频')), ins.join('|'));
  assert.ok(ins.some((s) => s.includes('21:00–24:00')), ins.join('|'));
  assert.ok(E.replyShare(posts, 7, now) > 0.3);
});

test('store 合并与视图渲染', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  let a = S.emptyAccount('Someone');
  a = S.mergeOverview(a, P.parseOverview(overviewFixture(90, () => 5000, () => 9000)), now);
  a = S.mergeOcr(a, { status: 'enrolled', total: 1500, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 210 }, { date: '2026-11-20', amount: 210 }], progress: [] }, now);
  a = S.mergeOcr(a, { status: 'unknown', total: null, nextPayoutDate: null, payouts: [], progress: [] }, now + 1);
  assert.equal(a.ocr.status, 'enrolled');
  assert.equal(a.ocr.payouts.length, 2);
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);
  assert.equal(m.status, 'enrolled');
  assert.equal(m.daysToNext, 9);
  const html = V.render(m, { collapsed: false });
  assert.ok(html.includes('$1,500.00'));
  assert.ok(html.includes('下次发放'));
  assert.ok(V.render(m, { collapsed: true }).includes('下次预估'));
  assert.equal(V.fmtCount(9343000), '934.3万');
  assert.equal(V.fmtCount(12345), '1.2万');
  assert.equal(V.fmtCount(683456), '68.3万');
  assert.equal(V.fmtCount(680000), '68.0万');
  assert.equal(V.fmtCount(123456789), '1.2亿');
  assert.equal(V.esc('<a href="x">'), '&lt;a href=&quot;x&quot;&gt;');
});

test('本期（计入下次发放）的总曝光与蓝V曝光（含未分认证的最近两天）', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const json = overviewFixture(88, () => 100, () => 400);
  json.data.viewer_v2.user_results.result.hourly_backfill = [
    { count: 300, engagement_type: 'Displayed', timestamp: Date.parse('2026-12-08T00:00:00Z') },
    { count: 50, engagement_type: 'Displayed', timestamp: Date.parse('2026-12-09T00:00:00Z') },
    { count: 9, engagement_type: 'Fav', timestamp: Date.parse('2026-12-09T00:00:00Z') },
  ];
  const ov = P.parseOverview(json);
  assert.deepEqual(ov.recent, { '2026-12-08': 300, '2026-12-09': 50 });
  let a = S.mergeOverview(S.emptyAccount('Someone'), ov, now);
  a = S.mergeOcr(a, { status: 'enrolled', total: 10, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 10 }], progress: [] }, now);
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);
  // 日数据 9/11 起 88 天 → 截至 12/7；本期从 12/2（上期周二截止次日）起，12/2–12/7 共 6 天
  assert.equal(m.sincePayout.dataTo, '2026-12-07');
  assert.equal(m.sincePayout.from, '2026-12-02');
  assert.equal(m.sincePayout.payDate, '2026-12-18');
  assert.equal(m.sincePayout.verified, 600);
  assert.equal(m.sincePayout.total, 2400 + 350);
  assert.equal(m.sincePayout.recentTo, '2026-12-09');
  const html = V.render(m, { collapsed: false });
  assert.ok(html.includes('本期曝光'));
  assert.ok(html.includes('计入 12.18 发放'));
  assert.ok(html.includes('>12.02<'));
  assert.ok(html.includes('>12.07<'));
  assert.ok(html.includes('25%'));
});

test('已开通或未识别收益状态时不显示 90 天认证曝光门槛进度，仅未达成用户显示', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const base = S.mergeOverview(S.emptyAccount('Mileson07'), P.parseOverview(overviewFixture(20, () => 20000, () => 40000)), now);

  // 1) 未同步收益页（unknown）：不显示 90 天门槛进度
  const mUnknown = V.buildModel(base, Object.assign({}, S.DEFAULT_SETTINGS), now);
  const htmlUnknown = V.render(mUnknown, { collapsed: false });
  assert.equal(mUnknown.showThresholdProgress, false);
  assert.ok(!htmlUnknown.includes('认证曝光 · 90 天'));

  // 2) 已开通收益（enrolled，哪怕暂时还没有发放记录）：不显示 90 天门槛进度
  const enrolledAcct = S.mergeOcr(Object.assign({}, base, { updated: Object.assign({}, base.updated) }), {
    status: 'enrolled', total: null, nextPayoutDate: null, payouts: [], progress: [],
  }, now);
  const mEnrolled = V.buildModel(enrolledAcct, Object.assign({}, S.DEFAULT_SETTINGS), now);
  const htmlEnrolled = V.render(mEnrolled, { collapsed: false });
  assert.equal(mEnrolled.isEnrolled, true);
  assert.ok(!htmlEnrolled.includes('认证曝光 · 90 天'));
  assert.ok(htmlEnrolled.includes('已开通内容创作收益'));

  // 3) 明确未达标（not_eligible）：显示 90 天门槛进度
  const notElig = S.mergeOcr(Object.assign({}, base, { updated: Object.assign({}, base.updated) }), {
    status: 'not_eligible', total: null, nextPayoutDate: null, payouts: [],
    progress: [{ label: '认证用户曝光', current: 420000, target: 500000 }],
  }, now);
  const mNotElig = V.buildModel(notElig, Object.assign({}, S.DEFAULT_SETTINGS), now);
  const htmlNotElig = V.render(mNotElig, { collapsed: false });
  assert.equal(mNotElig.showThresholdProgress, true);
  assert.ok(htmlNotElig.includes('认证曝光 · 90 天'));
});

test('同步骨架浮层与设置页返回入口渲染', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const a = S.mergeOverview(S.emptyAccount('Mileson07'), P.parseOverview(overviewFixture(10, () => 10000, () => 20000)), now);
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);

  const syncingHtml = V.render(m, { collapsed: false, syncing: true });
  assert.ok(!syncingHtml.includes('skel-overlay'));
  assert.ok(syncingHtml.includes('spinning'));
  assert.ok(syncingHtml.includes('正在同步…'));
  assert.ok(syncingHtml.includes('近 7 天认证曝光'));
  assert.ok(syncingHtml.includes('data-act="sync-now"'));

  const emptyModel = V.buildModel(S.emptyAccount('Mileson07'), Object.assign({}, S.DEFAULT_SETTINGS), now);
  const emptySyncingHtml = V.render(emptyModel, { collapsed: false, syncing: true });
  assert.ok(emptySyncingHtml.includes('skel-overlay'));
  assert.ok(emptySyncingHtml.includes('正在同步…'));

  const settingsHtml = V.render(m, { collapsed: false, showSettings: true });
  assert.ok(settingsHtml.includes('data-act="settings-back"'));
  assert.ok(settingsHtml.includes('返回'));
  assert.ok(settingsHtml.includes('语言'));
  assert.ok(!settingsHtml.includes('自动同步间隔'));
  assert.ok(settingsHtml.includes('嵌入右侧栏'));
  assert.ok(settingsHtml.includes('悬浮弹窗'));
  assert.ok(settingsHtml.includes('class="mode-svg"'));
  assert.ok(settingsHtml.includes('给个五星好评'));
  assert.ok(syncingHtml.includes('★ 好评'));
  assert.equal(S.DEFAULT_SETTINGS.embedSidebar, true);
});

test('parseOcrJson 从收益接口 JSON 提取累计收益、下次发放与历史发放', () => {
  const sample = {
    data: {
      creator_rewards: {
        enrollment_status: 'ENROLLED',
        lifetime_earnings: { amount_cents: 196928 },
        next_payout_date: '2026-12-18T00:00:00Z',
        payouts: [
          { payout_date: '2026-12-04', amount_cents: 104200 },
          { payout_date: '2026-11-20', amount_cents: 92728 },
        ],
      },
    },
  };
  const r = P.parseOcrJson(sample);
  assert.equal(r.status, 'enrolled');
  assert.equal(r.total, 1969.28);
  assert.equal(r.nextPayoutDate, '2026-12-18');
  assert.deepEqual(r.payouts, [
    { date: '2026-12-04', amount: 1042 },
    { date: '2026-11-20', amount: 927.28 },
  ]);
  // 无关 JSON 返回 unknown，不误触发
  assert.equal(P.parseOcrJson({ data: { home: { tweets: [{ id: '1', text: 'hello' }] } } }).status, 'unknown');
});

test('仅有 12 天曝光数据或无重叠历史时也能给出下次预估而不留空白待估', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const payouts = [
    { date: '2026-12-04', amount: 1042 },
    { date: '2026-11-20', amount: 927 },
  ];
  // 场景 A：只有 12 天日数据（11/26–12/7），与 12/4 窗口部分重叠（8/14 天）
  const daily12 = {};
  for (let i = 0; i < 12; i++) {
    const d = E.addDays('2026-11-26', i);
    daily12[d] = { imp: 150000, impV: 35000 };
  }
  const ePartial = E.earnings(daily12, { total: 1969.28, nextPayoutDate: '2026-12-18', payouts });
  assert.equal(ePartial.calib.mode, 'partial');
  assert.ok(ePartial.nextEst && ePartial.nextEst.est);
  assert.ok(ePartial.nextEst.est.mid > 800 && ePartial.nextEst.est.mid < 1300);

  // 场景 B：仅 2 天日数据，无法和过去发放窗口重叠 → 退化到历史发放兜底估算
  const daily2 = { '2026-12-06': { imp: 100000, impV: 30000 }, '2026-12-07': { imp: 100000, impV: 30000 } };
  const eHist = E.earnings(daily2, { total: 1969.28, nextPayoutDate: '2026-12-18', payouts });
  assert.equal(eHist.calib.mode, 'history');
  assert.ok(eHist.nextEst && eHist.nextEst.est);
  assert.equal(Math.round(eHist.nextEst.est.mid), 985);
});

test('新用户无数据时展示带 SVG 示意图的居中遮罩弹窗与内联引导', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const empty = S.emptyAccount('NewCreator');
  const m = V.buildModel(empty, Object.assign({}, S.DEFAULT_SETTINGS), now);

  const modalHtml = V.render(m, { collapsed: false, onboardModal: true });
  assert.ok(modalHtml.includes('ob-backdrop'));
  assert.ok(modalHtml.includes('ob-modal'));
  assert.ok(modalHtml.includes('3 步开启自动数据看板'));
  assert.ok(modalHtml.includes('data-act="dismiss-onboard"'));

  const inlineHtml = V.render(m, { collapsed: false, onboardModal: false });
  assert.ok(!inlineHtml.includes('ob-backdrop'));
  assert.ok(inlineHtml.includes('class="ob-svg"'));
  assert.ok(inlineHtml.includes('同步曝光趋势'));
  assert.ok(inlineHtml.includes('同步收益与状态'));
  assert.ok(inlineHtml.includes('同步近期爆款'));
  assert.ok(inlineHtml.indexOf('data-onboard-target="step1"') < inlineHtml.indexOf('data-onboard-target="step2"'));
  assert.ok(inlineHtml.indexOf('data-onboard-target="step2"') < inlineHtml.indexOf('data-onboard-target="stepContent"'));
  assert.ok(inlineHtml.includes('常驻 X 右侧栏'));
  assert.ok(!inlineHtml.includes('近期我的爆款'));
});

test('单价 = 近几期发放合计 ÷ 对应蓝V曝光合计，并能展开计算明细', () => {
  // 11/18–12/1 每天 2 万（14 天 28 万）；11/4–11/17 每天 1 万（14 天 14 万）；12/2 起每天 3 万
  const daily = {};
  for (let i = 0; i < 60; i++) {
    const d = E.addDays('2026-10-20', i);
    if (d > '2026-12-07') break;
    daily[d] = { imp: 0, impV: d < '2026-11-04' ? 0 : d < '2026-11-18' ? 10000 : d < '2026-12-02' ? 20000 : 30000 };
  }
  const payouts = [
    { date: '2026-12-04', amount: 700 }, // 28 万 → $2.5/千
    { date: '2026-11-20', amount: 700 }, // 14 万 → $5/千
  ];
  const c = E.calibrate(daily, payouts);
  // 合计 $1400 ÷ 42 万 × 1000 = $3.33（不是两期单价的中间值 $3.75）
  assert.equal(Math.round(c.rpm.mid * 100) / 100, 3.33);
  assert.equal(c.totalAmount, 1400);
  assert.equal(c.totalImpV, 420000);
  assert.equal(c.rpm.lo, 2.5);
  assert.equal(c.rpm.hi, 5);
  const e = E.earnings(daily, { total: 1400, nextPayoutDate: '2026-12-18', payouts });
  // 本期 12/2–12/7 已统计 6 天 18 万，日均 3 万推到 14 天 42 万 → 42 万 × 3.33 ÷ 1000 = $1400
  assert.equal(e.nextEst.impV, 180000);
  assert.equal(e.nextEst.projectedImpV, 420000);
  assert.equal(Math.round(e.nextEst.est.mid), 1400);
  assert.equal(Math.round(e.nextEst.soFar), 600);

  const now = Date.parse('2026-12-09T12:00:00Z');
  let a = S.emptyAccount('Someone');
  a.daily = daily;
  a = S.mergeOcr(a, { status: 'enrolled', total: 1400, nextPayoutDate: '2026-12-18', payouts, progress: [] }, now);
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);
  const html = V.render(m, { collapsed: false });
  assert.ok(!html.includes('data-act="calc"'));
  assert.ok(html.includes('class="q-btn" data-tip="wide"'));
  assert.ok(html.includes('下次收益是怎么估出来的'));
  assert.ok(html.includes('预估收益 = 本期蓝V曝光 × 每千次单价 ÷ 1000'));
  assert.ok(html.includes('合计 $1,400.00 ÷ 42.0万 × 1000'));
  assert.ok(html.includes('每千次 $3.33'));
  assert.ok(html.includes('≈ $1,400'));
});

test('收起状态显示摘要卡：发放日、下次预估、本期蓝V曝光、累计收益、爆款', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const daily = {};
  for (let i = 0; i < 50; i++) {
    const d = E.addDays('2026-10-20', i);
    if (d > '2026-12-07') break;
    daily[d] = { imp: 50000, impV: 30000 };
  }
  let a = S.emptyAccount('Someone');
  a.daily = daily;
  a.posts = [{ id: '1', kind: 'post', text: '一条很火的帖子', impressions: 506000, engagements: 8000, media: 'image', createdAt: now - 86400000 }];
  a = S.mergeOcr(a, { status: 'enrolled', total: 1969.28, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 1042 }, { date: '2026-11-20', amount: 927 }], progress: [] }, now);
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);
  const html = V.render(m, { collapsed: true });
  assert.ok(html.includes('class="mini"'));
  assert.ok(html.includes('data-act="expand"'));
  assert.ok(html.includes('12.18 发放 · 9 天后'));
  assert.ok(html.includes('下次预估'));
  assert.ok(html.includes('本期蓝V曝光'));
  assert.ok(html.includes('$1,969'));
  assert.ok(html.includes('50.6万'));
  assert.ok(html.includes('一条很火的帖子'));
});

test('底栏只用一行显示同步状态，按较早的同步时间算，明细放悬停提示', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  let a = S.emptyAccount('Someone');
  a.updated = { overview: now - 2 * 60000, content: 0, ocr: now - 13 * 60000, syncAttempt: 0 };
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);
  const html = V.render(m, { collapsed: false, dismissOnboard: true });
  assert.ok(html.includes('sync-st st-ok'));
  assert.ok(html.includes('13 分钟前已同步'));
  assert.ok(html.includes('曝光同步于 2 分钟前'));
  assert.ok(html.includes('class="chip rate"'));
  assert.equal(V.LINKS.author, 'https://x.com/Mileson07');
  const footZh = html.slice(html.indexOf('<div class="foot">'));
  assert.ok(footZh.includes('<a class="chip" href="https://x.com/Mileson07" target="_blank" rel="noopener"'));
  assert.ok(footZh.includes('关注作者'));
  assert.ok(!footZh.includes(V.LINKS.analytics) && !footZh.includes(V.LINKS.rewards));

  const htmlEn = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false, dismissOnboard: true });
  const footEn = htmlEn.slice(htmlEn.indexOf('<div class="foot">'));
  assert.ok(footEn.includes('<a class="chip" href="https://x.com/Mileson07" target="_blank" rel="noopener"'));
  assert.ok(footEn.includes('Follow Author'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(footEn), 'English footer should not contain Chinese');

  a.updated.ocr = now - 3 * 3600000;
  const stale = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now), { collapsed: false });
  assert.ok(stale.includes('sync-st st-warn'));
  assert.ok(stale.includes('3 小时前已同步'));
});

test('本期蓝V占比带行业均值刻度', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const daily = {};
  for (let i = 0; i < 10; i++) {
    const d = E.addDays('2026-11-28', i);
    daily[d] = { imp: 100000, impV: 18000 };
  }
  let a = S.emptyAccount('Someone');
  a.daily = daily;
  a = S.mergeOcr(a, { status: 'enrolled', total: 10, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 10 }], progress: [] }, now);
  const html = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now), { collapsed: false });
  assert.ok(html.includes('行业均值 10%'));
  assert.ok(html.includes('1.8×')); // 对比倍数放在悬停明细里
  assert.ok(!html.includes('ratio-cmp'));
  // 18% 放大到满格 30%：进度 60%，刻度在 33.3%
  assert.ok(html.includes('width:60%'));
  assert.ok(html.includes('left:33.3%'));
  for (const d of Object.keys(daily)) daily[d].impV = 6000;
  const low = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now), { collapsed: false });
  assert.ok(low.includes('ratio-avg"'));  // 未超过均值时刻度保持深色
});

test('语言：自动跟随浏览器，可手动切换简体中文 / English', () => {
  assert.equal(V.resolveLang('zh'), 'zh');
  assert.equal(V.resolveLang('en'), 'en');
  const now = Date.parse('2026-12-09T12:00:00Z');
  const daily = {};
  for (let i = 0; i < 60; i++) {
    const d = E.addDays('2026-10-20', i);
    if (d > '2026-12-07') break;
    daily[d] = { imp: 683456, impV: 30000 };
  }
  let a = S.emptyAccount('Someone');
  a.daily = daily;
  a.updated = { overview: now - 120000, content: 0, ocr: now - 120000, syncAttempt: 0 };
  a = S.mergeOcr(a, { status: 'enrolled', total: 1969.28, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 1042 }, { date: '2026-11-20', amount: 927 }], progress: [] }, now);
  const en = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  assert.ok(en.includes('total earned'));
  assert.ok(en.includes('My top posts'));
  assert.ok(en.includes('Industry avg 10%'));
  assert.ok(en.includes('>2m ago<'));
  assert.ok(en.includes('Estimate = verified views × rate per 1K ÷ 1000'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(en.replace(/简体中文/g, '')), 'English UI should not contain Chinese');
  assert.equal(V.fmtCount(683456), '683.5K');
  assert.equal(V.fmtCount(1302000), '1.3M');
  const enMini = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: true });
  assert.ok(enMini.includes('Next payout'));
  const enSet = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { showSettings: true });
  assert.ok(enSet.includes('data-set-choice="lang"'));
  assert.ok(enSet.includes('简体中文') && enSet.includes('English'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(enSet.replace(/简体中文/g, '')), 'English settings should not contain Chinese');
  const zh = V.render(V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(zh.includes('累计收益') && zh.includes('行业均值 10%'));
  assert.equal(V.fmtCount(683456), '68.3万');
});

test('设置页隐藏底栏，主面板显示"距下次发放内容奖励"', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  let a = S.emptyAccount('Someone');
  a.updated = { overview: now - 60000, content: 0, ocr: now - 60000, syncAttempt: 0 };
  a = S.mergeOcr(a, { status: 'enrolled', total: 10, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 10 }], progress: [] }, now);
  const m = V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS), now);
  assert.ok(!V.render(m, { showSettings: true }).includes('class="foot"'));
  assert.ok(!V.render(m, { showSettings: true }).includes('data-act="sync-now"'));
  const main = V.render(m, { collapsed: false });
  assert.ok(main.includes('data-act="sync-now"'));
  assert.ok(main.includes('class="foot"'));
  assert.ok(main.includes('距下次发放内容奖励'));
});

test('英文品牌名为 XGuru', () => {
  V.setLang('en');
  assert.equal(V.brandName(), 'XGuru');
  V.setLang('zh');
  assert.equal(V.brandName(), '蓝V大神');
});

test('topPosts 按互动率排序：有 >=1000 曝光时过滤低曝光，全部 <1000 时回退展示且不误报无数据', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const mkPost = (id, imp, eng, kind = 'post') => ({
    id: String(id),
    kind,
    createdAt: Date.parse('2026-12-08T10:00:00Z'),
    text: `post-${id}`,
    media: 'none',
    impressions: imp,
    engagements: eng,
    likes: eng,
    replies: 0,
    reposts: 0,
    bookmarks: 0,
    follows: 0,
  });

  // 场景 1：存在 >= 1000 曝光帖子时，仍过滤掉 < 1000 的低曝光高互动率噪点
  const mixed = [
    mkPost(1, 10, 5),     // 50% 但曝光 < 1000，应被过滤
    mkPost(2, 2000, 100), // 5%
    mkPost(3, 1500, 150), // 10%
  ];
  const rMixed = E.topPosts(mixed, { kind: 'post', rangeDays: 7, sortBy: 'engagementRate', now });
  assert.deepEqual(rMixed.top.map((p) => p.id), ['3', '2']);

  // 场景 2：窗口内所有短帖曝光均 < 1000（复现用户场景 30–448），回退展示并按互动率降序（同互动率按曝光降序）
  const lowOnly = [
    mkPost(10, 67, 3),    // ~4.48%
    mkPost(11, 448, 20),  // ~4.46%
    mkPost(12, 30, 0),    // 0%
    mkPost(13, 100, 10),  // 10%
    mkPost(14, 200, 20),  // 10%（与 id=13 同互动率，曝光更高应排前面）
    mkPost(15, 0, 0),     // 0 曝光，在有非零曝光帖子时应被跳过
    mkPost(16, 724, 2, 'article'), // 文章，不应出现在短帖榜
  ];
  const rLow = E.topPosts(lowOnly, { kind: 'post', rangeDays: 7, sortBy: 'engagementRate', now });
  assert.deepEqual(rLow.top.map((p) => p.id), ['14', '13', '10', '11', '12']);

  let acct = S.emptyAccount('linhan_dev');
  acct = S.mergeOverview(acct, P.parseOverview(overviewFixture(7, () => 600, () => 1000)), now);
  acct = S.mergeContent(acct, { handle: 'linhan_dev', posts: lowOnly }, now);
  const mLow = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { tab: 'post', range: 7, sortBy: 'engagementRate' }), now);
  const htmlLow = V.render(mLow, { collapsed: false });
  assert.ok(!htmlLow.includes('最近 7 天没有短帖数据'));
  assert.ok(htmlLow.includes('post-14') && htmlLow.includes('post-13'));

  // 场景 3：窗口内确实没有该类型帖子时，返回空列表并渲染空状态提示
  const noPostInRange = [mkPost(20, 500, 20, 'article')];
  const rEmpty = E.topPosts(noPostInRange, { kind: 'post', rangeDays: 7, sortBy: 'engagementRate', now });
  assert.deepEqual(rEmpty.top, []);
  let acctEmpty = S.emptyAccount('linhan_dev');
  acctEmpty = S.mergeOverview(acctEmpty, P.parseOverview(overviewFixture(7, () => 600, () => 1000)), now);
  acctEmpty = S.mergeContent(acctEmpty, { handle: 'linhan_dev', posts: noPostInRange }, now);
  const mEmpty = V.buildModel(acctEmpty, Object.assign({}, S.DEFAULT_SETTINGS, { tab: 'post', range: 7, sortBy: 'engagementRate' }), now);
  const htmlEmpty = V.render(mEmpty, { collapsed: false });
  assert.ok(htmlEmpty.includes('最近 7 天没有短帖数据'));
});

test('log.js 环形截断、敏感字段脱敏与诊断报告结构', () => {
  // 1) 环形截断：超出上限保留最新记录
  let logs = [];
  for (let i = 1; i <= 5; i++) {
    logs = Log.appendEntry(logs, { ts: 1000 + i, level: 'info', event: `evt.${i}`, data: { i } }, 3);
  }
  assert.equal(logs.length, 3);
  assert.deepEqual(logs.map((x) => x.event), ['evt.3', 'evt.4', 'evt.5']);

  // 2) 敏感字段脱敏 & 超长字符串截断
  const longStr = 'a'.repeat(220);
  const clean = Log.sanitizeData({
    authorization: 'Bearer secret',
    cookie: 'ct0=123',
    csrfToken: 'xyz',
    body: '{"private":1}',
    full_text: '用户帖子全文不应导出',
    text: '短帖内容不应导出',
    nested: { token: 'abc', count: 42 },
    note: longStr,
  });
  assert.equal(clean.authorization, undefined);
  assert.equal(clean.cookie, undefined);
  assert.equal(clean.csrfToken, undefined);
  assert.equal(clean.body, undefined);
  assert.equal(clean.full_text, undefined);
  assert.equal(clean.text, undefined);
  assert.deepEqual(clean.nested, { count: 42 });
  assert.ok(clean.note.endsWith('…') && clean.note.length === 161);

  // 3) buildDiagnosticReport：不含帖子正文、文章标题文本与 syncTemplates 凭证，但完整记录排查摘要
  const now = Date.parse('2026-12-09T12:00:00Z');
  let acct = S.emptyAccount('linhan_dev');
  acct = S.mergeOverview(acct, P.parseOverview(overviewFixture(7, () => 600, () => 1000)), now);
  acct = S.mergeContent(acct, {
    handle: 'linhan_dev',
    userId: '123456',
    posts: [
      { id: '999', kind: 'post', createdAt: now - 1000, text: '绝密隐私正文不应该出现', media: 'none', impressions: 448, engagements: 20, likes: 3, replies: 1, reposts: 1, bookmarks: 0, follows: 0 },
      { id: '1000', articleId: '8000', kind: 'article', createdAt: now - 2000, text: '', media: 'none', impressions: 742, engagements: 40, likes: 5, replies: 1, reposts: 0, bookmarks: 1, follows: 0 },
    ],
  }, now);
  acct.syncTemplates = {
    contentPageQuery: { url: 'https://x.com/i/api/graphql/xxx', headers: { authorization: 'Bearer SECRET_TOKEN' }, body: null },
  };
  const settings = Object.assign({}, S.DEFAULT_SETTINGS, { tab: 'article', range: 7, sortBy: 'engagementRate' });
  const model = V.buildModel(acct, settings, now);
  const report = Log.buildDiagnosticReport({
    version: '0.1.1',
    lang: 'zh',
    ua: 'TestUA',
    path: '/i/account_analytics/content',
    settings,
    acct,
    model,
    logs,
    now,
  });
  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('绝密隐私正文不应该出现'));
  assert.ok(!serialized.includes('SECRET_TOKEN'));
  assert.equal(report.accountSummary.handle, 'linhan_dev');
  assert.equal(report.accountSummary.hasUserId, true);
  assert.equal(report.accountSummary.syncTemplateHasCred, true);
  assert.equal(report.accountSummary.postsTotal, 2);
  assert.equal(report.accountSummary.articlesSummary.total, 1);
  assert.equal(report.accountSummary.articlesSummary.untitled, 1);
  assert.equal(report.accountSummary.articlesSummary.withArticleId, 1);
  assert.equal(report.accountSummary.articlesSummary.sample[0].articleId, '8000');
  assert.equal(report.accountSummary.maxPostImpressions, 742);
  assert.deepEqual(report.accountSummary.syncTemplateOps, ['contentPageQuery']);
  assert.equal(report.viewSummary.hasPosts, true);
  assert.equal(report.viewSummary.topCount, 1);
  assert.equal(report.viewSummary.topUntitledCount, 1);
  assert.equal(report.logs.length, 3);
});

test('设置页渲染导出日志入口，引导目标与庆祝弹窗中英文渲染正确', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  let acct = S.emptyAccount('NewBlueV');
  acct = S.mergeOverview(acct, P.parseOverview(overviewFixture(7, () => 600, () => 1000)), now);

  // 1) 设置页包含导出日志按钮，且英文无中文残留
  const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const setZh = V.render(mZh, { showSettings: true });
  assert.ok(setZh.includes('data-act="export-log"'));
  assert.ok(setZh.includes('导出日志'));

  const mEn = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  const setEn = V.render(mEn, { showSettings: true });
  assert.ok(setEn.includes('data-act="export-log"'));
  assert.ok(setEn.includes('Export log'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(setEn.replace(/简体中文/g, '')), 'English settings should not contain Chinese');

  // 2) 还差一步：同步收益页 & 爆款空状态均为可整卡点击的 ob-step compact 卡片
  const step2Html = V.render(mZh, { collapsed: false });
  assert.ok(step2Html.includes(`data-onboard-target="step1" href="${V.LINKS.rewards}"`));
  assert.ok(step2Html.includes('<a class="ob-step compact" data-onboard-target="stepContent"'));
  assert.ok(step2Html.includes('同步近期爆款'));

  const step2EnHtml = V.render(mEn, { collapsed: false });
  assert.ok(step2EnHtml.includes('<a class="ob-step compact" data-onboard-target="stepContent"'));
  assert.ok(step2EnHtml.includes('Sync top posts'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(step2EnHtml), 'English dashboard should not contain Chinese');

  // 3) 引导完成庆祝弹窗：去掉波纹与左上角 brand、展示用户圆形头像、清单居中、单按钮"回到主页"
  acct.avatar = 'https://pbs.twimg.com/profile_images/1/avatar_bigger.jpg';
  const mZhAvatar = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const celebZh = V.render(mZhAvatar, { celebrateModal: true });
  assert.ok(celebZh.includes('celeb-modal'));
  assert.ok(celebZh.includes('celeb-stage'));
  assert.ok(!celebZh.includes('celeb-ring'));
  assert.ok(celebZh.includes('<img class="celeb-avatar" src="https://pbs.twimg.com/profile_images/1/avatar_bigger.jpg" alt="">'));
  assert.ok(!celebZh.includes('class="brand"'));
  assert.ok(celebZh.includes('celeb-list-in'));
  assert.ok(celebZh.includes('恭喜你，加入蓝V大神'));
  assert.ok(!celebZh.includes('留在当前页'));
  assert.ok(celebZh.includes('data-act="celebrate-home"'));
  assert.ok(celebZh.includes('data-act="celebrate-next-spirit"'));
  assert.ok(celebZh.includes('>先跳过，回到主页<'));

  // 无头像时回退到品牌标志，且无波纹
  const celebNoAvatar = V.render(mZh, { celebrateModal: true });
  assert.ok(!celebNoAvatar.includes('celeb-avatar'));
  assert.ok(!celebNoAvatar.includes('celeb-ring'));

  // 英文模式（庆祝弹窗 + 引导弹窗均无中文字符；未达标用户显示门槛进度而非收益）
  const celebEn = V.render(mEn, { celebrateModal: true });
  assert.ok(!celebEn.includes('class="brand"'));
  assert.ok(!celebEn.includes('celeb-ring'));
  assert.ok(celebEn.includes('Welcome to XGuru!'));
  assert.ok(celebEn.includes('Eligibility &amp; progress synced') || celebEn.includes('Eligibility & progress synced'));
  assert.ok(celebEn.includes('data-act="celebrate-next-spirit"'));
  assert.ok(celebEn.includes('>Skip to Home<'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(celebEn), 'English celebration modal should not contain Chinese');

  const celebNotEligZh = V.render(mZh, { celebrateModal: true });
  assert.ok(celebNotEligZh.includes('收益门槛与进度已同步'));
  assert.ok(!celebNotEligZh.includes('创作者收益与状态已同步'));

  // 已进入收益页（第 1 步）但尚未同步曝光时，面板内仍保留第 2 步（step2 -> analytics）入口
  let onlyOcrAcct = S.emptyAccount('OnlyRewards');
  onlyOcrAcct = S.mergeOcr(onlyOcrAcct, {
    status: 'not_eligible', total: null, nextPayoutDate: null, payouts: [],
    progress: [{ label: 'Have at least 500 Verified followers', current: 10, target: 500 }],
  }, now);
  const onlyOcrHtml = V.render(V.buildModel(onlyOcrAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(onlyOcrHtml.includes(`data-onboard-target="step2" href="${V.LINKS.analytics}"`));

  const onboardEn = V.render(mEn, { onboardModal: true });
  assert.ok(onboardEn.includes('3 steps to your auto dashboard'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(onboardEn), 'English onboard modal should not contain Chinese');
});

test('展开卡片顶栏先展示头像与 @handle，第二行展示蓝V大神/XGuru称号', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  let acct = S.emptyAccount('ChaojifengPro88');
  acct.avatar = 'https://pbs.twimg.com/profile_images/1/avatar_bigger.jpg';
  acct = S.mergeOcr(acct, { status: 'enrolled', total: 1969.28, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 1042 }], progress: [] }, now);

  const zhHtml = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(zhHtml.includes('<div class="head-id">'));
  assert.ok(zhHtml.includes('<img class="avatar" src="https://pbs.twimg.com/profile_images/1/avatar_bigger.jpg" alt="">'));
  assert.ok(zhHtml.includes('<div class="head-meta">'));
  assert.ok(zhHtml.includes('<span class="who" title="@ChaojifengPro88">@ChaojifengPro88</span>'));
  assert.ok(zhHtml.includes('class="brand head-brand"'));
  assert.ok(zhHtml.includes('<span>蓝V大神</span>'));
  assert.ok(zhHtml.indexOf('@ChaojifengPro88') < zhHtml.indexOf('<span>蓝V大神</span>'));

  const enHtml = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  assert.ok(enHtml.includes('<span>XGuru</span>'));
  assert.ok(enHtml.indexOf('@ChaojifengPro88') < enHtml.indexOf('<span>XGuru</span>'));

  // 无头像时不输出 <img>，称号布局保持完整
  acct.avatar = null;
  const noAvatarHtml = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(noAvatarHtml.includes('<div class="head-id">'));
  assert.ok(!noAvatarHtml.includes('class="avatar"'));
  assert.ok(noAvatarHtml.includes('<span class="who" title="@ChaojifengPro88">@ChaojifengPro88</span>'));
  assert.ok(noAvatarHtml.includes('<span>蓝V大神</span>'));
});

test('share.postTemplates / postText 多组模板先站在用户视角晒数据，最后顺带推荐安装，中英文与缺省字段均正确', () => {
  const xLen = (txt) => {
    const idx = txt.lastIndexOf('\n');
    return txt.slice(0, idx + 1).length + 23;
  };
  const checkTemplate = (tpl, brand, isEn) => {
    assert.equal(tpl.iconPath, `icons/mood-${tpl.id}.png`);
    const parts = tpl.text.split('\n\n');
    assert.equal(parts.length, 2, `template ${tpl.id} should have 2 paragraphs`);
    assert.ok(!parts[0].includes(brand), `template ${tpl.id} paragraph 1 should not mention ${brand}`);
    assert.ok(parts[1].includes(brand), `template ${tpl.id} paragraph 2 should mention ${brand}`);
    assert.ok(parts[1].includes('https://chromewebstore.google.com/detail/'), `template ${tpl.id} should include store URL`);
    assert.ok(!tpl.text.includes('—'), `template ${tpl.id} should not contain em-dash`);
    const bodyNoUrl = tpl.text.slice(0, tpl.text.lastIndexOf('\n'));
    assert.ok(!bodyNoUrl.includes('：'), `template ${tpl.id} should not contain fullwidth colon`);
    assert.ok(tpl.text.split('\n')[0].length >= 8, `template ${tpl.id} first line too short`);
    if (isEn) {
      assert.ok(xLen(tpl.text) <= 280, `EN template ${tpl.id} length ${xLen(tpl.text)} exceeds 280`);
    }
  };

  try {
    V.setLang('zh');
    const enrolledFull = {
      enrolled: true,
      total: 1240,
      periodVerified: 125000,
      nextEst: 180,
    };
    const allIds = ['shock', 'flex', 'humble', 'milestone', 'omg', 'mindblown', 'speechless', 'hype'];
    const tplsEnrolledZh = Share.postTemplates(enrolledFull);
    assert.deepEqual(tplsEnrolledZh.map((t) => t.id), allIds);
    assert.equal(Share.postText(enrolledFull), Share.postText(enrolledFull, 'shock'));
    assert.ok(Share.postText(enrolledFull).startsWith('😭 天塌了，我的近期 X 收益，竟然累计已经拿到 $1,240 了，这期蓝V曝光 12.5万，下一笔内容奖励预估还有 $180。'));
    tplsEnrolledZh.forEach((tpl) => checkTemplate(tpl, '蓝V大神', false));

    // orderTemplates 排序：无记忆或未知 ID 保持默认顺序；有最近使用记录时置顶并标记 recent: true
    const ordNone = Share.orderTemplates(tplsEnrolledZh, null);
    assert.deepEqual(ordNone.map((t) => t.id), allIds);
    assert.ok(ordNone.every((t) => t.recent === false));
    const ordUnknown = Share.orderTemplates(tplsEnrolledZh, 'nonexistent');
    assert.deepEqual(ordUnknown.map((t) => t.id), allIds);
    assert.ok(ordUnknown.every((t) => t.recent === false));
    const ordRecent = Share.orderTemplates(tplsEnrolledZh, 'speechless');
    assert.equal(ordRecent[0].id, 'speechless');
    assert.equal(ordRecent[0].recent, true);
    assert.deepEqual(ordRecent.slice(1).map((t) => t.id), allIds.filter((id) => id !== 'speechless'));
    assert.ok(ordRecent.slice(1).every((t) => t.recent === false));

    const enrolledPartials = [
      { enrolled: true, total: 520, periodVerified: null, nextEst: null },
      { enrolled: true, total: null, periodVerified: 125000, nextEst: 180 },
      { enrolled: true, total: null, periodVerified: null, nextEst: null },
    ];
    for (const d of enrolledPartials) {
      Share.postTemplates(d).forEach((tpl) => checkTemplate(tpl, '蓝V大神', false));
    }

    V.setLang('en');
    const tplsEnrolledEn = Share.postTemplates(enrolledFull);
    assert.deepEqual(tplsEnrolledEn.map((t) => t.id), allIds);
    assert.equal(Share.postText(enrolledFull), Share.postText(enrolledFull, 'shock'));
    tplsEnrolledEn.forEach((tpl) => checkTemplate(tpl, 'XGuru', true));
    for (const d of enrolledPartials) {
      Share.postTemplates(d).forEach((tpl) => checkTemplate(tpl, 'XGuru', true));
    }

    V.setLang('zh');
    const unEnrolledShowProg = {
      enrolled: false,
      trend: { sum: 48200 },
      showProgress: true,
      progress: { impressions: { pct: 0.64 } },
    };
    const tplsUnZh = Share.postTemplates(unEnrolledShowProg);
    assert.deepEqual(tplsUnZh.map((t) => t.id), allIds);
    assert.ok(Share.postText(unEnrolledShowProg).startsWith('😭 天塌了，我近 7 天的 X 蓝V曝光竟然涨了 4.8万，内容奖励门槛已经完成 64% 了。'));
    tplsUnZh.forEach((tpl) => {
      checkTemplate(tpl, '蓝V大神', false);
      assert.ok(tpl.text.includes('64%'));
    });

    const unEnrolledHideProg = {
      enrolled: false,
      trend: { sum: 48200 },
      showProgress: false,
      progress: { impressions: { pct: 0.64 } },
    };
    Share.postTemplates(unEnrolledHideProg).forEach((tpl) => {
      checkTemplate(tpl, '蓝V大神', false);
      assert.ok(!tpl.text.includes('64%'));
    });

    const unEnrolledEmpty = {
      enrolled: false,
      trend: null,
      showProgress: false,
      progress: null,
    };
    Share.postTemplates(unEnrolledEmpty).forEach((tpl) => checkTemplate(tpl, '蓝V大神', false));

    V.setLang('en');
    Share.postTemplates(unEnrolledShowProg).forEach((tpl) => {
      checkTemplate(tpl, 'XGuru', true);
      assert.ok(tpl.text.includes('64%'));
    });
    Share.postTemplates(unEnrolledHideProg).forEach((tpl) => {
      checkTemplate(tpl, 'XGuru', true);
      assert.ok(!tpl.text.includes('64%'));
    });
    Share.postTemplates(unEnrolledEmpty).forEach((tpl) => checkTemplate(tpl, 'XGuru', true));

    // 校验 8 个情绪图标资源文件存在且已在 manifest.json 的 web_accessible_resources 注册
    const rootDir = path.resolve(__dirname, '..');
    const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
    const war = (manifest.web_accessible_resources && manifest.web_accessible_resources[0] && manifest.web_accessible_resources[0].resources) || [];
    for (const id of allIds) {
      const rel = `icons/mood-${id}.png`;
      assert.ok(war.includes(rel), `${rel} missing from manifest.json web_accessible_resources`);
      const st = fs.statSync(path.join(rootDir, rel));
      assert.ok(st.size > 0, `${rel} should be non-empty`);
    }
  } finally {
    V.setLang('zh');
  }
});

test('已发放柱子悬停提示包含对应曝光期、蓝V/总曝光与折算单价，并处理部分天数与缺数据兜底', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const daily = {};
  // 12/4 发放对应 11/18–12/1（共 14 天）：每天 impV = 22300 (14天共 312,200)，imp = 120000 (14天共 1,680,000)
  for (let i = 0; i < 14; i++) {
    daily[E.addDays('2026-11-18', i)] = { imp: 120000, impV: 22300 };
  }
  // 11/20 发放对应 11/4–11/17（只放 7 天数据，验证按日均外推逻辑）：每天 impV = 20000, imp = 100000
  for (let i = 0; i < 7; i++) {
    daily[E.addDays('2026-11-04', i)] = { imp: 100000, impV: 20000 };
  }
  // 11/6 发放对应 10/21–11/3（只放 2 天 < 4 天，验证缺数据兜底）
  daily['2026-11-02'] = { imp: 50000, impV: 10000 };
  daily['2026-11-03'] = { imp: 50000, impV: 10000 };

  const fullStat = E.payoutStats(daily, { date: '2026-12-04', amount: 1042.11 });
  assert.equal(fullStat.from, '2026-11-18');
  assert.equal(fullStat.to, '2026-12-02');
  assert.equal(fullStat.partial, false);
  assert.equal(fullStat.hasRate, true);
  assert.equal(fullStat.rawImpV, 312200);
  assert.equal(fullStat.rawImp, 1680000);
  assert.ok(Math.abs(fullStat.rpmV - (1042.11 / 312200) * 1000) < 1e-9);
  assert.ok(Math.abs(fullStat.perViewV - 1042.11 / 312200) < 1e-9);
  assert.ok(Math.abs(fullStat.viewsPerDollarV - 312200 / 1042.11) < 1e-9);
  assert.ok(Math.abs(fullStat.per1MTotal - (1042.11 / 1680000) * 1e6) < 1e-9);

  const partialStat = E.payoutStats(daily, { date: '2026-11-20', amount: 927 });
  assert.equal(partialStat.partial, true);
  assert.equal(partialStat.covered, 7);
  assert.equal(partialStat.hasRate, true);
  assert.equal(partialStat.rawImpV, 140000);
  assert.equal(partialStat.impV, 280000);
  assert.ok(Math.abs(partialStat.rpmV - (927 / 280000) * 1000) < 1e-9);

  const missingStat = E.payoutStats(daily, { date: '2026-11-06', amount: 650 });
  assert.equal(missingStat.hasRate, false);
  assert.equal(missingStat.rpmV, null);
  assert.equal(missingStat.perViewV, null);
  assert.equal(missingStat.viewsPerDollarV, null);
  assert.equal(missingStat.per1MTotal, null);

  let acct = S.emptyAccount('Mileson');
  acct.daily = daily;
  acct = S.mergeOcr(acct, {
    status: 'enrolled',
    total: 2619.11,
    nextPayoutDate: '2026-12-18',
    payouts: [
      { date: '2026-12-04', amount: 1042.11 },
      { date: '2026-11-20', amount: 927 },
      { date: '2026-11-06', amount: 650 },
    ],
    progress: [],
  }, now);

  const zhHtml = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(zhHtml.includes('12.04 已发放'));
  assert.ok(zhHtml.includes('$1,042.11'));
  assert.ok(zhHtml.includes('11.18 ～ 12.01'));
  assert.ok(zhHtml.includes('每千次蓝V曝光'));
  assert.ok(zhHtml.includes('$3.34'));
  assert.ok(zhHtml.includes('每百万总曝光'));
  assert.ok(zhHtml.includes('$620'));
  assert.ok(zhHtml.includes('折合每次蓝V曝光约 $0.0033（约 300 次 ≈ $1）'));
  assert.ok(zhHtml.includes('目前仅同步到其中 7 天曝光，单价按日均推算整期'));
  assert.ok(zhHtml.includes('暂无该期完整曝光数据'));
  assert.ok(!zhHtml.includes('7/14 天'));
  assert.ok(!zhHtml.includes('6/14 天'));

  const enHtml = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  assert.ok(enHtml.includes('Paid 12.04'));
  assert.ok(enHtml.includes('11.18 – 12.01'));
  assert.ok(enHtml.includes('Per 1K verified'));
  assert.ok(enHtml.includes('Per 1M total views'));
  assert.ok(enHtml.includes('~$0.0033 per verified view (~300 views ≈ $1)'));
  assert.ok(enHtml.includes('Only 7 of 14 days synced; rate is estimated from the daily average'));
  assert.ok(enHtml.includes('Not enough view data for this period yet'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(enHtml), 'English past payout tooltips should not contain Chinese');
});

test('share.collect 与 view.render 优先使用真实昵称并跳过第三方头像徽章，无昵称时回退 @handle', () => {
  assert.equal(P.extractDisplayNameFromLines(['🥇 20,275', '超级峰', '@Mileson07'], 'Mileson07'), '超级峰');
  assert.equal(P.extractDisplayNameFromLines(['@Mileson07'], 'Mileson07'), null);

  const now = Date.parse('2026-12-09T12:00:00Z');
  let acct = S.emptyAccount('Mileson07');
  acct.displayName = '超级峰';
  acct = S.mergeOcr(acct, { status: 'enrolled', total: 1969.28, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 1042 }], progress: [] }, now);
  const model = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const panelHtml = V.render(model, { collapsed: false });
  assert.ok(panelHtml.includes('title="超级峰 (@Mileson07)">超级峰</span>'));

  model.top = [1, 2, 3, 4, 5].map((i) => ({ id: String(i), text: `Post ${i}`, impressions: i * 10000 }));
  const collected5 = Share.collect(model);
  assert.equal(collected5.handle, 'Mileson07');
  assert.equal(collected5.displayName, '超级峰');
  assert.equal('name' in collected5, false);
  assert.equal(collected5.topPosts.length, 3);
  assert.deepEqual(collected5.top, collected5.topPosts[0]);
  assert.equal(collected5.topPosts[2].text, 'Post 3');

  model.top = model.top.slice(0, 2);
  const collected2 = Share.collect(model);
  assert.equal(collected2.topPosts.length, 2);

  model.top = [];
  const collected0 = Share.collect(model);
  assert.deepEqual(collected0.topPosts, []);
  assert.equal(collected0.top, null);
});

test('非蓝V付费墙检测、方案2三步顺序与未开通蓝V专属状态卡（中英文）', () => {
  assert.equal(P.isAnalyticsPaywall('/i/jf/creators/analytics_paywall', []), true);
  assert.equal(P.isAnalyticsPaywall('/i/account_analytics', ['Advanced analytics with Plus\nUpgrade to continue']), true);
  assert.equal(P.isAnalyticsPaywall('/home', ['Hello world']), false);

  const now = Date.parse('2026-12-09T12:00:00Z');
  const fresh = S.emptyAccount('SkillU');
  const onboardZh = V.render(V.buildModel(fresh, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { onboardModal: true });
  assert.ok(onboardZh.indexOf(V.LINKS.rewards) < onboardZh.indexOf(V.LINKS.analytics));
  assert.ok(onboardZh.indexOf(V.LINKS.analytics) < onboardZh.indexOf(V.LINKS.content));
  assert.ok(onboardZh.includes('适用于已开通 X 蓝V（Premium）的账号'));

  // 触发付费墙后展示未开通蓝V专属卡，保留已抓到的门槛进度且隐藏分享按钮与爆款区
  let locked = S.emptyAccount('skillu_dev');
  locked.analyticsLocked = true;
  locked = S.mergeOcr(locked, {
    status: 'not_eligible',
    total: null,
    nextPayoutDate: null,
    payouts: [],
    progress: [
      { label: 'Have at least 500 Verified followers', current: 0, target: 500 },
      { label: 'Have at least 500K Verified Home Timeline impressions in the last 90 days', current: 0, target: 500000 },
    ],
  }, now);
  const mLockedZh = V.buildModel(locked, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  assert.equal(mLockedZh.analyticsLocked, true);
  assert.equal(mLockedZh.pill, '需开通蓝V');
  const lockedZh = V.render(mLockedZh, { collapsed: false });
  assert.ok(lockedZh.includes('prem-card'));
  assert.ok(lockedZh.includes(V.LINKS.premium));
  assert.ok(lockedZh.includes(V.LINKS.analytics));
  assert.ok(lockedZh.includes('0 / 500'));
  assert.ok(lockedZh.includes('0 / 50.0万'));
  assert.ok(lockedZh.includes('切换登录后会自动展示完整看板'));
  assert.ok(!lockedZh.includes('data-act="share"'));
  assert.ok(!lockedZh.includes('data-onboard-target="stepContent"'));

  const mLockedEn = V.buildModel(locked, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  assert.equal(mLockedEn.pill, 'Needs Premium');
  const lockedEn = V.render(mLockedEn, { collapsed: false });
  assert.ok(lockedEn.includes('Analytics requires X Premium'));
  assert.ok(lockedEn.includes('Upgrade to X Premium'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(lockedEn), 'English premium locked card should not contain Chinese');

  // 后续开通蓝V并同步到概览或内容数据时，analyticsLocked 自动解除
  const unlocked1 = S.mergeOverview(Object.assign({}, locked), { daily: { '2026-12-08': { imp: 100, impV: 20 } }, recent: {} }, now);
  assert.equal(unlocked1.analyticsLocked, false);
  const unlocked2 = S.mergeContent(Object.assign({}, locked), { handle: 'skillu_dev', posts: [] }, now);
  assert.equal(unlocked2.analyticsLocked, false);
});

test('收益页第 1 步直接识别未开通蓝V图标并跳过第 2/3 步引导（已开通或已有数据时不锁）', () => {
  assert.equal(P.isOcrPremiumRow('Subscribe to a paid X Subscription plan or Premium Business'), true);
  assert.equal(P.isOcrPremiumRow('订阅付费 X Premium'), true);
  assert.equal(P.isOcrPremiumRow('Be at least 18 years old'), false);

  const unmetPaths = [
    'M15.7 9.7 13.42 12l2.3 2.3-1.42 1.4-2.3-2.28-2.3 2.3-1.4-1.42 2.28-2.3-2.3-2.3L9.7 8.3l2.3 2.28 2.3-2.3z',
    'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16',
  ];
  const metPaths = [
    'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m-1.37 11.54-1.96-1.78-1.34 1.48 3.54 3.22 5.41-6.84-1.56-1.24z',
  ];
  assert.equal(P.classifyOcrRequirementIcon(unmetPaths), 'unmet');
  assert.equal(P.classifyOcrRequirementIcon(metPaths), 'met');
  assert.equal(P.classifyOcrRequirementIcon(['M12 11.1v6.2h2v-6.2z']), 'unknown');
  assert.equal(P.classifyOcrRequirementIcon([]), 'unknown');

  const now = Date.parse('2026-12-09T12:00:00Z');
  const progress = [
    { label: 'Have at least 500 Verified followers', current: 0, target: 500 },
    { label: 'Have at least 500K Verified Home Timeline impressions in the last 90 days', current: 0, target: 500000 },
  ];

  // 在第 1 步检测到未开通蓝V → mergeOcr 直接设置 analyticsLocked = true，直接渲染蓝V提示卡、不出现第 2 步目标
  let acct = S.emptyAccount('skillu_dev');
  acct = S.mergeOcr(acct, { status: 'not_eligible', total: null, nextPayoutDate: null, payouts: [], progress, needsPremium: true }, now);
  assert.equal(acct.analyticsLocked, true);
  const lockedHtml = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  assert.ok(lockedHtml.includes('prem-card'));
  assert.ok(lockedHtml.includes('Analytics requires X Premium'));
  assert.ok(!lockedHtml.includes('data-onboard-target="step2"'));

  // 后续开通蓝V（图标变为 met → needsPremium: false）→ analyticsLocked 自动解除
  acct = S.mergeOcr(acct, { status: 'not_eligible', total: null, nextPayoutDate: null, payouts: [], progress, needsPremium: false }, now + 1000);
  assert.equal(acct.analyticsLocked, false);

  // 已有曝光概览数据的账号即使传入 needsPremium: true 也不会被错误锁定
  let withData = S.emptyAccount('Mileson07');
  withData.daily = { '2026-12-08': { imp: 1000, impV: 200 } };
  withData = S.mergeOcr(withData, { status: 'not_eligible', total: null, nextPayoutDate: null, payouts: [], progress, needsPremium: true }, now);
  assert.equal(withData.analyticsLocked, false);
});

test('直接发布的 X 文章补全标题，且标题未取到时不显示「平均 0 字」', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const contentJson = {
    data: {
      viewer_v2: {
        user_results: {
          result: {
            id: 'VXNlcjo5ODc2NTQzMjE=',
            core: { screen_name: 'linhan_dev', name: 'LIN HAN' },
            tweets_results: [
              {
                result: {
                  __typename: 'Tweet',
                  rest_id: '101',
                  details: { created_at_ms: now - 86400000, full_text: 'https://t.co/onlyurl1' },
                  url_entities: [{ expanded_url: 'https://x.com/i/article/9001' }],
                  media_entities2: [],
                  organic_metrics_total: [{ metric_type: 'Impressions', metric_value: 1500 }, { metric_type: 'Engagements', metric_value: 80 }],
                },
              },
              {
                result: {
                  __typename: 'Tweet',
                  rest_id: '102',
                  details: { created_at_ms: now - 2 * 86400000, full_text: '带导读的文章推荐 https://t.co/onlyurl2' },
                  url_entities: [{ expanded_url: 'https://x.com/i/article/9002' }],
                  media_entities2: [],
                  organic_metrics_total: [{ metric_type: 'Impressions', metric_value: 1200 }, { metric_type: 'Engagements', metric_value: 40 }],
                },
              },
              {
                result: {
                  __typename: 'Tweet',
                  rest_id: '103',
                  details: { created_at_ms: now - 3 * 86400000, full_text: 'https://t.co/onlyurl3' },
                  url_entities: [{ expanded_url: 'https://x.com/i/article/9003' }],
                  media_entities2: [],
                  organic_metrics_total: [{ metric_type: 'Impressions', metric_value: 1100 }, { metric_type: 'Engagements', metric_value: 30 }],
                },
              },
            ],
          },
        },
      },
    },
  };

  const c = P.parseContent(contentJson);
  assert.equal(c.userId, '987654321');
  assert.equal(c.posts[0].articleId, '9001');
  assert.equal(c.posts[0].text, '');

  // 未拉到标题前：不显示「平均 0 字」，兜底显示「（文章）」而非「（无文字）」
  let acct = S.emptyAccount('linhan_dev');
  acct = S.mergeOverview(acct, { daily: { '2026-12-08': { imp: 2000, impV: 500 } }, recent: {} }, now);
  // 加入一个无 articleId 的历史缓存文章，验证旧缓存可通过 tweet rest_id 回填
  acct.posts = [{ id: '100', kind: 'article', createdAt: now - 4 * 86400000, text: '', media: 'none', impressions: 1050, engagements: 20 }];
  acct = S.mergeContent(acct, c, now);
  assert.equal(acct.userId, '987654321');

  const modelEmpty = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { tab: 'article', lang: 'zh' }), now);
  const htmlEmpty = V.render(modelEmpty, { collapsed: false });
  assert.ok(!htmlEmpty.includes('平均 0 字'));
  assert.ok(!htmlEmpty.includes('（无文字）'));
  assert.ok(htmlEmpty.includes('（文章）'));

  // 解析 UserArticlesTweets 与 ArticleEntitiesSlice
  const uatTitles = P.parseArticleTitles({
    data: {
      user: {
        result: {
          timeline: {
            timeline: {
              instructions: [{
                entries: [
                  { content: { itemContent: { tweet_results: { result: { rest_id: '100', article: { article_results: { result: { rest_id: '9000', title: '旧缓存文章标题' } } } } } } } },
                  { content: { itemContent: { tweet_results: { result: { rest_id: '101', article: { article_results: { result: { rest_id: '9001', title: '深度好文第一篇' } } } } } } } },
                  { content: { itemContent: { tweet_results: { result: { rest_id: '102', article: { article_results: { result: { rest_id: '9002', title: '第二篇标题' } } } } } } } },
                ],
              }],
            },
          },
        },
      },
    },
  });
  const aesTitles = P.parseArticleTitles({
    data: {
      viewer_v2: {
        article_entities: [
          { article_entity_results: { result: { rest_id: '9003', title: '来自创作后台的文章标题' } } },
        ],
      },
    },
  });
  assert.equal(uatTitles.titles['100'], '旧缓存文章标题');
  assert.equal(uatTitles.titles['9001'], '深度好文第一篇');
  assert.equal(aesTitles.titles['9003'], '来自创作后台的文章标题');

  acct = S.mergeArticleTitles(acct, uatTitles);
  acct = S.mergeArticleTitles(acct, aesTitles);

  const byId = new Map(acct.posts.map((p) => [p.id, p]));
  assert.equal(byId.get('100').text, '旧缓存文章标题');
  assert.equal(byId.get('101').text, '深度好文第一篇');
  assert.equal(byId.get('102').text, '带导读的文章推荐');
  assert.equal(byId.get('102').title, '第二篇标题');
  assert.equal(byId.get('103').text, '来自创作后台的文章标题');

  // 后续再次 mergeContent 即使只带回空 full_text，也会自动保留/套用已缓存的文章标题
  acct = S.mergeContent(acct, c, now + 5000);
  const byIdAfter = new Map(acct.posts.map((p) => [p.id, p]));
  assert.equal(byIdAfter.get('101').text, '深度好文第一篇');
  assert.equal(byIdAfter.get('103').text, '来自创作后台的文章标题');

  const htmlZh = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { tab: 'article', lang: 'zh' }), now), { collapsed: false });
  assert.ok(htmlZh.includes('深度好文第一篇'));
  assert.ok(htmlZh.includes('来自创作后台的文章标题'));
  assert.ok(htmlZh.includes('标题平均'));
  assert.ok(!htmlZh.includes('平均 0 字'));

  const htmlEn = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { tab: 'article', lang: 'en' }), now), { collapsed: false });
  assert.ok(/avg \d+-char title/.test(htmlEn));
});

test('extractJetfuelStrings 与 parseOcrJetfuel 解析二进制收益数据（含中英文、未达标、长 varint 与 HTML 壳页拒识）', () => {
  function encodeVarint(n) {
    const out = [];
    let v = n;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
    return out;
  }
  function makeJetfuelFrame(strings, trailingBytes) {
    const chunks = [Buffer.from([0xb0, 0x0c, 0x00, 0x00, 0x00, 0x54])];
    for (const s of strings) {
      const strBuf = Buffer.from(s, 'utf8');
      chunks.push(Buffer.from([0x00, ...encodeVarint(strBuf.length)]));
      chunks.push(strBuf);
      chunks.push(Buffer.from([0x03, 0x04, 0x02, 0x00, 0x00, 0x00]));
    }
    if (trailingBytes && trailingBytes.length) chunks.push(Buffer.from(trailingBytes));
    return Buffer.concat(chunks);
  }

  // 1) 英文已开通：模拟真实尾部字节 62 52 紧跟在 Nov 20, 2026 之后
  const enBuf = makeJetfuelFrame(
    ['Original Content Rewards', '$1,969.28', 'Total payouts', 'Payouts', 'Next payout', 'Dec 18, 2026', '$1,041.93', 'Dec 4, 2026', '$927.35', 'Nov 20, 2026'],
    [0x62, 0x52, 0x19, 0x6b]
  );
  const enStrings = P.extractJetfuelStrings(enBuf);
  assert.ok(enStrings.includes('$1,969.28'));
  assert.ok(enStrings.includes('Nov 20, 2026'));
  const enOcr = P.parseOcrJetfuel(enBuf.toString('base64'));
  assert.equal(enOcr.status, 'enrolled');
  assert.equal(enOcr.total, 1969.28);
  assert.equal(enOcr.nextPayoutDate, '2026-12-18');
  assert.deepEqual(enOcr.payouts, [
    { date: '2026-12-04', amount: 1041.93 },
    { date: '2026-11-20', amount: 927.35 },
  ]);

  // 2) 中文 UTF-8 多字节已开通
  const zhBuf = makeJetfuelFrame([
    '原创内容奖励', '$1,969.28', '累计收益发放', '付款', '下次发放日期', 'Dec 18, 2026', '$1,041.93', 'Dec 4, 2026', '$927.35', 'Nov 20, 2026',
  ]);
  const zhOcr = P.parseOcrJetfuel(new Uint8Array(zhBuf));
  assert.equal(zhOcr.status, 'enrolled');
  assert.equal(zhOcr.total, 1969.28);
  assert.equal(zhOcr.nextPayoutDate, '2026-12-18');
  assert.equal(zhOcr.payouts.length, 2);

  // 3) 未达标进度 + 超过 127 字节的 LEB128 varint 长字符串
  const longText = 'Only original content created by you counts toward rewards. '.repeat(3).trim();
  assert.ok(Buffer.byteLength(longText, 'utf8') > 127);
  const notEligBuf = makeJetfuelFrame([
    longText,
    'Have at least 500 Verified followers',
    '320',
    'Have at least 500K Verified Home Timeline impressions in the last 90 days',
    '412.3K / 500K',
  ]);
  const notEligStrings = P.extractJetfuelStrings(notEligBuf);
  assert.ok(notEligStrings.includes(longText));
  const notEligOcr = P.parseOcrJetfuel(notEligBuf);
  assert.equal(notEligOcr.status, 'not_eligible');
  assert.equal(notEligOcr.progress.length, 2);

  // 4) HTML 壳页与乱码输入均安全返回 unknown
  const htmlBuf = Buffer.from('  <!DOCTYPE html><html><body>Login</body></html>', 'utf8');
  assert.deepEqual(P.extractJetfuelStrings(htmlBuf), []);
  assert.equal(P.parseOcrJetfuel(htmlBuf.toString('base64')).status, 'unknown');
  assert.equal(P.parseOcrJetfuel(Buffer.from([0xff, 0xfe, 0x00, 0x05, 0x01, 0x02])).status, 'unknown');
});

test('refreshTemplateUrl 跨天同步自动推进日期窗口并保留原跨度与其它字段', () => {
  const ovVars = {
    include_previous: true,
    current_from: Date.parse('2026-12-03T00:00:00.000Z'),
    current_from_iso: '2026-12-03T00:00:00.000Z',
    current_to: Date.parse('2026-12-10T00:00:00.000Z'),
    current_to_iso: '2026-12-10T00:00:00.000Z',
    prev_from: Date.parse('2026-11-26T00:00:00.000Z'),
    prev_from_iso: '2026-11-26T00:00:00.000Z',
    prev_to: Date.parse('2026-12-03T00:00:00.000Z'),
    prev_to_iso: '2026-12-03T00:00:00.000Z',
    backfill_from: Date.parse('2026-12-08T00:00:00.000Z'),
    backfill_to: Date.parse('2026-12-10T00:00:00.000Z'),
    show_verified_followers: true,
  };
  const ovUrl = `https://x.com/i/api/graphql/qid1/accountOverviewDailyQuery?variables=${encodeURIComponent(JSON.stringify(ovVars))}`;

  // 同日不改动
  const sameDay = Date.parse('2026-12-09T13:00:00.000Z');
  assert.equal(P.refreshTemplateUrl('accountOverviewDailyQuery', ovUrl, sameDay), ovUrl);

  // 跨 3 天后推进全部窗口与 ISO 字符串，保留 7 天/2 天跨度
  const threeDaysLater = Date.parse('2026-12-12T10:00:00.000Z');
  const refreshedOv = P.refreshTemplateUrl('accountOverviewDailyQuery', ovUrl, threeDaysLater);
  const parsedOvVars = JSON.parse(new URL(refreshedOv).searchParams.get('variables'));
  assert.equal(parsedOvVars.current_to_iso, '2026-12-13T00:00:00.000Z');
  assert.equal(parsedOvVars.current_from_iso, '2026-12-06T00:00:00.000Z');
  assert.equal(parsedOvVars.prev_to_iso, '2026-12-06T00:00:00.000Z');
  assert.equal(parsedOvVars.prev_from_iso, '2026-11-29T00:00:00.000Z');
  assert.equal(parsedOvVars.backfill_to, Date.parse('2026-12-13T00:00:00.000Z'));
  assert.equal(parsedOvVars.backfill_from, Date.parse('2026-12-11T00:00:00.000Z'));
  assert.equal(parsedOvVars.show_verified_followers, true);

  // contentPageQuery：同日不变，跨天推进至当日 23:59:59.999Z 并保留原跨度
  const ctVars = {
    from_time: '2026-09-11T00:00:00.000Z',
    to_time: '2026-12-09T23:59:59.999Z',
    max_results: 1000,
  };
  const ctRelUrl = `/i/api/graphql/qid2/contentPageQuery?variables=${encodeURIComponent(JSON.stringify(ctVars))}`;
  assert.equal(P.refreshTemplateUrl('contentPageQuery', ctRelUrl, sameDay), ctRelUrl);

  const refreshedCt = P.refreshTemplateUrl('contentPageQuery', ctRelUrl, threeDaysLater);
  assert.ok(refreshedCt.startsWith('/i/api/graphql/qid2/contentPageQuery?'));
  const parsedCtVars = JSON.parse(new URL(refreshedCt, 'https://x.com').searchParams.get('variables'));
  assert.equal(parsedCtVars.to_time, '2026-12-12T23:59:59.999Z');
  assert.equal(parsedCtVars.from_time, '2026-09-14T00:00:00.000Z');
  assert.equal(parsedCtVars.max_results, 1000);

  // 异常 URL / 非目标 op 原样返回
  assert.equal(P.refreshTemplateUrl('ocrApi', 'https://x.com/i/jfapi/creators/original_content_rewards', threeDaysLater), 'https://x.com/i/jfapi/creators/original_content_rewards');
  assert.equal(P.refreshTemplateUrl('contentPageQuery', '/bad?variables=not-json', threeDaysLater), '/bad?variables=not-json');

  // 同日传入 minSpanDays: 90 时，将 7 天跨度自动扩窗为 90 天并保留其他参数
  const expandedOv = P.refreshTemplateUrl('accountOverviewDailyQuery', ovUrl, sameDay, { minSpanDays: 90 });
  const expandedVars = JSON.parse(new URL(expandedOv).searchParams.get('variables'));
  assert.equal(expandedVars.current_to_iso, '2026-12-10T00:00:00.000Z');
  assert.equal(expandedVars.current_from_iso, new Date(Date.parse('2026-12-10T00:00:00.000Z') - 90 * P.DAY).toISOString());
  assert.equal(expandedVars.prev_to_iso, expandedVars.current_from_iso);
  assert.equal(expandedVars.show_verified_followers, true);
});

test('并发 S.update 按账号串行执行，不丢失同时返回的 overview / ocrApi / content 更新', async () => {
  const mem = new Map();
  const prevChrome = global.chrome;
  global.chrome = {
    storage: {
      local: {
        async get(k) {
          await new Promise((r) => setTimeout(r, 5));
          return mem.has(k) ? { [k]: JSON.parse(JSON.stringify(mem.get(k))) } : {};
        },
        async set(obj) {
          await new Promise((r) => setTimeout(r, 5));
          for (const [k, v] of Object.entries(obj)) mem.set(k, JSON.parse(JSON.stringify(v)));
        },
      },
    },
  };
  try {
    const t0 = Date.parse('2026-12-09T16:31:00.000Z');
    await S.update('Mileson07', (a) => {
      a.syncTemplates = { accountOverviewDailyQuery: { url: 'https://x.com/ov' } };
    });
    await Promise.all([
      S.update('Mileson07', (a) => S.mergeOverview(a, { daily: { '2026-12-08': { imp: 1000, impV: 300 } }, recent: { '2026-12-09': 500 } }, t0 + 10)),
      S.update('Mileson07', (a) => S.mergeOcr(a, { status: 'enrolled', total: 1969.28, nextPayoutDate: '2026-12-18', payouts: [{ date: '2026-12-04', amount: 1041.93 }], progress: [] }, t0 + 20)),
      S.update('Mileson07', (a) => S.mergeContent(a, { handle: 'Mileson07', posts: [{ id: '1', kind: 'post', createdAt: t0, text: 'hello', media: 'none', impressions: 100, engagements: 5, likes: 1, replies: 0, reposts: 0, bookmarks: 0, follows: 0 }] }, t0 + 30)),
    ]);
    const finalAcct = await S.load('Mileson07');
    assert.equal(finalAcct.daily['2026-12-08'].imp, 1000);
    assert.deepEqual(finalAcct.recent, { '2026-12-09': 500 });
    assert.equal(finalAcct.ocr.total, 1969.28);
    assert.equal(finalAcct.posts.length, 1);
    assert.equal(finalAcct.updated.overview, t0 + 10);
    assert.equal(finalAcct.updated.ocr, t0 + 20);
    assert.equal(finalAcct.updated.content, t0 + 30);
  } finally {
    global.chrome = prevChrome;
  }
});

test('有今日实时曝光时左侧展示今日总曝光与估算蓝V曝光，无 recent 时回退单列趋势卡', () => {
  const now = Date.parse('2026-12-09T16:45:00Z');
  const daily = {};
  for (let i = 0; i < 14; i++) {
    const d = E.addDays('2026-11-25', i);
    daily[d] = { imp: i === 13 ? 29391 : 180000, impV: i === 13 ? 8204 : 32400 };
  }
  let acct = S.emptyAccount('Mileson07');
  acct = S.mergeOverview(acct, { daily, recent: { '2026-12-09': 44379 } }, now);
  acct = S.mergeOcr(acct, {
    status: 'enrolled',
    total: 1969.28,
    nextPayoutDate: '2026-12-18',
    payouts: [{ date: '2026-12-04', amount: 1041.93 }],
    progress: [],
  }, now);

  const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  assert.ok(mZh.today);
  assert.equal(mZh.today.date, '2026-12-09');
  assert.equal(mZh.today.total, 44379);
  assert.equal(mZh.today.prevTotal, 29391);
  assert.ok(Math.abs(mZh.today.changePct - (44379 - 29391) / 29391) < 1e-9);
  assert.ok(Math.abs(mZh.today.share - mZh.sincePayout.share) < 1e-9);
  assert.equal(mZh.today.estVerified, Math.round(44379 * mZh.sincePayout.share));

  const estFmt = mZh.today.estVerified.toLocaleString('en-US');
  const sharePct = Math.round(mZh.today.share * 100);
  const htmlZh = V.render(mZh, { collapsed: false });
  assert.ok(htmlZh.includes('trend-split'));
  assert.ok(htmlZh.includes('今日实时'));
  assert.ok(htmlZh.includes('4.4万'));
  assert.ok(htmlZh.includes('▲51%'));
  assert.ok(htmlZh.includes('badge up'));
  assert.ok(!htmlZh.includes('蓝V 约'));
  assert.ok(!htmlZh.includes('trend-ring'));
  assert.ok(htmlZh.includes(`约 ${estFmt}`));
  assert.ok(htmlZh.includes(`（${sharePct}%）`));
  assert.ok(htmlZh.includes('今日实时曝光 · 12.09'));
  assert.ok(htmlZh.includes('44,379'));
  assert.ok(htmlZh.includes('昨日总曝光'));
  assert.ok(htmlZh.includes('2.9万'));
  assert.ok(htmlZh.includes('较昨日'));
  assert.ok(htmlZh.includes('+51%'));

  const mEn = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  const htmlEn = V.render(mEn, { collapsed: false });
  assert.ok(htmlEn.includes('trend-split'));
  assert.ok(htmlEn.includes('Today live'));
  assert.ok(htmlEn.includes('44.4K'));
  assert.ok(htmlEn.includes('▲51%'));
  assert.ok(!htmlEn.includes('trend-ring'));
  assert.ok(htmlEn.includes(`~${estFmt}`));
  assert.ok(htmlEn.includes(` (${sharePct}%)`));
  assert.ok(htmlEn.includes('Today live · 12.09'));
  assert.ok(htmlEn.includes('vs yesterday'));
  assert.ok(htmlEn.includes('+51%'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(htmlEn), 'English today live trend should not contain Chinese');

  // 无 recent 时平稳回退为单列 .trend
  const noRecentAcct = Object.assign({}, acct, { recent: {} });
  const mFallback = V.buildModel(noRecentAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  assert.equal(mFallback.today, null);
  const htmlFallback = V.render(mFallback, { collapsed: false });
  assert.ok(!htmlFallback.includes('trend-split'));
  assert.ok(htmlFallback.includes('class="trend trend-btn"'));
  assert.ok(htmlFallback.includes('data-act="open-exposure" data-v="7d"'));
});

test('S.mergeContent 与 recordPostSnaps 按 UTC 日记录单调快照并处理冷启动/跨天/断档与裁剪', () => {
  let acct = S.emptyAccount('Mileson07');
  const d1 = Date.parse('2026-12-09T10:00:00Z');
  const oldTs = Date.parse('2026-11-25T08:00:00Z');
  const todayTs = Date.parse('2026-12-09T03:00:00Z');

  // 第 1 天首次同步：老帖 open=cur（增量 0），今日新帖 open=0（全额计入今日）
  acct = S.mergeContent(acct, {
    posts: [
      { id: 'old1', kind: 'post', createdAt: oldTs, text: '老帖一', media: 'none', impressions: 50000, engagements: 500, likes: 100, replies: 10, reposts: 20, bookmarks: 30, follows: 1 },
      { id: 'new1', kind: 'article', createdAt: todayTs, text: '今日新文章', media: 'none', impressions: 1200, engagements: 80, likes: 20, replies: 2, reposts: 5, bookmarks: 12, follows: 1 },
    ],
  }, d1);
  assert.equal(acct.postSnaps['2026-12-09'].openSource, 'first');
  assert.equal(acct.postSnaps['2026-12-09'].open.old1, 50000);
  assert.equal(acct.postSnaps['2026-12-09'].open.new1, 0);
  assert.equal(acct.postSnaps['2026-12-09'].last.old1, 50000);
  assert.equal(acct.postSnaps['2026-12-09'].last.new1, 1200);

  // 同日后续同步：曝光上涨；若遇到轻微回退抖动，last 保持单调且 open 不被覆盖
  const d1Later = Date.parse('2026-12-09T22:30:00Z');
  acct = S.mergeContent(acct, {
    posts: [
      { id: 'old1', kind: 'post', createdAt: oldTs, text: '老帖一', media: 'none', impressions: 51500, engagements: 540, likes: 110, replies: 10, reposts: 21, bookmarks: 32, follows: 1 },
      { id: 'new1', kind: 'article', createdAt: todayTs, text: '今日新文章', media: 'none', impressions: 1850, engagements: 110, likes: 30, replies: 3, reposts: 8, bookmarks: 20, follows: 2 },
    ],
  }, d1Later);
  const d1Jitter = Date.parse('2026-12-09T23:00:00Z');
  acct = S.mergeContent(acct, {
    posts: [
      { id: 'old1', kind: 'post', createdAt: oldTs, text: '老帖一', media: 'none', impressions: 51480, engagements: 540, likes: 110, replies: 10, reposts: 21, bookmarks: 32, follows: 1 },
    ],
  }, d1Jitter);
  assert.equal(acct.postSnaps['2026-12-09'].open.old1, 50000);
  assert.equal(acct.postSnaps['2026-12-09'].last.old1, 51500);
  assert.equal(acct.postSnaps['2026-12-09'].last.new1, 1850);

  // 第 2 天且昨日快照在 18h 内：沿用昨日 last 作为今日 open
  const d2 = Date.parse('2026-12-10T01:30:00Z');
  acct = S.mergeContent(acct, {
    posts: [
      { id: 'old1', kind: 'post', createdAt: oldTs, text: '老帖一', media: 'none', impressions: 52100, engagements: 560, likes: 115, replies: 10, reposts: 22, bookmarks: 35, follows: 1 },
      { id: 'new1', kind: 'article', createdAt: todayTs, text: '今日新文章', media: 'none', impressions: 2450, engagements: 130, likes: 36, replies: 4, reposts: 9, bookmarks: 24, follows: 2 },
    ],
  }, d2);
  assert.equal(acct.postSnaps['2026-12-10'].openSource, 'prev');
  assert.equal(acct.postSnaps['2026-12-10'].open.old1, 51500);
  assert.equal(acct.postSnaps['2026-12-10'].open.new1, 1850);

  // 断档超过 18h（跳到 3 天后）：不拿陈旧快照当今日 open，老帖从当前曝光起算
  const d5 = Date.parse('2026-12-13T10:00:00Z');
  acct = S.mergeContent(acct, {
    posts: [
      { id: 'old1', kind: 'post', createdAt: oldTs, text: '老帖一', media: 'none', impressions: 55000, engagements: 600, likes: 120, replies: 10, reposts: 25, bookmarks: 40, follows: 1 },
    ],
  }, d5);
  assert.equal(acct.postSnaps['2026-12-13'].openSource, 'first');
  assert.equal(acct.postSnaps['2026-12-13'].open.old1, 55000);

  // 超过 14 天的历史快照会被自动裁剪
  acct.postSnaps['2026-11-20'] = { openAt: 0, openSource: 'first', openFromAt: 0, lastAt: 0, open: {}, last: {} };
  S.recordPostSnaps(acct, [], d5);
  assert.equal(acct.postSnaps['2026-11-20'], undefined);
  assert.ok(acct.postSnaps['2026-12-13']);
});

test('E.todayPostBreakdown、E.rangePostBreakdown 与 V.renderExposureModal 正确输出今日与近7天明细', () => {
  const now = Date.parse('2026-12-10T01:30:00Z');
  const posts = [
    { id: 'p_new', kind: 'post', createdAt: Date.parse('2026-12-10T00:40:00Z'), text: '今天新发一条短帖', media: 'image', impressions: 2600, engagements: 140, likes: 30, replies: 4, reposts: 6, bookmarks: 15, follows: 2 },
    { id: 'p_old_hot', kind: 'article', createdAt: Date.parse('2026-11-28T06:00:00Z'), text: '两周前的爆款文章今天还在跑量', media: 'none', impressions: 82000, engagements: 2100, likes: 420, replies: 20, reposts: 80, bookmarks: 310, follows: 15 },
    { id: 'p_recent', kind: 'post', createdAt: Date.parse('2026-12-06T09:00:00Z'), text: '四天前的短帖', media: 'none', impressions: 9500, engagements: 320, likes: 80, replies: 5, reposts: 12, bookmarks: 25, follows: 1 },
    { id: 'p_reply', kind: 'reply', createdAt: Date.parse('2026-12-10T00:50:00Z'), text: '神评回复一条', media: 'none', impressions: 900, engagements: 40, likes: 12, replies: 1, reposts: 0, bookmarks: 2, follows: 0 },
  ];
  const postSnaps = {
    '2026-12-04': {
      openAt: Date.parse('2026-12-04T00:30:00Z'),
      openSource: 'prev',
      openFromAt: Date.parse('2026-12-03T23:50:00Z'),
      lastAt: Date.parse('2026-12-04T23:50:00Z'),
      open: { p_old_hot: 70000 },
      last: { p_old_hot: 73000 },
    },
    '2026-12-09': {
      openAt: Date.parse('2026-12-09T01:00:00Z'),
      openSource: 'prev',
      openFromAt: Date.parse('2026-12-08T23:45:00Z'),
      lastAt: Date.parse('2026-12-09T23:40:00Z'),
      open: { p_old_hot: 79000, p_recent: 8800 },
      last: { p_old_hot: 80800, p_recent: 9100 },
    },
    '2026-12-10': {
      openAt: Date.parse('2026-12-10T00:10:00Z'),
      openSource: 'prev',
      openFromAt: Date.parse('2026-12-09T23:40:00Z'),
      lastAt: now,
      open: { p_old_hot: 80800, p_recent: 9100, p_new: 0, p_reply: 0 },
      last: { p_old_hot: 82000, p_recent: 9500, p_new: 2600, p_reply: 900 },
    },
  };

  const td = E.todayPostBreakdown(posts, postSnaps, '2026-12-10', now);
  assert.equal(td.baselineMode, 'full_day');
  assert.equal(td.trackedSum, 2600 + 1200 + 400 + 900);
  assert.equal(td.replyDelta, 900);
  assert.deepEqual(td.counts, { all: 4, post: 2, article: 1, reply: 1 });
  assert.deepEqual(td.items.map((x) => x.post.id), ['p_new', 'p_old_hot', 'p_reply', 'p_recent']);

  const r7 = E.rangePostBreakdown(posts, postSnaps, 7, now);
  // published 包含近 7 天发布的 p_recent / p_new / p_reply，不含两周前的 p_old_hot
  assert.deepEqual(r7.published.items.map((x) => x.post.id), ['p_recent', 'p_new', 'p_reply']);
  assert.equal(r7.published.sum, 9500 + 2600 + 900);
  // delta 包含两周前仍在涨曝光的老爆款 p_old_hot（+12,000）
  assert.equal(r7.delta.coveredDays, 7);
  assert.equal(r7.delta.isFull, true);
  assert.deepEqual(r7.delta.items.map((x) => x.post.id), ['p_old_hot', 'p_recent', 'p_new', 'p_reply']);
  assert.equal(r7.delta.items[0].delta, 12000);
  assert.equal(r7.delta.items[0].isOlder, true);

  // 端到端渲染：卡片带点击入口 + 中英文弹窗
  const daily = {};
  for (let i = 0; i < 14; i++) {
    const d = E.addDays('2026-11-26', i);
    daily[d] = { imp: 30000, impV: 6000 };
  }
  let acct = S.emptyAccount('Mileson07');
  acct.daily = daily;
  acct.recent = { '2026-12-10': 5300 };
  acct.posts = posts;
  acct.postSnaps = postSnaps;
  acct.updated.content = now;

  const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const cardZh = V.render(mZh, { collapsed: false });
  assert.ok(cardZh.includes('data-act="open-exposure" data-v="today"'));
  assert.ok(cardZh.includes('data-act="open-exposure" data-v="7d"'));

  const modalTodayZh = V.renderExposureModal(mZh, { scope: 'today', kind: 'all' });
  assert.ok(modalTodayZh.includes('今日曝光明细 · 12.10'));
  assert.ok(modalTodayZh.includes('本列表为本地预估数据，仅供参考'));
  assert.ok(modalTodayZh.includes('+2,600'));
  assert.ok(modalTodayZh.includes('回复不计入收益'));

  const modal7dZh = V.renderExposureModal(mZh, { scope: '7d', kind: 'all', mode: 'delta' });
  assert.ok(modal7dZh.includes('近 7 天曝光明细'));
  assert.ok(modal7dZh.includes('近 7 天总曝光'));
  assert.ok(modal7dZh.includes('仅供参考'));
  assert.ok(modal7dZh.includes('两周前的爆款文章今天还在跑量'));
  assert.ok(modal7dZh.includes('老帖'));
  assert.ok(modal7dZh.includes('+1.2万'));

  // renderExposureModalInner 只输出内部内容，不重建 .exp-backdrop，避免切 Tab 闪烁
  const inner7d = V.renderExposureModalInner(mZh, { scope: '7d', kind: 'post', mode: 'published' });
  assert.ok(!inner7d.includes('exp-backdrop'));
  assert.ok(inner7d.includes('exp-head') && inner7d.includes('exp-list') && inner7d.includes('exp-foot'));

  // 昨日回查（day < todayUtc）使用 snap.last[id]，不把今天的曝光混进昨天
  const prevTd = E.todayPostBreakdown(posts, postSnaps, '2026-12-09', now);
  const oldHotYesterday = prevTd.items.find((x) => x.post.id === 'p_old_hot');
  assert.equal(oldHotYesterday.delta, 80800 - 79000);

  // 未建基准前今日实时与已追踪差额互洽（3,543 = +55 已归因 + 3,488 未归因）
  const noSnapAcct = S.emptyAccount('Mileson07');
  noSnapAcct.daily = daily;
  noSnapAcct.recent = { '2026-12-10': 3543 };
  noSnapAcct.posts = [
    { id: 'r1', kind: 'reply', createdAt: Date.parse('2026-12-10T01:00:00Z'), text: '回复一', media: 'none', impressions: 51, engagements: 0, likes: 0, replies: 0, reposts: 0, bookmarks: 0, follows: 0 },
    { id: 'r2', kind: 'reply', createdAt: Date.parse('2026-12-10T01:10:00Z'), text: '回复二', media: 'none', impressions: 4, engagements: 0, likes: 0, replies: 0, reposts: 0, bookmarks: 0, follows: 0 },
    { id: 'old_x', kind: 'post', createdAt: Date.parse('2026-11-28T06:00:00Z'), text: '老帖', media: 'none', impressions: 10000, engagements: 100, likes: 10, replies: 1, reposts: 2, bookmarks: 3, follows: 0 },
  ];
  noSnapAcct.updated.content = now;
  const mNoSnap = V.buildModel(noSnapAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const modalNoSnap = V.renderExposureModal(mNoSnap, { scope: 'today', kind: 'all' });
  assert.ok(modalNoSnap.includes('3,543'));
  assert.ok(modalNoSnap.includes('+55'));
  assert.ok(modalNoSnap.includes('3,488'));
  assert.ok(modalNoSnap.includes('exp-untracked'));
  assert.ok(modalNoSnap.includes('未归因曝光（老帖今日增量待建基准）'));
  assert.ok(modalNoSnap.includes('data-act="exp-sync"'));

  // 首次建基准后仍有建基准前的未归因曝光说明
  const firstSnapAcct = Object.assign({}, noSnapAcct, {
    postSnaps: {
      '2026-12-10': {
        openAt: Date.parse('2026-12-10T02:00:00Z'),
        openSource: 'first',
        openFromAt: Date.parse('2026-12-10T02:00:00Z'),
        lastAt: now,
        open: { r1: 0, r2: 0, old_x: 10000 },
        last: { r1: 51, r2: 4, old_x: 10000 },
      },
    },
  });
  const mFirst = V.buildModel(firstSnapAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const modalFirst = V.renderExposureModal(mFirst, { scope: 'today', kind: 'all' });
  assert.ok(modalFirst.includes('建基准前老帖'));
  assert.ok(!modalFirst.includes('共 2 条'));
  assert.ok(!modalFirst.includes('exp-pager'));

  // 7 天Tab 文案简洁（不含"已记 X 天"），超 30 条时分页展示上一页/下一页
  const manyPosts = Array.from({ length: 65 }, (_, i) => ({
    id: `mp_${i + 1}`,
    kind: 'post',
    createdAt: Date.parse('2026-12-09T12:00:00Z') - i * 3600000,
    text: `高曝光帖子 ${i + 1}`,
    media: 'none',
    impressions: 5000 - i * 10,
    engagements: 100,
    likes: 20,
    replies: 2,
    reposts: 3,
    bookmarks: 5,
    follows: 0,
  }));
  const manyAcct = Object.assign({}, acct, { posts: manyPosts });
  const mManyZh = V.buildModel(manyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const p1 = V.renderExposureModal(mManyZh, { scope: '7d', kind: 'all', mode: 'published', page: 1 });
  assert.ok(!p1.includes('已记'), '7d gains button should not show day count');
  assert.ok(!p1.includes('共 65 条'));
  assert.ok(p1.includes('exp-pager'));
  assert.ok(p1.includes('1 / 3'));
  assert.ok(p1.includes('data-act="exp-page" data-v="0" disabled'));
  assert.ok(p1.includes('data-act="exp-page" data-v="2"'));
  assert.ok(p1.includes('<span class="n">30</span>'));
  assert.ok(!p1.includes('<span class="n">31</span>'));

  const p2 = V.renderExposureModal(mManyZh, { scope: '7d', kind: 'all', mode: 'published', page: 2 });
  assert.ok(p2.includes('2 / 3'));
  assert.ok(p2.includes('<span class="n">31</span>'));
  assert.ok(!p2.includes('class="exp-item r1"'));
  assert.ok(p2.includes('<span class="n">60</span>'));

  const p3 = V.renderExposureModal(mManyZh, { scope: '7d', kind: 'all', mode: 'published', page: 3 });
  assert.ok(p3.includes('3 / 3'));
  assert.ok(p3.includes('<span class="n">65</span>'));
  assert.ok(p3.includes('data-act="exp-page" data-v="4" disabled'));

  // 近 7 天弹窗包含每日波浪图 + 左侧 Y 轴刻度 + 底部 7 个日期 + 指标切换 + 逐日悬停明细；今日弹窗不含该图
  assert.equal(mZh.daily7.length, 7);
  assert.equal(mZh.daily7[6].date, '2026-12-09');
  assert.equal(mZh.daily7[0].date, '2026-12-03');
  assert.ok(Math.abs(mZh.daily7[6].share - 0.2) < 1e-9);

  const todayWaitOnly = V.renderExposureModal(mZh, { scope: 'today', kind: 'all' });
  assert.ok(!todayWaitOnly.includes('exp-chart-svg'));
  assert.ok(todayWaitOnly.includes('exp-chart-wait'));
  assert.ok(todayWaitOnly.includes('data-act="exp-sync"'));

  const chartDefault = V.renderExposureModal(mZh, { scope: '7d', kind: 'all', mode: 'published', chartMetric: 'impV' });
  assert.ok(chartDefault.includes('class="exp-chart"'));
  assert.ok(chartDefault.includes('近 7 天每日走势'));
  assert.ok(chartDefault.includes('class="exp-chart-y"'));
  assert.ok(chartDefault.includes('class="exp-chart-x"'));
  assert.ok(chartDefault.includes(' C '));
  assert.ok(chartDefault.includes('data-act="exp-metric" data-v="impV"'));
  assert.ok(chartDefault.includes('data-tip="1"'));
  assert.ok(chartDefault.includes('蓝V占比'));
  assert.ok(chartDefault.includes('>12.03</span>') && chartDefault.includes('>12.09</span>'));

  const chartTotal = V.renderExposureModal(mZh, { scope: '7d', kind: 'all', mode: 'published', chartMetric: 'imp' });
  assert.ok(chartTotal.includes('class="seg on" data-act="exp-metric" data-v="imp"'));
  assert.ok(chartTotal.includes('<span>3.0万</span>'));

  // 今日逐小时走势图：parseOverview 汇总并补零中间缺失小时，S.mergeOverview 保存 recentHourly，≥3 点渲染波浪图
  const hBase = Date.parse('2026-12-10T00:00:00Z');
  const ovRaw = {
    data: {
      viewer_v2: {
        user_results: {
          result: {
            id: 'VXNlcjo5OTk=',
            current_time_series: [
              { engagement_type: 'Displayed', is_engaging_user_verified: 'true', timestamp: Date.parse('2026-12-09T00:00:00Z'), count: 6000 },
              { engagement_type: 'Displayed', is_engaging_user_verified: 'false', timestamp: Date.parse('2026-12-09T00:00:00Z'), count: 24000 },
            ],
            hourly_backfill: [
              { engagement_type: 'Displayed', timestamp: hBase, count: 400 },
              { engagement_type: 'Displayed', timestamp: hBase + 15 * 60000, count: 200 },
              { engagement_type: 'Fav', timestamp: hBase, count: 99 },
              // hBase + 1h 缺失，应自动补 0
              { engagement_type: 'Displayed', timestamp: hBase + 2 * 3600000, count: 1200 },
              { engagement_type: 'Displayed', timestamp: hBase + 3 * 3600000, count: 2500 },
              { engagement_type: 'Displayed', timestamp: hBase + 4 * 3600000, count: 1800 },
              { engagement_type: 'Displayed', timestamp: hBase + 5 * 3600000, count: 3282 },
            ],
          },
        },
      },
    },
  };
  const parsedOv = P.parseOverview(ovRaw);
  assert.equal(parsedOv.recent['2026-12-10'], 9382);
  assert.equal(parsedOv.recentHourly['2026-12-10'].length, 6);
  assert.equal(parsedOv.recentHourly['2026-12-10'][0].imp, 600);
  assert.equal(parsedOv.recentHourly['2026-12-10'][1].imp, 0);
  assert.equal(parsedOv.recentHourly['2026-12-10'][5].imp, 3282);

  const hourlyAcct = S.mergeOverview(Object.assign({}, acct, { recentHourly: {} }), parsedOv, now);
  assert.equal(hourlyAcct.recentHourly['2026-12-10'].length, 6);

  // < 3 小时点且仅有 1 个同步点时展示 Stage 1 等待卡片（不含 SVG 曲线）
  const fewHourlyAcct = Object.assign({}, hourlyAcct, { recentHourly: { '2026-12-10': parsedOv.recentHourly['2026-12-10'].slice(0, 2) } });
  const mFewHourly = V.buildModel(fewHourlyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const stage1 = V.renderExposureModal(mFewHourly, { scope: 'today', kind: 'all' });
  assert.ok(stage1.includes('exp-chart-wait'));
  assert.ok(!stage1.includes('exp-chart-svg'));
  assert.ok(stage1.includes('下次同步后自动画出今日走势图'));

  // Stage 2：X 官方只给单个 00:00Z 时间点，本地多次同步攒下 >= 2 个同步点时绘制累计趋势曲线
  let traceAcct = S.emptyAccount('TraceUser');
  traceAcct.daily = daily;
  const tS1 = Date.parse('2026-12-10T01:00:00Z');
  traceAcct = S.mergeOverview(traceAcct, { daily, recent: { '2026-12-10': 5200 }, recentHourly: {} }, tS1);
  assert.equal(traceAcct.todayTrace['2026-12-10'].length, 1);
  // 20 秒内小幅抖动/重复写入不新增点，超过 30 秒且数值升高可立即记第 2 点，超过 4 分钟稳定记点
  traceAcct = S.mergeOverview(traceAcct, { daily, recent: { '2026-12-10': 5240 }, recentHourly: {} }, tS1 + 45000);
  traceAcct = S.mergeOverview(traceAcct, { daily, recent: { '2026-12-10': 5800 }, recentHourly: {} }, tS1 + 5 * 60000);
  // 单调防回退保护
  traceAcct = S.mergeOverview(traceAcct, { daily, recent: { '2026-12-10': 5750 }, recentHourly: {} }, tS1 + 10 * 60000);
  assert.equal(traceAcct.todayTrace['2026-12-10'].length, 4);
  assert.equal(traceAcct.todayTrace['2026-12-10'][3].total, 5800);
  // 超过 3 天的 todayTrace 自动裁剪
  traceAcct.todayTrace['2026-12-06'] = [{ ts: Date.parse('2026-12-06T12:00:00Z'), total: 100 }];
  S.recordTodayTrace(traceAcct, { '2026-12-10': 5850 }, tS1 + 15 * 60000);
  assert.equal(traceAcct.todayTrace['2026-12-06'], undefined);

  const mTraceZh = V.buildModel(traceAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), tS1 + 15 * 60000);
  const stage2 = V.renderExposureModal(mTraceZh, { scope: 'today', kind: 'all' });
  assert.ok(stage2.includes('exp-chart-svg'));
  assert.ok(stage2.includes('今日实时走势'));
  assert.ok(stage2.includes('累计曝光 · 本地记录'));
  assert.ok(stage2.includes('当时累计曝光'));
  assert.ok(stage2.includes('较上一点新增'));
  assert.ok(stage2.includes(' C '));

  // 跨 4+ 个不同小时后（即使 X 官方 recentHourly 为空），由本地 todayTrace 自动推导并切为 Stage 3 逐小时新增波浪图
  let derivedAcct = S.emptyAccount('DerivedUser');
  derivedAcct.daily = daily;
  derivedAcct = S.mergeOverview(derivedAcct, { daily, recent: { '2026-12-10': 2000 }, recentHourly: {} }, hBase);
  derivedAcct = S.mergeOverview(derivedAcct, { daily, recent: { '2026-12-10': 3400 }, recentHourly: {} }, hBase + 3600000);
  derivedAcct = S.mergeOverview(derivedAcct, { daily, recent: { '2026-12-10': 6100 }, recentHourly: {} }, hBase + 2 * 3600000);
  derivedAcct = S.mergeOverview(derivedAcct, { daily, recent: { '2026-12-10': 7900 }, recentHourly: {} }, hBase + 3 * 3600000);
  const mDerivedZh = V.buildModel(derivedAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), hBase + 3 * 3600000);
  const stage3Derived = V.renderExposureModal(mDerivedZh, { scope: 'today', kind: 'all' });
  assert.ok(stage3Derived.includes('今日逐小时走势'));
  assert.ok(stage3Derived.includes('每小时新增 · 本地记录'));
  assert.ok(stage3Derived.includes('该小时曝光'));
  assert.ok(stage3Derived.includes('2,700'));

  // 6 个小时点显示今日逐小时走势图（无指标切换按钮）
  const mHourlyZh = V.buildModel(hourlyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const todayChart6 = V.renderExposureModal(mHourlyZh, { scope: 'today', kind: 'all' });
  assert.ok(todayChart6.includes('class="exp-chart"'));
  assert.ok(todayChart6.includes('今日逐小时走势'));
  assert.ok(todayChart6.includes('class="exp-chart-y"'));
  assert.ok(todayChart6.includes(' C '));
  assert.ok(todayChart6.includes('该小时曝光'));
  assert.ok(todayChart6.includes('占今日实时'));
  assert.ok(!todayChart6.includes('data-act="exp-metric"'));

  // 18 个小时点时加 dense 类且 X 轴抽稀至 <= 7 个标签
  const series18 = Array.from({ length: 18 }, (_, i) => ({ ts: hBase + i * 3600000, imp: 300 + i * 120 }));
  const denseAcct = Object.assign({}, hourlyAcct, { recentHourly: { '2026-12-10': series18 } });
  const mDenseZh = V.buildModel(denseAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
  const todayChart18 = V.renderExposureModal(mDenseZh, { scope: 'today', kind: 'all' });
  assert.ok(todayChart18.includes('class="exp-chart dense"'));
  const xSection = todayChart18.split('class="exp-chart-x">')[1].split('</div>')[0];
  const xLabels = xSection.match(/<span /g) || [];
  assert.ok(xLabels.length <= 7 && xLabels.length >= 4, `Expected 4-7 thinned X labels, got ${xLabels.length}`);

  const mEn = V.buildModel(hourlyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en', timezone: 'UTC' }), now);
  const modalTodayEn = V.renderExposureModal(mEn, { scope: 'today', kind: 'all' });
  const modalStage1En = V.renderExposureModal(V.buildModel(fewHourlyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en', timezone: 'UTC' }), now), { scope: 'today', kind: 'all' });
  const modalStage2En = V.renderExposureModal(V.buildModel(traceAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en', timezone: 'UTC' }), tS1 + 15 * 60000), { scope: 'today', kind: 'all' });
  const modal7dEn = V.renderExposureModal(mEn, { scope: '7d', kind: 'all', mode: 'delta', chartMetric: 'imp' });
  const modalNoSnapEn = V.renderExposureModal(V.buildModel(noSnapAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en', timezone: 'UTC' }), now), { scope: 'today', kind: 'all' });
  const mManyEn = V.buildModel(manyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en', timezone: 'UTC' }), now);
  const modalPagedEn = V.renderExposureModal(mManyEn, { scope: '7d', kind: 'all', mode: 'published', page: 2 });
  assert.ok(modalTodayEn.includes('for reference only'));
  assert.ok(modalTodayEn.includes('Hourly trend (today)'));
  assert.ok(modalTodayEn.includes('Hourly views'));
  assert.ok(modalStage1En.includes('Baseline saved at'));
  assert.ok(modalStage2En.includes('Today live trend') && modalStage2En.includes('Cumulative views'));
  assert.ok(modal7dEn.includes('for reference only'));
  assert.ok(modal7dEn.includes('Daily trend (7d)'));
  assert.ok(modalNoSnapEn.includes('Unattributed'));
  assert.ok(modalPagedEn.includes('Prev') && modalPagedEn.includes('Next') && modalPagedEn.includes('2 / 3'));
  const cleanEn = (modalTodayEn + modalStage1En + modalStage2En + modal7dEn + modalNoSnapEn + modalPagedEn).replace(/今天新发一条短帖|两周前的爆款文章今天还在跑量|四天前的短帖|神评回复一条|回复一|回复二|老帖|高曝光帖子 \d+/g, '');
  assert.ok(!/[\u4e00-\u9fa5]/.test(cleanEn), 'English exposure modal UI should not contain Chinese');
});

test('view.reviewUrl 优先使用正式商店 STORE_ID，不受本地开发版 chrome.runtime.id 影响', () => {
  const prevChrome = global.chrome;
  try {
    global.chrome = { runtime: { id: 'efoalgdkmeegepciicoinkcpmblhbdfa' } };
    const expected = 'https://chromewebstore.google.com/detail/pbnggceodeakkmobobkkghmcdcjcdolb/reviews';
    assert.equal(V.STORE_ID, 'pbnggceodeakkmobobkkghmcdcjcdolb');
    assert.equal(V.reviewUrl(), expected);

    const now = Date.parse('2026-12-10T10:00:00Z');
    let acct = S.emptyAccount('RateUser');
    acct = S.mergeOcr(acct, { status: 'enrolled', total: 100, payouts: [], progress: [] }, now);
    const m = V.buildModel(acct, S.DEFAULT_SETTINGS, now);

    const mainHtml = V.render(m, { collapsed: false });
    assert.ok(mainHtml.includes(`<a class="chip rate" href="${expected}"`), 'footer rate chip should use official STORE_ID');
    assert.ok(!mainHtml.includes('efoalgdkmeegepciicoinkcpmblhbdfa'), 'footer rate chip should not use local dev runtime.id');

    const settingsHtml = V.render(m, { collapsed: false, showSettings: true });
    assert.ok(settingsHtml.includes(`<a class="rate-card" href="${expected}"`), 'settings rate card should use official STORE_ID');
    assert.ok(!settingsHtml.includes('efoalgdkmeegepciicoinkcpmblhbdfa'), 'settings rate card should not use local dev runtime.id');
  } finally {
    if (prevChrome === undefined) delete global.chrome;
    else global.chrome = prevChrome;
  }
});

test('view.clampFloatingPos 保持悬浮面板在各尺寸视口与拖拽/展开后始终不顶出顶部或越界', () => {
  // 1. 桌面大屏保留默认坐标与有效保存坐标
  assert.deepEqual(
    V.clampFloatingPos(null, { width: 340, height: 580 }, { width: 1440, height: 900 }),
    { right: 96, bottom: 20 }
  );
  assert.deepEqual(
    V.clampFloatingPos({ right: 180, bottom: 140 }, { width: 340, height: 580 }, { width: 1440, height: 900 }),
    { right: 180, bottom: 140 }
  );

  // 2. 大屏拖高保存的 bottom 在窄竖屏（如网页转应用 420x680）下被钳位，确保顶栏留在 top >= 8
  const portrait = V.clampFloatingPos({ right: 96, bottom: 520 }, { width: 340, height: 580 }, { width: 420, height: 680 });
  assert.deepEqual(portrait, { right: 72, bottom: 92 });
  assert.equal(680 - portrait.bottom - 580, 8);
  assert.equal(420 - portrait.right - 340, 8);

  // 3. 迷你胶囊靠近视口顶部后点击展开为卡片，重新钳位保证 top >= 8
  const miniNearTop = V.clampFloatingPos({ right: 20, bottom: 540 }, { width: 300, height: 92 }, { width: 430, height: 640 });
  assert.deepEqual(miniNearTop, { right: 20, bottom: 540 });
  const expanded = V.clampFloatingPos(miniNearTop, { width: 340, height: 580 }, { width: 430, height: 640 });
  assert.deepEqual(expanded, { right: 20, bottom: 52 });
  assert.equal(640 - expanded.bottom - 580, 8);

  // 4. 极矮视口（panel.height > viewport.height）下优先保证顶栏对齐 y = 0 而不被截断
  const ultraShort = V.clampFloatingPos({ right: 96, bottom: 120 }, { width: 340, height: 500 }, { width: 420, height: 420 });
  assert.deepEqual(ultraShort, { right: 72, bottom: -80 });
  assert.equal(420 - ultraShort.bottom - 500, 0);

  // 5. 紧贴视口（vh - 2*margin < ph <= vh）时垂直居中且上下不溢出
  const tight = V.clampFloatingPos({ right: 20, bottom: 80 }, { width: 340, height: 410 }, { width: 420, height: 420 });
  assert.deepEqual(tight, { right: 20, bottom: 5 });
  assert.ok(420 - tight.bottom - 410 >= 0 && tight.bottom >= 0);

  // 6. 拖拽越过四边（含顶部、左侧、底部、右侧）时限制在安全边距内
  assert.deepEqual(
    V.clampFloatingPos({ right: -50, bottom: -30 }, { width: 340, height: 580 }, { width: 800, height: 700 }),
    { right: 8, bottom: 8 }
  );
  assert.deepEqual(
    V.clampFloatingPos({ right: 999, bottom: 999 }, { width: 340, height: 580 }, { width: 800, height: 700 }),
    { right: 452, bottom: 112 }
  );
});

test('background 点击工具栏图标：非 X 域名时打开 https://x.com/home，已在 X 域名时不打开，且 manifest 配置正确', () => {
  assert.equal(Bg.X_HOME_URL, 'https://x.com/home');
  for (const okUrl of [
    'https://x.com/home',
    'https://x.com/Mileson07',
    'https://www.x.com/',
    'https://mobile.x.com/i/account_analytics',
    'https://twitter.com/home',
  ]) {
    assert.equal(Bg.isXDomainUrl(okUrl), true, okUrl);
  }
  for (const nonX of [
    undefined,
    '',
    'chrome://newtab/',
    'https://google.com',
    'https://notx.com',
    'https://x.com.evil.com',
    'https://eviltwitter.com',
  ]) {
    assert.equal(Bg.isXDomainUrl(nonX), false, String(nonX));
  }

  const opened = [];
  const tabsApi = { create: (opts) => opened.push(opts) };

  assert.equal(Bg.handleActionClick({ url: 'https://x.com/home' }, tabsApi), false);
  assert.equal(Bg.handleActionClick({ pendingUrl: 'https://twitter.com/explore' }, tabsApi), false);
  assert.equal(opened.length, 0);

  assert.equal(Bg.handleActionClick({ url: undefined }, tabsApi), true);
  assert.equal(Bg.handleActionClick({ url: 'https://google.com' }, tabsApi), true);
  assert.equal(Bg.handleActionClick({ url: 'chrome://newtab/' }, tabsApi), true);
  assert.equal(Bg.handleActionClick(null, tabsApi), true);
  assert.deepEqual(opened, [
    { url: 'https://x.com/home' },
    { url: 'https://x.com/home' },
    { url: 'https://x.com/home' },
    { url: 'https://x.com/home' },
  ]);

  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.background, { service_worker: 'src/background.js' });
  assert.equal(manifest.action && manifest.action.default_popup, undefined);
  assert.deepEqual(manifest.permissions, ['storage']);
});

test('设置页不展示可编辑的认证曝光/粉丝门槛，且进度计算固定使用官方标准兜底', () => {
  const now = Date.parse('2026-12-10T10:00:00Z');
  let acct = S.emptyAccount('GoalUser');
  acct = S.mergeOverview(acct, {
    daily: { '2026-12-09': { imp: 10000, impV: 2500 } },
    verifiedFollowers: 120,
    followers: 400,
  }, now);
  acct = S.mergeOcr(acct, { status: 'not_eligible', payouts: [], progress: [] }, now);

  const staleSettings = Object.assign({}, S.DEFAULT_SETTINGS, {
    impressionTarget: 123456,
    followerTarget: 99,
  });
  const m = V.buildModel(acct, staleSettings, now);
  assert.equal(m.progress.impressions.target, 500000);
  assert.equal(m.progress.followers.target, 500);

  const setZh = V.render(m, { collapsed: false, showSettings: true });
  assert.ok(setZh.includes('语言'));
  assert.ok(!setZh.includes('data-set-bool="autoSync"'));
  assert.ok(!setZh.includes('data-set="syncIntervalMin"'));
  assert.ok(!setZh.includes('自动同步'));
  assert.ok(setZh.includes('导出日志'));
  assert.ok(setZh.includes('class="set-cards"'));
  assert.ok(setZh.includes('仅含状态，不含隐私'));
  assert.ok(setZh.includes('支持作者持续更新'));
  assert.ok(!setZh.includes('data-set="impressionTarget"'));
  assert.ok(!setZh.includes('data-set="followerTarget"'));
  assert.ok(!setZh.includes('认证曝光门槛'));
  assert.ok(!setZh.includes('认证粉丝门槛'));

  const setEn = V.render(V.buildModel(acct, Object.assign({}, staleSettings, { lang: 'en' }), now), { collapsed: false, showSettings: true });
  assert.ok(!setEn.includes('data-set-bool="autoSync"'));
  assert.ok(!setEn.includes('data-set="syncIntervalMin"'));
  assert.ok(!setEn.includes('Auto sync'));
  assert.ok(!setEn.includes('Sync interval'));
  assert.ok(setEn.includes('class="set-cards"'));
  assert.ok(setEn.includes('No private data'));
  assert.ok(setEn.includes('Support future updates'));
  assert.ok(!setEn.includes('data-set="impressionTarget"'));
  assert.ok(!setEn.includes('data-set="followerTarget"'));
  assert.ok(!setEn.includes('Verified views goal'));
  assert.ok(!setEn.includes('Verified followers goal'));

  const stylesSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.match(stylesSrc, /\.btns \.danger \{[^}]*font-weight:\s*400;/);
});

test('自动同步默认启用且固定为 3 分钟间隔，兼容迁移旧配置并在引导页正确展示', async () => {
  assert.equal(S.DEFAULT_SETTINGS.autoSync, true);
  assert.equal(S.DEFAULT_SETTINGS.syncIntervalMin, 3);

  const prevChrome = global.chrome;
  try {
    global.chrome = {
      storage: {
        local: {
          async get() {
            return { settings: { autoSync: false, syncIntervalMin: 12, range: 7 } };
          },
          async set() {},
        },
      },
    };
    const loaded = await S.loadSettings();
    assert.equal(loaded.autoSync, true);
    assert.equal(loaded.syncIntervalMin, 3);
    assert.equal(loaded.range, 7);
  } finally {
    if (prevChrome === undefined) delete global.chrome;
    else global.chrome = prevChrome;
  }

  const now = Date.parse('2026-12-10T10:00:00Z');
  const emptyZh = V.render(V.buildModel(S.emptyAccount('SyncUser'), Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(emptyZh.includes('每 3 分钟自动同步'));

  const emptyEn = V.render(V.buildModel(S.emptyAccount('SyncUser'), Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  assert.ok(emptyEn.includes('sync every 3 min'));
});

test('主面板顶部与分享数据模型展示总粉丝与蓝V粉丝（含中英文、设置页隐藏与空值隐藏）', () => {
  const now = Date.parse('2026-12-10T10:00:00Z');
  let acct = S.emptyAccount('Mileson07');
  acct = S.mergeOverview(acct, {
    daily: { '2026-12-09': { imp: 72000, impV: 16900 } },
    followers: 13400,
    verifiedFollowers: 612,
  }, now);
  acct = S.mergeOcr(acct, { status: 'enrolled', total: 1969.28, payouts: [{ date: '2026-12-04', amount: 1041.93 }], progress: [] }, now);

  const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  assert.equal(mZh.followers, 13400);
  assert.equal(mZh.verifiedFollowers, 612);

  const htmlZh = V.render(mZh, { collapsed: false });
  const barZh = htmlZh.slice(htmlZh.indexOf('<div class="acct-bar"'), htmlZh.indexOf('<div class="body-wrap">'));
  assert.ok(barZh.includes('13,400') && barZh.includes('粉丝'));
  assert.ok(!barZh.includes('1.3万'));
  assert.ok(barZh.includes('612') && barZh.includes('蓝 V 粉丝'));
  assert.ok(barZh.includes('总粉丝 13,400 · 蓝 V 粉丝 612（占 4.6%）'));

  const setZh = V.render(mZh, { collapsed: false, showSettings: true });
  assert.ok(!setZh.includes('class="acct-bar"'));

  const mEn = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  const htmlEn = V.render(mEn, { collapsed: false });
  const barEn = htmlEn.slice(htmlEn.indexOf('<div class="acct-bar"'), htmlEn.indexOf('<div class="body-wrap">'));
  assert.ok(barEn.includes('13,400') && barEn.includes('followers'));
  assert.ok(!barEn.includes('13.4K'));
  assert.ok(barEn.includes('612') && barEn.includes('verified'));
  assert.ok(barEn.includes('13,400 followers · 612 verified (4.6%)'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(barEn), 'English acct-bar should not contain Chinese');

  const collected = Share.collect(mZh);
  assert.equal(collected.followers, 13400);
  assert.equal(collected.verifiedFollowers, 612);

  const emptyAcct = S.emptyAccount('NoFollowers');
  const htmlEmpty = V.render(V.buildModel(emptyAcct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(!htmlEmpty.includes('class="acct-bar"'));
});

test('isAllowedPanelRoute 仅允许指定页面与本人主页白名单展示浮层', () => {
  const allowedStatic = [
    '/home',
    '/home/',
    '/explore',
    '/explore/tabs/trending',
    '/notifications',
    '/notifications/mentions',
    '/i/history',
    '/i/jf/creators/studio',
    '/i/jf/creators/original_content_rewards',
    '/i/jf/creators/subscriptionsv2/dashboard',
    '/i/jf/creators/creator_academy',
    '/i/jf/creators/analytics_paywall',
    '/i/account_analytics',
    '/i/account_analytics/content?type=posts&days=7',
  ];
  for (const p of allowedStatic) {
    assert.equal(P.isAllowedPanelRoute(p, 'Mileson07'), true, `expected allowed: ${p}`);
    assert.equal(P.isAllowedPanelRoute(p, null), true, `expected allowed even without handle: ${p}`);
  }

  const allowedOwn = [
    '/Mileson07',
    '/mileson07/',
    '/Mileson07/with_replies',
    '/Mileson07/highlights',
    '/Mileson07/articles',
    '/Mileson07/media',
    '/Mileson07/likes',
    '/Mileson07/lists',
    '/Mileson07/communities',
  ];
  for (const p of allowedOwn) {
    assert.equal(P.isAllowedPanelRoute(p, 'Mileson07'), true, `expected own allowed: ${p}`);
    assert.equal(P.isAllowedPanelRoute(p, null), false, `expected blocked without handle: ${p}`);
  }

  const blocked = [
    '/',
    '/compose/post',
    '/compose/articles',
    '/messages',
    '/i/chat',
    '/i/calls',
    '/i/grok',
    '/settings/account',
    '/search?q=ai',
    '/i/bookmarks',
    '/i/lists/12345',
    '/i/communities/12345',
    '/Mileson07/status/2131219930569990392',
    '/Mileson07/following',
    '/Mileson07/followers',
    '/OtherUser',
    '/OtherUser/lists',
    '/OtherUser/communities',
  ];
  for (const p of blocked) {
    assert.equal(P.isAllowedPanelRoute(p, 'Mileson07'), false, `expected blocked: ${p}`);
  }
});

test('parseOverview / parseContent / parseArticleTitles 兼容新版 Relay camelCase 与 edges[].node', () => {
  const ts1 = Date.parse('2026-12-09T00:00:00Z');
  const ts2 = Date.parse('2026-12-10T00:00:00Z');
  const ovRelay = {
    data: {
      viewerV2: {
        userResults: {
          result: {
            restId: '3624906326',
            core: { screenName: 'Mileson07', name: '超级峰' },
            verifiedFollowerCount: 3421,
            relationshipCounts: { followersCount: 13904 },
            currentTimeSeries: [
              { count: 1200, engagementType: 'Displayed', isEngagingUserVerified: true, timestamp: ts1 },
              { count: 800, engagementType: 'Displayed', isEngagingUserVerified: false, timestamp: ts1 },
            ],
            hourlyBackfill: [
              { count: 500, engagementType: 'Displayed', timestamp: ts2 + 3600000 },
            ],
          },
        },
      },
    },
  };
  const ov = P.parseOverview(ovRelay);
  assert.equal(ov.userId, '3624906326');
  assert.equal(ov.handle, 'Mileson07');
  assert.equal(ov.displayName, '超级峰');
  assert.equal(ov.verifiedFollowers, 3421);
  assert.equal(ov.followers, 13904);
  assert.deepEqual(ov.daily['2026-12-09'], { imp: 2000, impV: 1200 });
  assert.equal(ov.recent['2026-12-10'], 500);

  const ctRelay = {
    data: {
      viewerV2: {
        userResults: {
          result: {
            restId: '3624906326',
            core: { screenName: 'Mileson07', name: '超级峰' },
            avatar: { imageUrl: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' },
            tweets: {
              edges: [
                {
                  node: {
                    restId: '9001',
                    details: { createdAtMs: ts1, fullText: 'Relay 测试帖 https://t.co/xyz' },
                    mediaEntities2: [{ type: 'photo' }],
                    urlEntities: [{ expandedUrl: 'https://x.com/i/article/7788' }],
                    article: { articleResults: { result: { restId: '7788', title: 'Relay 文章标题' } } },
                    organicMetricsTotal: [
                      { metricType: 'Impressions', metricValue: 5000 },
                      { metricType: 'Engagements', metricValue: 250 },
                      { metricType: 'Bookmarks', metricValue: 18 },
                    ],
                  },
                },
                {
                  node: {
                    restId: '9002',
                    replyToResults: { restId: '8888' },
                    details: { createdAtMs: ts2, fullText: '回复内容' },
                    organicMetricsTotal: [{ metricType: 'Impressions', metricValue: 300 }],
                  },
                },
              ],
            },
          },
        },
      },
    },
  };
  const ct = P.parseContent(ctRelay);
  assert.equal(ct.handle, 'Mileson07');
  assert.equal(ct.userId, '3624906326');
  assert.equal(ct.avatar, 'https://pbs.twimg.com/profile_images/1/a_bigger.jpg');
  assert.equal(ct.posts.length, 2);
  assert.equal(ct.posts[0].kind, 'article');
  assert.equal(ct.posts[0].articleId, '7788');
  assert.equal(ct.posts[0].title, 'Relay 文章标题');
  assert.equal(ct.posts[0].media, 'image');
  assert.equal(ct.posts[0].bookmarks, 18);
  assert.equal(ct.posts[1].kind, 'reply');

  const artTitles = P.parseArticleTitles(ctRelay);
  assert.deepEqual(artTitles, { titles: { '9001': 'Relay 文章标题', '7788': 'Relay 文章标题' } });
});

test('refreshTemplate 同时支持 api.x.com Relay GET 与 POST body 变量刷新并保留特性开关', () => {
  const now = Date.parse('2026-12-11T10:00:00Z');
  const getTpl = {
    url: 'https://api.x.com/graphql/abc123/accountOverviewDailyQuery?variables=' + encodeURIComponent(JSON.stringify({
      currentFrom: Date.parse('2026-12-01T00:00:00Z'),
      currentTo: Date.parse('2026-12-08T00:00:00Z'),
      __relay_internal__pv__XAnalyticsEnabledrelayprovider: true,
    })),
    method: 'GET',
    headers: { authorization: 'Bearer x' },
    body: null,
  };
  const refreshedGet = P.refreshTemplate('accountOverviewDailyQuery', getTpl, now, { minSpanDays: 90 });
  assert.ok(refreshedGet.url.startsWith('https://api.x.com/graphql/abc123/accountOverviewDailyQuery?'));
  const getVars = JSON.parse(new URL(refreshedGet.url).searchParams.get('variables'));
  assert.equal(getVars.currentTo, Date.parse('2026-12-12T00:00:00Z'));
  assert.equal(getVars.currentTo - getVars.currentFrom, 90 * DAY);
  assert.equal(getVars.__relay_internal__pv__XAnalyticsEnabledrelayprovider, true);

  const postTpl = {
    url: 'https://api.x.com/graphql/def456/contentPageQuery',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      variables: {
        fromTime: '2026-11-01T00:00:00.000Z',
        toTime: '2026-12-08T23:59:59.999Z',
        __relay_internal__pv__ContentRelayrelayprovider: true,
      },
      features: { view_counts: true },
    }),
  };
  const refreshedPost = P.refreshTemplate('contentPageQuery', postTpl, now);
  const postBody = JSON.parse(refreshedPost.body);
  assert.equal(postBody.variables.toTime, '2026-12-11T23:59:59.999Z');
  assert.equal(postBody.variables.__relay_internal__pv__ContentRelayrelayprovider, true);
  assert.deepEqual(postBody.features, { view_counts: true });
});

test('收益柱状图在未满期时显示双层「已赚」填充与图例，满期与低占比边界安全回退（含中英文）', () => {
  const mkDaily = (coveredDays) => {
    const daily = {};
    for (let i = 0; i < 14; i++) {
      daily[P.isoDay(Date.parse('2026-11-04T00:00:00Z') + i * DAY)] = { imp: 130000, impV: 25860 };
      daily[P.isoDay(Date.parse('2026-11-18T00:00:00Z') + i * DAY)] = { imp: 150000, impV: 29058 };
    }
    for (let i = 0; i < coveredDays; i++) {
      daily[P.isoDay(Date.parse('2026-12-02T00:00:00Z') + i * DAY)] = { imp: 150000, impV: 29889 };
    }
    return daily;
  };
  const baseOcr = {
    status: 'enrolled',
    total: 1969.28,
    nextPayoutDate: '2026-12-18',
    payouts: [
      { date: '2026-12-04', amount: 1041.93 },
      { date: '2026-11-20', amount: 927.35 },
    ],
    progress: [],
  };
  const now = Date.parse('2026-12-11T04:20:00Z');

  // 1) 9/14 天进度（64%）：柱内显示 "已赚 + $689"，图例显示 "已赚 $689" + "整期预估"
  const acctMid = Object.assign(S.emptyAccount('Mileson07'), { daily: mkDaily(9), ocr: baseOcr });
  const mMid = V.buildModel(acctMid, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const htmlMid = V.render(mMid, { collapsed: false });
  assert.ok(htmlMid.includes('class="so-far"'));
  assert.ok(htmlMid.includes('<span class="sf-k">已赚</span><span class="sf-v">$689</span>'));
  assert.ok(htmlMid.includes('<i class="lg earned"></i>已赚 <b class="lg-val">$689</b>'));
  assert.ok(htmlMid.includes('整期预估'));
  assert.ok(htmlMid.includes('目前已赚'));

  // 英文模式
  const mEn = V.buildModel(acctMid, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now);
  const htmlEn = V.render(mEn, { collapsed: false });
  assert.ok(htmlEn.includes('<span class="sf-k">Earned</span><span class="sf-v">$689</span>'));
  assert.ok(htmlEn.includes('<i class="lg earned"></i>Earned <b class="lg-val">$689</b>'));
  assert.ok(htmlEn.includes('Full est.'));
  const legendEn = htmlEn.slice(htmlEn.indexOf('<div class="legend">'), htmlEn.indexOf('<div class="cycle">'));
  assert.ok(!/[\u4e00-\u9fa5]/.test(legendEn), 'English legend should not contain Chinese');

  // 2) 第 1 天极低水位（1/14 ≈ 7%）：保留水位条但自动隐藏柱内文字，图例仍显示具体金额
  const acctEarly = Object.assign(S.emptyAccount('Mileson07'), { daily: mkDaily(1), ocr: baseOcr });
  const mEarly = V.buildModel(acctEarly, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const htmlEarly = V.render(mEarly, { collapsed: false });
  assert.ok(htmlEarly.includes('class="so-far"'));
  assert.ok(!htmlEarly.includes('class="sf-k"'));
  assert.ok(!htmlEarly.includes('class="sf-v"'));
  assert.ok(htmlEarly.includes('<i class="lg earned"></i>已赚 <b class="lg-val">'));

  // 3) 14/14 天已完整周期（projected === false）：不显示双层水位，回退显示下次预估
  const acctFull = Object.assign(S.emptyAccount('Mileson07'), { daily: mkDaily(14), ocr: baseOcr });
  const mFull = V.buildModel(acctFull, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const htmlFull = V.render(mFull, { collapsed: false });
  assert.ok(!htmlFull.includes('class="so-far"'));
  assert.ok(htmlFull.includes('下次预估'));
});

test('底栏「关注作者」左侧展示带 GitHub Logo 的开源入口及复刻/Star 提示（中英文）', () => {
  const now = Date.parse('2026-12-11T04:20:00Z');
  assert.equal(V.LINKS.github, 'https://github.com/mileson/xguru');

  const acct = S.emptyAccount('Mileson07');
  const htmlZh = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  const footZh = htmlZh.slice(htmlZh.indexOf('<div class="foot">'));
  const ghIdxZh = footZh.indexOf('class="chip gh"');
  const authorIdxZh = footZh.indexOf(V.LINKS.author);
  assert.ok(ghIdxZh > 0 && authorIdxZh > ghIdxZh, 'GitHub chip should appear before Follow Author in zh');
  assert.ok(footZh.includes(V.LINKS.github));
  assert.ok(footZh.includes('<svg'));
  assert.ok(footZh.includes('开源'));
  assert.ok(footZh.includes('复刻') && footZh.includes('Star'));

  const htmlEn = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  const footEn = htmlEn.slice(htmlEn.indexOf('<div class="foot">'));
  const ghIdxEn = footEn.indexOf('class="chip gh"');
  const authorIdxEn = footEn.indexOf(V.LINKS.author);
  assert.ok(ghIdxEn > 0 && authorIdxEn > ghIdxEn, 'GitHub chip should appear before Follow Author in en');
  assert.ok(footEn.includes(V.LINKS.github));
  assert.ok(footEn.includes('GitHub'));
  assert.ok(footEn.includes('fork') && footEn.includes('Star'));
});

test('收益柱状图采用方案 A：最新一期固定最左、历史倒序向右，4 期及以上锁定左柱并支持全量横向滑动', () => {
  const now = Date.parse('2026-12-11T04:20:00Z');
  const daily = {};
  for (let i = 0; i < 14; i++) {
    daily[P.isoDay(Date.parse('2026-11-04T00:00:00Z') + i * DAY)] = { imp: 130000, impV: 25860 };
    daily[P.isoDay(Date.parse('2026-11-18T00:00:00Z') + i * DAY)] = { imp: 150000, impV: 29058 };
  }
  for (let i = 0; i < 9; i++) {
    daily[P.isoDay(Date.parse('2026-12-02T00:00:00Z') + i * DAY)] = { imp: 158444, impV: 29889 };
  }

  // 1) 3 期（next + 2 past）：使用常规 .chart，顺序为 12.18 -> 12.04 -> 11.20，无 .hist-pill
  const acct3 = Object.assign(S.emptyAccount('Mileson07'), {
    daily,
    ocr: {
      status: 'enrolled',
      total: 1969.28,
      nextPayoutDate: '2026-12-18',
      payouts: [
        { date: '2026-12-04', amount: 1041.93 },
        { date: '2026-11-20', amount: 927.35 },
      ],
      progress: [],
    },
  });
  const html3 = V.render(V.buildModel(acct3, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(html3.includes('<div class="chart">'));
  assert.ok(!html3.includes('class="chart-split"'));
  assert.ok(!html3.includes('class="hist-pill"'));
  const idx1218 = html3.indexOf('<span class="d">12.18</span>');
  const idx1204 = html3.indexOf('<span class="d">12.04</span>');
  const idx1120 = html3.indexOf('<span class="d">11.20</span>');
  assert.ok(idx1218 > 0 && idx1204 > idx1218 && idx1120 > idx1204, 'columns should be ordered 12.18 -> 12.04 -> 11.20');

  // 2) 4 期历史（next + 4 past）：启用 .chart-split 锁定左柱，但 4 期一屏放得下，不显示滑动渐隐和提示胶囊
  const payouts4 = [0, 1, 2, 3].map((k) => ({
    date: P.isoDay(Date.parse('2026-12-04T00:00:00Z') - k * 14 * DAY),
    amount: 900 + k * 25,
  }));
  const acct4 = Object.assign(S.emptyAccount('Mileson07'), {
    daily,
    ocr: { status: 'enrolled', total: 3750, nextPayoutDate: '2026-12-18', payouts: payouts4, progress: [] },
  });
  const html4 = V.render(V.buildModel(acct4, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(html4.includes('class="chart-split"'));
  assert.ok(html4.includes('class="chart-pin"'));
  assert.ok(!html4.includes('class="scroll-fade"'));
  assert.ok(!html4.includes('class="hist-pill"'));

  // 3) 30 期历史（next + 30 past）：完整渲染全部 30 期（不截断），显示 .scroll-fade 与中英文 .hist-pill
  const payouts30 = Array.from({ length: 30 }, (_, k) => ({
    date: P.isoDay(Date.parse('2026-12-04T00:00:00Z') - k * 14 * DAY),
    amount: 600 + ((k * 73) % 500),
  }));
  const acct30 = Object.assign(S.emptyAccount('Mileson07'), {
    daily,
    ocr: { status: 'enrolled', total: 24980.4, nextPayoutDate: '2026-12-18', payouts: payouts30, progress: [] },
  });
  const html30Zh = V.render(V.buildModel(acct30, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh' }), now), { collapsed: false });
  assert.ok(html30Zh.includes('class="chart-split"'));
  assert.ok(html30Zh.includes('class="scroll-fade"'));
  assert.ok(html30Zh.includes('共 30 期 · 右侧可滑 →'));
  const slotMatches = html30Zh.match(/class="col past slot-a"/g) || [];
  assert.equal(slotMatches.length, 30);
  const pinSection = html30Zh.slice(html30Zh.indexOf('class="chart-pin"'), html30Zh.indexOf('class="chart-scroll-wrap"'));
  assert.ok(pinSection.includes('<span class="d">12.18</span>') && pinSection.includes('class="so-far"'));

  const html30En = V.render(V.buildModel(acct30, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en' }), now), { collapsed: false });
  assert.ok(html30En.includes('30 payouts · scroll →'));
});

test('今日与近 7 天曝光明细弹窗渲染分享按钮，并支持 collectExposure / posterMetrics / 8 套模板', () => {
  const now = Date.parse('2026-12-11T08:30:00Z');
  const todayDay = '2026-12-11';
  const daily = {};
  for (let i = 0; i < 14; i++) {
    daily[P.isoDay(Date.parse('2026-11-27T00:00:00Z') + i * DAY)] = {
      imp: 120000 + i * 5000,
      impV: 24000 + i * 1100,
    };
  }
  const posts = [
    {
      id: '901',
      kind: 'post',
      text: '惊天羊毛！Grok 竟然免费送 Ultra 会员',
      createdAt: Date.parse('2026-12-11T02:00:00Z'),
      impressions: 58200,
      engagements: 10650,
      bookmarks: 246,
    },
    {
      id: '902',
      kind: 'article',
      text: '一篇深度拆解 AI 独立开发者增长路径的长文',
      createdAt: Date.parse('2026-12-10T04:00:00Z'),
      impressions: 51400,
      engagements: 11660,
      bookmarks: 974,
    },
    {
      id: '903',
      kind: 'reply',
      text: '一条高互动补充回复说明细节',
      createdAt: Date.parse('2026-12-09T06:00:00Z'),
      impressions: 18500,
      engagements: 920,
      bookmarks: 15,
    },
  ];
  const postSnaps = {
    '2026-12-09': {
      openAt: Date.parse('2026-12-09T00:30:00Z'),
      openSource: 'prev',
      openFromAt: Date.parse('2026-12-08T23:50:00Z'),
      lastAt: Date.parse('2026-12-09T23:50:00Z'),
      open: { '902': 12000, '903': 3000 },
      last: { '902': 24000, '903': 7000 },
    },
    '2026-12-10': {
      openAt: Date.parse('2026-12-10T00:30:00Z'),
      openSource: 'prev',
      openFromAt: Date.parse('2026-12-09T23:50:00Z'),
      lastAt: Date.parse('2026-12-10T23:50:00Z'),
      open: { '902': 24000, '903': 7000 },
      last: { '902': 38000, '903': 11000 },
    },
    '2026-12-11': {
      openAt: Date.parse('2026-12-11T00:10:00Z'),
      openSource: 'prev',
      openFromAt: Date.parse('2026-12-10T23:50:00Z'),
      lastAt: now,
      open: { '901': 0, '902': 38000, '903': 11000 },
      last: { '901': 58200, '902': 51400, '903': 18500 },
    },
  };
  const acct = Object.assign(S.emptyAccount('Mileson07'), {
    displayName: '超级峰',
    followers: 13919,
    verifiedFollowers: 3428,
    daily,
    recent: { [todayDay]: 82000 },
    posts,
    postSnaps,
    recentHourly: {
      [todayDay]: [
        { ts: Date.parse('2026-12-11T01:00:00Z'), imp: 4200 },
        { ts: Date.parse('2026-12-11T03:00:00Z'), imp: 9600 },
        { ts: Date.parse('2026-12-11T05:00:00Z'), imp: 18400 },
        { ts: Date.parse('2026-12-11T07:00:00Z'), imp: 12100 },
      ],
    },
    todayTrace: {
      [todayDay]: [
        { ts: Date.parse('2026-12-11T02:00:00Z'), total: 14000 },
        { ts: Date.parse('2026-12-11T08:00:00Z'), total: 82000 },
      ],
    },
  });

  try {
    // 1) 弹窗 HTML 含分享图片按钮（中英文 × 今日/近7天）
    const mZh = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), now);
    const modalTodayZh = V.renderExposureModal(mZh, { scope: 'today', kind: 'all', page: 1 });
    assert.ok(modalTodayZh.includes('data-act="exp-share"'));
    assert.ok(modalTodayZh.includes('分享图片'));
    const modal7dZh = V.renderExposureModal(mZh, { scope: '7d', kind: 'all', mode: 'delta', page: 1, chartMetric: 'impV' });
    assert.ok(modal7dZh.includes('data-act="exp-share"'));
    assert.ok(modal7dZh.includes('分享图片'));

    const mEn = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'en', timezone: 'UTC' }), now);
    const modalTodayEn = V.renderExposureModal(mEn, { scope: 'today', kind: 'all', page: 1 });
    assert.ok(modalTodayEn.includes('data-act="exp-share"'));
    assert.ok(modalTodayEn.includes('<span>Share</span>'));

    // 2) collectExposure: 今日（含官方小时走势 + 类型筛选 + 空图表/trace 回退）
    const expToday = Share.collectExposure(mZh, { scope: 'today', kind: 'all' });
    assert.equal(expToday.cardType, 'exposure');
    assert.equal(expToday.scope, 'today');
    assert.equal(expToday.displayName, '超级峰');
    assert.equal(expToday.chart.mode, 'hourly');
    assert.equal(expToday.chart.title, '今日增长趋势');
    assert.equal(expToday.chart.cap, '');
    assert.equal(expToday.chart.points.length, 4);
    assert.ok(expToday.items.length >= 2 && expToday.items.length <= 5);
    assert.equal(expToday.stats.length, 3);
    assert.equal(expToday.stats[1][0], '今日总曝光');
    const pmToday = Share.posterMetrics(expToday);
    assert.equal(pmToday.isExposure, true);
    assert.equal(pmToday.hasChart, true);
    assert.equal(pmToday.ch, 690);
    assert.ok(pmToday.height > 1200);

    const expTodayPostOnly = Share.collectExposure(mZh, { scope: 'today', kind: 'post' });
    assert.ok(expTodayPostOnly.items.every((it) => it.kind === 'post'));

    const mTraceOnly = Object.assign({}, mZh, { todayHourly: [] });
    const expTrace = Share.collectExposure(mTraceOnly, { scope: 'today', kind: 'all' });
    assert.equal(expTrace.chart.mode, 'trace');
    assert.equal(expTrace.chart.title, '今日增长趋势');
    assert.equal(expTrace.chart.cap, '');

    const mNoChart = Object.assign({}, mZh, { todayHourly: [], todayTrace: [], daily7: [], exposure: { today: { day: todayDay, items: [], trackedSum: 0, replyDelta: 0, counts: { all: 0, post: 0, article: 0, reply: 0 } }, range7: { published: { items: [], sum: 0, counts: { all: 0, post: 0, article: 0, reply: 0 } }, delta: { items: [], sum: 0, coveredDays: 0, counts: { all: 0, post: 0, article: 0, reply: 0 } } } } });
    const pmCompact = Share.posterMetrics(Share.collectExposure(mNoChart, { scope: 'today', kind: 'all' }));
    assert.equal(pmCompact.hasChart, false);
    assert.equal(pmCompact.ch, 410);
    assert.equal(pmCompact.items.length, 0);

    // 3) collectExposure: 近 7 天（delta vs published、impV vs imp）
    const exp7dDelta = Share.collectExposure(mZh, { scope: '7d', mode: 'delta', kind: 'all', chartMetric: 'impV' });
    assert.equal(exp7dDelta.scope, '7d');
    assert.ok(exp7dDelta.scopeBadge.includes(' ～ '));
    assert.equal(exp7dDelta.isDelta, true);
    assert.equal(exp7dDelta.chart.mode, 'daily7');
    assert.equal(exp7dDelta.chart.metric, 'impV');
    assert.equal(exp7dDelta.chart.points.length, 7);
    assert.ok(exp7dDelta.items.length > 0 && exp7dDelta.items[0].isDelta);

    const exp7dPub = Share.collectExposure(mZh, { scope: '7d', mode: 'published', kind: 'article', chartMetric: 'imp' });
    assert.equal(exp7dPub.isDelta, false);
    assert.equal(exp7dPub.chart.metric, 'imp');
    assert.ok(exp7dPub.items.every((it) => it.kind === 'article'));

    // 4) 8 套情绪文案模板（中英文 × 今日/近7天 × 完整与缺省字段）
    const xLen = (txt) => txt.slice(0, txt.lastIndexOf('\n') + 1).length + 23;
    const allIds = ['shock', 'flex', 'humble', 'milestone', 'omg', 'mindblown', 'speechless', 'hype'];
    const verifyTpls = (d, brand, isEn) => {
      const list = Share.postTemplates(d);
      assert.deepEqual(list.map((t) => t.id), allIds);
      list.forEach((tpl) => {
        assert.equal(tpl.iconPath, `icons/mood-${tpl.id}.png`);
        const parts = tpl.text.split('\n\n');
        assert.equal(parts.length, 2, `template ${tpl.id} should have 2 paragraphs`);
        assert.ok(!parts[0].includes(brand), `template ${tpl.id} paragraph 1 should not mention ${brand}`);
        assert.ok(parts[1].includes(brand), `template ${tpl.id} paragraph 2 should mention ${brand}`);
        assert.ok(parts[1].includes('https://chromewebstore.google.com/detail/'));
        assert.ok(!tpl.text.includes('—'), `template ${tpl.id} should not contain em-dash`);
        assert.ok(!/undefined|NaN/.test(tpl.text), `template ${tpl.id} should not leak undefined/NaN`);
        const bodyNoUrl = tpl.text.slice(0, tpl.text.lastIndexOf('\n'));
        assert.ok(!bodyNoUrl.includes('：'), `template ${tpl.id} should not contain fullwidth colon`);
        if (isEn) {
          assert.ok(!/[\u4e00-\u9fa5]/.test(tpl.text), `EN template ${tpl.id} should not contain Chinese`);
          assert.ok(xLen(tpl.text) <= 280, `EN template ${tpl.id} length ${xLen(tpl.text)} exceeds 280`);
        }
      });
    };

    V.setLang('zh');
    verifyTpls(expToday, '蓝V大神', false);
    verifyTpls(exp7dDelta, '蓝V大神', false);
    verifyTpls(Share.collectExposure(mNoChart, { scope: 'today', kind: 'all' }), '蓝V大神', false);
    verifyTpls(Share.collectExposure(mNoChart, { scope: '7d', kind: 'all' }), '蓝V大神', false);

    V.setLang('en');
    const expTodayEn = Share.collectExposure(mEn, { scope: 'today', kind: 'all' });
    const exp7dEn = Share.collectExposure(mEn, { scope: '7d', mode: 'delta', kind: 'all', chartMetric: 'impV' });
    verifyTpls(expTodayEn, 'XGuru', true);
    verifyTpls(exp7dEn, 'XGuru', true);
    const mNoChartEn = Object.assign({}, mNoChart, { lang: 'en' });
    verifyTpls(Share.collectExposure(mNoChartEn, { scope: 'today', kind: 'all' }), 'XGuru', true);
    verifyTpls(Share.collectExposure(mNoChartEn, { scope: '7d', kind: 'all' }), 'XGuru', true);
  } finally {
    V.setLang('zh');
  }
});

test('net-tap.js 修复 mainReady 竞态（xguru:tap-ready 握手 + 空队列超时兜底）、x-web viewerProfile 脱敏提取与文章模板直重放', async () => {
  const vm = require('node:vm');
  const netTapCode = fs.readFileSync(path.join(__dirname, '..', 'src', 'page', 'net-tap.js'), 'utf8');

  const createSandbox = (opts = {}) => {
    const posted = [];
    const listeners = [];
    const timeouts = [];
    const fetchCalls = [];
    const fakeWin = {
      location: { origin: 'https://x.com', pathname: '/home', href: 'https://x.com/home' },
      document: { cookie: 'ct0=test_ct0_token;' },
      history: { pushState: () => {}, replaceState: () => {} },
      performance: { getEntriesByType: () => [] },
      Request: function FakeRequest() {},
      Headers: class FakeHeaders {
        constructor(init = {}) { this.map = new Map(Object.entries(init)); }
        get(k) { return this.map.get(k); }
        forEach(cb) { this.map.forEach((v, k) => cb(v, k)); }
      },
      XMLHttpRequest: { prototype: { open() {}, setRequestHeader() {}, send() {} } },
      webpackChunk_twitter_responsive_web: opts.hasWebpack ? [] : undefined,
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
      postMessage(msg, target) {
        posted.push({ msg, target });
        // 如果测试模拟了 main.js 已先就绪并在收到 xguru:tap-ready 后立即回复 xguru:ready
        if (opts.autoAckReady && msg && msg.source === 'xguru:tap-ready') {
          for (const fn of listeners) fn({ source: fakeWin, data: { source: 'xguru:ready' } });
        }
      },
      fetch: opts.fetchImpl || (async (url, init) => {
        fetchCalls.push({ url, init });
        return {
          ok: true,
          status: 200,
          headers: new fakeWin.Headers(),
          clone() { return this; },
          async text() {
            if (String(url).includes('ViewerQuery')) {
              return JSON.stringify({
                data: {
                  viewer_v2: {
                    user_results: {
                      result: {
                        core: { screenName: 'linhan_dev', name: 'Linhan' },
                        avatar: { imageUrl: 'https://pbs.twimg.com/profile_images/123/abc_normal.jpg' },
                        email: 'secret@example.com',
                        phone_number: '13800138000',
                      },
                    },
                  },
                },
              });
            }
            if (String(url).includes('UserArticlesTweets')) {
              return JSON.stringify({
                data: { user: { result: { timeline: { timeline: { instructions: [{ entries: [] }] } } } } },
              });
            }
            return '{}';
          },
        };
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
      setTimeout: (fn, ms) => { timeouts.push({ fn, ms }); return timeouts.length; },
      clearTimeout: () => {},
    });
    vm.runInContext(netTapCode, ctx);
    return { fakeWin, posted, listeners, timeouts, fetchCalls };
  };

  // 1) main.js 比 net-tap.js 更早加载时，net-tap 主动发 xguru:tap-ready，收到 xguru:ready 后立即解锁转发并提取 x-web ViewerQuery
  const s1 = createSandbox({ autoAckReady: true, hasWebpack: false });
  assert.ok(s1.posted.some((p) => p.msg && p.msg.source === 'xguru:tap-ready'), 'should emit xguru:tap-ready');
  await s1.fakeWin.fetch('https://api.x.com/graphql/qid1/ViewerQuery', { method: 'GET' });
  await new Promise((r) => setTimeout(r, 10));
  const viewerMsg = s1.posted.find((p) => p.msg && p.msg.source === 'xguru:capture' && p.msg.op === 'viewerProfile');
  assert.ok(viewerMsg, 'should immediately post viewerProfile after tap-ready handshake');
  const parsedViewer = JSON.parse(viewerMsg.msg.body);
  assert.deepEqual(parsedViewer, {
    screen_name: 'linhan_dev',
    name: 'Linhan',
    avatar: 'https://pbs.twimg.com/profile_images/123/abc_normal.jpg',
  });
  assert.ok(!viewerMsg.msg.body.includes('secret@example.com'));
  assert.ok(!viewerMsg.msg.body.includes('13800138000'));

  // 2) 即使从未收到 xguru:ready 且前 2 秒 earlyQueue 为空，超时兜底仍须将 mainReady 置 true 并正常转发后续请求
  const s2 = createSandbox({
    autoAckReady: false,
    hasWebpack: false,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: new Map(),
      clone() { return this; },
      async text() { return JSON.stringify({ screen_name: 'linhan_dev' }); },
    }),
  });
  assert.ok(s2.timeouts.length >= 1 && s2.timeouts[0].ms === 2000);
  s2.timeouts[0].fn(); // 在 earlyQueue 为空时触发兜底定时器
  await s2.fakeWin.fetch('https://x.com/i/api/1.1/account/settings.json', { method: 'GET' });
  await new Promise((r) => setTimeout(r, 10));
  const settingsAfterTimeout = s2.posted.find((p) => p.msg && p.msg.source === 'xguru:capture' && p.msg.op === 'accountSettings');
  assert.ok(settingsAfterTimeout, 'capture after empty-queue timeout should flush immediately');
  assert.equal(JSON.parse(settingsAfterTimeout.msg.body).screen_name, 'linhan_dev');

  // 3) x-web 无 webpack 时，FETCH_ARTICLES_REQ 优先使用已捕获的 tpl，没有 tpl 与 webpack 时返回 x_web_no_op（不伪报 no_webpack_op）
  const s4 = createSandbox({ autoAckReady: true, hasWebpack: false });
  for (const fn of s4.listeners) {
    await fn({
      source: s4.fakeWin,
      data: { source: 'xguru:fetch-articles', userId: '12345', auth: 'Bearer tok', tpl: { url: 'https://api.x.com/graphql/qid2/UserArticlesTweets', method: 'GET', headers: {} } },
    });
  }
  const tplDone = s4.posted.find((p) => p.msg && p.msg.source === 'xguru:fetch-articles-done');
  assert.ok(tplDone && tplDone.msg.ok === true, 'should replay captured tpl directly on x-web');

  const s5 = createSandbox({ autoAckReady: true, hasWebpack: false });
  for (const fn of s5.listeners) {
    await fn({ source: s5.fakeWin, data: { source: 'xguru:fetch-articles', userId: '12345', auth: 'Bearer tok' } });
  }
  const noOpDone = s5.posted.find((p) => p.msg && p.msg.source === 'xguru:fetch-articles-done');
  assert.ok(noOpDone && noOpDone.msg.ok === false && noOpDone.msg.reason === 'x_web_no_op');
});
