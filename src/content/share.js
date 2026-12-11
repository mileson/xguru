/*
 * 分享卡片：用 Canvas 画一张数据海报（带回流应用商店的二维码），
 * 在页面中央弹窗预览，支持「发布到 X」（自动打开 X 发帖框、附上图片和文案，由用户自己点发布）与「保存到本地」。
 */
(function (root) {
  'use strict';

  // 上架后把正式扩展 ID 填在这里；留空时用当前扩展 ID（本地加载的开发版 ID 与商店版不同）
  const STORE_ID = 'pbnggceodeakkmobobkkghmcdcjcdolb';
  const W = 1080;
  const H = 1350;
  const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif';
  const BLUE = '#1d9bf0';
  const INK = '#0f1419';
  const MUTE = '#536471';
  const LINE = '#eff3f4';

  const V = () => (root.XP && root.XP.view) || (typeof require === 'function' ? require('./view.js') : null);
  const L = (zh, en) => V().L(zh, en);

  function extId() {
    const storeId = (V() && V().STORE_ID) || STORE_ID;
    if (storeId) return storeId;
    try {
      return chrome.runtime.id || '';
    } catch (e) {
      return '';
    }
  }
  function storeUrl(source) {
    return `https://chromewebstore.google.com/detail/${extId()}?utm_source=${source}`;
  }
  function moodIconUrl(id) {
    try {
      return chrome.runtime.getURL(`icons/mood-${id}.png`);
    } catch (e) {
      return '';
    }
  }

  /* ---------- 数据 ---------- */

  function collect(m) {
    const e = m.earnings;
    const ne = e && e.nextEst;
    const s = m.sincePayout;
    const topPosts = (m.top || []).slice(0, 3).map((p) => ({ text: p.text, impressions: p.impressions }));
    return {
      handle: m.handle,
      displayName: m.displayName || null,
      avatar: m.avatar,
      followers: m.followers != null ? m.followers : null,
      verifiedFollowers: m.verifiedFollowers != null ? m.verifiedFollowers : (m.progress && m.progress.followers && m.progress.followers.current != null ? m.progress.followers.current : null),
      enrolled: !!(m.isEnrolled && e && (e.total != null || (m.payouts && m.payouts.length))),
      total: e ? e.total : null,
      next: e ? e.next : null,
      nextEst: ne && ne.est ? ne.est.mid : null,
      payouts: (m.payouts || []).slice(0, 3).reverse(),
      periodVerified: s ? s.verified : m.trend ? m.trend.sum : null,
      share: s ? s.share : null,
      trend: m.trend,
      spark: m.spark,
      progress: m.progress,
      showProgress: m.showThresholdProgress,
      top: topPosts[0] || null,
      topPosts,
      range: m.settings.range,
      dataTo: m.dataTo,
      now: m.now,
    };
  }

  /** 填入 X 发帖框的多组分享文案模板：先站在用户视角晒数据，最后顺带推荐安装 */
  function postTemplates(d) {
    const V_ = V();
    const url = storeUrl('x_post');
    const joinEn = (arr) => (arr.length <= 1 ? arr[0] || '' : arr.length === 2 ? `${arr[0]} and ${arr[1]}` : `${arr.slice(0, -1).join(', ')}, and ${arr[arr.length - 1]}`);
    const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

    if (d.enrolled) {
      const hasTotal = d.total != null && Number.isFinite(d.total);
      const hasViews = d.periodVerified != null && Number.isFinite(d.periodVerified) && d.periodVerified > 0;
      const hasNext = d.nextEst != null && Number.isFinite(d.nextEst);
      const total = hasTotal ? V_.fmtMoney(d.total, 0) : null;
      const views = hasViews ? V_.fmtCount(d.periodVerified) : null;
      const next = hasNext ? V_.fmtMoney(d.nextEst, 0) : null;

      // 1) 天塌了体（默认）
      const zhShockRest = [];
      if (hasViews) zhShockRest.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhShockRest.push(`下一笔内容奖励预估还有 ${next}`);
      const zhShock = hasTotal
        ? `😭 天塌了，我的近期 X 收益，竟然累计已经拿到 ${total} 了${zhShockRest.length ? `，${zhShockRest.join('，')}` : ''}。`
        : zhShockRest.length
          ? `😭 天塌了，我的近期 X 收益，${zhShockRest.join('，')}。`
          : '😭 天塌了，刚看了下我最近的 X 收益数据。';

      const enShockParts = [];
      if (hasTotal) enShockParts.push(`hit ${total} total`);
      if (hasViews) enShockParts.push(`${hasTotal ? '' : 'hit '}${views} verified views this period`);
      if (hasNext) enShockParts.push(`${!hasTotal && !hasViews ? 'has ' : ''}est. ${next} coming next payout`);
      const enShock = enShockParts.length
        ? `😭 No way, my X Creator Rewards already ${joinEn(enShockParts)}.`
        : '😭 No way, just checked my latest X Creator Rewards numbers.';

      // 2) 直接晒数
      const zhFlexParts = [];
      if (hasTotal) zhFlexParts.push(`累计已经拿到 ${total} 了`);
      if (hasViews) zhFlexParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhFlexParts.push(`下一笔内容奖励预估还有 ${next}`);
      const zhFlex = zhFlexParts.length ? `晒一下我最近的 X 收益，${zhFlexParts.join('，')}。` : '晒一下我最近的 X 收益数据。';

      const enFlexParts = [];
      if (hasTotal) enFlexParts.push(`earned ${total} so far`);
      if (hasViews) enFlexParts.push(`${views} verified views this period`);
      if (hasNext) enFlexParts.push(`est. ${next} coming on the next payout`);
      const enFlex = enFlexParts.length ? `Sharing my latest X numbers. ${cap(joinEn(enFlexParts))}.` : 'Sharing my latest X Creator Rewards numbers.';

      // 3) 轻松凡尔赛
      const zhHumbleParts = [];
      if (hasTotal) zhHumbleParts.push(`累计已经拿到 ${total} 了`);
      if (hasViews) zhHumbleParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhHumbleParts.push(`下一笔预估还有 ${next}`);
      const zhHumble = zhHumbleParts.length
        ? `平时也就是在 X 上随手发发内容，刚看了一眼${zhHumbleParts.join('，')}，咖啡钱算是稳了。`
        : '平时也就是在 X 上随手发发内容，刚看了一眼最近的收益数据还挺惊喜。';

      const enHumbleParts = [];
      if (hasTotal) enHumbleParts.push(`at ${total} earned`);
      if (hasViews) enHumbleParts.push(`${hasTotal ? '' : 'hit '}${views} verified views this period`);
      if (hasNext) enHumbleParts.push(`${!hasTotal && !hasViews ? 'seeing ' : ''}est. ${next} coming next payout`);
      const enHumble = enHumbleParts.length
        ? `Just posting on X for fun and somehow already ${joinEn(enHumbleParts)}.`
        : 'Just posting on X for fun and the latest Creator Rewards numbers surprised me.';

      // 4) 阶段打卡
      const zhMileParts = [];
      if (hasTotal) zhMileParts.push(`累计收益来到 ${total}`);
      if (hasViews) zhMileParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhMileParts.push(`下一笔内容奖励预估 ${next}`);
      const zhMile = zhMileParts.length
        ? `做 X 内容的一小步记录，${zhMileParts.join('，')}，继续稳定输出。`
        : '做 X 内容的一小步记录，晒一下最近的收益进展，继续稳定输出。';

      const enMileParts = [];
      if (hasTotal) enMileParts.push(`${total} total earned`);
      if (hasViews) enMileParts.push(`${views} verified views this period`);
      if (hasNext) enMileParts.push(`est. ${next} for the next payout`);
      const enMile = enMileParts.length
        ? `Quick X creator check-in. Reached ${joinEn(enMileParts)}. Keeping at it.`
        : 'Quick X creator check-in. Sharing my latest Creator Rewards progress.';

      // 5) 太夸张了 😱
      const zhOmgParts = [];
      if (hasTotal) zhOmgParts.push(`累计竟然已经拿到 ${total} 了`);
      if (hasViews) zhOmgParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhOmgParts.push(`下一笔预估还有 ${next}`);
      const zhOmg = zhOmgParts.length
        ? `😱 太夸张了，刚看了眼我最近的 X 收益，${zhOmgParts.join('，')}。`
        : '😱 太夸张了，刚看了眼我最近的 X 收益数据。';

      const enOmgParts = [];
      if (hasTotal) enOmgParts.push(`hit ${total} total`);
      if (hasViews) enOmgParts.push(`${hasTotal ? '' : 'hit '}${views} verified views this period`);
      if (hasNext) enOmgParts.push(`${!hasTotal && !hasViews ? 'see ' : ''}est. ${next} next payout`);
      const enOmg = enOmgParts.length
        ? `😱 Wild numbers. Just checked my X earnings and ${joinEn(enOmgParts)}.`
        : '😱 Wild numbers. Just checked my latest X Creator Rewards.';

      // 6) 我惊呆了 🤯
      const zhMindParts = [];
      if (hasTotal) zhMindParts.push(`累计收益已经进账 ${total}`);
      if (hasViews) zhMindParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhMindParts.push(`下一笔内容奖励预估还有 ${next}`);
      const zhMind = zhMindParts.length
        ? `🤯 我惊呆了，发 X 真能拿到这个数，${zhMindParts.join('，')}。`
        : '🤯 我惊呆了，刚看了下我最近的 X 收益数据。';

      const enMindParts = [];
      if (hasTotal) enMindParts.push(`${total} earned so far`);
      if (hasViews) enMindParts.push(`${views} verified views this period`);
      if (hasNext) enMindParts.push(`est. ${next} next payout`);
      const enMind = enMindParts.length
        ? `🤯 Mind blown that posting on X adds up like this. ${cap(joinEn(enMindParts))}.`
        : '🤯 Mind blown by my latest X Creator Rewards numbers.';

      // 7) 绝了体 😅
      const zhSpeechParts = [];
      if (hasTotal) zhSpeechParts.push(`累计已经拿到 ${total} 了`);
      if (hasViews) zhSpeechParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhSpeechParts.push(`下一笔预估还有 ${next}`);
      const zhSpeech = zhSpeechParts.length
        ? `😅 绝了，没想到最近 X 的收益涨得这么快，${zhSpeechParts.join('，')}。`
        : '😅 绝了，刚看了一眼我最近的 X 收益数据。';

      const enSpeechParts = [];
      if (hasTotal) enSpeechParts.push(`already ${total} earned`);
      if (hasViews) enSpeechParts.push(`${views} verified views this period`);
      if (hasNext) enSpeechParts.push(`est. ${next} next`);
      const enSpeech = enSpeechParts.length
        ? `😅 Did not expect my X payouts to grow this fast. ${cap(joinEn(enSpeechParts))}.`
        : '😅 Did not expect my latest X Creator Rewards to look like this.';

      // 8) 冲起来 🔥
      const zhHypeParts = [];
      if (hasTotal) zhHypeParts.push(`累计已经拿到 ${total}`);
      if (hasViews) zhHypeParts.push(`这期蓝V曝光 ${views}`);
      if (hasNext) zhHypeParts.push(`下一笔内容奖励预估 ${next}`);
      const zhHype = zhHypeParts.length
        ? `🔥 太牛了，这波 X 收益直接起飞，${zhHypeParts.join('，')}，继续冲！`
        : '🔥 太牛了，这波 X 收益直接起飞，继续冲！';

      const enHypeParts = [];
      if (hasTotal) enHypeParts.push(`${total} earned so far`);
      if (hasViews) enHypeParts.push(`${views} verified views this period`);
      if (hasNext) enHypeParts.push(`est. ${next} next payout`);
      const enHype = enHypeParts.length
        ? `🔥 Let's go, my X earnings are taking off. ${cap(joinEn(enHypeParts))}.`
        : "🔥 Let's go, my X Creator Rewards are taking off.";

      return [
        {
          id: 'shock',
          label: L('天塌了体', 'Plot twist'),
          iconPath: 'icons/mood-shock.png',
          icon: moodIconUrl('shock'),
          text: L(
            `${zhShock}\n\n如果你也想随时看自己的 X 收益预估和爆款数据，也可以装个蓝V大神试试\n${url}`,
            `${enShock}\n\nIf you want to track your own payout estimates and top posts, install XGuru and give it a try\n${url}`,
          ),
        },
        {
          id: 'flex',
          label: L('直接晒数', 'Straight flex'),
          iconPath: 'icons/mood-flex.png',
          icon: moodIconUrl('flex'),
          text: L(
            `${zhFlex}\n\n如果你也想随时看自己的 X 收益预估和爆款数据，也可以装个蓝V大神试试\n${url}`,
            `${enFlex}\n\nIf you want to track your own payout estimates and top posts, install XGuru and give it a try\n${url}`,
          ),
        },
        {
          id: 'humble',
          label: L('轻松凡尔赛', 'Humblebrag'),
          iconPath: 'icons/mood-humble.png',
          icon: moodIconUrl('humble'),
          text: L(
            `${zhHumble}\n\n想顺手看下自己能分多少的话，也可以装个蓝V大神试试\n${url}`,
            `${enHumble}\n\nIf you're curious what your own payouts and top posts look like, install XGuru and try it out\n${url}`,
          ),
        },
        {
          id: 'milestone',
          label: L('阶段打卡', 'Milestone'),
          iconPath: 'icons/mood-milestone.png',
          icon: moodIconUrl('milestone'),
          text: L(
            `${zhMile}\n\n也在认真做 X 账号的朋友，想实时追踪收益预估和爆款的话，可以装个蓝V大神试试\n${url}`,
            `${enMile}\n\nIf you're building on X and want live payout estimates and top post stats, install XGuru to try\n${url}`,
          ),
        },
        {
          id: 'omg',
          label: L('太夸张了', 'Unbelievable'),
          iconPath: 'icons/mood-omg.png',
          icon: moodIconUrl('omg'),
          text: L(
            `${zhOmg}\n\n如果你也想实时看自己的 X 收益预估和爆款数据，抓紧装个蓝V大神试试\n${url}`,
            `${enOmg}\n\nIf you want live payout estimates and top post tracking on X, install XGuru and try it\n${url}`,
          ),
        },
        {
          id: 'mindblown',
          label: L('我惊呆了', 'Mind blown'),
          iconPath: 'icons/mood-mindblown.png',
          icon: moodIconUrl('mindblown'),
          text: L(
            `${zhMind}\n\n想第一时间看清自己能分多少收益和哪条最爆，也可以装个蓝V大神试试\n${url}`,
            `${enMind}\n\nWant to see your own payout estimates and top posts live? Install XGuru to try\n${url}`,
          ),
        },
        {
          id: 'speechless',
          label: L('绝了体', 'No kidding'),
          iconPath: 'icons/mood-speechless.png',
          icon: moodIconUrl('speechless'),
          text: L(
            `${zhSpeech}\n\n如果你也想顺手看看自己的收益预估和爆款数据，也可以装个蓝V大神试试\n${url}`,
            `${enSpeech}\n\nIf you want to keep an eye on your own payout estimates and top posts, try XGuru\n${url}`,
          ),
        },
        {
          id: 'hype',
          label: L('冲起来', "Let's go"),
          iconPath: 'icons/mood-hype.png',
          icon: moodIconUrl('hype'),
          text: L(
            `${zhHype}\n\n也在冲 X 创作者收益的朋友，想实时盯着预估金额和爆款的话，可以装个蓝V大神试试\n${url}`,
            `${enHype}\n\nIf you're pushing X Creator Rewards too and want live payout tracking, try XGuru\n${url}`,
          ),
        },
      ];
    }

    const views7 = d.trend && Number.isFinite(d.trend.sum) && d.trend.sum > 0 ? V_.fmtCount(d.trend.sum) : null;
    const pct = d.showProgress && d.progress && d.progress.impressions && d.progress.impressions.pct != null
      ? Math.round(d.progress.impressions.pct * 100)
      : null;

    let zhShock = '😭 天塌了，刚看了下我最近的 X 账号数据。';
    if (views7 && pct != null) zhShock = `😭 天塌了，我近 7 天的 X 蓝V曝光竟然涨了 ${views7}，内容奖励门槛已经完成 ${pct}% 了。`;
    else if (views7) zhShock = `😭 天塌了，我近 7 天的 X 蓝V曝光竟然涨了 ${views7}。`;
    else if (pct != null) zhShock = `😭 天塌了，我的 X 内容奖励门槛竟然已经完成 ${pct}% 了。`;

    let enShock = '😭 No way, just checked my latest X stats.';
    if (views7 && pct != null) enShock = `😭 No way, I picked up ${views7} verified views in 7 days and I'm already ${pct}% to the Creator Rewards goal.`;
    else if (views7) enShock = `😭 No way, I picked up ${views7} verified views on X in the last 7 days.`;
    else if (pct != null) enShock = `😭 No way, I'm already ${pct}% of the way to the X Creator Rewards goal.`;

    let zhFlex = '晒一下我最近的 X 账号数据。';
    if (views7 && pct != null) zhFlex = `晒一下我近 7 天的 X 数据，蓝V曝光涨了 ${views7}，内容奖励门槛已经完成 ${pct}% 了。`;
    else if (views7) zhFlex = `晒一下我近 7 天的 X 数据，蓝V曝光涨了 ${views7}。`;
    else if (pct != null) zhFlex = `晒一下我最近的 X 进度，内容奖励门槛已经完成 ${pct}% 了。`;

    let enFlex = 'Sharing my latest X stats.';
    if (views7 && pct != null) enFlex = `My last 7 days on X. Picked up ${views7} verified views, now ${pct}% of the way to the Creator Rewards goal.`;
    else if (views7) enFlex = `My last 7 days on X. Picked up ${views7} verified views.`;
    else if (pct != null) enFlex = `My X progress lately. Now ${pct}% of the way to the Creator Rewards goal.`;

    let zhHumble = '平时也就是在 X 上随手发发，刚看了下最近的数据走势还不错。';
    if (views7 && pct != null) zhHumble = `平时也就是在 X 上随手发发，没想到近 7 天蓝V曝光涨了 ${views7}，内容奖励门槛不知不觉都完成 ${pct}% 了。`;
    else if (views7) zhHumble = `平时也就是在 X 上随手发发，没想到近 7 天蓝V曝光就涨了 ${views7}。`;
    else if (pct != null) zhHumble = `平时也就是在 X 上随手发发，内容奖励门槛不知不觉都完成 ${pct}% 了。`;

    let enHumble = 'Just posting on X like usual and the recent numbers look better than expected.';
    if (views7 && pct != null) enHumble = `Just posting on X like usual and somehow added ${views7} verified views in 7 days, already ${pct}% to the Creator Rewards goal.`;
    else if (views7) enHumble = `Just posting on X like usual and somehow added ${views7} verified views in 7 days.`;
    else if (pct != null) enHumble = `Just posting on X like usual and somehow already ${pct}% of the way to Creator Rewards.`;

    let zhMile = '做 X 账号的阶段打卡，晒一下最近的数据，继续稳定输出。';
    if (views7 && pct != null) zhMile = `做 X 账号的阶段打卡，近 7 天蓝V曝光 +${views7}，内容奖励门槛推进到 ${pct}% 了，离开通又近一步。`;
    else if (views7) zhMile = `做 X 账号的阶段打卡，近 7 天蓝V曝光 +${views7}，继续稳定输出。`;
    else if (pct != null) zhMile = `做 X 账号的阶段打卡，内容奖励门槛推进到 ${pct}% 了，离开通又近一步。`;

    let enMile = 'Quick X creator check-in. Sharing my latest account stats and keeping at it.';
    if (views7 && pct != null) enMile = `Quick X creator check-in. Added ${views7} verified views in 7 days, now ${pct}% of the way to Creator Rewards. Getting closer.`;
    else if (views7) enMile = `Quick X creator check-in. Added ${views7} verified views in the last 7 days. Keeping at it.`;
    else if (pct != null) enMile = `Quick X creator check-in. Now ${pct}% of the way to Creator Rewards. Getting closer.`;

    let zhOmg = '😱 太夸张了，刚看了眼我最近的 X 账号数据。';
    if (views7 && pct != null) zhOmg = `😱 太夸张了，我近 7 天的 X 蓝V曝光竟然冲到了 ${views7}，内容奖励门槛已经完成 ${pct}% 了。`;
    else if (views7) zhOmg = `😱 太夸张了，我近 7 天的 X 蓝V曝光竟然冲到了 ${views7}。`;
    else if (pct != null) zhOmg = `😱 太夸张了，我的 X 内容奖励门槛已经完成 ${pct}% 了。`;

    let enOmg = '😱 Wild numbers. Just checked my latest X stats.';
    if (views7 && pct != null) enOmg = `😱 Wild numbers. Hit ${views7} verified views in the last 7 days, already ${pct}% of the way to X Creator Rewards.`;
    else if (views7) enOmg = `😱 Wild numbers. Hit ${views7} verified views on X in the last 7 days.`;
    else if (pct != null) enOmg = `😱 Wild numbers. Already ${pct}% of the way to X Creator Rewards.`;

    let zhMind = '🤯 我惊呆了，刚看了下我最近的 X 账号数据。';
    if (views7 && pct != null) zhMind = `🤯 我惊呆了，近 7 天 X 蓝V曝光直接涨了 ${views7}，内容奖励门槛已经推进到 ${pct}% 了。`;
    else if (views7) zhMind = `🤯 我惊呆了，近 7 天 X 蓝V曝光直接涨了 ${views7}。`;
    else if (pct != null) zhMind = `🤯 我惊呆了，X 内容奖励门槛已经推进到 ${pct}% 了。`;

    let enMind = '🤯 Mind blown by my latest X account stats.';
    if (views7 && pct != null) enMind = `🤯 Mind blown by the momentum. ${views7} verified views in 7 days and already ${pct}% to X Creator Rewards.`;
    else if (views7) enMind = `🤯 Mind blown by the momentum. ${views7} verified views on X in the last 7 days.`;
    else if (pct != null) enMind = `🤯 Mind blown by the momentum. Already ${pct}% of the way to X Creator Rewards.`;

    let zhSpeech = '😅 绝了，刚看了下最近 X 账号的曝光表现。';
    if (views7 && pct != null) zhSpeech = `😅 绝了，没想到近 7 天蓝V曝光一下涨了 ${views7}，内容奖励门槛不知不觉已经 ${pct}% 了。`;
    else if (views7) zhSpeech = `😅 绝了，没想到近 7 天蓝V曝光一下涨了 ${views7}。`;
    else if (pct != null) zhSpeech = `😅 绝了，内容奖励门槛不知不觉已经完成 ${pct}% 了。`;

    let enSpeech = '😅 Did not expect my recent X numbers to look like this.';
    if (views7 && pct != null) enSpeech = `😅 Did not expect this jump. ${views7} verified views in 7 days and already ${pct}% of the way to Creator Rewards.`;
    else if (views7) enSpeech = `😅 Did not expect this jump. Picked up ${views7} verified views on X in 7 days.`;
    else if (pct != null) enSpeech = `😅 Did not expect this jump. Already ${pct}% of the way to X Creator Rewards.`;

    let zhHype = '🔥 太牛了，这波 X 账号数据直接起飞，继续冲！';
    if (views7 && pct != null) zhHype = `🔥 太牛了，近 7 天蓝V曝光直接冲了 +${views7}，内容奖励门槛已经完成 ${pct}% 了，继续冲！`;
    else if (views7) zhHype = `🔥 太牛了，近 7 天蓝V曝光直接冲了 +${views7}，继续冲！`;
    else if (pct != null) zhHype = `🔥 太牛了，内容奖励门槛已经完成 ${pct}% 了，继续冲！`;

    let enHype = "🔥 Let's go, my X stats are picking up fast.";
    if (views7 && pct != null) enHype = `🔥 Let's go, +${views7} verified views in the last 7 days and ${pct}% of the way to X Creator Rewards.`;
    else if (views7) enHype = `🔥 Let's go, +${views7} verified views on X in the last 7 days.`;
    else if (pct != null) enHype = `🔥 Let's go, already ${pct}% of the way to X Creator Rewards.`;

    return [
      {
        id: 'shock',
        label: L('天塌了体', 'Plot twist'),
        iconPath: 'icons/mood-shock.png',
        icon: moodIconUrl('shock'),
        text: L(
          `${zhShock}\n\n如果你也想随时看自己的蓝V曝光进度和爆款数据，也可以装个蓝V大神试试\n${url}`,
          `${enShock}\n\nIf you want to track your own verified views and top posts, install XGuru and give it a try\n${url}`,
        ),
      },
      {
        id: 'flex',
        label: L('直接晒数', 'Straight flex'),
        iconPath: 'icons/mood-flex.png',
        icon: moodIconUrl('flex'),
        text: L(
          `${zhFlex}\n\n如果你也想随时看自己的蓝V曝光进度和爆款数据，也可以装个蓝V大神试试\n${url}`,
          `${enFlex}\n\nIf you want to track your own verified views and top posts, install XGuru and give it a try\n${url}`,
        ),
      },
      {
        id: 'humble',
        label: L('轻松凡尔赛', 'Humblebrag'),
        iconPath: 'icons/mood-humble.png',
        icon: moodIconUrl('humble'),
        text: L(
          `${zhHumble}\n\n想顺手盯着自己离开通还差多少的话，也可以装个蓝V大神试试\n${url}`,
          `${enHumble}\n\nIf you're curious how close you are to qualifying, install XGuru and try it out\n${url}`,
        ),
      },
      {
        id: 'milestone',
        label: L('阶段打卡', 'Milestone'),
        iconPath: 'icons/mood-milestone.png',
        icon: moodIconUrl('milestone'),
        text: L(
          `${zhMile}\n\n也在冲内容奖励门槛的朋友，想实时看曝光进度和爆款的话，可以装个蓝V大神试试\n${url}`,
          `${enMile}\n\nIf you're working toward Creator Rewards and want live progress tracking, install XGuru to try\n${url}`,
        ),
      },
      {
        id: 'omg',
        label: L('太夸张了', 'Unbelievable'),
        iconPath: 'icons/mood-omg.png',
        icon: moodIconUrl('omg'),
        text: L(
          `${zhOmg}\n\n如果你也想随时盯着自己的蓝V曝光进度和爆款，抓紧装个蓝V大神试试\n${url}`,
          `${enOmg}\n\nIf you want to track your own verified views and top posts, install XGuru and try it\n${url}`,
        ),
      },
      {
        id: 'mindblown',
        label: L('我惊呆了', 'Mind blown'),
        iconPath: 'icons/mood-mindblown.png',
        icon: moodIconUrl('mindblown'),
        text: L(
          `${zhMind}\n\n想看清自己离开通收益还差多少和哪条最爆，也可以装个蓝V大神试试\n${url}`,
          `${enMind}\n\nWant to see how close you are to Creator Rewards live? Install XGuru to try\n${url}`,
        ),
      },
      {
        id: 'speechless',
        label: L('绝了体', 'No kidding'),
        iconPath: 'icons/mood-speechless.png',
        icon: moodIconUrl('speechless'),
        text: L(
          `${zhSpeech}\n\n如果你也想顺手看看自己的曝光进度和爆款数据，也可以装个蓝V大神试试\n${url}`,
          `${enSpeech}\n\nIf you want to keep an eye on your own progress and top posts, try XGuru\n${url}`,
        ),
      },
      {
        id: 'hype',
        label: L('冲起来', "Let's go"),
        iconPath: 'icons/mood-hype.png',
        icon: moodIconUrl('hype'),
        text: L(
          `${zhHype}\n\n也在冲 X 内容奖励门槛的朋友，想实时盯着进度和爆款的话，可以装个蓝V大神试试\n${url}`,
          `${enHype}\n\nIf you're pushing for Creator Rewards too and want live tracking, try XGuru\n${url}`,
        ),
      },
    ];
  }

  function orderTemplates(list, lastUsedId) {
    if (!lastUsedId) return list.map((t) => Object.assign({}, t, { recent: false }));
    const idx = list.findIndex((t) => t.id === lastUsedId);
    if (idx < 0) return list.map((t) => Object.assign({}, t, { recent: false }));
    const hit = Object.assign({}, list[idx], { recent: true });
    return [hit, ...list.filter((_, i) => i !== idx).map((t) => Object.assign({}, t, { recent: false }))];
  }

  async function loadLastTemplateId() {
    try {
      if (root.XP && root.XP.store && root.XP.store.loadSettings) {
        const s = await root.XP.store.loadSettings();
        return s.lastShareTemplate || null;
      }
      const r = await chrome.storage.local.get('settings');
      return (r && r.settings && r.settings.lastShareTemplate) || null;
    } catch (e) {
      return null;
    }
  }

  async function saveLastTemplateId(id) {
    if (!id) return;
    try {
      if (root.XP && root.XP.store && root.XP.store.saveSettings) {
        await root.XP.store.saveSettings({ lastShareTemplate: id });
        return;
      }
      const r = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: Object.assign({}, (r && r.settings) || {}, { lastShareTemplate: id }) });
    } catch (e) { /* 忽略非扩展环境 */ }
  }

  function postText(d, tplId) {
    const list = postTemplates(d);
    const hit = tplId ? list.find((t) => t.id === tplId) : null;
    return (hit || list[0]).text;
  }

  /* ---------- 绘制 ---------- */

  async function loadBitmap(url) {
    if (!url) return null;
    try {
      const r = await fetch(url, { credentials: 'omit' });
      if (!r.ok) return null;
      return await createImageBitmap(await r.blob());
    } catch (e) {
      return null;
    }
  }

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function font(g, size, weight) {
    g.font = `${weight || 400} ${size}px ${FONT}`;
  }
  function fitText(g, text, maxW) {
    if (g.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function wrapLines(g, text, maxW, maxLines) {
    const chars = [...String(text || '')];
    const lines = [];
    let cur = '';
    for (const ch of chars) {
      if (ch === '\n') { lines.push(cur); cur = ''; continue; }
      if (g.measureText(cur + ch).width > maxW && cur) {
        lines.push(cur);
        cur = ch;
      } else cur += ch;
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      lines[maxLines - 1] = fitText(g, lines[maxLines - 1] + '…', maxW);
    }
    return lines;
  }
  function verifiedBadge(g, cx, cy, r) {
    g.save();
    g.fillStyle = BLUE;
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16;
      const rad = i % 2 ? r * 0.86 : r;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = r * 0.22;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - r * 0.38, cy + r * 0.02);
    g.lineTo(cx - r * 0.1, cy + r * 0.3);
    g.lineTo(cx + r * 0.42, cy - r * 0.3);
    g.stroke();
    g.restore();
  }
  function shadowCard(g, x, y, w, h, r) {
    g.save();
    g.shadowColor = 'rgba(15, 20, 25, 0.05)';
    g.shadowBlur = 28;
    g.shadowOffsetY = 8;
    g.fillStyle = '#fff';
    rr(g, x, y, w, h, r);
    g.fill();
    g.restore();
    g.save();
    g.strokeStyle = '#e6ecef';
    g.lineWidth = 1.5;
    rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r - 0.75);
    g.stroke();
    g.restore();
  }

  function posterMetrics(d) {
    const topPosts = Array.isArray(d.topPosts) ? d.topPosts.slice(0, 3) : (d.top ? [d.top] : []);
    const ty = 950;
    const rowH = 68;
    const th = topPosts.length ? 90 + topPosts.length * rowH + 16 : 0;
    const qy = topPosts.length ? ty + th + 34 : 956;
    const qs = 140;
    return { topPosts, ty, rowH, th, qy, qs, width: W, height: qy + qs + 44 };
  }

  async function draw(d) {
    const V_ = V();
    const { topPosts, ty, rowH, th, qy, qs, width, height: canvasH } = posterMetrics(d);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = canvasH;
    const g = c.getContext('2d');
    const [avatar, logo] = await Promise.all([
      loadBitmap(d.avatar),
      loadBitmap((() => { try { return chrome.runtime.getURL('icons/icon128.png'); } catch (e) { return null; } })()),
    ]);

    // 背景：与主面板卡片一致的简约质感浅灰（--soft: #f7f9f9）
    g.fillStyle = '#f7f9f9';
    g.fillRect(0, 0, W, canvasH);

    // 顶部：头像、@handle、第二行蓝V大神/XGuru标签
    const ax = 72, ay = 72, as = 104;
    g.save();
    g.beginPath();
    g.arc(ax + as / 2, ay + as / 2, as / 2, 0, Math.PI * 2);
    g.closePath();
    g.fillStyle = '#cfe8fc';
    g.fill();
    g.clip();
    if (avatar) g.drawImage(avatar, ax, ay, as, as);
    else {
      g.fillStyle = BLUE;
      font(g, 46, 800);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText((d.displayName || d.handle || '?').slice(0, 1).toUpperCase(), ax + as / 2, ay + as / 2 + 2);
    }
    g.restore();
    g.save();
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(ax + as / 2, ay + as / 2, as / 2, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    const hasFollowers = d.followers != null || d.verifiedFollowers != null;
    const nameY = hasFollowers ? 114 : 138;

    // 先测算第一行右侧品牌称号标签宽度，避免昵称过长时重叠
    font(g, 23, 700);
    const brand = V_.brandName();
    const bh = 42;
    const iconSize = 26;
    const bw = 9 + iconSize + 7 + g.measureText(brand).width + 16;

    // 第一行：昵称 + 蓝V大神/XGuru 标签（去掉独立蓝V对勾）
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = INK;
    font(g, 42, 800);
    const headerName = d.displayName || (d.handle ? '@' + d.handle : '');
    const maxNameW = Math.max(200, W - 72 - 204 - 18 - bw);
    const handleLabel = fitText(g, headerName, maxNameW);
    g.fillText(handleLabel, 204, nameY);
    const nameW = g.measureText(handleLabel).width;

    const bx = 204 + nameW + 18;
    const by = nameY - 36;
    g.save();
    g.fillStyle = 'rgba(29, 155, 240, 0.13)';
    rr(g, bx, by, bw, bh, bh / 2);
    g.fill();
    g.restore();
    if (logo) g.drawImage(logo, bx + 9, by + (bh - iconSize) / 2, iconSize, iconSize);
    else verifiedBadge(g, bx + 9 + iconSize / 2, by + bh / 2, 12);
    g.fillStyle = BLUE;
    g.textBaseline = 'middle';
    font(g, 23, 700);
    g.fillText(brand, bx + 9 + iconSize + 7, by + bh / 2 + 1);

    // 第二行：粉丝数据左对齐起始于 x = 204
    if (hasFollowers) {
      let fx = 204;
      const midY = 154;
      if (d.followers != null) {
        const fNum = Math.round(d.followers).toLocaleString('en-US');
        font(g, 26, 700);
        g.fillStyle = INK;
        g.fillText(fNum, fx, midY);
        fx += g.measureText(fNum).width;
        const fUnit = L(' 粉丝', ' followers');
        font(g, 24, 500);
        g.fillStyle = MUTE;
        g.fillText(fUnit, fx, midY);
        fx += g.measureText(fUnit).width;
      }
      if (d.followers != null && d.verifiedFollowers != null) {
        const sep = '  ·  ';
        font(g, 24, 500);
        g.fillStyle = MUTE;
        g.fillText(sep, fx, midY);
        fx += g.measureText(sep).width;
      }
      if (d.verifiedFollowers != null) {
        verifiedBadge(g, fx + 11, midY - 1, 11);
        fx += 28;
        const vNum = Math.round(d.verifiedFollowers).toLocaleString('en-US');
        font(g, 26, 700);
        g.fillStyle = BLUE;
        g.fillText(vNum, fx, midY);
        fx += g.measureText(vNum).width;
        const vUnit = L(' 蓝 V 粉丝', ' verified');
        font(g, 24, 500);
        g.fillStyle = MUTE;
        g.fillText(vUnit, fx, midY);
      }
    }
    g.textBaseline = 'alphabetic';

    // 主卡片
    const cx = 60, cy = 230, cw = W - 120, ch = 690;
    shadowCard(g, cx, cy, cw, ch, 44);
    const px = cx + 56;
    if (d.enrolled) {
      g.fillStyle = MUTE;
      font(g, 30, 600);
      g.fillText(L('累计内容奖励收益', 'Total Creator Rewards earned'), px, cy + 82);
      g.fillStyle = INK;
      font(g, 112, 800);
      g.fillText(V_.fmtMoney(d.total), px - 4, cy + 200);

      // 柱状图：往期发放 + 下次预估（虚线）
      const bars = d.payouts.map((p) => ({ amt: p.amount, label: V_.fmtMoney(p.amount, 0), date: V_.fmtDay(p.date), kind: 'past' }));
      if (d.nextEst != null) bars.push({ amt: d.nextEst, label: V_.fmtMoney(d.nextEst, 0), date: V_.fmtDay(d.next), kind: 'next' });
      const top = cy + 250, base = cy + 470, colW = 150;
      const max = Math.max(1, ...bars.map((b) => b.amt));
      const gap = bars.length > 1 ? Math.min(90, (cw - 112 - colW * bars.length) / (bars.length - 1)) : 0;
      const startX = px + (cw - 112 - (colW * bars.length + gap * (bars.length - 1))) / 2;
      bars.forEach((b, i) => {
        const x = startX + i * (colW + gap);
        const h = Math.max(16, ((base - top - 56) * b.amt) / max);
        const y = base - h;
        if (b.kind === 'next') {
          g.fillStyle = 'rgba(29,155,240,0.12)';
          rr(g, x, y, colW, h, 18);
          g.fill();
          g.save();
          g.setLineDash([12, 9]);
          g.strokeStyle = BLUE;
          g.lineWidth = 3.5;
          rr(g, x + 1.5, y + 1.5, colW - 3, h - 3, 17);
          g.stroke();
          g.restore();
        } else {
          g.fillStyle = '#d6dee3';
          rr(g, x, y, colW, h, 18);
          g.fill();
        }
        g.textAlign = 'center';
        g.fillStyle = b.kind === 'next' ? BLUE : INK;
        font(g, 34, 800);
        g.fillText(b.label, x + colW / 2, y - 18);
        g.fillStyle = b.kind === 'next' ? INK : MUTE;
        font(g, 26, b.kind === 'next' ? 800 : 500);
        g.fillText(b.kind === 'next' ? L(`${b.date} 预估`, `${b.date} est.`) : b.date, x + colW / 2, base + 40);
        g.textAlign = 'left';
      });

      // 三项指标
      const sy = cy + 560;
      g.strokeStyle = LINE;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(px, sy - 34);
      g.lineTo(cx + cw - 56, sy - 34);
      g.stroke();
      const colWd = (cw - 112) / 3;
      const avg = 0.1;
      const ratio = d.share != null ? d.share / avg : null;
      const stats = [
        [L('下次预估', 'Next payout est.'), d.nextEst != null ? V_.fmtMoney(d.nextEst, 0) : '—', BLUE],
        [L('本期蓝V曝光', 'Verified views'), V_.fmtCount(d.periodVerified), INK],
        [L('蓝V占比', 'Verified share'), d.share != null ? Math.round(d.share * 100) + '%' : '—', INK,
          ratio != null ? `×${ratio.toFixed(1)}` : '', ratio != null && ratio < 1],
      ];
      stats.forEach(([k, v, col, sub, muted], i) => {
        const x = px + i * colWd;
        if (i) {
          g.strokeStyle = LINE;
          g.beginPath();
          g.moveTo(x - 20, sy - 6);
          g.lineTo(x - 20, sy + 86);
          g.stroke();
        }
        g.fillStyle = MUTE;
        font(g, 26, 500);
        g.fillText(k, x, sy + 10);
        g.fillStyle = col;
        font(g, 52, 800);
        g.fillText(v, x, sy + 72);
        if (sub) {
          const vw = g.measureText(v).width;
          font(g, 22, 700);
          const tw = g.measureText(sub).width + 20;
          const bx = x + vw + 12;
          const by = sy + 36;
          const bh = 36;
          g.fillStyle = muted ? 'rgba(83,100,113,0.10)' : 'rgba(0,186,124,0.12)';
          rr(g, bx, by, tw, bh, bh / 2);
          g.fill();
          g.fillStyle = muted ? MUTE : '#00a36c';
          g.textBaseline = 'middle';
          g.fillText(sub, bx + 10, by + bh / 2 + 1);
          g.textBaseline = 'alphabetic';
        }
      });
    } else {
      // 未开通：近 7 天蓝V曝光 + 走势 + 达标进度
      g.fillStyle = MUTE;
      font(g, 30, 600);
      g.fillText(L('近 7 天蓝V曝光', 'Verified views · last 7 days'), px, cy + 82);
      g.fillStyle = INK;
      font(g, 112, 800);
      g.fillText('+' + V_.fmtCount(d.trend ? d.trend.sum : 0), px - 4, cy + 200);
      const sp = d.spark || [];
      if (sp.length > 1) {
        const x0 = px, x1 = cx + cw - 56, y0 = cy + 250, y1 = cy + 440;
        const mx = Math.max(...sp, 1);
        const pts = sp.map((v, i) => [x0 + ((x1 - x0) * i) / (sp.length - 1), y1 - ((y1 - y0) * v) / mx]);
        const fill = g.createLinearGradient(0, y0, 0, y1);
        fill.addColorStop(0, 'rgba(29,155,240,0.25)');
        fill.addColorStop(1, 'rgba(29,155,240,0)');
        g.beginPath();
        g.moveTo(pts[0][0], y1);
        pts.forEach((p) => g.lineTo(p[0], p[1]));
        g.lineTo(pts[pts.length - 1][0], y1);
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.strokeStyle = BLUE;
        g.lineWidth = 5;
        g.lineJoin = 'round';
        g.stroke();
      }
      if (d.progress && d.showProgress) {
        const rows = [
          [L('90 天认证曝光', 'Verified views · 90d'), d.progress.impressions],
          [L('认证粉丝', 'Verified followers'), d.progress.followers],
        ];
        rows.forEach(([k, p], i) => {
          const y = cy + 510 + i * 84;
          g.fillStyle = MUTE;
          font(g, 26, 500);
          g.fillText(k, px, y);
          g.textAlign = 'right';
          g.fillStyle = INK;
          font(g, 26, 800);
          g.fillText(`${V_.fmtCount(p.current)} / ${V_.fmtCount(p.target)}`, cx + cw - 56, y);
          g.textAlign = 'left';
          g.fillStyle = LINE;
          rr(g, px, y + 18, cw - 112, 16, 8);
          g.fill();
          g.fillStyle = BLUE;
          rr(g, px, y + 18, Math.max(16, (cw - 112) * (p.pct || 0)), 16, 8);
          g.fill();
        });
      }
    }

    // 爆款卡片（最多 3 条，不足则按实际条数展示；右侧曝光数与左侧标题垂直居中对齐）
    if (topPosts.length) {
      shadowCard(g, cx, ty, cw, th, 36);
      font(g, 24, 800);
      const tag = L(`🔥 近 ${d.range} 天最爆`, topPosts.length > 1 ? `🔥 Top posts · ${d.range}d` : `🔥 Top post · ${d.range}d`);
      const tagW = g.measureText(tag).width + 32;
      g.fillStyle = 'rgba(245,179,1,0.16)';
      rr(g, px, ty + 26, tagW, 42, 21);
      g.fill();
      g.fillStyle = '#8a5a00';
      g.textBaseline = 'middle';
      g.fillText(tag, px + 16, ty + 47);

      const rankCols = ['#f5b301', '#8fa0b2', '#d4824a'];
      const rightX = cx + cw - 56;
      topPosts.forEach((item, i) => {
        const ry = ty + 88 + i * rowH;
        if (i > 0) {
          g.strokeStyle = LINE;
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(px, ry);
          g.lineTo(rightX, ry);
          g.stroke();
        }
        const midY = ry + rowH / 2;

        // 右侧曝光数 + 单位，与左侧标题垂直居中对齐
        const unit = L('曝光', 'views');
        const imp = V_.fmtCount(item.impressions);
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.fillStyle = MUTE;
        font(g, 22, 500);
        const unitW = g.measureText(unit).width;
        g.fillText(unit, rightX, midY + 2);
        g.fillStyle = BLUE;
        font(g, 32, 800);
        const numW = g.measureText(imp).width;
        g.fillText(imp, rightX - unitW - 8, midY);

        // 左侧名次圆标 + 单行标题
        const badgeR = 16;
        const badgeCx = px + badgeR;
        g.beginPath();
        g.arc(badgeCx, midY, badgeR, 0, Math.PI * 2);
        g.fillStyle = rankCols[i] || '#8fa0b2';
        g.fill();
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        font(g, 20, 800);
        g.fillText(String(i + 1), badgeCx, midY + 1);

        const tx = px + badgeR * 2 + 16;
        const maxTitleW = Math.max(120, rightX - numW - unitW - 8 - 24 - tx);
        const cleanText = String(item.text || '').replace(/\s+/g, ' ').trim();
        g.textAlign = 'left';
        g.fillStyle = INK;
        font(g, 28, 600);
        g.fillText(fitText(g, cleanText, maxTitleW), tx, midY);
      });
      g.textBaseline = 'alphabetic';
      g.textAlign = 'left';
    }

    // 底部：二维码回流应用商店
    const qx = W - 72 - qs;
    const matrix = root.XP.qr.encode(storeUrl('share_card'));
    shadowCard(g, qx - 12, qy - 12, qs + 24, qs + 24, 20);
    const n = matrix.length;
    const cell = qs / n;
    g.fillStyle = INK;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (matrix[y][x]) g.fillRect(qx + x * cell, qy + y * cell, Math.ceil(cell), Math.ceil(cell));
    const qrTextX = qx - 12 - 32;
    g.textAlign = 'right';
    g.fillStyle = INK;
    font(g, 34, 800);
    g.fillText(L('蓝V大神 · X 创作者收益助手', 'XGuru · X creator earnings tracker'), qrTextX, qy + 60);
    g.fillStyle = MUTE;
    font(g, 26, 500);
    g.fillText(L('扫码立即加入', 'Scan to join now'), qrTextX, qy + 106);
    g.textAlign = 'left';

    return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
  }

  /* ---------- 发布到 X ---------- */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeout) {
    const end = Date.now() + (timeout || 6000);
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  }

  function composerEditor() {
    const eds = [...document.querySelectorAll('[data-testid="tweetTextarea_0"]')];
    const byTestId = eds.find((e) => e.closest('[role="dialog"]'));
    if (byTestId) return byTestId;
    return document.querySelector('[role="dialog"] [role="textbox"][contenteditable="true"]') || null;
  }

  async function openComposer() {
    let ed = composerEditor();
    if (ed) return ed;
    const btn = document.querySelector(
      'a[data-testid="SideNav_NewTweet_Button"], a[href="/compose/post"], header a[aria-label="Post" i], header a[aria-label="发帖"]'
    );
    if (!btn) return null;
    btn.click();
    return waitFor(composerEditor, 6000);
  }

  function attachImage(scope, file) {
    const input = scope.querySelector('input[data-testid="fileInput"]') ||
      document.querySelector('input[data-testid="fileInput"]') ||
      scope.querySelector('input[type="file"][accept*="image"]') ||
      document.querySelector('input[type="file"][accept*="image"]');
    if (!input) return false;
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function insertText(editor, text) {
    editor.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }

  async function postToX(blob, text) {
    const file = new File([blob], `bluev-card-${Date.now()}.png`, { type: 'image/png' });
    const editor = await openComposer();
    if (editor) {
      const dialog = editor.closest('[role="dialog"]') || document;
      const head = text.split('\n')[0].slice(0, 8);
      if (!(editor.textContent || '').includes(head)) {
        insertText(editor, text);
        if (!(await waitFor(() => (editor.textContent || '').includes(head), 1500))) {
          editor.focus();
          document.execCommand('insertText', false, text);
        }
      }
      const attached = attachImage(dialog, file) && (await waitFor(() => dialog.querySelector('[data-testid="attachments"] img, [data-testid="attachments"] [style*="blob:"], img[src^="blob:"]'), 6000));
      const textOk = (editor.textContent || '').includes(head);
      if (attached && textOk) return { ok: true };
      return { ok: false, partial: true, attached: !!attached, textOk };
    }
    // 找不到发帖框：复制图片到剪贴板，并打开带文案的发帖页
    let copied = false;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      copied = true;
    } catch (e) { /* 剪贴板不可用时只带文案 */ }
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return { ok: false, intent: true, copied };
  }

  /* ---------- 弹窗 ---------- */

  const CSS = `
:host { all: initial; }
.bd { position: fixed; inset: 0; z-index: 2147483600; display: flex; align-items: center; justify-content: center;
  background: rgba(15, 20, 25, .58); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
  font: 14px/1.4 ${FONT}; color: #0f1419; animation: fade .18s ease; }
@keyframes fade { from { opacity: 0; } }
@keyframes pop { from { opacity: 0; transform: translateY(10px) scale(.98); } }
.dlg { width: min(820px, calc(100vw - 32px)); max-height: calc(100vh - 32px); display: flex; flex-direction: column; gap: 12px;
  background: #fff; border-radius: 22px; padding: 16px; box-sizing: border-box; box-shadow: 0 24px 60px rgba(0,0,0,.3); animation: pop .2s ease; }
.dk .dlg { background: #16181c; color: #e7e9ea; }
.hd { display: flex; align-items: center; justify-content: space-between; }
.tt { font-weight: 800; font-size: 16px; }
.x { width: 32px; height: 32px; border-radius: 50%; border: 0; background: transparent; color: inherit; font-size: 18px; cursor: pointer; }
.x:hover { background: rgba(15,20,25,.08); }
.dk .x:hover { background: rgba(255,255,255,.1); }
@keyframes ld-glow { from { background-position: 0% 50%; } to { background-position: 100% 50%; } }
@keyframes ld-spin { to { transform: rotate(360deg); } }
.main { flex: 1; min-height: 0; display: flex; gap: 16px; align-items: stretch; }
.pv { flex: 1; min-width: 0; min-height: 0; display: flex; justify-content: center; align-items: center; background: #eef1f3; border-radius: 16px; padding: 10px; box-sizing: border-box; overflow: hidden; }
.dk .pv { background: #202327; }
.pv-stage { position: relative; width: min(100%, calc((100vh - 176px) * var(--poster-w, 1080) / var(--poster-h, 1478))); aspect-ratio: var(--poster-w, 1080) / var(--poster-h, 1478); max-height: calc(100vh - 176px); border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(15,20,25,.08); }
.dk .pv-stage { box-shadow: 0 6px 22px rgba(0,0,0,.35); }
.pv img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: contain; border-radius: 12px; opacity: 0; transition: opacity .24s ease; }
.pv img.ready { opacity: 1; }
.ld { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: #f7f9f9; color: #536471; font-size: 13px; box-sizing: border-box; transition: opacity .24s ease; }
.dk .ld { background: #16181c; color: #8b98a5; }
.ld.out { opacity: 0; pointer-events: none; }
.ld-waves { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0; }
.ld-edge-blur { position: absolute; inset: 0; filter: blur(10px); opacity: .9; pointer-events: none; z-index: 1; }
.ld-edge { box-sizing: border-box; position: absolute; inset: 0; padding: 6px; border-radius: 12px; background: linear-gradient(115deg,#bc82f3,#f5b9ea,#8d9fff,#ff6778,#ffba71,#c686ff,#bc82f3); background-size: 300% 300%; -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; animation: ld-glow 4.5s linear infinite alternate; pointer-events: none; z-index: 1; }
.ld-edge-crisp { padding: 2px; opacity: .92; }
.ld-copy { position: relative; z-index: 2; display: inline-flex; align-items: center; gap: 8px; padding: 9px 15px; border-radius: 999px; background: rgba(255,255,255,.92); border: 1px solid rgba(15,20,25,.08); box-shadow: 0 4px 16px rgba(15,20,25,.08); color: #0f1419; font: 600 12px/1.3 ${FONT}; }
.dk .ld-copy { background: rgba(22,24,28,.88); border-color: rgba(255,255,255,.12); color: #e7e9ea; box-shadow: 0 6px 20px rgba(0,0,0,.35); }
.ld-spin { width: 14px; height: 14px; flex: none; border-radius: 50%; border: 2px solid rgba(29,155,240,.22); border-top-color: #1d9bf0; animation: ld-spin .8s linear infinite; box-sizing: border-box; }
@media (prefers-reduced-motion: reduce) { .ld-edge, .ld-spin { animation: none; } }
.side { width: 344px; flex: none; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
.side-hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.side-tt { font-size: 13px; font-weight: 700; color: #536471; }
.dk .side-tt { color: #8b98a5; }
.cp-btn { position: absolute; right: 10px; bottom: 10px; z-index: 2; border: 1px solid rgba(29,155,240,.28); background: rgba(255,255,255,.92); color: #1d9bf0; font: 600 12px/1.2 ${FONT}; cursor: pointer; padding: 5px 10px; border-radius: 10px; backdrop-filter: blur(6px); box-shadow: 0 2px 8px rgba(15,20,25,.08); transition: color .15s, background .15s, border-color .15s, transform .1s; }
.dk .cp-btn { background: rgba(22,24,28,.88); border-color: rgba(29,155,240,.34); box-shadow: 0 2px 10px rgba(0,0,0,.32); }
.cp-btn:hover { background: rgba(29,155,240,.12); border-color: rgba(29,155,240,.55); }
.dk .cp-btn:hover { background: rgba(29,155,240,.2); border-color: rgba(29,155,240,.6); }
.cp-btn:active { transform: scale(.97); }
.cp-btn.ok { color: #00a36c; border-color: rgba(0,186,124,.4); background: rgba(0,186,124,.14); }
.cp-btn.err { color: #c77700; border-color: rgba(199,119,0,.4); background: rgba(199,119,0,.14); }
.tpls { display: flex; flex-wrap: nowrap; gap: 6px; padding: 9px 2px 4px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; }
.tpls::-webkit-scrollbar { display: none; }
.tpl { position: relative; flex: 0 0 76px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-width: 0;
  scroll-snap-align: start; border: 1px solid #cfd9de; background: #fff; color: #0f1419; border-radius: 14px;
  padding: 8px 4px 7px; font: 600 11px/1.25 ${FONT}; text-align: center; cursor: pointer;
  transition: border-color .15s, background .15s, color .15s, transform .12s; }
.tpl:hover { background: #f7f9f9; }
.tpl:active { transform: scale(.97); }
.tpl.on { border-color: #1d9bf0; background: rgba(29,155,240,.1); color: #1d9bf0; font-weight: 700; }
.tpl-rec { position: absolute; top: -7px; right: 2px; padding: 1.5px 5px; border-radius: 999px;
  background: #1d9bf0; color: #fff; font: 700 9px/1.25 ${FONT}; white-space: nowrap;
  box-shadow: 0 2px 6px rgba(29,155,240,.28); pointer-events: none; }
.tpl-ic { width: 38px; height: 38px; object-fit: contain; display: block; pointer-events: none; transition: transform .15s ease; }
.tpl:hover .tpl-ic { transform: translateY(-1px) scale(1.05); }
.tpl.on .tpl-ic { transform: translateY(-1px) scale(1.08); }
.tpl-lb { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dk .tpl { border-color: #2f3336; background: #202327; color: #e7e9ea; }
.dk .tpl:hover { background: #2a2e33; }
.dk .tpl.on { border-color: #1d9bf0; background: rgba(29,155,240,.18); color: #5bc0ff; }
.bubble { position: relative; flex: 1; min-height: 150px; display: flex; flex-direction: column;
  margin-top: 4px; border-radius: 16px; border: 1px solid #e6ecf0; background: #f7f9f9;
  transition: border-color .15s, background .15s; }
.bubble:focus-within { border-color: #1d9bf0; background: #fff; }
.dk .bubble { background: #202327; border-color: #2f3336; }
.dk .bubble:focus-within { border-color: #1d9bf0; background: #16181c; }
.tail { position: absolute; top: -7px; left: var(--tail, 40px);
  width: 12px; height: 12px; margin-left: -6px;
  background: inherit; border-top: 1px solid; border-left: 1px solid; border-color: inherit;
  border-top-left-radius: 3px; transform: rotate(45deg);
  transition: opacity .15s, background .15s, border-color .15s;
  pointer-events: none; }
.tail.slide { transition: left .22s cubic-bezier(.34, 1.35, .64, 1), opacity .15s, background .15s, border-color .15s; }
.txt { position: relative; z-index: 1; flex: 1; width: 100%; height: 100%; min-height: 150px;
  box-sizing: border-box; resize: none; border: 0; background: transparent;
  color: #0f1419; padding: 13px 13px 44px; font: 400 13px/1.55 ${FONT}; outline: none; }
.dk .txt { color: #e7e9ea; }
@media (max-width: 680px) {
  .dlg { width: min(460px, calc(100vw - 32px)); overflow-y: auto; }
  .main { flex-direction: column; gap: 12px; }
  .pv-stage { width: min(100%, calc(320px * var(--poster-w, 1080) / var(--poster-h, 1478))); max-height: 320px; }
  .side { width: 100%; }
  .tpl { padding: 7px 3px 6px; }
  .tpl-ic { width: 32px; height: 32px; }
  .bubble, .txt { min-height: 120px; }
}
.ft { display: flex; align-items: center; gap: 10px; }
.msg { flex: 1; font-size: 12px; color: #536471; min-height: 16px; }
.msg.ok { color: #00a36c; } .msg.err { color: #c77700; }
button.b { height: 40px; padding: 0 16px; border-radius: 20px; font: 700 14px ${FONT}; cursor: pointer; display: inline-flex; align-items: center; gap: 7px;
  border: 1px solid #cfd9de; background: #fff; color: #0f1419; transition: background .15s, transform .1s, opacity .22s ease; }
.dk button.b { background: transparent; color: #e7e9ea; border-color: #536471; }
button.b:hover { background: #f2f4f5; } .dk button.b:hover { background: rgba(255,255,255,.08); }
button.b:active { transform: scale(.97); }
button.b.pri { background: #1d9bf0; border-color: #1d9bf0; color: #fff; padding: 0 20px; box-shadow: 0 6px 16px rgba(29,155,240,.35); }
button.b.pri:hover { background: #1a8cd8; }
button.b:disabled { opacity: .55; cursor: default; }
@keyframes spin { to { transform: rotate(360deg); } }
button.b[hidden] { display: none; }
button.b.pri.loading { opacity: .88; cursor: progress; }
.spin { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(255,255,255,.38); border-top-color: #fff; animation: spin .75s linear infinite; box-sizing: border-box; flex: none; }
`;
  const IC_DL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
  const IC_X = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>';

  let hostEl = null;
  let prevOverflow = null;
  let stopLoadingWaves = null;

  function startLoadingWaves(container, dark) {
    if (!container) return () => {};
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return () => {};
    canvas.className = 'ld-waves';
    canvas.setAttribute('aria-hidden', 'true');
    container.prepend(canvas);

    const motion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let lastDraw = -Infinity;
    let active = true;

    function drawFrame(time) {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(container.clientWidth || rect.width || 400));
      const height = Math.max(1, Math.round(container.clientHeight || rect.height || 540));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      const step = Math.max(8, Math.ceil(Math.sqrt((width * height) / 3600)));
      const t = time / 1000;
      const dotColor = dark ? '#ffffff' : '#1d9bf0';
      const haloBase = dark ? 0.035 : 0.04;
      const haloGain = dark ? 0.13 : 0.12;
      const dotBase = dark ? 0.12 : 0.08;
      const dotGain = dark ? 0.65 : 0.38;
      for (let y = step / 2; y < height; y += step) {
        const v = y / height;
        for (let x = step / 2; x < width; x += step) {
          const u = x / width;
          const flow = Math.sin(u * 9 + v * 5 - t * 0.8) + 0.55 * Math.sin(v * 13 - u * 4 + t * 0.55);
          const ripple = Math.sin(Math.hypot(u - 0.35, v - 0.45) * 24 - t * 1.65 + flow);
          const intensity = 0.1 + 0.9 * Math.pow((ripple + 1) / 2, 3);
          const size = 1.1 + intensity * 1.3;
          ctx.fillStyle = '#6184c4';
          ctx.globalAlpha = haloBase + intensity * haloGain;
          ctx.fillRect(x - (size + 1) / 2, y - (size + 1) / 2, size + 1, size + 1);
          ctx.fillStyle = dotColor;
          ctx.globalAlpha = dotBase + intensity * dotGain;
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
    }

    function tick(time) {
      if (!active) return;
      if (time - lastDraw >= 50) {
        drawFrame(time);
        lastDraw = time;
      }
      frame = window.requestAnimationFrame(tick);
    }

    function sync() {
      window.cancelAnimationFrame(frame);
      if (!active || document.hidden) return;
      lastDraw = -Infinity;
      if (motion && motion.matches) drawFrame(0);
      else frame = window.requestAnimationFrame(tick);
    }

    document.addEventListener('visibilitychange', sync);
    if (motion && motion.addEventListener) motion.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    sync();

    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', sync);
      if (motion && motion.removeEventListener) motion.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
      if (canvas.parentNode) canvas.remove();
    };
  }

  function close() {
    if (stopLoadingWaves) {
      stopLoadingWaves();
      stopLoadingWaves = null;
    }
    if (!hostEl) return;
    const img = hostEl.shadowRoot.querySelector('.pv img');
    if (img && img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    hostEl.remove();
    hostEl = null;
    if (prevOverflow) {
      document.documentElement.style.overflow = prevOverflow.html;
      document.body.style.overflow = prevOverflow.body;
      prevOverflow = null;
    }
    window.removeEventListener('keydown', onKey, true);
  }
  function onKey(ev) {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      close();
    }
  }

  async function open(m, opts) {
    close();
    const d = collect(m);
    const pm = posterMetrics(d);
    const lastUsedId = opts && opts.lastTemplateId !== undefined ? opts.lastTemplateId : await loadLastTemplateId();
    const templates = orderTemplates(postTemplates(d), lastUsedId);
    let activeId = templates[0].id;
    hostEl = document.createElement('div');
    hostEl.id = 'xguru-share';
    hostEl.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483600;';
    const sh = hostEl.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style>
      <div class="bd${opts && opts.dark ? ' dk' : ''}" data-close="1">
        <div class="dlg" role="dialog" aria-modal="true" aria-label="${L('分享数据卡片', 'Share your stats card')}">
          <div class="hd"><span class="tt">${L('分享我的数据卡片', 'Share your stats card')}</span><button class="x" data-close="1" aria-label="${L('关闭', 'Close')}">✕</button></div>
          <div class="main">
            <div class="pv" style="--poster-w:${pm.width};--poster-h:${pm.height}">
              <div class="pv-stage">
                <div class="ld">
                  <div class="ld-edge-blur" aria-hidden="true"><div class="ld-edge"></div></div>
                  <div class="ld-edge ld-edge-crisp" aria-hidden="true"></div>
                  <div class="ld-copy"><span class="ld-spin" aria-hidden="true"></span><span>${L('正在生成卡片…', 'Generating card…')}</span></div>
                </div>
              </div>
            </div>
            <div class="side">
              <div class="side-hd">
                <span class="side-tt">${L('发帖文案模板', 'Post copy template')}</span>
              </div>
              <div class="tpls" role="group" aria-label="${L('选择分享文案模板', 'Choose share copy template')}">
                ${templates.map((t, i) => `<button type="button" class="tpl${i === 0 ? ' on' : ''}" data-tpl="${t.id}" aria-pressed="${i === 0 ? 'true' : 'false'}">${t.recent ? `<span class="tpl-rec">${L('最近使用', 'Recent')}</span>` : ''}${t.icon ? `<img class="tpl-ic" src="${t.icon}" alt="" aria-hidden="true">` : ''}<span class="tpl-lb">${t.label}</span></button>`).join('')}
              </div>
              <div class="bubble">
                <span class="tail" aria-hidden="true"></span>
                <textarea class="txt" aria-label="${L('分享文案内容', 'Share post text')}"></textarea>
                <button type="button" class="cp-btn" data-act="copy-text">${L('复制文案', 'Copy text')}</button>
              </div>
            </div>
          </div>
          <div class="ft">
            <span class="msg"></span>
            <button class="b" data-act="save" disabled>${IC_DL}${L('保存到本地', 'Save image')}</button>
            <button class="b pri" data-act="post" disabled>${IC_X}${L('发布到 X', 'Post to X')}</button>
          </div>
        </div>
      </div>`;
    document.documentElement.appendChild(hostEl);
    stopLoadingWaves = startLoadingWaves(sh.querySelector('.ld'), !!(opts && opts.dark));
    prevOverflow = { html: document.documentElement.style.overflow, body: document.body ? document.body.style.overflow : '' };
    document.documentElement.style.overflow = 'hidden';
    if (document.body) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey, true);

    const tplsEl = sh.querySelector('.tpls');
    const bubbleEl = sh.querySelector('.bubble');
    const tailEl = sh.querySelector('.tail');
    const updateTail = (animate) => {
      const activeBtn = sh.querySelector('.tpl.on');
      if (!activeBtn) return;
      const aRect = activeBtn.getBoundingClientRect();
      const bRect = bubbleEl.getBoundingClientRect();
      if (!bRect.width) return;
      const centerX = aRect.left + aRect.width / 2 - bRect.left;
      tailEl.classList.toggle('slide', !!animate);
      if (centerX < 14 || centerX > bRect.width - 14) {
        tailEl.style.opacity = '0';
      } else {
        tailEl.style.opacity = '1';
        bubbleEl.style.setProperty('--tail', `${Math.round(centerX)}px`);
      }
    };
    requestAnimationFrame(() => updateTail(false));
    tplsEl.addEventListener('scroll', () => updateTail(false), { passive: true });
    tplsEl.addEventListener('wheel', (ev) => {
      if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
        ev.preventDefault();
        tplsEl.scrollLeft += ev.deltaY;
      }
    }, { passive: false });

    const txtEl = sh.querySelector('.txt');
    txtEl.value = templates[0].text;
    const stopXHotkeys = (ev) => {
      if (ev.key !== 'Escape') ev.stopPropagation();
    };
    txtEl.addEventListener('keydown', stopXHotkeys);
    txtEl.addEventListener('keypress', stopXHotkeys);
    txtEl.addEventListener('keyup', stopXHotkeys);

    const msg = sh.querySelector('.msg');
    const say = (t, cls) => { msg.textContent = t; msg.className = 'msg' + (cls ? ' ' + cls : ''); };
    sh.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-close]') && (ev.target.dataset.close || ev.target.closest('.x'))) close();
    });
    const copyBtn = sh.querySelector('[data-act="copy-text"]');
    let copyTimer = null;
    const resetCopyBtn = () => {
      if (copyTimer) { clearTimeout(copyTimer); copyTimer = null; }
      copyBtn.classList.remove('ok', 'err');
      copyBtn.textContent = L('复制文案', 'Copy text');
    };
    const flashCopyBtn = (label, cls) => {
      if (copyTimer) clearTimeout(copyTimer);
      copyBtn.classList.remove('ok', 'err');
      copyBtn.classList.add(cls);
      copyBtn.textContent = label;
      copyTimer = setTimeout(() => { if (hostEl) resetCopyBtn(); }, 1800);
    };

    sh.querySelectorAll('[data-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = templates.findIndex((t) => t.id === btn.dataset.tpl);
        if (idx < 0) return;
        const hit = templates[idx];
        activeId = hit.id;
        sh.querySelectorAll('[data-tpl]').forEach((b) => {
          const on = b.dataset.tpl === activeId;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        updateTail(true);
        resetCopyBtn();
        txtEl.value = hit.text;
      });
    });
    copyBtn.addEventListener('click', async () => {
      const currentText = (txtEl.value || '').trim() || postText(d, activeId);
      try {
        await navigator.clipboard.writeText(currentText);
        flashCopyBtn(L('已复制 ✓', 'Copied ✓'), 'ok');
      } catch (e) {
        flashCopyBtn(L('复制失败', 'Copy failed'), 'err');
      }
    });

    let blob;
    try {
      blob = await draw(d);
    } catch (e) {
      if (stopLoadingWaves) {
        stopLoadingWaves();
        stopLoadingWaves = null;
      }
      say(L('生成失败，请稍后重试', 'Could not generate the image'), 'err');
      return;
    }
    if (!hostEl) {
      if (stopLoadingWaves) {
        stopLoadingWaves();
        stopLoadingWaves = null;
      }
      return;
    }
    const url = URL.createObjectURL(blob);
    const stage = sh.querySelector('.pv-stage');
    const ld = stage && stage.querySelector('.ld');
    const img = document.createElement('img');
    img.alt = '';
    img.width = pm.width;
    img.height = pm.height;
    img.src = url;
    await img.decode().catch(() => {});
    if (!hostEl) {
      URL.revokeObjectURL(url);
      if (stopLoadingWaves) {
        stopLoadingWaves();
        stopLoadingWaves = null;
      }
      return;
    }
    if (stage) stage.appendChild(img);
    requestAnimationFrame(() => {
      if (!hostEl) return;
      img.classList.add('ready');
      if (ld) ld.classList.add('out');
      sh.querySelectorAll('button.b').forEach((b) => { b.disabled = false; });
      if (ld) {
        setTimeout(() => {
          if (stopLoadingWaves) {
            stopLoadingWaves();
            stopLoadingWaves = null;
          }
          if (ld.parentNode) ld.remove();
        }, 280);
      } else if (stopLoadingWaves) {
        stopLoadingWaves();
        stopLoadingWaves = null;
      }
    });

    const saveBtn = sh.querySelector('[data-act="save"]');
    const postBtn = sh.querySelector('[data-act="post"]');
    let posting = false;
    const setPosting = (on) => {
      posting = on;
      postBtn.disabled = on;
      postBtn.classList.toggle('loading', on);
      postBtn.setAttribute('aria-busy', on ? 'true' : 'false');
      postBtn.innerHTML = on
        ? `<span class="spin" aria-hidden="true"></span>${L('正在前往 X…', 'Opening X…')}`
        : `${IC_X}${L('发布到 X', 'Post to X')}`;
      saveBtn.hidden = on;
    };

    saveBtn.addEventListener('click', () => {
      if (posting) return;
      const a = document.createElement('a');
      const t = new Date();
      a.href = url;
      a.download = `${L('蓝V大神', 'XGuru')}-${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      say(L('已保存到下载文件夹', 'Saved to your Downloads'), 'ok');
    });
    postBtn.addEventListener('click', async () => {
      if (posting) return;
      setPosting(true);
      saveLastTemplateId(activeId);
      say('');
      const currentText = (txtEl.value || '').trim() || postText(d, activeId);
      let r;
      try {
        r = await postToX(blob, currentText);
      } catch (e) {
        if (!hostEl) return;
        setPosting(false);
        say(L('打开发帖框失败，请稍后重试', 'Could not open the X composer'), 'err');
        return;
      }
      if (!hostEl) return;
      if (r.ok || r.partial) {
        close();
        return;
      }
      if (r.intent) {
        // 弹窗尚未关闭：保持发布按钮 loading 状态与保存按钮隐藏
        say(
          r.copied
            ? L('已打开发帖页，图片已复制，按 ⌘V / Ctrl+V 粘贴即可', 'Composer opened. Image copied — paste it with ⌘V / Ctrl+V')
            : L('已打开发帖页，请手动添加图片', 'Composer opened. Please attach the image manually'),
          'err',
        );
      }
    });
  }

  const api = { open, postTemplates, orderTemplates, postText, collect, posterMetrics, draw, storeUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { share: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
