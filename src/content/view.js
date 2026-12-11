/*
 * 浮层视图：buildModel（纯数据）+ render（HTML 字符串）。
 * 不直接操作 DOM，便于在 Node 里测试。
 */
(function (root) {
  'use strict';

  const E = (root.XP && root.XP.estimate) || (typeof require === 'function' ? require('../core/estimate.js') : null);
  const P = (root.XP && root.XP.parse) || (typeof require === 'function' ? require('../core/parse.js') : null);
  const R = (root.XP && root.XP.radar) || (typeof require === 'function' ? require('../core/radar.js') : null);
  const B = (root.XP && root.XP.benchmarks) || (typeof require === 'function' ? require('../core/benchmarks.js') : null);
  const C = (root.XP && root.XP.copilot) || (typeof require === 'function' ? require('../core/copilot.js') : null);

  /* ---------- 语言 ---------- */

  let LANG = 'zh';
  function detectPageLang() {
    if (typeof document !== 'undefined') {
      const docLang = document.documentElement && document.documentElement.lang;
      if (docLang) return String(docLang).trim();
      const ck = typeof document.cookie === 'string' ? document.cookie : '';
      const m = ck.match(/(?:^|;\s*)lang=([^;]+)/);
      if (m && m[1]) return String(m[1]).trim();
    }
    return '';
  }
  /** setting: 'auto' | 'zh' | 'en'；auto 优先跟随当前页面语言，再兜底浏览器语言 */
  function resolveLang(setting) {
    if (setting === 'zh' || setting === 'en') return setting;
    const pageLang = detectPageLang();
    if (pageLang) return /^zh/i.test(pageLang) ? 'zh' : 'en';
    const nav = typeof navigator !== 'undefined' ? (navigator.languages && navigator.languages[0]) || navigator.language || '' : 'zh';
    return /^zh/i.test(nav) ? 'zh' : 'en';
  }
  function setLang(lang) {
    LANG = lang === 'en' ? 'en' : 'zh';
  }
  const L = (zh, en) => (LANG === 'en' ? en : zh);
  const brandName = () => L('蓝V大神', 'XGuru');

  /* ---------- 格式化 ---------- */

  function fmtCount(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a < 10000) return Math.round(n).toLocaleString('en-US');
    // 万 / 亿 统一四舍五入保留一位小数
    if (LANG === 'en') {
      if (Math.round(a / 100) < 1e4) return (n / 1e3).toFixed(1) + 'K';
      if (Math.round(a / 1e5) < 1e4) return (n / 1e6).toFixed(1) + 'M';
      return (n / 1e9).toFixed(1) + 'B';
    }
    if (Math.round(a / 1e3) < 1e5) return (n / 1e4).toFixed(1) + '万';
    return (n / 1e8).toFixed(1) + '亿';
  }

  function fmtMoney(n, digits) {
    if (n == null || !Number.isFinite(n)) return '—';
    const d = digits == null ? 2 : digits;
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function fmtDay(d) {
    if (!d) return '—';
    const [, m, day] = d.split('-');
    return `${String(m).padStart(2, '0')}.${String(day).padStart(2, '0')}`;
  }

  function fmtRange(a, b) {
    if (!a) return '—';
    if (!b || a === b) return fmtDay(a);
    return L(`${fmtDay(a)} ～ ${fmtDay(b)}`, `${fmtDay(a)} – ${fmtDay(b)}`);
  }

  function fmtAgo(ms, now) {
    if (!ms) return L('从未', 'never');
    const s = Math.max(0, (now - ms) / 1000);
    if (s < 90) return L('刚刚', 'just now');
    if (s < 3600) return L(`${Math.round(s / 60)} 分钟前`, `${Math.round(s / 60)}m ago`);
    if (s < 86400) return L(`${Math.round(s / 3600)} 小时前`, `${Math.round(s / 3600)}h ago`);
    return L(`${Math.round(s / 86400)} 天前`, `${Math.round(s / 86400)}d ago`);
  }

  function fmtPct(x) {
    return x == null ? '—' : `${Math.round(x * 100)}%`;
  }

  function fmtTimeHM(ms, now) {
    if (!ms || !Number.isFinite(ms)) return '—';
    const d = new Date(ms);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (!now || !Number.isFinite(now)) return hm;
    const dayStr = todayStr(ms);
    const curStr = todayStr(now);
    if (dayStr === curStr) return hm;
    if (E.diffDays(dayStr, curStr) === 1) return L(`昨天 ${hm}`, `yesterday ${hm}`);
    return `${fmtDay(dayStr)} ${hm}`;
  }

  function fmtHour(ms) {
    if (!ms || !Number.isFinite(ms)) return '—';
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:00`;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function todayStr(now) {
    const d = new Date(now);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function mapExposureItem(acctHandle, entry) {
    const p = entry.post || {};
    const chars = [...String(p.text || '')];
    return {
      id: p.id,
      kind: p.kind || 'post',
      url: `https://x.com/${encodeURIComponent(acctHandle)}/status/${p.id}`,
      text: chars.slice(0, 72).join('') + (chars.length > 72 ? '…' : ''),
      impressions: Number(p.impressions) || 0,
      delta: Number(entry.delta) || 0,
      rate: E.rate(p),
      bookmarks: Number(p.bookmarks) || 0,
      media: p.media || 'none',
      createdAt: p.createdAt,
      createdDay: Number.isFinite(p.createdAt) ? E.addDays(new Date(p.createdAt).toISOString().slice(0, 10), 0) : null,
      isNewToday: !!entry.isNewToday,
      isOlder: !!entry.isOlder,
    };
  }

  /* ---------- 视图模型 ---------- */

  function buildModel(acct, settings, now) {
    setLang(resolveLang(settings && settings.lang));
    const m = { handle: acct.handle, now, settings };
    const daily = acct.daily || {};
    const hasOverview = Object.keys(daily).length > 0;
    const ocr = acct.ocr;
    m.hasOverview = hasOverview;
    m.hasOcr = !!(ocr && ocr.status && ocr.status !== 'unknown');
    m.dataTo = E.lastDay(daily);
    m.updated = acct.updated || {};

    const status = ocr && ocr.status ? ocr.status : 'unknown';
    m.status = status;
    m.isEnrolled = status === 'enrolled';
    m.showThresholdProgress = status === 'not_eligible' || status === 'eligible' || status === 'pending' || status === 'paused';
    m.hasSyncTemplates = !!(acct.syncTemplates && Object.keys(acct.syncTemplates).length);

    // 门槛：优先用收益页上显示的数字，其次用 X 官方硬性标准
    const OFFICIAL_IMPRESSION_TARGET = 500000;
    const OFFICIAL_FOLLOWER_TARGET = 500;
    const prog = P.classifyProgress(ocr && ocr.progress);
    const impTarget = prog.impressions ? prog.impressions.target : OFFICIAL_IMPRESSION_TARGET;
    const folTarget = prog.followers ? prog.followers.target : OFFICIAL_FOLLOWER_TARGET;
    const r90 = E.rolling90(daily, 'impV');
    const t7 = E.trend7(daily, 'impV');
    const impCur = prog.impressions ? prog.impressions.current : r90 ? r90.value : null;
    const folCur = prog.followers ? prog.followers.current : acct.verifiedFollowers;
    m.followers = acct.followers != null && Number.isFinite(Number(acct.followers)) ? Number(acct.followers) : null;
    m.verifiedFollowers = folCur != null && Number.isFinite(Number(folCur)) ? Number(folCur) : null;

    m.progress = {
      impressions: {
        current: impCur,
        target: impTarget,
        pct: impCur != null && impTarget ? Math.min(1, impCur / impTarget) : null,
        source: prog.impressions ? 'page' : 'settings',
        coveredDays: r90 ? r90.coveredDays : 0,
      },
      followers: {
        current: folCur,
        target: folTarget,
        pct: folCur != null && folTarget ? Math.min(1, folCur / folTarget) : null,
        source: prog.followers ? 'page' : 'settings',
      },
      eta: hasOverview && impTarget ? E.etaDays(daily, impTarget) : null,
    };
    m.trend = t7;
    m.trendTotal = E.trend7(daily, 'imp');

    if (status === 'enrolled') {
      const e = ocr ? E.earnings(daily, ocr) : { total: null, last: null, next: null, calib: { samples: [], rpm: null }, nextEst: null, accrual: null };
      m.earnings = e;
      m.daysToNext = e.next ? E.diffDays(todayStr(now), e.next) : null;
    }

    // 爆款榜
    const posts = acct.posts || [];
    m.hasPosts = posts.length > 0;
    m.hasContentSynced = m.hasPosts || !!(acct.updated && acct.updated.content > 0);
    const tp = E.topPosts(posts, { kind: settings.tab, rangeDays: settings.range, sortBy: settings.sortBy, now, limit: 5 });
    m.poolCount = tp.pool.length;
    m.top = tp.top.map((p) => ({
      id: p.id,
      kind: p.kind,
      url: `https://x.com/${encodeURIComponent(acct.handle)}/status/${p.id}`,
      text: [...p.text].slice(0, 40).join('') + ([...p.text].length > 40 ? '…' : ''),
      impressions: p.impressions,
      rate: E.rate(p),
      likes: p.likes,
      bookmarks: p.bookmarks,
      media: p.media,
      createdAt: p.createdAt,
    }));
    m.insights = E.insights(tp.top, tp.pool, posts, settings.range, now, LANG);
    m.lang = LANG;
    m.replyShare = E.replyShare(posts, settings.range, now);
    m.avatar = acct.avatar || null;
    m.displayName = acct.displayName || null;
    m.analyticsLocked = !!acct.analyticsLocked && !hasOverview && !m.isEnrolled;
    m.payouts = ocr && ocr.payouts ? ocr.payouts : [];
    m.spark = m.dataTo ? Array.from({ length: 14 }, (_, i) => (daily[E.addDays(m.dataTo, i - 13)] || {}).impV || 0) : null;
    m.daily7 = m.dataTo
      ? Array.from({ length: 7 }, (_, i) => {
        const date = E.addDays(m.dataTo, i - 6);
        const row = daily[date] || {};
        const imp = Math.max(0, Number(row.imp) || 0);
        const impV = Math.max(0, Number(row.impV) || 0);
        const prevDate = E.addDays(date, -1);
        const prevRow = daily[prevDate];
        return {
          date,
          imp,
          impV,
          share: imp > 0 ? impV / imp : null,
          prevImp: prevRow ? Number(prevRow.imp) || 0 : null,
          prevImpV: prevRow ? Number(prevRow.impV) || 0 : null,
        };
      })
      : [];
    m.sincePayout = sincePayout(daily, acct.recent || {}, m.payouts[0], m.dataTo);
    m.today = buildToday(daily, acct.recent || {}, m.sincePayout);
    const rawH = (m.today && acct.recentHourly && acct.recentHourly[m.today.date]) || [];
    m.todayHourly = rawH.map((pt, i) => ({
      ts: pt.ts,
      imp: Math.max(0, Number(pt.imp) || 0),
      prevImp: i > 0 ? Math.max(0, Number(rawH[i - 1].imp) || 0) : null,
    }));
    const rawTrace = (m.today && acct.todayTrace && Array.isArray(acct.todayTrace[m.today.date])) ? acct.todayTrace[m.today.date] : [];
    m.todayTrace = rawTrace
      .filter((pt) => pt && Number.isFinite(pt.ts))
      .map((pt) => ({ ts: pt.ts, total: Math.max(0, Number(pt.total) || 0) }))
      .sort((a, b) => a.ts - b.ts);
    const expToday = E.todayPostBreakdown(posts, acct.postSnaps || {}, m.today ? m.today.date : null, now);
    const exp7 = E.rangePostBreakdown(posts, acct.postSnaps || {}, 7, now);
    m.exposure = {
      today: Object.assign({}, expToday, { items: expToday.items.map((x) => mapExposureItem(acct.handle, x)) }),
      range7: {
        days: 7,
        published: Object.assign({}, exp7.published, { items: exp7.published.items.map((x) => mapExposureItem(acct.handle, x)) }),
        delta: Object.assign({}, exp7.delta, { items: exp7.delta.items.map((x) => mapExposureItem(acct.handle, x)) }),
      },
    };
    m.pill = pillText(m);
    m.rateLimitUntil = Number(acct.rateLimitUntil) || 0;
    m.radar = acct.radar && typeof acct.radar === 'object'
      ? {
        items: Array.isArray(acct.radar.items) ? acct.radar.items : [],
        updatedAt: Number(acct.radar.updatedAt) || 0,
        lastAutoSyncAt: Number(acct.radar.lastAutoSyncAt) || 0,
      }
      : { items: [], updatedAt: 0, lastAutoSyncAt: 0 };
    m.benchmarks = acct.benchmarks && typeof acct.benchmarks === 'object'
      ? {
        list: Array.isArray(acct.benchmarks.list) ? acct.benchmarks.list : [],
        candidates: Array.isArray(acct.benchmarks.candidates) ? acct.benchmarks.candidates : [],
        updatedAt: Number(acct.benchmarks.updatedAt) || 0,
        lastAutoSyncAt: Number(acct.benchmarks.lastAutoSyncAt) || 0,
      }
      : { list: [], candidates: [], updatedAt: 0, lastAutoSyncAt: 0 };
    m.dna = C ? C.extractDna(posts, now) : { samples: [], avgLen: 120 };
    m.adoptedCount = acct.copilot && Array.isArray(acct.copilot.adopted) ? acct.copilot.adopted.length : 0;
    return m;
  }

  /** 今日实时总曝光（来自 X hourly_backfill）及按近期蓝V占比估算的今日蓝V曝光 */
  function buildToday(daily, recent, since) {
    if (!recent || typeof recent !== 'object') return null;
    const days = Object.keys(recent).filter((d) => recent[d] != null).sort();
    if (!days.length) return null;
    const date = days[days.length - 1];
    const total = Number(recent[date]) || 0;
    let share = since && since.share != null ? since.share : null;
    if (share == null) {
      const end = E.lastDay(daily);
      if (end) {
        const from = E.addDays(end, -6);
        const to = E.addDays(end, 1);
        const tot = E.sumRange(daily, from, to, 'imp');
        const ver = E.sumRange(daily, from, to, 'impV');
        if (tot.sum > 0) share = ver.sum / tot.sum;
      }
    }
    const estVerified = share != null && share > 0 ? Math.round(total * share) : null;
    const prevDate = E.addDays(date, -1);
    const prevTotal = daily && daily[prevDate]
      ? daily[prevDate].imp
      : (recent && recent[prevDate] != null ? Number(recent[prevDate]) || 0 : null);
    const changePct = prevTotal != null && prevTotal > 0 ? (total - prevTotal) / prevTotal : null;
    return { date, total, share, estVerified, prevDate, prevTotal, changePct };
  }

  /** 本期（正在累计、计入下一笔发放）的总曝光与蓝V曝光：从上期周二截止的次日起算 */
  function sincePayout(daily, recent, last, dataTo) {
    if (!last || !dataTo) return null;
    const w = E.currentWindow(last.date, dataTo);
    if (dataTo < w.from) return null;
    const end = E.addDays(dataTo, 1);
    const tot = E.sumRange(daily, w.from, end, 'imp');
    const ver = E.sumRange(daily, w.from, end, 'impV');
    let extra = 0;
    let recentTo = null;
    for (const d of Object.keys(recent).sort()) {
      if (d > dataTo) {
        extra += recent[d];
        recentTo = d;
      }
    }
    const total = tot.sum + extra;
    return {
      from: w.from, cutoff: E.addDays(w.to, -1), payDate: w.payDate, dataTo, recentTo, total, verified: ver.sum, extra,
      share: tot.sum ? ver.sum / tot.sum : null,
      days: tot.covered,
    };
  }

  function pillText(m) {
    if (m.analyticsLocked) return L('需开通蓝V', 'Needs Premium');
    if (m.status === 'enrolled' && m.earnings) {
      const est = m.earnings.nextEst && m.earnings.nextEst.est;
      if (est) return L(`下次 ~${fmtMoney(est.mid, 0)}`, `Next ~${fmtMoney(est.mid, 0)}`);
      return m.earnings.total != null ? fmtMoney(m.earnings.total, 0) : L('已开通', 'Enrolled');
    }
    if (m.showThresholdProgress) {
      const p = m.progress.impressions.pct;
      if (p != null) return L(`达标 ${fmtPct(p)}`, `${fmtPct(p)} to goal`);
    }
    if (m.trend) return L(`近7天 +${fmtCount(m.trend.sum)}`, `7d +${fmtCount(m.trend.sum)}`);
    return brandName();
  }


  /** 收起状态的摘要卡：关键数字一屏看完，点任意处展开 */
  function renderMini(m, logo) {
    const stat = (k, v, cls) => `<div class="mini-s"><div class="mini-k">${k}</div><div class="mini-v${cls ? ' ' + cls : ''}">${v}</div></div>`;
    let sub = '';
    let stats = [];
    let bar = '';
    if (m.isEnrolled && m.earnings) {
      const e = m.earnings;
      const est = e.nextEst && e.nextEst.est;
      if (e.next) {
        const when = m.daysToNext != null && m.daysToNext >= 0 ? (m.daysToNext === 0 ? L('今天', 'today') : L(`${m.daysToNext} 天后`, `in ${m.daysToNext}d`)) : '';
        sub = L(`${fmtDay(e.next)} 发放`, `Payout ${fmtDay(e.next)}`) + (when ? ` · ${when}` : '');
      }
      stats.push(stat(L('下次预估', 'Next payout'), est ? money0(est.mid) : L('待估', 'TBD'), 'blue'));
      if (m.sincePayout) stats.push(stat(L('本期蓝V曝光', 'Verified views'), fmtCount(m.sincePayout.verified)));
      else if (m.trend) stats.push(stat(L('近7天蓝V曝光', 'Verified · 7d'), fmtCount(m.trend.sum)));
      if (e.total != null) stats.push(stat(L('累计收益', 'Total earned'), money0(e.total)));
      if (e.next && m.daysToNext != null && m.daysToNext >= 0) {
        const elapsed = Math.min(14, Math.max(0, 14 - m.daysToNext));
        bar = `<div class="bar seg14 mini-bar">${Array.from({ length: 14 }, (_, i) => `<i class="${i < elapsed ? 'on' : ''}"></i>`).join('')}</div>`;
      }
    } else if (m.showThresholdProgress) {
      const imp = m.progress.impressions;
      const fol = m.progress.followers;
      const eta = m.progress.eta;
      sub = eta && eta.days === 0 ? L('曝光已达标', 'Views goal met') : eta ? L(`预计 ${eta.days} 天后达标`, `~${eta.days}d to goal`) : L('开通原创内容奖励进度', 'Rewards eligibility');
      stats.push(stat(L('90天认证曝光', 'Verified · 90d'), `${fmtCount(imp.current)}<small> / ${fmtCount(imp.target)}</small>`, 'blue'));
      stats.push(stat(L('认证粉丝', 'Verified followers'), `${fmtCount(fol.current)}<small> / ${fmtCount(fol.target)}</small>`));
      if (imp.pct != null) bar = `<div class="bar mini-bar"><i style="width:${Math.round(imp.pct * 100)}%"></i></div>`;
    } else if (m.trend) {
      stats.push(stat(L('近7天认证曝光', 'Verified · 7d'), '+' + fmtCount(m.trend.sum), 'blue'));
      if (m.trend.changePct != null) stats.push(stat(L('较前7天', 'vs prev 7d'), (m.trend.changePct >= 0 ? '+' : '') + Math.round(m.trend.changePct * 100) + '%'));
    }
    const t = m.top && m.top[0];
    const hot = t ? `<div class="mini-hot"><span class="mini-tag">${L(`${m.settings.range}天爆款`, `Top · ${m.settings.range}d`)}</span><b>${fmtCount(t.impressions)}</b><span class="mini-txt">${esc(t.text)}</span></div>` : '';
    return `<div class="mini" data-act="expand" data-drag="1" role="button" tabindex="0" title="${L('点击展开', 'Click to expand')}">
      <div class="mini-h"><span class="brand">${logo}${brandName()}</span>${sub ? `<span class="mini-sub">${esc(sub)}</span>` : ''}<span class="mini-open" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
      ${stats.length ? `<div class="mini-row">${stats.join('')}</div>` : `<div class="mini-sub">${L('点击展开查看收益与爆款', 'Click to see earnings and top posts')}</div>`}
      ${bar}${hot}
    </div>`;
  }

  /** 底栏：左侧一眼看同步状态（悬停看明细），右侧是可点的快捷按钮 */
  function renderFoot(m, ui) {
    const ov = m.updated.overview || 0;
    const oc = m.updated.ocr || 0;
    const detail = L(`曝光同步于 ${fmtAgo(ov, m.now)}\n收益同步于 ${fmtAgo(oc, m.now)}`, `Views synced ${fmtAgo(ov, m.now)}\nEarnings synced ${fmtAgo(oc, m.now)}`);
    let state;
    let text;
    if (ui.syncing) {
      state = 'busy';
      text = L('正在同步…', 'Syncing…');
    } else if (ui.syncNote) {
      state = 'warn';
      text = ui.syncNote;
    } else if (!ov && !oc) {
      state = 'off';
      text = L('尚未同步', 'Not synced yet');
    } else {
      // 两类数据都同步过时，按较早的那个算，避免收益很久没更新却显示"刚刚"
      const last = ov && oc ? Math.min(ov, oc) : ov || oc;
      state = m.now - last <= 30 * 60000 ? 'ok' : 'warn';
      const ago = fmtAgo(last, m.now);
      text = L(ago === '刚刚' ? '刚刚已同步' : `${ago}已同步`, ago); // 英文更长，圆点已表示同步状态，只写时间
    }
    const ext = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>';
    const ghIcon = '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
    const ghTip = tip(
      L('GitHub 已开源', 'Open Source on GitHub'),
      [[L('仓库', 'Repo'), 'mileson/xguru']],
      L('全部源码公开，感兴趣可以复刻一份自己改，顺手也期待给个 Star ⭐', 'Full source code is open. Feel free to fork and customize it, and a Star ⭐ is always welcome!')
    );
    return `<div class="foot">
      <span class="sync-st st-${state}" title="${esc(ui.syncNote ? ui.syncNote + '\n' + detail : detail)}"><i></i><span>${esc(text)}</span></span>
      <span class="links">
        <a class="chip gh" href="${LINKS.github}" target="_blank" rel="noopener" data-tip="1" aria-label="${L('查看 GitHub 开源仓库，欢迎复刻和 Star', 'Open-source on GitHub — fork or Star')}">${ghIcon}${L('开源', 'GitHub')}${ghTip}</a>
        <a class="chip" href="${LINKS.author}" target="_blank" rel="noopener" title="${L('在 X 上关注作者 @Mileson07', 'Follow the author @Mileson07 on X')}">${L('关注作者', 'Follow Author')}${ext}</a>
        <a class="chip rate" href="${esc(reviewUrl())}" target="_blank" rel="noopener" title="${L('去 Chrome 应用商店给个好评', 'Rate us on the Chrome Web Store')}">★ ${L('好评', 'Rate')}</a>
      </span>
    </div>`;
  }

  /* ---------- 渲染 ---------- */

  const LINKS = {
    analytics: 'https://x.com/i/account_analytics',
    content: 'https://x.com/i/account_analytics/content',
    rewards: 'https://x.com/i/jf/creators/original_content_rewards',
    premium: 'https://x.com/i/premium_sign_up?referring_page=analytics',
    github: 'https://github.com/mileson/xguru',
    author: 'https://x.com/Mileson07',
  };

  const STORE_ID = 'pbnggceodeakkmobobkkghmcdcjcdolb';

  function reviewUrl() {
    const id = STORE_ID || (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome.runtime.id : '');
    return id ? `https://chromewebstore.google.com/detail/${encodeURIComponent(id)}/reviews` : 'https://chromewebstore.google.com/';
  }

  function bar(pct) {
    const w = pct == null ? 0 : Math.round(pct * 100);
    return `<div class="bar"><i style="width:${w}%"></i></div>`;
  }

  function renderProgress(m) {
    const p = m.progress;
    const imp = p.impressions;
    const fol = p.followers;
    let eta = '';
    if (p.eta && p.eta.days === 0) eta = `<span class="ok">${L('已达标', 'Goal met')}</span>`;
    else if (p.eta) eta = L(`预计 <b>${p.eta.days}</b> 天达标${p.eta.rough ? '（粗估）' : ''}`, `About <b>${p.eta.days}</b> days to goal${p.eta.rough ? ' (rough)' : ''}`);
    else if (m.hasOverview) eta = L('按当前速度 180 天内难以达标', 'Unlikely within 180 days at this pace');
    const t = m.trend;
    const rows = [];
    rows.push(`
      <div class="row"><span class="k">${L('认证曝光 · 90 天', 'Verified views · 90d')}</span><span class="v">${fmtCount(imp.current)} / ${fmtCount(imp.target)}${imp.pct != null && imp.pct >= 1 ? ' <span class="ok">✓</span>' : ''}</span></div>
      ${bar(imp.pct)}
      <div class="sub">${eta}</div>`);
    if (imp.source === 'settings') {
      rows.push(`<div class="hint">${L(`门槛 ${fmtCount(imp.target)} 为官方标准${imp.coveredDays && imp.coveredDays < 90 ? `；已有 ${imp.coveredDays} 天数据` : ''}`, `Official goal ${fmtCount(imp.target)}${imp.coveredDays && imp.coveredDays < 90 ? `; ${imp.coveredDays} days of data` : ''}`)}</div>`);
    }
    rows.push(`
      <div class="row"><span class="k">${L('认证粉丝', 'Verified followers')}</span><span class="v">${fmtCount(fol.current)} / ${fmtCount(fol.target)}${fol.pct != null && fol.pct >= 1 ? ' <span class="ok">✓</span>' : ''}</span></div>
      ${bar(fol.pct)}`);
    rows.push(renderTrend(m, L('近 7 天认证曝光', 'Verified views · 7d')));
    return rows.join('');
  }

  function sparkline(vals, opts) {
    if (!vals || vals.length < 2) return '';
    const compact = !!(opts && opts.compact);
    const W = 120, H = compact ? 22 : 28, max = Math.max(...vals, 1);
    const pts = vals.map((v, i) => [(i / (vals.length - 1)) * W, H - 2 - (v / max) * (H - 4)]);
    const line = pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const last = pts[pts.length - 1];
    return `<svg class="spark${compact ? ' compact' : ''}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"${compact ? ' preserveAspectRatio="none"' : ''} aria-hidden="true">
      <polygon points="0,${H} ${line} ${W},${H}" class="area"/><polyline points="${line}" class="ln"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="${compact ? '2.2' : '2.5'}" class="pt"/></svg>`;
  }

  function renderTrend(m, label) {
    if (!m.trend) return '';
    const c = m.trend.changePct;
    const badge = c != null ? `<span class="badge ${c >= 0 ? 'up' : 'down'}">${c >= 0 ? '▲' : '▼'}${Math.abs(Math.round(c * 100))}%</span>` : '';
    const td = m.today;
    if (!td) {
      return `<div class="trend trend-btn" role="button" tabindex="0" data-act="open-exposure" data-v="7d"><div><div class="trend-7d-h"><span class="k">${label}</span><span class="trend-go" aria-hidden="true">›</span></div><div class="tv">+${fmtCount(m.trend.sum)} ${badge}</div></div>${sparkline(m.spark)}</div>`;
    }
    const tdBadge = td.changePct != null
      ? `<span class="badge ${td.changePct >= 0 ? 'up' : 'down'}">${td.changePct >= 0 ? '▲' : '▼'}${Math.abs(Math.round(td.changePct * 100))}%</span>`
      : '';
    const sharePct = td.share != null ? Math.round(td.share * 100) : null;
    const todayTip = tip(L(`今日实时曝光 · ${fmtDay(td.date)}`, `Today live · ${fmtDay(td.date)}`), [
      [L('今日总曝光', 'Total today'), td.total.toLocaleString('en-US'), true],
      td.estVerified != null && [L('估算蓝V曝光', 'Est. verified'), L(`约 ${td.estVerified.toLocaleString('en-US')}`, `~${td.estVerified.toLocaleString('en-US')}`), true],
      sharePct != null && [L('参考蓝V占比', 'Ref. verified share'), `${sharePct}%`],
      td.prevTotal != null && [L('昨日总曝光', 'Yesterday total'), fmtCount(td.prevTotal)],
      td.changePct != null && [L('较昨日', 'vs yesterday'), (td.changePct >= 0 ? '+' : '') + Math.round(td.changePct * 100) + '%'],
    ], L(
      'X 实时回填按小时更新总曝光，暂不直接区分蓝V用户；估算蓝V曝光按近期蓝V占比推算，仅供参考。点击可查看各帖子预估曝光明细。',
      'X live backfill updates total views hourly without splitting verified users yet; estimated verified views use your recent verified share, for reference only. Click to view per-post estimated breakdown.'
    ));
    const pctTag = sharePct != null ? `<span class="trend-v-pct">${L(`（${sharePct}%）`, ` (${sharePct}%)`)}</span>` : '';
    const estLine = td.estVerified != null
      ? `<div class="trend-v">${ICONS.verified}<span>${L(`约 ${fmtCount(td.estVerified)}`, `~${fmtCount(td.estVerified)}`)}${pctTag}</span></div>`
      : '';
    return `<div class="trend trend-split">
      <div class="trend-today trend-btn" role="button" tabindex="0" data-act="open-exposure" data-v="today" data-tip="1">${todayTip}
        <div class="trend-live"><span><i class="live-dot" aria-hidden="true"></i><span>${L('今日实时', 'Today live')}</span></span><span class="trend-go" aria-hidden="true">›</span></div>
        <div class="tv">${fmtCount(td.total)}${tdBadge ? ' ' + tdBadge : ''}</div>
        ${estLine}
      </div>
      <div class="trend-7d trend-btn" role="button" tabindex="0" data-act="open-exposure" data-v="7d">
        <div class="trend-7d-h"><span class="k">${label}</span><span class="trend-go" aria-hidden="true">›</span></div>
        <div class="tv">+${fmtCount(m.trend.sum)} ${badge}</div>
        ${sparkline(m.spark, { compact: true })}
      </div>
    </div>`;
  }

  /** 自定义悬停卡片：rows = [[标签, 数值, 高亮?]]；内容放在隐藏节点里，由 main.js 显示到浮层顶层 */
  function tip(title, rows, note) {
    const body = rows.filter(Boolean).map((r) => `<div class="tr"><span>${esc(r[0])}</span><b${r[2] ? ' class="hl"' : ''}>${esc(r[1])}</b></div>`).join('');
    return `<span class="tip-src" hidden><div class="tt">${esc(title)}</div>${body}${note ? `<div class="tn">${esc(note)}</div>` : ''}</span>`;
  }

  /** 蓝V曝光占比的参考水平：X 未公布官方数据，第三方指南与创作者普遍按约 10% 估算 */
  const AVG_V_SHARE = 0.1;

  function renderSince(m, compact) {
    const s = m.sincePayout;
    if (!s) return '';
    const share = s.share != null ? Math.round(s.share * 100) : null;
    const avgPct = Math.round(AVG_V_SHARE * 100);
    const t = tip(L(`本期曝光 · 计入 ${fmtDay(s.payDate)} 发放`, `This period · paid ${fmtDay(s.payDate)}`), [
      [L('总曝光', 'Total views'), fmtCount(s.total), true],
      s.extra && [L('其中最近未分认证', 'Recent, not yet split'), `${fmtCount(s.extra)}（${fmtRange(E.addDays(s.dataTo, 1), s.recentTo)}）`],
      [L('蓝V曝光', 'Verified views'), fmtCount(s.verified), true],
      [L('本期计曝光区间', 'Counting window'), L(`${fmtRange(s.from, s.cutoff)}（周二截止）`, `${fmtRange(s.from, s.cutoff)} (ends Tue)`)],
      [L('已统计到', 'Data through'), fmtDay(s.dataTo)],
      share != null && [L('同期蓝V占比', 'Verified share'), share + '%'],
      share != null && [L('与行业均值相比', 'vs industry avg'), `${(s.share / AVG_V_SHARE).toFixed(1)}×`],
      [L('日均蓝V曝光', 'Verified views / day'), fmtCount(s.days ? s.verified / s.days : 0)],
      [L('行业均值', 'Industry avg'), L(`约 ${avgPct}%`, `~${avgPct}%`)],
    ], L('蓝V曝光即认证用户带来的曝光，与收益直接相关。行业均值为第三方与创作者的常见估计，X 未公布官方数据。每期在发放日前的周二截止，之后的曝光计入下一期；X 通常晚 1–2 天更新',
      'Verified views come from Premium users and drive earnings. The industry average is a common third-party estimate; X publishes no official figure. Each period closes on the Tuesday before payout; later views count toward the next one. X data usually lags 1–2 days.'));
    // 进度条按"占比"放大显示，让自己的占比和参考刻度都看得清：满格 = max(30%, 占比 × 1.25 向上取整到 10%)
    const ratio = s.share != null ? s.share : 0;
    const scale = Math.max(0.3, Math.ceil((ratio * 1.25) * 10) / 10);
    const pctW = Math.min(100, Math.max(0, (ratio / scale) * 100));
    const avgX = Math.round((AVG_V_SHARE / scale) * 1000) / 10;
    const inside = pctW >= (compact ? 32 : 22);
    const pctTxt = share != null ? `${share}%` : '';
    return `<div class="since" data-tip="1">${t}
      <div class="since-h"><span class="k">${L('本期曝光', 'This period')}</span><span class="since-p">${L(`计入 ${fmtDay(s.payDate)} 发放`, `Paid ${fmtDay(s.payDate)}`)}</span></div>
      <div class="since-n">
        <div><div class="lbl">${L('总曝光', 'Total views')}</div><div class="num">${fmtCount(s.total)}</div></div>
        <div><div class="lbl">${ICONS.verified}${L('蓝V曝光', 'Verified')}</div><div class="num blue">${fmtCount(s.verified)}</div></div>
      </div>
      <div class="ratio-row">
        <span class="ratio-d">${fmtDay(s.from)}</span>
        <div class="ratio-wrap"><div class="ratio"><i style="width:${pctW}%">${inside && pctTxt ? `<span>${pctTxt}</span>` : ''}</i>${!inside && pctTxt ? `<span class="ratio-out">${pctTxt}</span>` : ''}</div>
          <span class="ratio-avg${pctW >= avgX ? ' passed' : ''}" style="left:${avgX}%"><em>${L(`行业均值 ${avgPct}%`, `Industry avg ${avgPct}%`)}</em></span></div>
        <span class="ratio-d">${fmtDay(s.dataTo)}</span>
      </div>
    </div>`;
  }

  function money0(n) {
    return fmtMoney(n, 0);
  }

  /** 单次曝光金额格式化，如 $0.0033 / $0.015 / $0.25 / <$0.0001 */
  function fmtUnitMoney(v) {
    if (v == null || !Number.isFinite(v) || v <= 0) return '—';
    if (v < 0.00005) return '<$0.0001';
    if (v < 0.01) return '$' + v.toFixed(4);
    if (v < 0.1) return '$' + v.toFixed(3);
    return fmtMoney(v, 2);
  }

  function renderPastTip(p, ps) {
    const win = ps ? fmtRange(ps.from, E.addDays(ps.to, -1)) : null;
    if (ps && ps.hasRate) {
      const per1M = ps.per1MTotal != null ? fmtMoney(ps.per1MTotal, ps.per1MTotal >= 100 ? 0 : 2) : null;
      const perDollarInlineZh = ps.viewsPerDollarV >= 1 ? `，约 ${fmtCount(Math.round(ps.viewsPerDollarV))} 次 ≈ $1` : '';
      const perDollarZh = ps.viewsPerDollarV >= 1 ? `（约 ${fmtCount(Math.round(ps.viewsPerDollarV))} 次 ≈ $1）` : '';
      const perDollarEn = ps.viewsPerDollarV >= 1 ? ` (~${fmtCount(Math.round(ps.viewsPerDollarV))} views ≈ $1)` : '';
      const unitStr = fmtUnitMoney(ps.perViewV);
      const rpmVal = ps.partial ? L(`约 ${fmtMoney(ps.rpmV)}`, `~${fmtMoney(ps.rpmV)}`) : fmtMoney(ps.rpmV);
      const per1MVal = per1M ? (ps.partial ? L(`约 ${per1M}`, `~${per1M}`) : per1M) : null;
      const note = ps.partial
        ? L(
          `目前仅同步到其中 ${ps.covered} 天曝光，单价按日均推算整期（折合每次蓝V曝光约 ${unitStr}${perDollarInlineZh}）。在「分析」页选 3 个月可补齐完整数据。`,
          `Only ${ps.covered} of ${ps.days} days synced; rate is estimated from the daily average (~${unitStr} per verified view${perDollarEn}). Open Analytics with a 3M range once to fill all days.`
        )
        : L(
          `折合每次蓝V曝光约 ${unitStr}${perDollarZh}；X 未公开实际单价，此为参考值`,
          `~${unitStr} per verified view${perDollarEn}. Implied rate from this period's views; X publishes no official rate.`
        );
      return tip(L(`${fmtDay(p.date)} 已发放`, `Paid ${fmtDay(p.date)}`), [
        [L('金额', 'Amount'), fmtMoney(p.amount), true],
        [L('对应曝光期', 'Views window'), win],
        [L('蓝V曝光', 'Verified views'), fmtCount(ps.rawImpV)],
        per1M && [L('总曝光', 'Total views'), fmtCount(ps.rawImp)],
        [L('每千次蓝V曝光', 'Per 1K verified'), rpmVal, true],
        per1MVal && [L('每百万总曝光', 'Per 1M total views'), per1MVal],
      ], note);
    }
    return tip(L(`${fmtDay(p.date)} 已发放`, `Paid ${fmtDay(p.date)}`), [
      [L('金额', 'Amount'), fmtMoney(p.amount), true],
      win && [L('对应曝光期', 'Views window'), win],
    ], L(
      '暂无该期完整曝光数据；在「分析」页选 3 个月同步后即可反推每曝光单价',
      'Not enough view data for this period yet; open Analytics with a 3-month range to calculate per-view rates.'
    ));
  }


  /** 「?」悬停浮层的预估计算明细：公式 + 三步算式 */
  function renderCalc(e) {
    const ne = e.nextEst;
    const c = e.calib || {};
    const span = (from, to) => fmtRange(from, E.addDays(to, -1));
    const head = `<div class="tt">${L('下次收益是怎么估出来的', 'How the next payout is estimated')}</div>`;
    if (!ne || !ne.est) {
      return `${head}<div class="tn">${L('还缺少数据，暂时估不出来。打开一次「分析」页（时间范围选 3 个月）和「收益」页后即可计算。', 'Not enough data yet. Open Analytics once (set the range to 3 months) and the Rewards page to enable the estimate.')}</div>`;
    }
    if (ne.fromHistory || !c.rpm) {
      return `${head}
        <div class="calc-f">${L('预估 ≈ 最近几次发放金额的中间值', 'Estimate ≈ median of recent payouts')}</div>
        <div class="tn">${L(`还没有往期对应的蓝V曝光数据，只能先按最近几次发放金额粗估：<b>${money0(ne.est.mid)}</b>（${money0(ne.est.lo)} ～ ${money0(ne.est.hi)}）。打开「分析」页、时间范围选 3 个月同步后，会改为按曝光单价精确计算。`,
          `No verified-view history for past periods yet, so this is a rough estimate from recent payouts: <b>${money0(ne.est.mid)}</b> (${money0(ne.est.lo)}–${money0(ne.est.hi)}). Open Analytics with a 3-month range to switch to the per-view rate.`)}</div>`;
    }
    const rows = c.samples.map((x) => `<div class="calc-r"><span>${L(`${fmtDay(x.date)} 发放`, `Paid ${fmtDay(x.date)}`)} <i>${L(`${span(x.from, x.to)} 蓝V曝光`, `Verified ${span(x.from, x.to)}`)}${x.covered < x.days ? L(`（按已同步 ${x.covered} 天推算）`, ` (estimated from ${x.covered} synced days)`) : ''}</i></span><b>${fmtMoney(x.amount)} ÷ ${fmtCount(x.impV)}</b></div>`).join('');
    const n = c.samples.length;
    const step2 = ne.projected
      ? `<div class="calc-r"><span>${L(`本期已统计 ${ne.covered} 天`, `${ne.covered} days so far`)}</span><b>${fmtCount(ne.impV)}</b></div>
         <div class="calc-r"><span>${L(`日均 ${fmtCount(ne.perDay)} × ${ne.days} 天，预计整期`, `${fmtCount(ne.perDay)}/day × ${ne.days} days, full period`)}</span><b>≈ ${fmtCount(ne.projectedImpV)}</b></div>`
      : `<div class="calc-r"><span>${L(`${ne.days} 天合计`, `${ne.days}-day total`)}</span><b>${fmtCount(ne.impV)}</b></div>`;
    const usedImpV = ne.projected ? ne.projectedImpV : ne.impV;
    return `${head}
      <div class="calc-f">${L('预估收益 = 本期蓝V曝光 × 每千次单价 ÷ 1000', 'Estimate = verified views × rate per 1K ÷ 1000')}</div>
      <div class="calc-s"><div class="calc-t"><em>1</em>${L(`算单价：最近 ${n} 期发放 ÷ 对应蓝V曝光`, `Rate: last ${n} payout${n > 1 ? 's' : ''} ÷ their verified views`)}</div>${rows}
        <div class="calc-r sum"><span>${n > 1 ? L('合计 ', 'Total ') : ''}${fmtMoney(c.totalAmount)} ÷ ${fmtCount(c.totalImpV)} × 1000</span><b>${L(`每千次 ${fmtMoney(c.rpm.mid)}`, `${fmtMoney(c.rpm.mid)} / 1K`)}</b></div></div>
      <div class="calc-s"><div class="calc-t"><em>2</em>${L(`本期蓝V曝光（${span(ne.from, ne.to)}，周二截止）`, `This period's verified views (${span(ne.from, ne.to)}, ends Tue)`)}</div>${step2}</div>
      <div class="calc-s"><div class="calc-t"><em>3</em>${L('相乘得出预估', 'Multiply')}</div>
        <div class="calc-r sum"><span>${fmtCount(usedImpV)} × ${fmtMoney(c.rpm.mid)} ÷ 1000</span><b>≈ ${money0(ne.est.mid)}</b></div>
        ${ne.projected && ne.soFar != null ? `<div class="calc-r"><span>${L('其中目前已赚', 'Earned so far')}</span><b>≈ ${money0(ne.soFar)}</b></div>` : ''}
        ${n > 1 ? `<div class="calc-r"><span>${L('按各期单价最低/最高算的区间', 'Range (lowest/highest rate)')}</span><b>${L(`${money0(ne.est.lo)} ～ ${money0(ne.est.hi)}`, `${money0(ne.est.lo)}–${money0(ne.est.hi)}`)}</b></div>` : ''}
      </div>
      <div class="tn">${L('每期只算发放日前那个周二截止的 14 天蓝V曝光；X 的数据通常晚 1–2 天更新。估算仅供参考，以 X 实际发放为准。', 'Each payout counts the 14 days of verified views ending the Tuesday before it. X data usually lags 1–2 days. Estimates only; X\'s actual payout prevails.')}</div>`;
  }

  function renderEarnings(m, ui) {
    const e = m.earnings;
    const out = [];
    const hasMoney = e.total != null || (m.payouts && m.payouts.length) || e.next;
    if (!hasMoney) {
      out.push(`<div class="enrolled-bar"><span class="tag ok">${L('已开通内容创作收益', 'Creator Rewards enrolled')}</span><a class="mini-link" href="${LINKS.rewards}">${L('去收益页同步金额', 'Sync from Rewards')}</a></div>`);
      out.push(renderTrend(m, L('近 7 天认证曝光', 'Verified views · 7d')));
      return out.join('');
    }
    // 柱状图：最新（下次预估）在最左 → 累计中（如有）→ 已发放按时间由近到远向右排列
    const past = (m.payouts || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    const ne = e.nextEst;
    const showEarned = !!(ne && ne.projected && !ne.fromHistory && ne.soFar != null && ne.soFar > 0 && ne.est && ne.est.mid > 0);
    let nextCol = null;
    if (e.next) {
      if (ne && ne.est) {
        const modeNote = ne.fromHistory
          ? L('按近期发放记录粗估；在分析页选「3 个月」可按曝光单价校准', 'Rough estimate from recent payouts; set Analytics to 3 months for a per-view rate')
          : ne.projected
            ? L('按本期目前日均曝光推算整期，估算仅供参考。', 'Projected from this period\'s daily average so far. Estimate only.')
            : L('按历史单价与本期蓝V曝光估算，仅供参考。', 'Based on past rate and this period\'s verified views. Estimate only.');
        nextCol = {
          kind: 'next', amt: ne.est.mid, lo: ne.est.lo, hi: ne.est.hi, label: money0(ne.est.mid), date: fmtDay(e.next),
          soFar: showEarned ? ne.soFar : null,
          soFarLabel: showEarned ? money0(ne.soFar) : '',
          soFarRatio: showEarned ? Math.min(1, Math.max(0, ne.soFar / ne.est.mid)) : 0,
          tip: tip(L(`${fmtDay(e.next)} 下次发放 · 预估`, `Next payout ${fmtDay(e.next)} · estimate`), [
            [showEarned ? L('整期预估', 'Full est.') : L('预估', 'Estimate'), '~' + fmtMoney(ne.est.mid, 0), true],
            showEarned && [L('目前已赚', 'Earned so far'), '~' + fmtMoney(ne.soFar, 0), true],
            [L('区间', 'Range'), L(`${money0(ne.est.lo)} ～ ${money0(ne.est.hi)}`, `${money0(ne.est.lo)} – ${money0(ne.est.hi)}`)],
            !ne.fromHistory && [L('对应曝光期', 'Views window'), fmtRange(ne.from, E.addDays(ne.to, -1))],
            !ne.fromHistory && [L('本期蓝V曝光', 'Verified views'), fmtCount(ne.impV)],
            !ne.fromHistory && ne.projected && [L('预计整期曝光', 'Projected full period'), fmtCount(ne.projectedImpV)],
          ], modeNote),
        };
      } else {
        nextCol = { kind: 'next pending', amt: 0, label: L('待估', 'TBD'), date: fmtDay(e.next) };
      }
    }
    const a = e.accrual;
    const accrualCol = a && a.est
      ? {
          kind: 'accrual', amt: a.est.mid, label: money0(a.est.mid), date: fmtDay(a.payDate),
          tip: tip(L(`${fmtDay(a.payDate)} 发放 · 累计中`, `Payout ${fmtDay(a.payDate)} · accruing`), [[L('目前累计', 'So far'), '~' + fmtMoney(a.est.mid, 0), true], [L('累计起点', 'Started'), fmtDay(a.from)], [L('已累计认证曝光', 'Verified so far'), fmtCount(a.impV)], m.dataTo && [L('数据截至', 'Data through'), fmtDay(m.dataTo)]], L('这一期还在增长，数字会继续变化', 'Still growing; numbers will change')),
        }
      : null;
    const pastCols = past.map((p) => ({
      kind: 'past',
      amt: p.amount,
      label: money0(p.amount),
      date: fmtDay(p.date),
      tip: renderPastTip(p, e.payoutStats && e.payoutStats[p.date]),
    }));
    const rightCols = [accrualCol, ...pastCols].filter(Boolean);
    const cols = [nextCol, ...rightCols].filter(Boolean);
    const useSplit = !!(nextCol && rightCols.length >= 4);
    const showScrollHint = (useSplit && rightCols.length > 5) || (!nextCol && rightCols.length > 6);
    const pillText = past.length ? L(`共 ${past.length} 期 · 右侧可滑 →`, `${past.length} payouts · scroll →`) : '';
    out.push(`<div class="big-row${showScrollHint && pillText ? ' has-pill' : ''}"><div class="big">${fmtMoney(e.total)}<span class="cap">${L('累计收益', 'total earned')}</span></div>${showScrollHint && pillText ? `<span class="hist-pill">${pillText}</span>` : ''}</div>`);

    const max = Math.max(1, ...cols.map((c) => c.amt || 0));
    const pct = (v) => Math.max(2, Math.round((v / max) * 100));
    if (cols.length) {
      const renderInnerBar = (c, barPct) => {
        if (!(c.soFarRatio > 0)) return '';
        const soFarPct = Math.max(4, Math.min(100, Math.round(c.soFarRatio * 100)));
        const fillPx = (barPct / 100) * 78 * (soFarPct / 100);
        const compact = String(c.soFarLabel || '').length >= 6 ? ' compact' : '';
        if (fillPx >= 32) {
          return `<span class="so-far${compact}" style="height:${soFarPct}%"><span class="sf-k">${L('已赚', 'Earned')}</span><span class="sf-v">${c.soFarLabel}</span></span>`;
        }
        if (fillPx >= 18) {
          return `<span class="so-far${compact}" style="height:${soFarPct}%"><span class="sf-v">${c.soFarLabel}</span></span>`;
        }
        return `<span class="so-far" style="height:${soFarPct}%"></span>`;
      };
      const renderCol = (c, extraCls) => {
        const barPct = c.amt ? pct(c.amt) : 42;
        return `
        <div class="col ${c.kind}${extraCls || ''}"${c.tip ? ' data-tip="1"' : ''}>${c.tip || ''}
          <span class="amt">${c.label}</span>
          <div class="track"><i style="height:${barPct}%">${renderInnerBar(c, barPct)}</i></div>
          <span class="d">${c.date}</span>
        </div>`;
      };
      const legendItems = showEarned
        ? `<span><i class="lg past"></i>${L('已发放', 'Paid')}</span><span><i class="lg earned"></i>${L('已赚', 'Earned')} <b class="lg-val">${money0(ne.soFar)}</b></span><span><i class="lg next"></i>${L('整期预估', 'Full est.')}<button type="button" class="q-btn" data-tip="wide" aria-label="${L('预估怎么算的', 'How it\'s estimated')}">?<span class="tip-src" hidden>${renderCalc(e)}</span></button></span>`
        : `<span><i class="lg past"></i>${L('已发放', 'Paid')}</span><span><i class="lg next"></i>${L('下次预估', 'Next (est.)')}<button type="button" class="q-btn" data-tip="wide" aria-label="${L('预估怎么算的', 'How it\'s estimated')}">?<span class="tip-src" hidden>${renderCalc(e)}</span></button></span>`;
      let chartHtml;
      if (useSplit) {
        chartHtml = `<div class="chart-split"><div class="chart-pin">${renderCol(nextCol)}</div><div class="chart-scroll-wrap"><div class="chart-scroll">${rightCols.map((c) => renderCol(c, ' slot-a')).join('')}</div>${showScrollHint ? '<div class="scroll-fade" aria-hidden="true"></div>' : ''}</div></div>`;
      } else if (!nextCol && rightCols.length > 6) {
        chartHtml = `<div class="chart-split"><div class="chart-scroll-wrap"><div class="chart-scroll">${rightCols.map((c) => renderCol(c, ' slot-a')).join('')}</div><div class="scroll-fade" aria-hidden="true"></div></div></div>`;
      } else {
        chartHtml = `<div class="chart">${cols.map((c) => renderCol(c)).join('')}</div>`;
      }
      out.push(`${chartHtml}<div class="legend">${legendItems}${a && a.est ? `<span><i class="lg accrual"></i>${L('累计中', 'Accruing')}</span>` : ''}</div>`);
    }

    // 发放周期进度
    if (e.next && m.daysToNext != null && m.daysToNext >= 0) {
      const elapsed = Math.min(14, Math.max(0, 14 - m.daysToNext));
      const rpm = e.calib && e.calib.rpm;
      const nS = e.calib.samples ? e.calib.samples.length : 0;
      const info = tip(L('估算依据', 'Estimate basis'), [
        ne && !ne.fromHistory && [L('下次发放对应', 'Next payout covers'), fmtRange(ne.from, E.addDays(ne.to, -1))],
        ne && !ne.fromHistory && [L('本期蓝V曝光', 'Verified views'), fmtCount(ne.impV), true],
        rpm && [L('每千次认证曝光', 'Per 1K verified'), fmtMoney(rpm.mid), true],
        rpm && [L('单价区间', 'Rate range'), L(`${fmtMoney(rpm.lo)} ～ ${fmtMoney(rpm.hi)}`, `${fmtMoney(rpm.lo)} – ${fmtMoney(rpm.hi)}`)],
        rpm && [L('校准依据', 'Based on'), e.calib.mode === 'partial' ? L(`按最近 ${nS} 期部分数据粗估`, `partial data, last ${nS} periods`) : L(`最近 ${nS} 次发放`, `last ${nS} payouts`)],
        ne && ne.fromHistory && [L('校准依据', 'Based on'), L('按近期发放记录粗估', 'recent payouts (rough)')],
        a && a.impV > 0 && [L(`下下期累计（${fmtDay(a.from)} 起）`, `Following period (from ${fmtDay(a.from)})`), fmtCount(a.impV)],
        m.dataTo && [L('数据截至', 'Data through'), fmtDay(m.dataTo)],
      ], L('估算仅供参考，以 X 实际发放为准', 'Estimates only; X\'s actual payout prevails'));
      out.push(`<div class="cycle"><div class="row tight"><span class="k">${L('距下次发放内容奖励', 'Next rewards payout in')}</span><span class="v">${L(`${m.daysToNext} 天`, `${m.daysToNext}d`)} <span class="info" data-tip="1" tabindex="0">ⓘ${info}</span></span></div>
        <div class="bar seg14">${Array.from({ length: 14 }, (_, i) => `<i class="${i < elapsed ? 'on' : ''}"></i>`).join('')}</div></div>`);
    }
    out.push(renderSince(m, false));
    out.push(renderTrend(m, L('近 7 天认证曝光', 'Verified views · 7d')));
    return out.join('');
  }

  function renderTop(m) {
    const s = m.settings;
    const TAB_ICONS = {
      // 短帖：对话气泡
      post: '<svg class="tab-ic" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/><path d="M5 6.2h6M5 8.2h3.5"/></svg>',
      // 文章：带折角的文档
      article: '<svg class="tab-ic" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 1.8h5.5l3 3v9.4H4z"/><path d="M9.5 1.8v3h3M6 8h4.5M6 10.5h4.5"/></svg>',
    };
    const tab = (k, label) => `<button class="seg${s.tab === k ? ' on' : ''}" data-act="tab" data-v="${k}">${TAB_ICONS[k] || ''}${label}</button>`;
    const rng = (k) => `<button class="seg${s.range === k ? ' on' : ''}" data-act="range" data-v="${k}">${L(`近 ${k} 天`, `${k} days`)}</button>`;
    const srt = (k, label) => `<button class="seg${s.sortBy === k ? ' on' : ''}" data-act="sort" data-v="${k}">${label}</button>`;
    const head = `<div class="tophead"><span class="title">${L('近期我的爆款', 'My top posts')}</span><span class="segs">${tab('post', L('短帖', 'Posts'))}${tab('article', L('文章', 'Articles'))}</span></div>
      <div class="tophead small"><span class="segs">${rng(7)}${rng(30)}</span><span class="segs">${srt('impressions', L('曝光', 'Views'))}${srt('engagementRate', L('互动率', 'Eng. rate'))}</span></div>`;
    if (!m.hasPosts) {
      return `${head}<a class="ob-step compact" data-onboard-target="stepContent" href="${LINKS.content}">
        ${ONBOARD_SVGS.content}
        <div class="ob-info">
          <div class="ob-sh"><b>${L('同步近期爆款', 'Sync top posts')}</b></div>
          <div class="ob-sd">${L('打开数据分析 › 内容一次，查看你的爆款榜', 'Open Analytics › Content once to see your top posts')}</div>
        </div>
        <span class="ob-cta">${L('去打开 →', 'Open →')}</span>
      </a>`;
    }
    if (!m.top.length) {
      return `${head}<div class="empty">${L(`最近 ${s.range} 天没有${s.tab === 'article' ? '文章' : '短帖'}数据。可在 <a href="${LINKS.content}">内容页</a> 调整时间范围后再看。`, `No ${s.tab === 'article' ? 'articles' : 'posts'} in the last ${s.range} days. Try a wider range on the <a href="${LINKS.content}">Content page</a>.`)}</div>`;
    }
    const topImp = Math.max(1, ...m.top.map((p) => p.impressions));
    const items = m.top.map((p, i) => `
      <a class="post${i < 3 ? ` r${i + 1}` : ''}" href="${esc(p.url)}" target="_blank" rel="noopener">
        <span class="n">${i + 1}</span>
        <span class="body"><span class="txt">${esc(p.text || (p.kind === 'article' ? L('（文章）', '(Article)') : L('（无文字）', '(no text)')))}</span>
        <span class="meta"><span class="pbar"><i style="width:${Math.max(3, Math.round((p.impressions / topImp) * 100))}%"></i></span><b>${fmtCount(p.impressions)}</b>
        <span class="mm">${L('互动', 'Eng.')} ${(p.rate * 100).toFixed(1)}%${p.bookmarks ? ` · ${L('藏', 'Saves')} ${fmtCount(p.bookmarks)}` : ''}${p.media === 'video' ? ' · ▶' : p.media === 'image' ? ` · ${L('图', 'Img')}` : ''}</span></span></span>
      </a>`).join('');
    const ins = m.insights.length ? `<div class="insight"><div class="ins-h">${L('爆款公式解读', 'What your top posts share')}</div><div class="ins-b">${m.insights.map(esc).join(' · ')}</div></div>` : '';
    const rep = m.replyShare >= 0.15 ? `<div class="hint">${L(`最近 ${s.range} 天 ${fmtPct(m.replyShare)} 的曝光来自回复，回复不计入奖励。`, `${fmtPct(m.replyShare)} of views in the last ${s.range} days came from replies, which don't count toward rewards.`)}</div>` : '';
    return head + ins + items + rep;
  }

  const ICONS = {
    share: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
    sync: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    log: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-5"/><path d="M9.5 15.5 12 18l2.5-2.5"/></svg>',
    tabMe: '<svg class="tab-ic" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 13.5h11"/><path d="M4.2 11V8.2M8 11V4.5M11.8 11V6.5"/></svg>',
    tabRadar: '<svg class="tab-ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/></svg>',
    tabBench: '<svg class="tab-ic" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><circle cx="8" cy="8" r="2.9"/><circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none"/></svg>',
    sparkle: '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8 1.2 9.6 6.4 14.8 8 9.6 9.6 8 14.8 6.4 9.6 1.2 8 6.4 6.4Z"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
    trash: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5l.5 8.5h5L11 4.5"/></svg>',
    xLogo: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>',
    verified: '<svg viewBox="0 0 22 22" width="13" height="13" aria-hidden="true" style="flex:none"><path fill="#1d9bf0" d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816z"/><path fill="#fff" d="M9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"/></svg>',
  };

  const MASCOT_CLOUD_SVG = `<svg class="cp-mascot-svg" viewBox="0 0 88 80" width="66" height="60" aria-hidden="true">
    <path class="cp-m-star" fill="#f5b301" d="M14 14 16.3 20.7 23 23 16.3 25.3 14 32 11.7 25.3 5 23 11.7 20.7Z"/>
    <g class="cp-m-body">
      <path fill="#1d9bf0" d="M48 11c5.2 0 9.7 3 11.7 7.4 4.8-.6 9.7 1.7 12.2 6.1 2.4 4.3 1.9 9.5-.9 13.3 3.7 3.2 4.8 8.6 2.3 13.1-2.5 4.6-7.7 6.8-12.7 5.7-2.4 4.4-7.1 7.2-12.6 7.2-5.4 0-10.1-2.8-12.5-7.1-5 1.1-10.2-1.2-12.7-5.8-2.4-4.5-1.4-9.8 2.3-13-2.9-3.8-3.3-9-1-13.3 2.5-4.4 7.4-6.7 12.2-6.1C38.3 14 42.8 11 48 11Z"/>
      <g class="cp-m-eyes">
        <rect fill="#ffffff" x="39" y="29" width="5.5" height="10" rx="2.75" transform="rotate(-8 41.7 34)"/>
        <rect fill="#ffffff" x="51" y="29" width="5.5" height="10" rx="2.75" transform="rotate(6 53.7 34)"/>
      </g>
      <path d="M43 44.5c2.2 2.2 6.8 2.2 9 0" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>
      <path class="cp-m-arm-l" d="M28 50c-3.5 3.8-4 8.2-1.5 11.2 2.2 2.6 6.2 2.4 8.5-.4" fill="none" stroke="#1d9bf0" stroke-width="7.5" stroke-linecap="round"/>
      <path class="cp-m-arm-r" d="M68 50c3.5 3.8 4 8.2 1.5 11.2-2.2 2.6-6.2 2.4-8.5-.4" fill="none" stroke="#1d9bf0" stroke-width="7.5" stroke-linecap="round"/>
    </g>
  </svg>`;

  const MASCOT_MINI_SVG = `<svg class="xguru-feed-mascot" viewBox="0 0 88 80" width="16" height="15" aria-hidden="true">
    <path fill="#f5b301" d="M14 14 16.3 20.7 23 23 16.3 25.3 14 32 11.7 25.3 5 23 11.7 20.7Z"/>
    <path fill="#1d9bf0" d="M48 11c5.2 0 9.7 3 11.7 7.4 4.8-.6 9.7 1.7 12.2 6.1 2.4 4.3 1.9 9.5-.9 13.3 3.7 3.2 4.8 8.6 2.3 13.1-2.5 4.6-7.7 6.8-12.7 5.7-2.4 4.4-7.1 7.2-12.6 7.2-5.4 0-10.1-2.8-12.5-7.1-5 1.1-10.2-1.2-12.7-5.8-2.4-4.5-1.4-9.8 2.3-13-2.9-3.8-3.3-9-1-13.3 2.5-4.4 7.4-6.7 12.2-6.1C38.3 14 42.8 11 48 11Z"/>
    <rect fill="#ffffff" x="39" y="29" width="5.5" height="10" rx="2.75" transform="rotate(-8 41.7 34)"/>
    <rect fill="#ffffff" x="51" y="29" width="5.5" height="10" rx="2.75" transform="rotate(6 53.7 34)"/>
    <path d="M43 44.5c2.2 2.2 6.8 2.2 9 0" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>
  </svg>`;

  function renderSkeleton() {
    return `<div class="skel-overlay" aria-label="${L('正在同步数据', 'Syncing data')}">
      <div class="skel-card">
        <div class="skel-row"><span class="sk sk-h1"></span><span class="sk sk-pill"></span></div>
        <div class="sk sk-chart"></div>
        <div class="sk sk-trend"></div>
        <div class="skel-sep"></div>
        <div class="skel-row"><span class="sk sk-h2"></span><span class="sk sk-pill"></span></div>
        <div class="skel-list">
          <div class="skel-item"><span class="sk sk-dot"></span><div class="skel-lines"><span class="sk sk-l1"></span><span class="sk sk-l2"></span></div></div>
          <div class="skel-item"><span class="sk sk-dot"></span><div class="skel-lines"><span class="sk sk-l1 w80"></span><span class="sk sk-l2 w55"></span></div></div>
          <div class="skel-item"><span class="sk sk-dot"></span><div class="skel-lines"><span class="sk sk-l1 w90"></span><span class="sk sk-l2 w60"></span></div></div>
          <div class="skel-item"><span class="sk sk-dot"></span><div class="skel-lines"><span class="sk sk-l1 w75"></span><span class="sk sk-l2 w50"></span></div></div>
        </div>
      </div>
    </div>`;
  }

  const MODE_SVGS = {
    sidebar: `<svg class="mode-svg" viewBox="0 0 132 76" aria-hidden="true">
      <rect class="ms-bg" x="1" y="1" width="130" height="74" rx="7"/>
      <rect class="ms-g" x="7" y="9" width="14" height="4" rx="2"/>
      <rect class="ms-g" x="7" y="17" width="16" height="4" rx="2"/>
      <rect class="ms-g" x="7" y="25" width="12" height="4" rx="2"/>
      <rect class="ms-g" x="7" y="33" width="15" height="4" rx="2"/>
      <line class="ms-ln" x1="28" y1="2" x2="28" y2="74"/>
      <rect class="ms-g" x="33" y="9" width="24" height="4" rx="2"/>
      <rect class="ms-card" x="33" y="17" width="49" height="23" rx="4"/>
      <circle class="ms-g" cx="40" cy="24" r="3"/>
      <rect class="ms-g" x="46" y="22" width="28" height="3" rx="1.5"/>
      <rect class="ms-g" x="46" y="28" width="20" height="3" rx="1.5"/>
      <rect class="ms-card" x="33" y="44" width="49" height="23" rx="4"/>
      <circle class="ms-g" cx="40" cy="51" r="3"/>
      <rect class="ms-g" x="46" y="49" width="26" height="3" rx="1.5"/>
      <rect class="ms-g" x="46" y="55" width="18" height="3" rx="1.5"/>
      <line class="ms-ln" x1="87" y1="2" x2="87" y2="74"/>
      <rect class="ms-g" x="92" y="8" width="33" height="6" rx="3"/>
      <rect class="ms-hl" x="92" y="18" width="33" height="33" rx="4.5"/>
      <circle class="ms-hl-dot" cx="97" cy="23.5" r="2"/>
      <rect class="ms-hl-bar" x="102" y="22" width="14" height="3" rx="1.5"/>
      <rect class="ms-hl-bar" x="96" y="30" width="7" height="14" rx="1.5"/>
      <rect class="ms-hl-bar" x="105" y="27" width="7" height="17" rx="1.5"/>
      <rect class="ms-hl-dash" x="114" y="31" width="7" height="13" rx="1.5"/>
      <rect class="ms-card" x="92" y="55" width="33" height="13" rx="4"/>
    </svg>`,
    float: `<svg class="mode-svg" viewBox="0 0 132 76" aria-hidden="true">
      <rect class="ms-bg" x="1" y="1" width="130" height="74" rx="7"/>
      <rect class="ms-g" x="7" y="9" width="14" height="4" rx="2"/>
      <rect class="ms-g" x="7" y="17" width="16" height="4" rx="2"/>
      <rect class="ms-g" x="7" y="25" width="12" height="4" rx="2"/>
      <rect class="ms-g" x="7" y="33" width="15" height="4" rx="2"/>
      <line class="ms-ln" x1="28" y1="2" x2="28" y2="74"/>
      <rect class="ms-g" x="33" y="9" width="24" height="4" rx="2"/>
      <rect class="ms-card" x="33" y="17" width="49" height="23" rx="4"/>
      <circle class="ms-g" cx="40" cy="24" r="3"/>
      <rect class="ms-g" x="46" y="22" width="28" height="3" rx="1.5"/>
      <rect class="ms-g" x="46" y="28" width="20" height="3" rx="1.5"/>
      <rect class="ms-card" x="33" y="44" width="49" height="23" rx="4"/>
      <circle class="ms-g" cx="40" cy="51" r="3"/>
      <rect class="ms-g" x="46" y="49" width="26" height="3" rx="1.5"/>
      <rect class="ms-g" x="46" y="55" width="18" height="3" rx="1.5"/>
      <line class="ms-ln" x1="87" y1="2" x2="87" y2="74"/>
      <rect class="ms-g" x="92" y="8" width="33" height="6" rx="3"/>
      <rect class="ms-card" x="92" y="18" width="33" height="20" rx="4"/>
      <rect class="ms-card" x="92" y="42" width="33" height="25" rx="4"/>
      <rect class="ms-shadow" x="85" y="29" width="40" height="40" rx="5.5"/>
      <rect class="ms-hl-float" x="83" y="27" width="40" height="40" rx="5.5"/>
      <circle class="ms-hl-dot" cx="89" cy="33" r="2.2"/>
      <rect class="ms-hl-bar" x="94" y="31.5" width="16" height="3" rx="1.5"/>
      <rect class="ms-hl-bar" x="88" y="41" width="8" height="16" rx="1.5"/>
      <rect class="ms-hl-bar" x="99" y="38" width="8" height="19" rx="1.5"/>
      <rect class="ms-hl-dash" x="110" y="43" width="8" height="14" rx="1.5"/>
    </svg>`,
  };

  function renderSettings(m, ui) {
    const s = m.settings;
    const embedSidebar = s.embedSidebar !== false;
    const lang = s.lang === 'zh' || s.lang === 'en' ? s.lang : 'auto';
    const exportDone = !!(ui && ui.exportNote);
    return `<div class="settings">
      <div class="set-head">
        <button type="button" class="back-btn" data-act="settings-back">${ICONS.back}<span>${L('返回', 'Back')}</span></button>
      </div>
      <div class="set-group">
        <div class="set-field">
          <div class="set-lbl">${L('面板显示方式', 'Panel position')}</div>
          <div class="mode-grid" data-set-mode="embedSidebar" data-val="${embedSidebar ? 'sidebar' : 'float'}">
            <button type="button" class="mode-card${embedSidebar ? ' on' : ''}" data-act="set-mode" data-v="sidebar">
              ${MODE_SVGS.sidebar}
              <span class="mode-name">${L('嵌入右侧栏', 'In sidebar')}</span>
              <span class="mode-desc">${L('融入页面，不遮挡内容', 'Blends in, never covers content')}</span>
            </button>
            <button type="button" class="mode-card${!embedSidebar ? ' on' : ''}" data-act="set-mode" data-v="float">
              ${MODE_SVGS.float}
              <span class="mode-name">${L('悬浮弹窗', 'Floating')}</span>
              <span class="mode-desc">${L('右下角悬浮，自由拖动', 'Bottom-right, draggable')}</span>
            </button>
          </div>
        </div>
        <div class="set-field">
          <div class="set-lbl">${L('语言', 'Language')}</div>
          <div class="segs lang-segs" data-set-choice="lang" data-val="${esc(lang)}">
            ${[['auto', L('跟随浏览器', 'Auto')], ['zh', '简体中文'], ['en', 'English']].map(([v, n]) => `<button type="button" class="seg${lang === v ? ' on' : ''}" data-act="set-choice" data-v="${v}">${n}</button>`).join('')}
          </div>
        </div>
        <div class="set-field">
          <div class="set-persona-box">
            <div class="set-persona-head">
              <span class="set-mascot" aria-hidden="true">${MASCOT_CLOUD_SVG}</span>
              <div class="set-persona-meta">
                <div class="set-subhead">
                  <span>${L('小精灵设定', 'Spirit instructions')}</span>
                </div>
                <div class="set-hint">${L('创作小精灵将严格遵循自定义的创作设定要求', 'The writing spirit strictly follows your custom style instructions')}</div>
              </div>
            </div>
            <textarea class="set-textarea" rows="3" maxlength="2000" data-set-textarea="copilotPersona" placeholder="${L('例如：口语化短句、每段不超过 2 句、少用破折号、多讲实操细节、结尾加一句开放提问…', 'e.g. Short conversational sentences, max 2 lines per paragraph, concrete takeaways, end with a question…')}">${esc(s.copilotPersona || '')}</textarea>
          </div>
          <div class="segs lang-segs" data-set-choice="aiProvider" data-val="${esc(s.aiProvider === 'openai-compatible' ? 'openai-compatible' : 'x-grok')}">
            <button type="button" class="seg${s.aiProvider !== 'openai-compatible' ? ' on' : ''}" data-act="set-choice" data-v="x-grok">${L('X 内置 Grok（免 Key）', 'X Grok (no key)')}</button>
            <button type="button" class="seg${s.aiProvider === 'openai-compatible' ? ' on' : ''}" data-act="set-choice" data-v="openai-compatible">${L('自定义 API', 'Custom API')}</button>
          </div>
          <div class="set-api-box${s.aiProvider === 'openai-compatible' ? '' : ' hidden'}" data-api-box="1">
            <input type="text" class="set-inp" data-set-str="aiBaseUrl" value="${esc(s.aiBaseUrl || '')}" placeholder="Base URL (https://api.deepseek.com/v1)">
            <input type="text" class="set-inp" data-set-str="aiModel" value="${esc(s.aiModel || '')}" placeholder="${L('模型名（如 deepseek-chat）', 'Model (e.g. gpt-4o-mini)')}">
            <input type="password" class="set-inp" data-set-aikey="1" value="${esc((ui && ui.aiKeyMasked) || '')}" placeholder="${L('API Key（仅存本机）', 'API Key (stored locally)')}">
          </div>
        </div>
      </div>
      <div class="set-cards">
        <button type="button" class="diag-card${exportDone ? ' done' : ''}" data-act="export-log">
          <span class="diag-ic" aria-hidden="true">${ICONS.log}</span>
          <span class="diag-txt">
            <b>${L('导出日志', 'Export log')}</b>
            <span>${exportDone ? esc(ui.exportNote) : L('仅含状态，不含隐私', 'No private data')}</span>
          </span>
          <span class="diag-go">${exportDone ? L('已导出 ✓', 'Exported ✓') : L('导出 JSON', 'Export JSON')}</span>
        </button>
        <a class="rate-card" href="${esc(reviewUrl())}" target="_blank" rel="noopener">
          <span class="rate-stars" aria-hidden="true">★★★★★</span>
          <span class="rate-txt">
            <b>${L('给个五星好评', 'Leave a review')}</b>
            <span>${L('支持作者持续更新', 'Support future updates')}</span>
          </span>
          <span class="rate-go">${L('去评价 →', 'Review →')}</span>
        </a>
      </div>
      <div class="btns">
        <button type="button" data-act="clear" class="danger">${L('清空数据', 'Clear data')}</button>
        <span class="btns-right">
          <button type="button" data-act="settings-back">${L('取消', 'Cancel')}</button>
          <button type="button" data-act="save-settings" class="primary">${L('保存', 'Save')}</button>
        </span>
      </div>
    </div>`;
  }

  function logoHtml() {
    const url = typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function'
      ? chrome.runtime.getURL('icons/icon48.png')
      : null;
    return url ? `<img class="logo" src="${esc(url)}" alt="">` : '<span class="dot"></span>';
  }

  const ONBOARD_SVGS = {
    analytics: `<svg class="ob-svg" viewBox="0 0 64 46" aria-hidden="true">
      <rect class="ms-bg" x="1" y="1" width="62" height="44" rx="6"/>
      <rect class="ms-g" x="6" y="7" width="18" height="3.5" rx="1.7"/>
      <rect class="ms-hl" x="6" y="14" width="52" height="25" rx="4"/>
      <polyline class="ob-ln" points="11,33 20,27 29,30 39,20 49,24 54,19"/>
      <circle class="ms-hl-dot" cx="54" cy="19" r="2.2"/>
    </svg>`,
    content: `<svg class="ob-svg" viewBox="0 0 64 46" aria-hidden="true">
      <rect class="ms-bg" x="1" y="1" width="62" height="44" rx="6"/>
      <rect class="ms-g" x="6" y="7" width="20" height="3.5" rx="1.7"/>
      <rect class="ms-hl" x="6" y="14" width="52" height="25" rx="4"/>
      <circle class="ms-hl-dot" cx="12" cy="21" r="2.2"/>
      <rect class="ms-hl-bar" x="17" y="19.5" width="32" height="3" rx="1.5"/>
      <circle class="ms-hl-dot" cx="12" cy="27" r="2.2"/>
      <rect class="ms-hl-bar" x="17" y="25.5" width="24" height="3" rx="1.5"/>
      <circle class="ms-hl-dot" cx="12" cy="33" r="2.2"/>
      <rect class="ms-hl-dash" x="17" y="31.5" width="20" height="3" rx="1.5"/>
    </svg>`,
    rewards: `<svg class="ob-svg" viewBox="0 0 64 46" aria-hidden="true">
      <rect class="ms-bg" x="1" y="1" width="62" height="44" rx="6"/>
      <rect class="ms-g" x="6" y="7" width="22" height="3.5" rx="1.7"/>
      <rect class="ms-hl" x="6" y="14" width="52" height="25" rx="4"/>
      <rect class="ms-hl-bar" x="12" y="25" width="9" height="10" rx="2"/>
      <rect class="ms-hl-bar" x="26" y="21" width="9" height="14" rx="2"/>
      <rect class="ms-hl-dash" x="40" y="23" width="11" height="12" rx="2"/>
    </svg>`,
    done: `<svg class="ob-svg" viewBox="0 0 64 46" aria-hidden="true">
      <rect class="ms-bg" x="1" y="1" width="62" height="44" rx="6"/>
      <rect class="ms-card" x="6" y="7" width="28" height="32" rx="3.5"/>
      <rect class="ms-g" x="10" y="12" width="18" height="3" rx="1.5"/>
      <rect class="ms-g" x="10" y="19" width="20" height="3" rx="1.5"/>
      <rect class="ms-g" x="10" y="26" width="14" height="3" rx="1.5"/>
      <rect class="ms-hl" x="38" y="7" width="20" height="24" rx="4"/>
      <circle class="ms-hl-dot" cx="43" cy="12" r="1.8"/>
      <rect class="ms-hl-bar" x="41" y="18" width="4" height="9" rx="1"/>
      <rect class="ms-hl-bar" x="47" y="16" width="4" height="11" rx="1"/>
      <rect class="ms-hl-dash" x="53" y="19" width="3" height="8" rx="1"/>
      <rect class="ms-card" x="38" y="34" width="20" height="5" rx="2"/>
    </svg>`,
  };

  function renderOnboarding(m) {
    const step1Done = !!(m.updated && m.updated.ocr) || m.status !== 'unknown';
    const step2Done = !!m.hasOverview;
    const stepContentDone = !!m.hasContentSynced;
    const doneCount = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (stepContentDone ? 1 : 0);
    return `<div class="ob">
      <div class="ob-top">
        <div>
          <div class="ob-title">${L('3 步开启自动数据看板', '3 steps to your auto dashboard')}</div>
          <div class="ob-sub">${L(`适用于已开通 X 蓝V（Premium）的账号，首次各点开一次，之后每 ${Number(m.settings.syncIntervalMin) || 3} 分钟自动同步`, `For X Premium (Blue) accounts. Open each once to sync every ${Number(m.settings.syncIntervalMin) || 3} min`)}</div>
        </div>
        <span class="ob-prog">${doneCount}/3</span>
      </div>
      <a class="ob-step${step1Done ? ' done' : ''}" data-onboard-target="step1" href="${LINKS.rewards}">
        ${ONBOARD_SVGS.rewards}
        <div class="ob-info">
          <div class="ob-sh"><span class="ob-num">1</span><b>${L('同步收益与状态', 'Sync earnings & status')}</b></div>
          <div class="ob-sd">${L('打开原创内容奖励页，先确认开通状态与收益/门槛', 'Open Creator Rewards to check status, payouts & eligibility')}</div>
        </div>
        <span class="ob-cta">${step1Done ? L('✓ 已同步', '✓ Synced') : L('去打开 →', 'Open →')}</span>
      </a>
      <a class="ob-step${step2Done ? ' done' : ''}" data-onboard-target="step2" href="${LINKS.analytics}">
        ${ONBOARD_SVGS.analytics}
        <div class="ob-info">
          <div class="ob-sh"><span class="ob-num">2</span><b>${L('同步曝光趋势', 'Sync views & trends')}</b></div>
          <div class="ob-sd">${L('打开 X 数据分析页读取每日曝光与蓝V占比', 'Open X Analytics to read daily views & verified share')}</div>
        </div>
        <span class="ob-cta">${step2Done ? L('✓ 已同步', '✓ Synced') : L('去打开 →', 'Open →')}</span>
      </a>
      <a class="ob-step${stepContentDone ? ' done' : ''}" data-onboard-target="stepContent" href="${LINKS.content}">
        ${ONBOARD_SVGS.content}
        <div class="ob-info">
          <div class="ob-sh"><span class="ob-num">3</span><b>${L('同步近期爆款', 'Sync top posts')}</b></div>
          <div class="ob-sd">${L('打开数据分析 › 内容页读取近期爆款榜', 'Open Analytics › Content to load top posts')}</div>
        </div>
        <span class="ob-cta">${stepContentDone ? L('✓ 已同步', '✓ Synced') : L('去打开 →', 'Open →')}</span>
      </a>
      <div class="ob-final">
        ${ONBOARD_SVGS.done}
        <div class="ob-info">
          <div class="ob-sh"><span class="ob-num ok">✓</span><b>${L('完成！常驻 X 右侧栏', 'Done! Lives in your X sidebar')}</b></div>
          <div class="ob-sd">${L('回到主页自动刷新收益、热点、对标与蓝 V 小精灵 AI 写稿', 'Earnings, hot radar, watchlist & AI drafts on Home')}</div>
        </div>
      </div>
    </div>`;
  }

  function renderOnboardingModal(m, logo) {
    return `<div class="ob-backdrop" data-act="dismiss-onboard">
      <div class="ob-modal" role="dialog" aria-modal="true" aria-label="${L('蓝V大神新手引导', 'XGuru setup guide')}" data-stop="1">
        <div class="ob-mhead">
          <span class="brand">${logo}${brandName()}</span>
          <button type="button" class="ob-close" data-act="dismiss-onboard" title="${L('稍后再说', 'Later')}" aria-label="${L('关闭', 'Close')}">✕</button>
        </div>
        ${renderOnboarding(m)}
        <div class="ob-mfoot">
          <button type="button" class="ob-skip" data-act="dismiss-onboard">${L('稍后再说', 'Later')}</button>
        </div>
      </div>
    </div>`;
  }

  function renderPremiumLocked(m) {
    const hasPageProgress = m.showThresholdProgress &&
      (m.progress.impressions.source === 'page' || m.progress.followers.source === 'page');
    const progHtml = hasPageProgress
      ? `<div class="prem-prog">${renderProgress(m)}</div>`
      : `<a class="prem-link" href="${LINKS.rewards}">${L('查看创作者收益门槛 →', 'Check Creator Rewards eligibility →')}</a>`;
    return `<div class="prem-card">
      <span class="prem-badge">${L('需开通 X 蓝V（Premium）', 'X Premium required')}</span>
      <div class="prem-title">${L('当前账号暂未开通蓝V权限', 'Analytics requires X Premium')}</div>
      <div class="prem-desc">${L(`@${esc(m.handle)} 尚未订阅 X 蓝V，X 官方限制免费账号访问数据分析与创作者收益。`, `@${esc(m.handle)} does not have X Premium yet. X limits Analytics and Creator Rewards to Premium accounts.`)}</div>
      ${progHtml}
      <div class="prem-acts">
        <a class="prem-btn pri" href="${LINKS.premium}">${L('去开通 X 蓝V', 'Upgrade to X Premium')}</a>
        <a class="prem-btn" href="${LINKS.analytics}">${L('已开通，重新检测', 'Already subscribed? Recheck')}</a>
      </div>
      <div class="prem-note">${L('如果你还有其他已开通蓝V的 X 账号，切换登录后会自动展示完整看板。', 'Have another X Premium account? Switch accounts and your dashboard will load automatically.')}</div>
    </div>`;
  }

  function renderCelebrateModal(m, logo, ui) {
    ui = ui || {};
    if (ui.celebrateStep === 'spirit') {
      const chips = LANG === 'en'
        ? [
          { id: 'quote', iconPath: 'icons/tpl-quote.png', label: 'Short & punchy', val: 'Short & punchy, conversational tone' },
          { id: 'checklist', iconPath: 'icons/tpl-checklist.png', label: 'Bullet list', val: 'Lead with conclusion, 3 tight bullets' },
          { id: 'contrarian', iconPath: 'icons/tpl-contrarian.png', label: 'Sharp take', val: 'Sharp contrarian take + open question' },
          { id: 'story', iconPath: 'icons/tpl-story.png', label: 'Before / After', val: 'Concrete before/after workflow details' },
        ]
        : [
          { id: 'quote', iconPath: 'icons/tpl-quote.png', label: '口语短句', val: '口语短句，少用破折号' },
          { id: 'checklist', iconPath: 'icons/tpl-checklist.png', label: '干货清单', val: '干货清单，结论先行' },
          { id: 'contrarian', iconPath: 'icons/tpl-contrarian.png', label: '犀利观点', val: '观点犀利，结尾加开放提问' },
          { id: 'story', iconPath: 'icons/tpl-story.png', label: '实操对比', val: '多讲实操细节，真实对比变化' },
        ];
      const draftVal = ui.celebratePersonaDraft !== undefined
        ? ui.celebratePersonaDraft
        : ((m.settings && m.settings.copilotPersona) || '');
      const draftStr = String(draftVal || '');
      const placeholder = L(
        '例如：口语短句、少用破折号、多讲实操细节…',
        'e.g. Short punchy lines, concrete takeaways…',
      );
      const spiritCardsHtml = chips.map((c) => {
        const ic = copilotTplIconUrl(c);
        const on = draftStr.includes(c.val);
        return `<button type="button" class="cp-tpl celeb-spirit-card${on ? ' on' : ''}" data-act="celebrate-persona-chip" data-v="${esc(c.val)}" aria-pressed="${on ? 'true' : 'false'}" title="${esc(c.val)}">${ic ? `<img class="cp-tpl-ic" src="${esc(ic)}" alt="" aria-hidden="true">` : ''}<span class="cp-tpl-lb">${esc(c.label)}</span></button>`;
      }).join('');
      return `<div class="ob-backdrop" data-act="dismiss-celebrate">
        <div class="ob-modal celeb-modal celeb-spirit" role="dialog" aria-modal="true" aria-label="${L('定制你的蓝V小精灵', 'Meet your AI Spirit')}" data-stop="1">
          <div class="ob-mhead celeb-mhead has-back">
            <button type="button" class="celeb-back" data-act="celebrate-back">← ${L('返回', 'Back')}</button>
            <button type="button" class="ob-close" data-act="dismiss-celebrate" title="${L('关闭', 'Close')}" aria-label="${L('关闭', 'Close')}">✕</button>
          </div>
          <div class="celeb-body celeb-spirit-body">
            <div class="celeb-spirit-hero">
              <span class="celeb-spirit-mascot">${MASCOT_CLOUD_SVG}</span>
              <div class="celeb-speech">${L('告诉我你的口吻，之后都按你的风格写～', "Tell me your style — I'll draft in your voice!")}</div>
            </div>
            <div class="celeb-title">${L('定制你的蓝V小精灵', 'Meet your AI Spirit')}</div>
            <div class="celeb-spirit-grid cp-tpl-row" role="group" aria-label="${esc(L('选择常用写作风格', 'Quick style cards'))}">${spiritCardsHtml}</div>
            <textarea class="celeb-textarea" rows="3" maxlength="2000" data-celeb-persona="1" placeholder="${placeholder}">${esc(draftVal)}</textarea>
            <div class="celeb-trust">
              <div class="celeb-trust-row">
                <span class="celeb-trust-ic" aria-hidden="true">✦</span>
                <span>${L('默认用你自己的 X Grok，无需填 Key', 'Uses your own X Grok · no key needed')}</span>
              </div>
              <div class="celeb-trust-row">
                <span class="celeb-trust-ic" aria-hidden="true">⇄</span>
                <span>${L('支持在设置里随时切换自定义 API', 'Switch to a custom API anytime in Settings')}</span>
              </div>
              <div class="celeb-trust-row">
                <span class="celeb-trust-ic" aria-hidden="true">🛡</span>
                <span>${L('数据仅存本地，100% 归你所有', 'Local-only storage · 100% your data')}</span>
              </div>
            </div>
            <div class="celeb-actions split">
              <button type="button" class="celeb-btn ghost" data-act="celebrate-home">${L('稍后再设', 'Later')}</button>
              <button type="button" class="celeb-btn primary" data-act="celebrate-save-spirit">${L('保存并回主页', 'Save & start')}</button>
            </div>
            <button type="button" class="celeb-foot-link" data-act="celebrate-open-api">${L('去配置自定义 API →', 'Custom API →')}</button>
          </div>
        </div>
      </div>`;
    }
    const sparks = Array.from({ length: 8 }, (_, i) => `<i class="sp sp-${i + 1}"></i>`).join('');
    const sub = m.isEnrolled
      ? L('数据已同步，创作副驾已就绪', 'Synced and ready on Home')
      : L('进度已同步，创作副驾已就绪', 'Progress synced and ready on Home');
    const step2Label = m.isEnrolled
      ? L('创作者收益与状态已同步', 'Creator rewards & status synced')
      : L('收益门槛与进度已同步', 'Eligibility & progress synced');
    const perks = [
      L('24h 热点雷达', '24h hot-post radar'),
      L('对标账号近期爆款', 'Creator watchlist hits'),
      L('蓝 V 小精灵 AI 写稿', 'Copilot AI tweet drafts'),
    ];
    return `<div class="ob-backdrop" data-act="dismiss-celebrate">
      <div class="ob-modal celeb-modal" role="dialog" aria-modal="true" aria-label="${L('恭喜你，加入蓝V大神', 'Welcome to XGuru!')}" data-stop="1">
        <div class="ob-mhead celeb-mhead">
          <button type="button" class="ob-close" data-act="dismiss-celebrate" title="${L('关闭', 'Close')}" aria-label="${L('关闭', 'Close')}">✕</button>
        </div>
        <div class="celeb-body">
          <div class="celeb-stage" aria-hidden="true">
            <span class="celeb-sparks">${sparks}</span>
            <span class="celeb-badge">
              ${m.avatar ? `<img class="celeb-avatar" src="${esc(m.avatar)}" alt="">` : logo}
              <span class="celeb-star">${ICONS.verified}</span>
            </span>
          </div>
          <div class="celeb-title">${L('恭喜你，加入蓝V大神', 'Welcome to XGuru!')}</div>
          <div class="celeb-sub">${sub}</div>
          <div class="celeb-list">
            <div class="celeb-list-in celeb-grid">
              <div class="celeb-col">
                <div class="celeb-item"><span class="celeb-ck">✓</span><span>${L('曝光趋势已同步', 'Views & trends synced')}</span></div>
                <div class="celeb-item"><span class="celeb-ck">✓</span><span>${step2Label}</span></div>
                <div class="celeb-item"><span class="celeb-ck">✓</span><span>${L('近期爆款榜已就绪', 'Top posts ready')}</span></div>
              </div>
              <div class="celeb-col">
                ${perks.map((p) => `<div class="celeb-item"><span class="celeb-ck perk" aria-hidden="true">✦</span><span>${p}</span></div>`).join('')}
              </div>
            </div>
          </div>
          <div class="celeb-actions celeb-actions-stack">
            <button type="button" class="celeb-btn primary" data-act="celebrate-next-spirit">${L('下一步：配置小精灵设定 →', 'Next: Set up AI Spirit →')}</button>
            <button type="button" class="celeb-skip-link" data-act="celebrate-home">${L('先跳过，回到主页', 'Skip to Home')}</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  function fmtVelocity(v) {
    if (!Number.isFinite(v) || v <= 0) return '0/h';
    if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M/h`;
    if (v >= 1000) return `${(v / 1000).toFixed(1)}k/h`;
    return `${Math.round(v)}/h`;
  }

  function renderVelocityBadge(v) {
    const num = Number.isFinite(v) && v > 0 ? v : 0;
    const tier = num >= 10000 ? 'hot' : (num >= 1000 ? 'rising' : 'calm');
    const icon = tier === 'hot' ? '🔥' : (tier === 'rising' ? '🚀' : '🌱');
    const tip = L(
      `曝光流速：约 ${Math.round(num).toLocaleString('en-US')}/小时`,
      `Velocity: ~${Math.round(num).toLocaleString('en-US')} views/hour`,
    );
    return `<span class="vel-pill vel-${tier}" title="${esc(tip)}">${icon} ${esc(fmtVelocity(num))}</span>`;
  }

  function pickTweetText(t) {
    if (R && typeof R.pickDisplayText === 'function') return R.pickDisplayText(t, LANG);
    if (!t) return '';
    const orig = String(t.text || '');
    const tr = String(t.translatedText || '').trim();
    if (!tr) return orig;
    const dst = String(t.translatedLang || '').toLowerCase();
    if (!dst || dst.startsWith(LANG === 'en' ? 'en' : 'zh')) return tr;
    return orig;
  }

  function tweetTitleAttr(t) {
    const disp = pickTweetText(t);
    const orig = String((t && t.text) || '');
    if (disp && orig && disp !== orig) {
      return `${disp}\n\n${L('原文：', 'Original: ')}${orig}`;
    }
    return orig || disp;
  }

  function renderPanelTabs(m) {
    const tab = (m.settings && m.settings.panelTab) || 'me';
    const highMatches = (m.radar && m.radar.items || []).filter((t) => t && t.isHighMatch).length;
    const candCount = (m.benchmarks && m.benchmarks.candidates || []).length;
    const item = (id, icon, label, badge) =>
      `<button type="button" class="seg panel-tab${tab === id ? ' on' : ''}" data-act="panel-tab" data-v="${id}">${icon}<span>${label}</span>${badge ? `<em class="pt-badge">${badge}</em>` : ''}</button>`;
    return `<div class="panel-tabs segs" role="tablist">
      ${item('me', ICONS.tabMe, L('我的', 'Me'), 0)}
      ${item('radar', ICONS.tabRadar, L('热点', 'Hot'), highMatches > 0 && tab !== 'radar' ? Math.min(9, highMatches) : 0)}
      ${item('benchmarks', ICONS.tabBench, L('对标', 'Watch'), candCount > 0 && tab !== 'benchmarks' ? Math.min(9, candCount) : 0)}
    </div>`;
  }

  function renderRadarTab(m, ui) {
    const s = m.settings || {};
    const filter = s.radarFilter || 'all';
    const allItems = (m.radar && Array.isArray(m.radar.items)) ? m.radar.items : [];
    const bmHandles = new Set(((m.benchmarks && m.benchmarks.list) || []).map((b) => String(b.handle || '').toLowerCase()));
    const shown = allItems.filter((t) => {
      if (filter === 'match') return !!t.isHighMatch;
      if (filter === 'fast') return (t.velocity || 0) >= 2000;
      return true;
    }).slice(0, 15);

    const limited = m.rateLimitUntil && m.rateLimitUntil > m.now;
    const coolMin = limited ? Math.max(1, Math.ceil((m.rateLimitUntil - m.now) / 60000)) : 0;
    const syncText = limited
      ? L(`已触发限流保护，约 ${coolMin} 分钟后恢复`, `Rate-limit pause (~${coolMin}m left)`)
      : (ui.radarSyncing
        ? L('正在刷新热点…', 'Refreshing feed…')
        : (m.radar && m.radar.updatedAt
          ? L(`${fmtAgo(m.radar.updatedAt, m.now)}更新 · 每 15 分钟自动同步`, `Updated ${fmtAgo(m.radar.updatedAt, m.now)} · Auto 15m`)
          : L('浏览主页或点刷新捕获圈内 24h 热帖', 'Browse Home or refresh to capture 24h hot posts')));

    const filters = [
      ['all', L('全部', 'All')],
      ['match', L('高匹配', 'Best Match')],
      ['fast', L('高流速', 'Fastest')],
    ].map(([k, lb]) => `<button type="button" class="pill-f${filter === k ? ' on' : ''}" data-act="radar-filter" data-v="${k}">${lb}</button>`).join('');

    const toolbar = `<div class="sub-bar">
      <div class="pill-filters">${filters}</div>
      <button type="button" class="mini-act${ui.radarSyncing ? ' busy' : ''}" data-act="radar-sync"${ui.radarSyncing || limited ? ' disabled' : ''}>${ui.radarSyncing ? L('刷新中', 'Syncing') : L('刷新热点', 'Refresh')}</button>
    </div>
    <div class="sub-status${limited ? ' warn' : ''}">${esc(syncText)}</div>`;

    if (!shown.length) {
      const emptyMsg = filter !== 'all' && allItems.length
        ? L('当前筛选下暂无热帖，试试切换到「全部」或继续刷一会儿时间线。', 'No posts match this filter yet. Switch to All or keep scrolling X.')
        : L('暂无 24h 热帖。刷一下 X 首页时间线，或点击右上角「刷新热点」即可自动捕获圈内起势内容。', 'No 24h hot posts yet. Scroll your X Home feed or click Refresh above.');
      return `${toolbar}<div class="empty-card">${emptyMsg}</div>`;
    }

    const rows = shown.map((t, i) => {
      const rankCls = i < 3 ? ` r${i + 1}` : '';
      const isBm = bmHandles.has(String(t.authorHandle || '').toLowerCase());
      const displayText = pickTweetText(t);
      const snippet = [...displayText].slice(0, 60).join('') + ([...displayText].length > 60 ? '…' : '');
      const authorLabel = t.authorName || ('@' + (t.authorHandle || ''));
      const initial = (t.authorName || t.authorHandle || '?').slice(0, 1).toUpperCase();
      const avaHtml = t.authorAvatar
        ? `<img class="cp-ava" src="${esc(t.authorAvatar)}" alt="">`
        : `<span class="cp-ava fb" aria-hidden="true">${esc(initial)}</span>`;
      return `<div class="cp-row${rankCls}">
        <span class="n">${i + 1}</span>
        <div class="cp-row-main">
          <a class="cp-row-link" href="${esc(t.url)}" target="_blank" rel="noopener" title="${esc(tweetTitleAttr(t))}">
            <span class="cp-row-txt">${esc(snippet)}</span>
          </a>
          <div class="cp-row-meta">
            <span class="cp-author-wrap" title="@${esc(t.authorHandle || '')}">${avaHtml}<span class="cp-author">${esc(authorLabel)}</span></span>
            ${renderVelocityBadge(t.velocity)}
            <span>· ${L('互动', 'Eng')} ${(Number(t.engRate || 0) * 100).toFixed(1)}%</span>
          </div>
          <div class="cp-row-foot">
            <span class="cp-row-tags">${t.isHighMatch ? `<span class="cp-tag">${L('高匹配', 'Match')}</span>` : ''}</span>
            <div class="cp-row-btns">
              ${isBm ? '' : `<button type="button" class="chip-xs" data-act="bm-quick-add" data-v="${esc(t.authorHandle)}" title="${L('加入对标账号', 'Add to Watchlist')}">+ ${L('对标', 'Watch')}</button>`}
              <button type="button" class="chip-xs pri" data-act="copilot-open" data-src="radar" data-v="${esc(t.id)}">${ICONS.sparkle}<span>${L('借势写', 'Draft')}</span></button>
            </div>
          </div>
        </div>
      </div>`;
    }).join('');

    return `${toolbar}<div class="cp-list">${rows}</div>`;
  }

  function renderBenchmarksTab(m, ui) {
    const s = m.settings || {};
    const bms = (m.benchmarks && Array.isArray(m.benchmarks.list)) ? m.benchmarks.list : [];
    const cands = (m.benchmarks && Array.isArray(m.benchmarks.candidates)) ? m.benchmarks.candidates : [];
    const limited = m.rateLimitUntil && m.rateLimitUntil > m.now;

    if (ui.bmDetailHandle) {
      const target = bms.find((b) => String(b.handle || '').toLowerCase() === String(ui.bmDetailHandle).toLowerCase());
      if (!target) {
        return `<div class="empty-card">${L('未找到该对标账号', 'Creator not found')} <button type="button" class="chip-xs" data-act="bm-back">${L('返回', 'Back')}</button></div>`;
      }
      const rangeDays = s.bmRange === 30 ? 30 : 7;
      const sortBy = s.bmSort === 'velocity' ? 'velocity' : 'views';
      const detail = B ? B.getBenchmarkTopPosts(target, { rangeDays, sortBy, now: m.now, limit: 8, lang: LANG }) : { top: [], summary: '' };
      const fetching = ui.bmFetchingHandle && ui.bmFetchingHandle.toLowerCase() === target.handle.toLowerCase();

      const header = `<div class="bm-dhead">
        <button type="button" class="back-btn" data-act="bm-back">${ICONS.back}<span>${L('对标近期爆款', 'Creator top posts')}</span></button>
        <div class="bm-dtools">
          <button type="button" class="icon-btn${fetching ? ' spinning' : ''}" data-act="bm-refresh-one" data-v="${esc(target.handle)}" title="${L('刷新该账号', 'Refresh creator')}"${fetching || limited ? ' disabled' : ''}>${ICONS.sync}</button>
          <button type="button" class="icon-btn" data-act="bm-remove" data-v="${esc(target.handle)}" title="${L('移出对标', 'Remove')}">${ICONS.trash}</button>
        </div>
      </div>
      <div class="bm-profile">
        ${target.avatar ? `<img class="bm-ava" src="${esc(target.avatar)}" alt="">` : `<span class="bm-ava fb">${esc(target.handle.slice(0, 1).toUpperCase())}</span>`}
        <div class="bm-pinfo">
          <b>${esc(target.name || target.handle)}</b>
          <span>@${esc(target.handle)} · ${target.updatedAt ? L(`更新于 ${fmtAgo(target.updatedAt, m.now)}`, `Updated ${fmtAgo(target.updatedAt, m.now)}`) : L('正在拉取…', 'Fetching…')}</span>
        </div>
      </div>
      <div class="tophead small">
        <span class="segs">
          <button type="button" class="seg${rangeDays === 7 ? ' on' : ''}" data-act="bm-range" data-v="7">${L('近 7 天', '7 days')}</button>
          <button type="button" class="seg${rangeDays === 30 ? ' on' : ''}" data-act="bm-range" data-v="30">${L('近 30 天', '30 days')}</button>
        </span>
        <span class="segs">
          <button type="button" class="seg${sortBy === 'views' ? ' on' : ''}" data-act="bm-sort" data-v="views">${L('曝光', 'Views')}</button>
          <button type="button" class="seg${sortBy === 'velocity' ? ' on' : ''}" data-act="bm-sort" data-v="velocity">${L('流速', 'Velocity')}</button>
        </span>
      </div>`;

      if (target.lastError && !detail.top.length) {
        return `${header}<div class="empty-card warn">${esc(target.lastError)}</div>`;
      }
      if (!detail.top.length) {
        return `${header}<div class="empty-card">${fetching ? L('正在从 X 网页拉取该账号近期推文…', 'Loading creator posts from X…') : L(`近 ${rangeDays} 天暂无归档推文，可点右上角刷新按钮同步。`, `No posts archived in last ${rangeDays} days. Click refresh above.`)}</div>`;
      }

      const maxMetric = Math.max(1, ...detail.top.map((p) => sortBy === 'velocity' ? (p.velocity || 0) : (p.views || 0)));
      const ins = detail.summary
        ? `<div class="insight"><div class="ins-h">${L('爆款特征解读', 'Top post patterns')}</div><div class="ins-b">${esc(detail.summary)}</div></div>`
        : '';
      const postsHtml = detail.top.map((p, i) => {
        const val = sortBy === 'velocity' ? p.velocity : p.views;
        const pct = Math.max(4, Math.round((val / maxMetric) * 100));
        const displayText = pickTweetText(p);
        const snippet = [...displayText].slice(0, 44).join('') + ([...displayText].length > 44 ? '…' : '');
        return `<div class="cp-row${i < 3 ? ` r${i + 1}` : ''}">
          <span class="n">${i + 1}</span>
          <div class="cp-row-main">
            <a class="cp-row-link" href="${esc(p.url)}" target="_blank" rel="noopener" title="${esc(tweetTitleAttr(p))}">
              <span class="cp-row-txt">${esc(snippet)}</span>
            </a>
            <div class="cp-row-meta">
              <span class="pbar"><i style="width:${pct}%"></i></span>
              ${sortBy === 'velocity' ? renderVelocityBadge(p.velocity) : `<b>${esc(fmtCount(p.views))}</b>`}
              <span>· ${L('互动', 'Eng')} ${(Number(p.engRate || 0) * 100).toFixed(1)}%${p.bookmarks ? ` · ${L('藏', 'Saves')} ${fmtCount(p.bookmarks)}` : ''}</span>
            </div>
          </div>
          <div class="cp-row-btns">
            <button type="button" class="chip-xs pri" data-act="copilot-open" data-src="bm" data-bm="${esc(target.handle)}" data-v="${esc(p.id)}">${ICONS.sparkle}<span>${L('借势写', 'Draft')}</span></button>
          </div>
        </div>`;
      }).join('');
      return `${header}${ins}<div class="cp-list">${postsHtml}</div>`;
    }

    const activeTrack = s.bmTrack || 'all';
    const tracks = [{ id: 'all', zh: '全部', en: 'All' }].concat(B ? B.PRESET_TRACKS : []);
    const trackPills = tracks.map((t) =>
      `<button type="button" class="pill-f${activeTrack === t.id ? ' on' : ''}" data-act="bm-track" data-v="${t.id}">${esc(LANG === 'en' ? t.en : t.zh)}</button>`
    ).join('');

    const drawerOpen = ui.bmAddOpen != null ? Boolean(ui.bmAddOpen) : !bms.length;
    const topTools = `<div class="sub-bar bm-top">
      <div class="pill-filters scroll-x">${trackPills}</div>
    </div>`;
    const addBar = `<div class="bm-add-row">
      <input type="text" class="bm-inp" data-bm-input="1" placeholder="${L('输入 @handle 或主页链接', '@handle or x.com URL')}">
      <button type="button" class="mini-act solid" data-act="bm-add-submit">${L('添加', 'Add')}</button>
      <button type="button" class="mini-act bm-discover-btn${drawerOpen ? ' open' : ''}" data-act="bm-toggle-add" aria-expanded="${drawerOpen ? 'true' : 'false'}" title="${drawerOpen ? L('收起推荐博主', 'Hide recommended creators') : L('展开推荐博主', 'Browse recommended creators')}">
        <span>${L('推荐博主', 'Discover')}</span>
        <svg class="bm-chev" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>
      </button>
    </div>${ui.bmAddError ? `<div class="bm-err">${esc(ui.bmAddError)}</div>` : ''}`;

    let addDrawer = '';
    if (drawerOpen) {
      const curTrack = activeTrack === 'all' ? 'ai_tools' : activeTrack;
      const presets = (B ? B.PRESET_CREATORS : []).filter((p) => activeTrack === 'all' || p.track === curTrack);
      const bmSet = new Set(bms.map((b) => String(b.handle || '').toLowerCase()));
      const avatarByHandle = new Map();
      const radarItems = m && m.radar && Array.isArray(m.radar.items) ? m.radar.items : [];
      for (const it of radarItems) {
        const h = String((it && (it.authorHandle || (it.author && it.author.handle) || it.handle)) || '').trim().toLowerCase();
        const av = String((it && (it.authorAvatar || (it.author && it.author.avatar) || it.avatar)) || '').trim();
        if (h && av) avatarByHandle.set(h, av);
      }
      for (const c of cands) {
        const h = String((c && c.handle) || '').trim().toLowerCase();
        const av = String((c && c.avatar) || '').trim();
        if (h && av) avatarByHandle.set(h, av);
      }
      for (const b of bms) {
        const h = String((b && b.handle) || '').trim().toLowerCase();
        const av = String((b && b.avatar) || '').trim();
        if (h && av) avatarByHandle.set(h, av);
      }
      if (m && m.handle && m.avatar) {
        avatarByHandle.set(String(m.handle).trim().toLowerCase(), String(m.avatar).trim());
      }
      const candByHandle = new Map();
      for (const c of cands) {
        const ch = String((c && c.handle) || '').trim();
        if (!ch) continue;
        candByHandle.set(ch.toLowerCase(), {
          handle: ch,
          name: String((c && c.name) || ch),
          avatar: String((c && c.avatar) || ''),
          maxViews: Number(c && c.maxViews) || 0,
        });
      }
      const seenHandles = new Set();
      const cards = [];
      const pushCard = (item, candInfo) => {
        const ih = String((item && item.handle) || '').trim();
        const key = ih.toLowerCase();
        if (!key || seenHandles.has(key)) return;
        seenHandles.add(key);
        cards.push({
          handle: ih,
          name: String((item && item.name) || (candInfo && candInfo.name) || ih),
          avatar: String((item && item.avatar) || (candInfo && candInfo.avatar) || ''),
          isCand: Boolean(candInfo),
          maxViews: candInfo ? candInfo.maxViews : 0,
        });
      };
      if (activeTrack === 'all') {
        for (const c of cands) {
          const key = String((c && c.handle) || '').trim().toLowerCase();
          if (key) pushCard(c, candByHandle.get(key));
        }
        for (const p of presets) pushCard(p, null);
      } else {
        for (const p of presets) {
          const key = String((p && p.handle) || '').trim().toLowerCase();
          pushCard(p, key ? candByHandle.get(key) || null : null);
        }
        for (const c of cands) {
          const key = String((c && c.handle) || '').trim().toLowerCase();
          if (key) pushCard(c, candByHandle.get(key));
        }
      }
      const presetChips = cards.map((c) => {
        const key = c.handle.toLowerCase();
        const added = bmSet.has(key);
        const rawAv = avatarByHandle.get(key) || c.avatar || '';
        const safeAv = /^https?:\/\//i.test(rawAv) ? esc(rawAv) : '';
        const initCh = (Array.from(String(c.name || c.handle || '?').trim())[0] || '?').toUpperCase();
        const tagText = c.isCand
          ? (c.maxViews > 0 ? `🔥 ${esc(fmtCount(c.maxViews))}` : esc(L('同频爆款', 'Spotted')))
          : '';
        const titleText = c.isCand
          ? (c.maxViews > 0
            ? L(`同频高爆款博主 · 最高曝光 ${fmtCount(c.maxViews)}`, `Spotted creator · Peak ${fmtCount(c.maxViews)}`)
            : L('同频高爆款博主', 'Spotted creator'))
          : '';
        const titleAttr = titleText ? ` title="${esc(titleText)}"` : '';
        const inner = `<span class="preset-badge" aria-hidden="true">${added ? '✓' : '+'}</span>`
          + `<span class="preset-ava"><span class="preset-ava-fb">${esc(initCh)}</span>${safeAv ? `<img class="preset-ava-img" src="${safeAv}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`
          + `<span class="preset-name">${esc(c.name)}</span>`
          + `<span class="preset-handle">@${esc(c.handle)}</span>`
          + (tagText ? `<span class="preset-tag" aria-hidden="true">${tagText}</span>` : '');
        const act = c.isCand ? 'bm-cand-add' : 'bm-add-preset';
        if (c.isCand && !added) {
          return `<div class="preset-card is-cand" role="button" tabindex="0" data-act="${act}" data-v="${esc(c.handle)}"${titleAttr}>`
            + `<button type="button" class="preset-dismiss" data-act="bm-cand-dismiss" data-v="${esc(c.handle)}" title="${L('忽略推荐', 'Dismiss')}" aria-label="${L('忽略推荐', 'Dismiss')}">×</button>`
            + inner
            + `</div>`;
        }
        return `<button type="button" class="preset-card${c.isCand ? ' is-cand' : ''}${added ? ' added' : ''}" data-act="${act}" data-v="${esc(c.handle)}"${added ? ' disabled' : ''}${titleAttr}>${inner}</button>`;
      }).join('');
      addDrawer = `<div class="bm-add-box">
        <div class="bm-preset-head">
          <span>${L('快速关注宝藏博主', 'Quick-follow creators')}</span>
          ${activeTrack !== 'all' ? `<button type="button" class="link-btn" data-act="bm-add-track" data-v="${esc(activeTrack)}">${L('一键加入本赛道', 'Add whole track')}</button>` : ''}
        </div>
        <div class="bm-preset-grid">${presetChips}</div>
      </div>`;
    }

    const filteredBms = bms.filter((b) => activeTrack === 'all' || b.track === activeTrack);
    let listHtml = '';
    if (!filteredBms.length) {
      listHtml = `<div class="empty-card">${bms.length ? L('当前分组下暂无对标账号，点上方预设或手动添加即可。', 'No creators in this track yet.') : L('从上方一键导入预设赛道，或输入任意 @handle 开始追踪对标近期爆款。', 'Pick starter creators above or add any @handle to track their recent hits.')}</div>`;
    } else {
      listHtml = `<div class="bm-list">${filteredBms.map((b) => {
        const sub = b.maxViews7d > 0
          ? L(`近7天最高 <b>${fmtCount(b.maxViews7d)}</b>`, `7d peak <b>${fmtCount(b.maxViews7d)}</b>`)
          : (b.updatedAt ? L('近7天暂无记录', 'No 7d posts') : L('点击拉取近期爆款', 'Click to load'));
        const tLbl = B ? B.trackLabel(b.track, LANG) : '';
        return `<div class="bm-row" role="button" tabindex="0" data-act="bm-open" data-v="${esc(b.handle)}">
          ${b.avatar ? `<img class="bm-ava" src="${esc(b.avatar)}" alt="">` : `<span class="bm-ava fb">${esc(b.handle.slice(0, 1).toUpperCase())}</span>`}
          <div class="bm-rmain">
            <div class="bm-rname"><b>${esc(b.name || b.handle)}</b>${tLbl ? `<span class="bm-tchip">${esc(tLbl)}</span>` : ''}</div>
            <div class="bm-rhandle">@${esc(b.handle)}</div>
          </div>
          <div class="bm-rmetric">${sub}</div>
          <span class="bm-go" aria-hidden="true">›</span>
        </div>`;
      }).join('')}</div>`;
    }

    const coolMin = limited ? Math.max(1, Math.ceil((m.rateLimitUntil - m.now) / 60000)) : 0;
    const footBar = bms.length
      ? `<div class="bm-foot">
          <span class="bm-sync-st">${limited ? L(`限流冷却中（约 ${coolMin}m）`, `Rate limit (${coolMin}m)`) : (ui.bmSyncing ? esc(ui.bmSyncProgress || L('正在轮流更新…', 'Refreshing…')) : (m.benchmarks && m.benchmarks.updatedAt ? L(`${fmtAgo(m.benchmarks.updatedAt, m.now)}同步 · 自动轮转`, `Synced ${fmtAgo(m.benchmarks.updatedAt, m.now)} · Auto`) : L('自动轮转更新', 'Auto round-robin')))}</span>
          <button type="button" class="mini-act" data-act="bm-sync-all"${ui.bmSyncing || limited ? ' disabled' : ''}>${ui.bmSyncing ? L('同步中', 'Syncing') : L('全部刷新', 'Refresh all')}</button>
        </div>`
      : '';

    return `${topTools}${addBar}${addDrawer}${listHtml}${footBar}`;
  }

  function copilotTplIconUrl(t) {
    const path = (t && t.iconPath) || (t && t.id ? `icons/tpl-${t.id}.png` : '');
    if (!path) return '';
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
        return chrome.runtime.getURL(path);
      }
    } catch (e) { /* 非扩展环境 */ }
    return '';
  }

  function renderCopilotParts(m, ui) {
    const cp = ui && ui.copilot;
    const isTimelineTrigger = Boolean(cp && cp.source && cp.source.sourceType === 'timeline');
    if (!cp || !cp.open || ui.showSettings || (!isTimelineTrigger && ui.collapsed)) return null;
    const src = cp.source || {};
    const tpls = C ? C.TEMPLATES : [];
    const activeTpl = cp.templateId || 'contrarian';
    const activeTplObj = (C && typeof C.getTemplate === 'function')
      ? C.getTemplate(activeTpl)
      : tpls.find((t) => t.id === activeTpl);
    const activeTplLabel = activeTplObj ? (LANG === 'en' ? activeTplObj.en : activeTplObj.zh) : activeTpl;
    const drafts = Array.isArray(cp.drafts) ? cp.drafts : [];
    const items = drafts.length ? drafts : (cp.text ? [cp.text] : []);
    const angles = Array.isArray(cp.angles) ? cp.angles : [];
    const draftIdx = items.length ? Math.max(0, Math.min(items.length - 1, Number(cp.draftIdx) || 0)) : 0;
    const activeText = items.length ? String(items[draftIdx] || cp.text || '') : '';

    const isPreGen = !cp.loading && !items.length && !cp.error && !cp.generatedTemplateId;
    const normalizeIdeaFn = (C && typeof C.normalizeIdea === 'function')
      ? C.normalizeIdea
      : (s) => String(s || '').replace(/\r\n?/g, '\n').trim();
    const ideaVal = String(cp.idea || '');
    const pendingTplSwitch = Boolean(cp.generatedTemplateId && cp.generatedTemplateId !== activeTpl);
    const pendingIdeaChange = Boolean(cp.generatedTemplateId && normalizeIdeaFn(ideaVal) !== normalizeIdeaFn(cp.generatedIdea));
    const pendingParamsChange = pendingTplSwitch || pendingIdeaChange;

    const headline = isPreGen
      ? (src.authorHandle
        ? L(`基于 @${src.authorHandle} 这条，选风格并给个思路：`, `Pick a style & optional angle for @${src.authorHandle}'s post:`)
        : L('选好风格并输入创作思路，让小精灵来写：', 'Pick a style & optional angle to start drafting:'))
      : (cp.reason
        ? cp.reason
        : (src.isAutoPeek
          ? L(`刚起势 ${fmtCount(src.views)} 曝光，跟你历史爆款很搭，顺手草拟了一条：`, `Rising fast (${fmtCount(src.views)} views) & matches your past hits — drafted a take:`)
          : L(`结合你的历史爆款风格，基于 @${src.authorHandle || ''} 这条草拟好了：`, `Drafted in your voice based on @${src.authorHandle || ''}'s post:`)));

    const srcText = (C && typeof C.pickSourceText === 'function')
      ? C.pickSourceText(src, LANG)
      : String(src.text || '');
    const srcPreviewHtml = isPreGen && srcText
      ? `<div class="cp-src-preview">${esc(srcText)}</div>`
      : '';

    const tplCards = tpls.map((t) => {
      const on = activeTpl === t.id;
      const ic = copilotTplIconUrl(t);
      const lb = LANG === 'en' ? t.en : t.zh;
      const tip = LANG === 'en' ? t.descEn : t.descZh;
      return `<button type="button" class="cp-tpl${on ? ' on' : ''}" data-act="copilot-tpl" data-v="${t.id}" aria-pressed="${on ? 'true' : 'false'}" title="${esc(tip || lb)}">${ic ? `<img class="cp-tpl-ic" src="${esc(ic)}" alt="" aria-hidden="true">` : ''}<span class="cp-tpl-lb">${esc(lb)}</span></button>`;
    }).join('');
    const pendingBarText = pendingTplSwitch
      ? L(`已选「${activeTplLabel}」，点击重新生成`, `"${activeTplLabel}" selected — regenerate`)
      : L('创作思路已更新，点击重新生成', 'Direction updated — regenerate');
    const pendingBar = pendingParamsChange
      ? `<div class="cp-tpl-pending" role="status">
          <span class="cp-tpl-pending-txt">${esc(pendingBarText)}</span>
          <button type="button" class="cp-tpl-pending-btn" data-act="copilot-tpl-regen">${L('重新生成', 'Regenerate')}</button>
        </div>`
      : '';

    let bodyHtml;
    if (isPreGen) {
      bodyHtml = '';
    } else if (cp.loading && !items.length) {
      const loadingCopy = normalizeIdeaFn(ideaVal)
        ? L('蓝V小精灵正在结合你的思路起草 3 个版本…', 'Drafting 3 versions around your direction…')
        : L('蓝V小精灵正在起草 3 个不同方向…', 'Drafting 3 angles in your voice…');
      bodyHtml = `<div class="cp-loading">
        <div class="ld-edge-blur" aria-hidden="true"><div class="ld-edge"></div></div>
        <div class="ld-edge ld-edge-crisp" aria-hidden="true"></div>
        <div class="ld-copy"><span class="cp-spin" aria-hidden="true"></span><span>${loadingCopy}</span></div>
      </div>`;
    } else if (cp.error && !items.length) {
      bodyHtml = `<div class="cp-err">
        <div>${esc(cp.error)}</div>
        <div class="cp-err-acts">
          ${cp.needWarmup ? `<a class="chip-xs pri" href="https://x.com/i/grok" target="_blank" rel="noopener">${L('打开一次 Grok', 'Open Grok once')}</a>` : ''}
          <button type="button" class="chip-xs" data-act="settings">${L('切到自定义 API', 'Use Custom API')}</button>
          <button type="button" class="chip-xs" data-act="copilot-regen">${L('重试', 'Retry')}</button>
        </div>
      </div>`;
    } else {
      const cardsHtml = items.map((txt, i) => {
        const on = i === draftIdx;
        const angleText = String(angles[i] || '').trim();
        const tag = angleText
          ? L(`方向 ${i + 1} · ${angleText}`, `Angle ${i + 1} · ${angleText}`)
          : L(`方向 ${i + 1}`, `Angle ${i + 1}`);
        return `<div class="cp-draft-card${on ? ' on' : ''}" data-act="copilot-pick" data-v="${i}">
          <div class="cp-dc-head">
            <span class="cp-dc-tag">${esc(tag)}</span>
            <span class="cp-dc-pick">${on ? L('✓ 已选中', '✓ Selected') : L('点击选中', 'Select')}</span>
          </div>
          <textarea class="cp-text" data-draft-idx="${i}" rows="9" placeholder="${L('可在这里直接微调草稿…', 'Edit draft before posting…')}">${esc(txt || '')}</textarea>
        </div>`;
      }).join('');
      const dotsHtml = items.map((_, i) =>
        `<button type="button" class="cp-dot${i === draftIdx ? ' on' : ''}" data-act="copilot-pick" data-v="${i}" aria-label="${esc(L(`切换到方向 ${i + 1}`, `Switch to angle ${i + 1}`))}" aria-pressed="${i === draftIdx ? 'true' : 'false'}"></button>`
      ).join('');
      const swipeTip = cp.loading
        ? L(`正在生成第 ${Math.min(3, items.length + 1)}/3 个方向…`, `Drafting angle ${Math.min(3, items.length + 1)}/3…`)
        : L(`右滑看 ${items.length} 个方向 · 点选发布`, `Swipe ${items.length} angles · Click to pick`);
      const metaHtml = (items.length > 1 || cp.loading)
        ? `<div class="cp-carousel-meta"><span class="cp-dots">${dotsHtml}</span><span class="cp-swipe-tip">${esc(swipeTip)}</span></div>`
        : '';
      bodyHtml = `<div class="cp-carousel${items.length > 1 ? ' multi' : ''}">${cardsHtml}</div>
        ${metaHtml}
        ${cp.fillNote ? `<div class="cp-note">${esc(cp.fillNote)}</div>` : ''}`;
    }

    const maxLen = C && C.MAX_PERSONA_LEN ? C.MAX_PERSONA_LEN : 2000;
    const savedPersona = String((m.settings && m.settings.copilotPersona) || '').trim();
    const personaOpen = !!(cp.personaOpen);
    const personaVal = personaOpen && cp.personaDraft != null ? String(cp.personaDraft) : savedPersona;
    const personaBar = `<button type="button" class="cp-persona-bar${personaOpen ? ' open' : ''}" data-act="copilot-persona-toggle" aria-expanded="${personaOpen ? 'true' : 'false'}">
      <span class="cp-p-lbl">${L('小精灵设定', 'Spirit instructions')}</span>
      <span class="cp-p-badge${savedPersona ? ' on' : ''}">${savedPersona ? L('已生效', 'Active') : L('默认', 'Default')}</span>
      <span class="cp-p-act">${personaOpen ? L('收起 ▴', 'Hide ▴') : (savedPersona ? L('编辑 ▾', 'Edit ▾') : L('配置 ▾', 'Set ▾'))}</span>
    </button>`;
    const personaDrawer = `<div class="cp-persona-collapse${personaOpen ? ' open' : ''}" aria-hidden="${personaOpen ? 'false' : 'true'}">
      <div class="cp-persona-collapse-inner">
        <div class="cp-persona-panel">
          <div class="cp-p-hint">${L('创作小精灵将严格遵循自定义的创作设定要求', 'The writing spirit strictly follows your custom style instructions')}</div>
          <textarea class="cp-persona-inp" rows="4" maxlength="${maxLen}" placeholder="${L('写下你希望小精灵遵循的人设、口吻、篇幅或忌讳…', 'Describe your preferred persona, tone, length, or rules…')}">${esc(personaVal)}</textarea>
          <div class="cp-p-foot">
            <span class="cp-p-meta"><span class="cp-p-cnt">${personaVal.length}/${maxLen}</span>${personaVal || savedPersona ? `<button type="button" class="cp-mute" data-act="copilot-persona-clear">${L('清空', 'Clear')}</button>` : ''}</span>
            <span class="cp-p-acts">
              <button type="button" class="chip-xs" data-act="copilot-persona-save">${L('仅保存', 'Save')}</button>
              <button type="button" class="chip-xs pri" data-act="copilot-persona-apply"${cp.loading ? ' disabled' : ''}>${L('保存并重写', 'Save & rewrite')}</button>
            </span>
          </div>
        </div>
      </div>
    </div>`;

    const maxIdeaLen = C && C.MAX_IDEA_LEN ? C.MAX_IDEA_LEN : 500;
    const ideaHtml = `<div class="cp-idea-box">
      <div class="cp-idea-head">
        <span class="cp-idea-lbl">${L('创作思路方向', 'Your direction')}</span>
        <span class="cp-idea-opt">${L('选填', 'Optional')}</span>
        <button type="button" class="cp-mute cp-idea-clr" data-act="copilot-idea-clear"${ideaVal.trim() ? '' : ' style="display:none"'}>${L('清空', 'Clear')}</button>
      </div>
      <textarea class="cp-idea-inp" rows="${isPreGen ? 3 : 2}" maxlength="${maxIdeaLen}" placeholder="${L('写一句你想表达的观点、经历或切入角度；留空则按默认直接生成 3 个版本…', 'Share your take, story, or angle; leave blank to auto-draft 3 angles…')}">${esc(ideaVal)}</textarea>
    </div>`;

    const headHtml = `<div class="cp-top">
        <span class="cp-why">${esc(headline)}</span>
        <button type="button" class="cp-x" data-act="copilot-close" title="${L('关闭', 'Close')}" aria-label="${L('关闭', 'Close')}">✕</button>
      </div>
      ${srcPreviewHtml}
      <div class="cp-tpl-row" role="group" aria-label="${esc(L('选择写作风格', 'Choose writing style'))}">${tplCards}</div>
      ${pendingBar}`;
    const personaHtml = `${personaBar}${personaDrawer}`;
    const footRightHtml = isPreGen
      ? `<button type="button" class="cp-btn pri" data-act="copilot-start">${L('✨ 开始写稿', '✨ Start drafting')}</button>`
      : `${pendingParamsChange
        ? `<button type="button" class="cp-btn sec" data-act="copilot-tpl-regen">${L('重新生成', 'Regenerate')}</button>`
        : `<button type="button" class="cp-btn sec" data-act="copilot-regen"${cp.loading ? ' disabled' : ''}>${L('换个角度', 'New angle')}</button>`}
          <button type="button" class="cp-btn pri" data-act="copilot-fill"${!activeText || cp.loading ? ' disabled' : ''}>${ICONS.xLogo}<span>${L('发布到 X', 'Post to X')}</span></button>`;
    const mainHtml = `${bodyHtml}<div class="cp-foot">
        <div class="cp-foot-left">
          <button type="button" class="cp-mute" data-act="copilot-mute">${L('今日免打扰', 'Mute today')}</button>
        </div>
        <div class="cp-foot-right">
          ${footRightHtml}
        </div>
      </div>`;
    return { headHtml, ideaHtml, personaHtml, mainHtml };
  }

  function renderCopilotBubble(m, ui) {
    const parts = renderCopilotParts(m, ui);
    if (!parts) return '';
    return `<div class="cp-bubble" role="dialog" aria-label="${L('蓝V小精灵草稿建议', 'XGuru draft suggestion')}" data-stop="1">
      <div class="cp-mascot" aria-hidden="true">${MASCOT_CLOUD_SVG}</div>
      <div class="cp-slot-head">${parts.headHtml}</div>
      <div class="cp-slot-idea">${parts.ideaHtml}</div>
      <div class="cp-slot-persona">${parts.personaHtml}</div>
      <div class="cp-slot-main">${parts.mainHtml}</div>
    </div>`;
  }

  function renderAccountBar(m) {
    if (m.followers == null && m.verifiedFollowers == null) return '';
    const verifiedIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="var(--blue)"/><path d="M8.4 12.2l2.4 2.5 5-5.2" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const parts = [];
    const tipParts = [];
    if (m.followers != null) {
      const fStr = Math.round(m.followers).toLocaleString('en-US');
      parts.push(`<span class="acct-stat"><b>${esc(fStr)}</b> ${L('粉丝', 'followers')}</span>`);
      tipParts.push(L(`总粉丝 ${fStr}`, `${fStr} followers`));
    }
    if (m.verifiedFollowers != null) {
      const vStr = Math.round(m.verifiedFollowers).toLocaleString('en-US');
      parts.push(`<span class="acct-stat acct-ver">${verifiedIcon}<b>${esc(vStr)}</b> ${L('蓝 V 粉丝', 'verified')}</span>`);
      const pct = m.followers > 0 ? ((m.verifiedFollowers / m.followers) * 100).toFixed(1) : null;
      tipParts.push(L(
        `蓝 V 粉丝 ${vStr}${pct != null ? `（占 ${pct}%）` : ''}`,
        `${vStr} verified${pct != null ? ` (${pct}%)` : ''}`
      ));
    }
    return `<div class="acct-bar" title="${esc(tipParts.join(' · '))}">${parts.join('<span class="acct-dot" aria-hidden="true">·</span>')}</div>`;
  }

  function render(m, ui) {
    ui = ui || {};
    if (m.lang) setLang(m.lang);
    const logo = logoHtml();
    if (ui.celebrateModal && !ui.showSettings) {
      return renderCelebrateModal(m, logo, ui);
    }
    if (ui.onboardModal && !ui.showSettings) {
      return renderOnboardingModal(m, logo);
    }
    if (ui.collapsed) {
      return renderMini(m, logo);
    }
    const step2Compact = !m.hasOverview
      ? `<a class="ob-step compact" data-onboard-target="step2" href="${LINKS.analytics}">
          ${ONBOARD_SVGS.analytics}
          <div class="ob-info">
            <div class="ob-sh"><b>${L('第 2 步：同步曝光趋势', 'Step 2: sync views & trends')}</b></div>
            <div class="ob-sd">${L('打开 X 数据分析页读取每日曝光走势', 'Open X Analytics to read daily views')}</div>
          </div>
          <span class="ob-cta">${L('去打开 →', 'Open →')}</span>
        </a>`
      : '';
    let body;
    let showTop = !ui.showSettings;
    const panelTab = (m.settings && m.settings.panelTab) || 'me';
    const showTabs = !ui.showSettings && !m.analyticsLocked;
    if (ui.showSettings) body = renderSettings(m, ui);
    else if (m.analyticsLocked) {
      body = renderPremiumLocked(m);
      showTop = false;
    } else if (panelTab === 'radar') {
      body = renderRadarTab(m, ui);
      showTop = false;
    } else if (panelTab === 'benchmarks') {
      body = renderBenchmarksTab(m, ui);
      showTop = false;
    } else if (m.isEnrolled && m.earnings) body = renderEarnings(m, ui) + step2Compact;
    else if (m.showThresholdProgress && (m.hasOverview || m.progress.impressions.source === 'page')) {
      const tag = m.status === 'eligible' ? `<div class="tag ok">${L('已达标，可以申请', 'Eligible — you can apply')}</div>` : m.status === 'pending' ? `<div class="tag">${L('审核中', 'Under review')}</div>` : m.status === 'paused' ? `<div class="tag bad">${L('收益已暂停，详见收益页', 'Rewards paused — see Rewards page')}</div>` : '';
      body = tag + renderProgress(m) + step2Compact;
    } else if (m.hasOverview) {
      body = renderTrend(m, L('近 7 天认证曝光', 'Verified views · 7d')) +
        `<a class="ob-step compact" data-onboard-target="step1" href="${LINKS.rewards}">
          ${ONBOARD_SVGS.rewards}
          <div class="ob-info">
            <div class="ob-sh"><b>${L('还差一步：同步收益页', 'One more step: sync Rewards')}</b></div>
            <div class="ob-sd">${L('自动识别是否已开通并估算下次发放', 'Detects enrollment and estimates your next payout')}</div>
          </div>
          <span class="ob-cta">${L('去打开 →', 'Open →')}</span>
        </a>`;
    } else {
      body = renderOnboarding(m);
      showTop = false;
    }
    const top = showTop ? `<div class="sep"></div>${renderTop(m)}` : '';
    const acctBar = !ui.showSettings && !m.analyticsLocked ? renderAccountBar(m) : '';
    const tabsBar = showTabs ? renderPanelTabs(m) : '';
    const foot = renderFoot(m, ui);
    const hasAnyData = !!(m.hasOverview || m.hasOcr || m.hasPosts);
    const skel = ui.syncing && !ui.showSettings && !hasAnyData && panelTab === 'me' ? renderSkeleton() : '';
    const whoText = m.displayName || ('@' + m.handle);
    const whoTitle = m.displayName ? `${m.displayName} (@${m.handle})` : `@${m.handle}`;
    const copilotHtml = ui.copilotInPortal ? '' : renderCopilotBubble(m, ui);
    return `<div class="card${ui.syncing ? ' is-syncing' : ''}">
      <div class="head" data-drag="1">
        <div class="head-id">
          ${m.avatar ? `<img class="avatar" src="${esc(m.avatar)}" alt="">` : ''}
          <div class="head-meta">
            <span class="who" title="${esc(whoTitle)}">${esc(whoText)}</span>
            <span class="brand head-brand">${logo}<span>${brandName()}</span></span>
          </div>
        </div>
        <span class="tools">
          ${!ui.showSettings && !m.analyticsLocked && (m.hasOverview || (m.earnings && m.earnings.total != null)) ? `<button type="button" class="icon-btn share-btn" data-act="share" title="${L('分享数据卡片', 'Share stats card')}" aria-label="${L('分享数据卡片', 'Share stats card')}">${ICONS.share}</button>` : ''}
          <button type="button" class="icon-btn${ui.syncing ? ' spinning' : ''}" data-act="sync-now" title="${L('立即同步', 'Sync now')}" aria-label="${L('立即同步', 'Sync now')}">${ICONS.sync}</button>
          <button type="button" class="icon-btn${ui.showSettings ? ' active' : ''}" data-act="settings" title="${ui.showSettings ? L('返回面板', 'Back to panel') : L('设置', 'Settings')}" aria-label="${ui.showSettings ? L('返回面板', 'Back to panel') : L('设置', 'Settings')}">${ICONS.settings}</button>
          <button type="button" class="icon-btn" data-act="collapse" title="${L('收起', 'Collapse')}" aria-label="${L('收起', 'Collapse')}">${ICONS.collapse}</button>
        </span>
      </div>
      ${acctBar}
      ${tabsBar}
      <div class="body-wrap">
        <div class="content">${body}${top}</div>
        ${skel}
      </div>
      ${ui.showSettings ? '' : foot}
    </div>${copilotHtml}`;
  }

  function niceMax(v) {
    if (!Number.isFinite(v) || v <= 0) return 10;
    const exp = Math.pow(10, Math.floor(Math.log10(v)));
    for (const s of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]) {
      if (s * exp >= v) return s * exp;
    }
    return 10 * exp;
  }

  function fmtWeekday(dateStr) {
    if (!dateStr) return '';
    const dow = new Date(dateStr + 'T00:00:00Z').getUTCDay();
    return L(['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dow], ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow]);
  }

  function buildWavePlot(vals, opts) {
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals, 0);
    let yMin = 0;
    let yMax = niceMax(rawMax);
    if (opts && opts.zoom) {
      if (rawMax === rawMin) {
        const span = Math.max(10, Math.round(rawMax * 0.05) || 10);
        yMin = Math.max(0, rawMin - span);
        yMax = rawMax + span;
      } else {
        const span = rawMax - rawMin;
        const step = niceMax(span / 4) / 2 || 1;
        yMin = Math.max(0, Math.floor((rawMin - span * 0.12) / step) * step);
        yMax = Math.ceil((rawMax + span * 0.12) / step) * step;
        if (yMax <= yMin) yMax = yMin + step;
      }
    }
    const yMid = Math.round((yMin + yMax) / 2);
    const ySpan = Math.max(1, yMax - yMin);
    const peakIdx = rawMax > 0 ? vals.indexOf(rawMax) : -1;

    const W = 420;
    const H = 80;
    const PAD_T = 14;
    const PAD_B = 72;
    const X_PAD = 21;
    const spanY = PAD_B - PAD_T;
    const n = vals.length;
    const pts = vals.map((v, i) => {
      const x = X_PAD + (n > 1 ? (i / (n - 1)) * (W - 2 * X_PAD) : (W - 2 * X_PAD) / 2);
      const y = PAD_B - ((v - yMin) / ySpan) * spanY;
      return { x, y, xPct: (x / W) * 100, yPct: (y / H) * 100 };
    });

    let linePath = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const mx = ((p0.x + p1.x) / 2).toFixed(1);
      linePath += ` C ${mx},${p0.y.toFixed(1)} ${mx},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
    }
    const areaPath = `${linePath} L ${pts[n - 1].x.toFixed(1)},${PAD_B} L ${pts[0].x.toFixed(1)},${PAD_B} Z`;
    const gridHtml = [PAD_T, (PAD_T + PAD_B) / 2, PAD_B]
      .map((y) => `<line class="exp-chart-grid" x1="${X_PAD}" y1="${y.toFixed(1)}" x2="${W - X_PAD}" y2="${y.toFixed(1)}"/>`)
      .join('');
    return { W, H, rawMax, yMin, yMax, yMid, peakIdx, pts, linePath, areaPath, gridHtml };
  }

  function renderWaveBox(opts) {
    const g = opts.geo;
    return `<div class="exp-chart${opts.dense ? ' dense' : ''}">
      <div class="exp-chart-h">${opts.headHtml}</div>
      <div class="exp-chart-body">
        <div class="exp-chart-y" aria-hidden="true"><span>${fmtCount(g.yMax)}</span><span>${fmtCount(g.yMid)}</span><span>${fmtCount(g.yMin)}</span></div>
        <div class="exp-chart-main">
          <div class="exp-chart-plot">
            <svg class="exp-chart-svg" viewBox="0 0 ${g.W} ${g.H}" preserveAspectRatio="none" aria-hidden="true">
              ${g.gridHtml}
              <path class="exp-chart-area" d="${g.areaPath}"/>
              <path class="exp-chart-line" d="${g.linePath}" vector-effect="non-scaling-stroke"/>
            </svg>
            <div class="exp-chart-hits">${opts.hitsHtml}</div>
          </div>
          <div class="exp-chart-x">${opts.xAxisHtml}</div>
        </div>
      </div>
    </div>`;
  }

  function deriveHourlyFromTrace(trace) {
    if (!trace || trace.length < 4) return [];
    const byHour = new Map();
    for (const pt of trace) {
      const hTs = Math.floor(pt.ts / 3600000) * 3600000;
      byHour.set(hTs, pt.total);
    }
    const hours = [...byHour.keys()].sort((a, b) => a - b);
    if (hours.length < 4) return [];
    const out = [];
    for (let i = 1; i < hours.length; i++) {
      const imp = Math.max(0, byHour.get(hours[i]) - byHour.get(hours[i - 1]));
      out.push({
        ts: hours[i],
        imp,
        prevImp: out.length ? out[out.length - 1].imp : null,
      });
    }
    return out;
  }

  function sparseAxisHtml(list, labelFn) {
    const n = list.length;
    const step = n <= 7 ? 1 : Math.ceil((n - 1) / 5);
    return list.map((item, i) => {
      const show = n <= 7 || i === 0 || i === n - 1 || (i % step === 0 && (n - 1 - i) >= Math.ceil(step * 0.6));
      return show ? { i, label: labelFn(item) } : null;
    });
  }

  /** 近 7 天弹窗顶部每日波浪走势图：左侧 3 档刻度、底部日期、指标切换与逐日悬停明细 */
  function renderExposure7dChart(m, metric) {
    const days = m.daily7;
    if (!days || days.length < 2) return '';
    const key = metric === 'imp' ? 'imp' : 'impV';
    const g = buildWavePlot(days.map((d) => d[key]));
    const hitsHtml = days.map((d, i) => {
      const p = g.pts[i];
      const prev = key === 'imp' ? d.prevImp : d.prevImpV;
      const cur = d[key];
      const diff = prev != null && prev > 0 ? (cur - prev) / prev : null;
      const shareStr = d.share != null ? `${(d.share * 100).toFixed(1)}%` : null;
      const tipHtml = tip(`${fmtDay(d.date)} · ${fmtWeekday(d.date)}`, [
        [L('蓝V曝光', 'Verified views'), fmtCount(d.impV), key === 'impV'],
        [L('总曝光', 'Total views'), fmtCount(d.imp), key === 'imp'],
        shareStr && [L('蓝V占比', 'Verified share'), shareStr],
        diff != null && [L('较前日', 'vs prev day'), `${diff >= 0 ? '+' : ''}${Math.round(diff * 100)}%`],
      ], L('按 UTC 日统计，供观察每日波动趋势', 'UTC daily breakdown for trend reference'));
      const isPeak = i === g.peakIdx;
      const peakTag = isPeak ? `<span class="exp-chart-peak" style="top:${p.yPct.toFixed(2)}%">${fmtCount(g.rawMax)}</span>` : '';
      return `<div class="exp-chart-hit${isPeak ? ' is-peak' : ''}" data-tip="1" tabindex="0" style="left:${p.xPct.toFixed(2)}%">${tipHtml}<i class="exp-chart-vline" aria-hidden="true"></i><i class="exp-chart-dot" style="top:${p.yPct.toFixed(2)}%" aria-hidden="true"></i>${peakTag}</div>`;
    }).join('');
    const xAxisHtml = days.map((d, i) => `<span style="left:${g.pts[i].xPct.toFixed(2)}%">${fmtDay(d.date)}</span>`).join('');
    const headHtml = `<span class="exp-chart-t">${L('近 7 天每日走势', 'Daily trend (7d)')}</span>
      <span class="segs exp-chart-segs">
        <button type="button" class="seg${key === 'impV' ? ' on' : ''}" data-act="exp-metric" data-v="impV">${L('蓝V曝光', 'Verified')}</button>
        <button type="button" class="seg${key === 'imp' ? ' on' : ''}" data-act="exp-metric" data-v="imp">${L('总曝光', 'Total')}</button>
      </span>`;
    return renderWaveBox({ geo: g, headHtml, hitsHtml, xAxisHtml, dense: false });
  }

  /** 今日弹窗顶部走势图：Stage 3 逐小时新增波浪图 → Stage 2 本地累计曲线 → Stage 1 建基准提示 */
  function renderExposureTodayChart(m, ui) {
    const officialH = m.todayHourly && m.todayHourly.length >= 3 ? m.todayHourly : null;
    const derivedH = !officialH ? deriveHourlyFromTrace(m.todayTrace) : null;
    const hours = officialH || (derivedH && derivedH.length >= 3 ? derivedH : null);

    if (hours) {
      const n = hours.length;
      const g = buildWavePlot(hours.map((h) => h.imp));
      const hitW = Math.min(16, Math.max(4, 90 / n));
      const todayTotal = m.today ? m.today.total : 0;
      const tipNote = officialH
        ? L('来自 X 按小时回填的总曝光（不区分蓝V）', 'X hourly total backfill (all viewers)')
        : L('按本地同步记录的相邻整点差值推算，仅供参考', 'Derived from hourly local sync checkpoints, for reference only');
      const hitsHtml = hours.map((pt, i) => {
        const p = g.pts[i];
        const diff = pt.prevImp != null && pt.prevImp > 0 ? (pt.imp - pt.prevImp) / pt.prevImp : null;
        const tipHtml = tip(`${fmtHour(pt.ts)} – ${fmtHour(pt.ts + 3600000)}`, [
          [L('该小时曝光', 'Hourly views'), fmtCount(pt.imp), true],
          todayTotal > 0 && [L('占今日实时', 'Share of today'), `${((pt.imp / todayTotal) * 100).toFixed(1)}%`],
          diff != null && [L('较上一小时', 'vs prev hour'), `${diff >= 0 ? '+' : ''}${Math.round(diff * 100)}%`],
        ], tipNote);
        const isPeak = i === g.peakIdx;
        const peakTag = isPeak ? `<span class="exp-chart-peak" style="top:${p.yPct.toFixed(2)}%">${fmtCount(g.rawMax)}</span>` : '';
        return `<div class="exp-chart-hit${isPeak ? ' is-peak' : ''}" data-tip="1" tabindex="0" style="left:${p.xPct.toFixed(2)}%;width:${hitW.toFixed(2)}%">${tipHtml}<i class="exp-chart-vline" aria-hidden="true"></i><i class="exp-chart-dot" style="top:${p.yPct.toFixed(2)}%" aria-hidden="true"></i>${peakTag}</div>`;
      }).join('');
      const xAxisHtml = sparseAxisHtml(hours, (pt) => fmtHour(pt.ts))
        .map((x) => x ? `<span style="left:${g.pts[x.i].xPct.toFixed(2)}%">${x.label}</span>` : '')
        .join('');
      const headHtml = `<span class="exp-chart-t">${L('今日逐小时走势', 'Hourly trend (today)')}</span><span class="exp-chart-cap">${officialH ? L('总曝光 · 本地时间', 'Total views · local time') : L('每小时新增 · 本地记录', 'Hourly gains · local')}</span>`;
      return renderWaveBox({ geo: g, headHtml, hitsHtml, xAxisHtml, dense: n > 12 });
    }

    const rawTrace = m.todayTrace || [];
    if (rawTrace.length >= 2) {
      let trace = rawTrace;
      if (rawTrace.length > 24) {
        trace = [];
        for (let i = 0; i < 23; i++) trace.push(rawTrace[Math.round((i / 23) * (rawTrace.length - 1))]);
        trace.push(rawTrace[rawTrace.length - 1]);
      }
      const n = trace.length;
      const g = buildWavePlot(trace.map((x) => x.total), { zoom: true });
      const hitW = Math.min(16, Math.max(4, 90 / n));
      const hitsHtml = trace.map((pt, i) => {
        const p = g.pts[i];
        const prevGain = i > 0 ? Math.max(0, pt.total - trace[i - 1].total) : null;
        const tipHtml = tip(fmtTimeHM(pt.ts, m.now), [
          [L('当时累计曝光', 'Cumulative views'), fmtCount(pt.total), true],
          prevGain != null && [L('较上一点新增', 'Gain since prev'), `+${fmtCount(prevGain)}`],
        ], L('本地同步记录累计走势，满 4 小时后自动切为每小时新增波浪图', 'Local sync trace; switches to hourly gains wave once 4+ hours are recorded'));
        const isPeak = i === g.peakIdx;
        const peakTag = isPeak ? `<span class="exp-chart-peak" style="top:${p.yPct.toFixed(2)}%">${fmtCount(g.rawMax)}</span>` : '';
        return `<div class="exp-chart-hit${isPeak ? ' is-peak' : ''}" data-tip="1" tabindex="0" style="left:${p.xPct.toFixed(2)}%;width:${hitW.toFixed(2)}%">${tipHtml}<i class="exp-chart-vline" aria-hidden="true"></i><i class="exp-chart-dot" style="top:${p.yPct.toFixed(2)}%" aria-hidden="true"></i>${peakTag}</div>`;
      }).join('');
      const xAxisHtml = sparseAxisHtml(trace, (pt) => fmtTimeHM(pt.ts))
        .map((x) => x ? `<span style="left:${g.pts[x.i].xPct.toFixed(2)}%">${x.label}</span>` : '')
        .join('');
      const headHtml = `<span class="exp-chart-t">${L('今日实时走势', 'Today live trend')}</span><span class="exp-chart-cap">${L('累计曝光 · 本地记录', 'Cumulative · local')}</span>`;
      return renderWaveBox({ geo: g, headHtml, hitsHtml, xAxisHtml, dense: n > 12 });
    }

    const headHtml = `<span class="exp-chart-t">${L('今日实时走势', 'Today live trend')}</span><span class="exp-chart-cap">${L('本地同步记录', 'Local trace')}</span>`;
    if (rawTrace.length === 1) {
      const pt = rawTrace[0];
      return `<div class="exp-chart exp-chart-wait-box">
        <div class="exp-chart-h">${headHtml}</div>
        <div class="exp-chart-wait"><span>${esc(L(`已记下 ${fmtTimeHM(pt.ts, m.now)} 基准（${fmtCount(pt.total)}），下次同步后自动画出今日走势图`, `Baseline saved at ${fmtTimeHM(pt.ts, m.now)} (${fmtCount(pt.total)}); trend chart appears on the next sync`))}</span></div>
      </div>`;
    }
    return `<div class="exp-chart exp-chart-wait-box">
      <div class="exp-chart-h">${headHtml}</div>
      <div class="exp-chart-wait">
        <span>${esc(L('同步一次即可建立今日走势起点，之后每次同步自动描点画图。', 'Sync once to start recording today\'s live trend chart.'))}</span>
        <button type="button" class="exp-mini-btn" data-act="exp-sync"${ui && ui.syncing ? ' disabled' : ''}>${ui && ui.syncing ? L('同步中…', 'Syncing…') : L('立即同步', 'Sync now')}</button>
      </div>
    </div>`;
  }

  function buildExposureModalData(m, state, ui) {
    if (m.lang) setLang(m.lang);
    const st = state || {};
    const scope = st.scope === 'today' ? 'today' : '7d';
    const kind = st.kind === 'post' || st.kind === 'article' || st.kind === 'reply' ? st.kind : 'all';
    const expAll = m.exposure || {};
    const isToday = scope === 'today';

    let title;
    let note;
    let summaryCards = [];
    let modeHtml = '';
    let active;
    let isDelta = true;
    let untracked = 0;
    let baselineMode = 'no_snap';
    let sinceAt = null;

    let chartHtml = '';
    if (isToday) {
      const exp = expAll.today || { day: null, items: [], trackedSum: 0, replyDelta: 0, counts: { all: 0, post: 0, article: 0, reply: 0 }, baselineMode: 'no_snap', sinceAt: null };
      active = { items: exp.items, sum: exp.trackedSum, replySum: exp.replyDelta, counts: exp.counts };
      baselineMode = exp.baselineMode || 'no_snap';
      sinceAt = exp.sinceAt || null;
      title = L(`今日曝光明细 · ${fmtDay(exp.day)}`, `Today's views · ${fmtDay(exp.day)}`);
      if (baselineMode === 'no_snap') {
        note = L('本列表为本地预估数据（刚升级尚未建立老帖基准，当前仅列出今日新发），仅供参考', 'Estimated locally (baseline not yet synced for older posts; showing today\'s new posts only), for reference only');
      } else if (baselineMode === 'since_first' && sinceAt) {
        note = L(`本列表为本地预估数据（老帖自 ${fmtTimeHM(sinceAt, m.now)} 起追踪，新帖按全天计），仅供参考`, `Estimated locally (older posts tracked since ${fmtTimeHM(sinceAt, m.now)}; new posts full day), for reference only`);
      } else if (baselineMode === 'since_prev' && sinceAt) {
        note = L(`本列表为本地预估数据（自 ${fmtTimeHM(sinceAt, m.now)} 同步起估算），仅供参考`, `Estimated locally since ${fmtTimeHM(sinceAt, m.now)}, for reference only`);
      } else {
        note = L('本列表为本地预估数据，仅供参考', 'Estimated from local snapshots, for reference only');
      }

      const liveTotal = m.today ? m.today.total : null;
      untracked = liveTotal != null ? Math.max(0, liveTotal - exp.trackedSum) : 0;
      const overDiff = liveTotal != null && exp.trackedSum > liveTotal ? exp.trackedSum - liveTotal : 0;
      const liveSub = m.today && m.today.estVerified != null
        ? L(`蓝V 约 ${fmtCount(m.today.estVerified)}`, `~${fmtCount(m.today.estVerified)} verified`)
        : '';
      summaryCards = [
        [L('今日实时总曝光', 'Today live total'), liveTotal != null ? fmtCount(liveTotal) : '—', liveSub, ''],
        [L('已归因到帖子', 'Attributed to posts'), '+' + fmtCount(exp.trackedSum), L(`${exp.counts.all} 篇`, `${exp.counts.all} posts`), 'hl'],
      ];
      if (liveTotal != null && untracked > 0) {
        const unSub = baselineMode === 'no_snap'
          ? L('待同步老帖基准', 'needs baseline sync')
          : baselineMode === 'since_first'
            ? L('建基准前老帖', 'before baseline')
            : L('旧帖或同步时差', 'older/sync lag');
        summaryCards.push([L('未归因曝光', 'Unattributed'), fmtCount(untracked), unSub, 'warn']);
      } else if (overDiff > 0) {
        summaryCards.push([L('接口时差', 'Sync offset'), '+' + fmtCount(overDiff), L('单帖更新更快', 'posts ahead of hourly'), '']);
      } else if (liveTotal != null) {
        summaryCards.push([L('归因覆盖', 'Coverage'), '100%', L('已与实时对齐', 'aligned with live'), '']);
      }
      chartHtml = renderExposureTodayChart(m, ui);
    } else {
      const r7 = expAll.range7 || { days: 7, published: { items: [], sum: 0, replySum: 0, counts: { all: 0, post: 0, article: 0, reply: 0 } }, delta: { items: [], sum: 0, replySum: 0, coveredDays: 0, counts: { all: 0, post: 0, article: 0, reply: 0 } } };
      const mode = st.mode === 'delta' || st.mode === 'published' ? st.mode : (r7.delta.coveredDays >= 7 ? 'delta' : 'published');
      isDelta = mode === 'delta';
      active = isDelta ? r7.delta : r7.published;
      title = L('近 7 天曝光明细', 'Last 7 days views');
      const d = r7.delta;
      const gainLabel = L('近 7 天新增', 'Gains (7d)');
      modeHtml = `<span class="segs exp-modes">
        <button type="button" class="seg${!isDelta ? ' on' : ''}" data-act="exp-mode" data-v="published">${L('近 7 天发布', 'Published (7d)')}</button>
        <button type="button" class="seg${isDelta ? ' on' : ''}" data-act="exp-mode" data-v="delta">${gainLabel}</button>
      </span>`;
      note = isDelta
        ? L(`本列表按近 ${Math.max(1, d.coveredDays)} 天本地同步预估，含老帖新增，仅供参考`, `Estimated from local sync snapshots (${Math.max(1, d.coveredDays)}d tracked, incl. older posts), for reference only`)
        : L('展示近 7 天发布内容的总曝光，不含老帖新增，仅供参考', 'Total views of content published in the last 7 days (excl. older posts), for reference only');
      const total7d = m.trendTotal ? m.trendTotal.sum : null;
      const totalSub = m.trend ? L(`蓝V ${fmtCount(m.trend.sum)}`, `${fmtCount(m.trend.sum)} verified`) : '';
      summaryCards = [
        [L('近 7 天总曝光', 'Total views (7d)'), total7d != null ? fmtCount(total7d) : (m.trend ? '+' + fmtCount(m.trend.sum) : '—'), totalSub, ''],
        [
          isDelta ? L('已追踪新增合计', 'Tracked gains') : L('近 7 天发布总曝光', 'Published total'),
          (isDelta ? '+' : '') + fmtCount(active.sum),
          L(`${active.counts.all} 篇`, `${active.counts.all} items`),
          'hl',
        ],
      ];
      if (total7d != null && total7d > 0) {
        if (!isDelta && total7d > active.sum) {
          summaryCards.push([L('老帖贡献（估算）', 'Older posts (est.)'), fmtCount(total7d - active.sum), L('7天前旧帖带来', 'from pre-7d posts'), 'warn']);
        } else if (isDelta && d.coveredDays < 7) {
          summaryCards.push([L('快照进度', 'Snapshot span'), L(`${d.coveredDays} / 7 天`, `${d.coveredDays} / 7d`), L('满7天自动完整', 'full at 7 days'), '']);
        } else if (isDelta && d.coveredDays >= 7 && total7d > active.sum) {
          summaryCards.push([L('未归因曝光', 'Unattributed'), fmtCount(total7d - active.sum), L('90天外或时差', 'older/sync lag'), 'warn']);
        }
      }
      chartHtml = renderExposure7dChart(m, st.chartMetric);
    }

    const counts = active.counts || { all: 0, post: 0, article: 0, reply: 0 };
    const filterBtn = (k, label) => `<button type="button" class="seg${kind === k ? ' on' : ''}" data-act="exp-kind" data-v="${k}">${label}<em>${counts[k] || 0}</em></button>`;
    const filtersHtml = `<span class="segs exp-filters">
      ${filterBtn('all', L('全部', 'All'))}
      ${filterBtn('post', L('短帖', 'Posts'))}
      ${filterBtn('article', L('文章', 'Articles'))}
      ${filterBtn('reply', L('回复', 'Replies'))}
    </span>`;

    const allItems = active.items || [];
    const filtered = kind === 'all' ? allItems : allItems.filter((x) => x.kind === kind);
    const PAGE_SIZE = 30;
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const page = Math.max(1, Math.min(totalPages, Math.floor(Number(st.page) || 1)));
    const startIdx = (page - 1) * PAGE_SIZE;
    const shown = filtered.slice(startIdx, startIdx + PAGE_SIZE);
    const topVal = filtered.length ? (isDelta ? filtered[0].delta : filtered[0].impressions) : 0;
    const maxVal = Math.max(1, topVal, ...shown.map((x) => (isDelta ? x.delta : x.impressions)));

    const kindLabel = (k) => k === 'article' ? L('文章', 'Article') : k === 'reply' ? L('回复', 'Reply') : L('短帖', 'Post');
    const kindFallback = (k) => k === 'article' ? L('（文章）', '(Article)') : k === 'reply' ? L('（回复）', '(Reply)') : L('（无文字）', '(no text)');
    const showUntrackedRow = isToday && kind === 'all' && untracked > 0 && m.hasPosts && page === totalPages;

    let untrackedHtml = '';
    if (showUntrackedRow) {
      let unTitle;
      let unDesc;
      let unAct = '';
      if (baselineMode === 'no_snap') {
        unTitle = L('未归因曝光（老帖今日增量待建基准）', 'Unattributed views (older posts awaiting baseline)');
        unDesc = L('先同步一次建立今日老帖基准，之后老帖每次新增曝光都会自动列在上方。', 'Sync once to set today\'s baseline; subsequent gains on older posts will appear above.');
        unAct = `<button type="button" class="exp-mini-btn" data-act="exp-sync"${ui && ui.syncing ? ' disabled' : ''}>${ui && ui.syncing ? L('同步中…', 'Syncing…') : L('立即同步', 'Sync now')}</button>`;
      } else if (baselineMode === 'since_first') {
        const hm = fmtTimeHM(sinceAt, m.now);
        unTitle = L(`未归因曝光（${hm} 建基准前老帖）`, `Unattributed (older posts before ${hm})`);
        unDesc = L('建基准前产生的老帖曝光无法拆回单帖；明天起将自动衔接昨日基准覆盖全天。', 'Views on older posts before the first sync cannot be split per post; tomorrow will carry over automatically.');
      } else {
        unTitle = L('其他未归因曝光', 'Other unattributed views');
        unDesc = L('可能来自 90 天前旧帖、已删内容，或单帖与小时汇总之间的几分钟同步时差。', 'Likely from posts older than 90 days, deleted posts, or minor sync lag between endpoints.');
      }
      untrackedHtml = `<div class="exp-untracked">
        <div class="exp-untracked-b">
          <div class="exp-untracked-t">${esc(unTitle)}</div>
          <div class="exp-untracked-d">${esc(unDesc)}</div>
          ${unAct}
        </div>
        <div class="exp-untracked-v">${fmtCount(untracked)}</div>
      </div>`;
    }

    let listHtml;
    if (!m.hasPosts) {
      listHtml = `<div class="exp-empty"><p>${L('还没有内容数据，打开一次「数据分析 › 内容」页同步后即可查看每篇帖子曝光。', 'No post data yet. Open Analytics › Content once to load per-post views.')}</p><a class="exp-cta" href="${LINKS.content}">${L('打开内容页同步 →', 'Open Content page →')}</a></div>`;
    } else if (!allItems.length && !showUntrackedRow) {
      const msg = isDelta
        ? L('已记录当前曝光基准，后续新增曝光会在自动或手动同步后出现在这里。', 'Baseline recorded. New view gains will appear here after the next auto or manual sync.')
        : L('最近 7 天内暂无已发布内容。', 'No content published in the last 7 days.');
      const actionBtn = isDelta
        ? `<button type="button" class="exp-cta" data-act="exp-sync"${ui && ui.syncing ? ' disabled' : ''}>${ui && ui.syncing ? L('正在同步…', 'Syncing…') : L('立即同步', 'Sync now')}</button>`
        : '';
      listHtml = `<div class="exp-empty"><p>${msg}</p>${actionBtn}</div>`;
    } else if (!shown.length && !showUntrackedRow) {
      listHtml = `<div class="exp-empty"><p>${L(`当前筛选下暂无${kindLabel(kind)}曝光记录。`, `No ${kindLabel(kind).toLowerCase()} items in this view.`)}</p></div>`;
    } else {
      const rowsHtml = shown.map((item, i) => {
        const rank = startIdx + i + 1;
        const val = isDelta ? item.delta : item.impressions;
        const pctW = Math.max(4, Math.round((val / maxVal) * 100));
        const valText = (isDelta ? '+' : '') + fmtCount(val);
        const subTotal = isDelta ? `<span class="exp-total">${L(`累计 ${fmtCount(item.impressions)}`, `Total ${fmtCount(item.impressions)}`)}</span>` : '';
        const olderTag = isDelta && !isToday && item.isOlder ? `<span class="exp-chip k-older">${L('老帖', 'Older')}</span>` : '';
        const kindTag = `<span class="exp-chip${item.kind === 'reply' ? ' k-reply' : ''}">${kindLabel(item.kind)}</span>`;
        const metaParts = [
          item.createdDay ? fmtDay(item.createdDay) : null,
          `${L('互动', 'Eng.')} ${(item.rate * 100).toFixed(1)}%`,
          item.bookmarks ? `${L('藏', 'Saves')} ${fmtCount(item.bookmarks)}` : null,
        ].filter(Boolean).join(' · ');
        return `<a class="exp-item${rank <= 3 ? ` r${rank}` : ''}" href="${esc(item.url)}" target="_blank" rel="noopener">
          <span class="n">${rank}</span>
          <span class="exp-body">
            <span class="exp-txt">${esc(item.text || kindFallback(item.kind))}</span>
            <span class="exp-meta">${kindTag}${olderTag}<span>${metaParts}</span></span>
          </span>
          <span class="exp-val">
            <span class="exp-delta">${valText}</span>
            <span class="exp-pbar"><i style="width:${pctW}%"></i></span>
            ${subTotal}
          </span>
        </a>`;
      }).join('');
      listHtml = rowsHtml + untrackedHtml;
    }

    const totalSum = active.sum || 0;
    const replyRatio = totalSum > 0 ? (active.replySum || 0) / totalSum : 0;
    const footLeft = replyRatio >= 0.1
      ? L(`其中回复占 ${Math.round(replyRatio * 100)}%，回复不计入收益`, `Replies account for ${Math.round(replyRatio * 100)}% (excluded from rewards)`)
      : L('点击条目可直达原帖', 'Click any item to open on X');
    const footRight = totalPages > 1
      ? `<div class="exp-pager">
          <button type="button" class="exp-pg-btn" data-act="exp-page" data-v="${page - 1}"${page <= 1 ? ' disabled' : ''}>${L('上一页', 'Prev')}</button>
          <span class="exp-pg-num">${page} / ${totalPages}</span>
          <button type="button" class="exp-pg-btn" data-act="exp-page" data-v="${page + 1}"${page >= totalPages ? ' disabled' : ''}>${L('下一页', 'Next')}</button>
        </div>`
      : '';

    const inner = `<div class="exp-head">
      <div class="exp-title-row">
        <div class="exp-title">${esc(title)}</div>
        <div class="exp-actions">
          <button type="button" class="exp-share-btn" data-act="exp-share" title="${L('分享曝光卡片', 'Share views card')}" aria-label="${L('分享曝光卡片', 'Share views card')}">${ICONS.share}<span>${L('分享图片', 'Share')}</span></button>
          <button type="button" class="exp-close" data-act="close-exposure" title="${L('关闭', 'Close')}" aria-label="${L('关闭', 'Close')}">✕</button>
        </div>
      </div>
      <div class="exp-note">${esc(note)}</div>
      <div class="exp-summary">${summaryCards.map((c) => `<div class="exp-kpi"><div class="exp-kpi-k">${esc(c[0])}</div><div class="exp-kpi-v${c[3] ? ` ${c[3]}` : ''}">${esc(c[1])}</div>${c[2] ? `<div class="exp-kpi-sub">${esc(c[2])}</div>` : ''}</div>`).join('')}</div>
      ${chartHtml}
      <div class="exp-toolbar">${filtersHtml}${modeHtml}</div>
    </div>
    <div class="exp-list">${listHtml}</div>
    <div class="exp-foot"><span>${esc(footLeft)}</span>${footRight}</div>`;

    return { title, inner };
  }

  function renderExposureModalInner(m, state, ui) {
    return buildExposureModalData(m, state, ui).inner;
  }

  function renderExposureModal(m, state, ui) {
    const { title, inner } = buildExposureModalData(m, state, ui);
    return `<div class="exp-backdrop" data-act="close-exposure">
      <div class="exp-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" data-stop="1">${inner}</div>
    </div>`;
  }

  function clampFloatingPos(pos, panel, viewport, margin = 8) {
    const m = Number.isFinite(margin) && margin >= 0 ? margin : 8;
    const vw = Math.max(0, Number(viewport && viewport.width) || 0);
    const vh = Math.max(0, Number(viewport && viewport.height) || 0);
    const pw = Math.max(0, Number(panel && panel.width) || 0);
    const ph = Math.max(0, Number(panel && panel.height) || 0);
    const rawRight = pos && Number.isFinite(Number(pos.right)) ? Number(pos.right) : 96;
    const rawBottom = pos && Number.isFinite(Number(pos.bottom)) ? Number(pos.bottom) : 20;

    let bottom;
    if (vh >= ph + m * 2) bottom = Math.round(Math.max(m, Math.min(vh - ph - m, rawBottom)));
    else if (vh >= ph) bottom = Math.floor((vh - ph) / 2);
    else bottom = Math.round(vh - ph);

    let right;
    if (vw >= pw + m * 2) right = Math.round(Math.max(m, Math.min(vw - pw - m, rawRight)));
    else if (vw >= pw) right = Math.floor((vw - pw) / 2);
    else right = 0;

    return { right, bottom };
  }

  const api = { MASCOT_MINI_SVG, buildModel, render, renderCopilotBubble, renderCopilotParts, renderExposureModal, renderExposureModalInner, clampFloatingPos, fmtCount, fmtMoney, fmtDay, fmtAgo, esc, LINKS, STORE_ID, reviewUrl, resolveLang, setLang, L, brandName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { view: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
