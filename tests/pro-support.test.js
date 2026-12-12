const test = require('node:test');
const assert = require('node:assert/strict');
const bg = require('../src/background.js');
const view = require('../src/content/view.js');
const store = require('../src/core/store.js');

test('background callXguruProApi attaches bearer token and handles errors', async () => {
  const origFetch = global.fetch;
  let captured = null;
  global.fetch = async (url, init) => {
    captured = { url, init };
    return new Response(JSON.stringify({ ok: true, active: true, plan: 'yearly' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const res = await bg.callXguruProApi('/api/pro/status', { token: 'xgp_0123456789abcdef0123456789abcdef' });
    assert.equal(res.active, true);
    assert.equal(captured.url, 'https://xguru.org/api/pro/status');
    assert.equal(captured.init.headers.authorization, 'Bearer xgp_0123456789abcdef0123456789abcdef');
  } finally {
    global.fetch = origFetch;
  }

  global.fetch = async () => new Response(JSON.stringify({ ok: false, error: 'subscription_inactive' }), { status: 403 });
  try {
    await assert.rejects(
      () => bg.callXguruProApi('/api/pro/sync', { token: 'xgp_0123456789abcdef0123456789abcdef' }),
      (err) => err.status === 403 && err.message === 'subscription_inactive'
    );
  } finally {
    global.fetch = origFetch;
  }
});

test('Settings view stays clean (Pro card moved to Pro panel) & 3-provider AI Spirit renders in ZH and EN', () => {
  const acct = store.emptyAccount('Mileson07');
  const now = Date.now();
  const baseSettings = Object.assign({}, store.DEFAULT_SETTINGS, {
    lang: 'zh',
    proActive: false,
  });
  const mZh = view.buildModel(acct, baseSettings, now);
  const htmlZhFree = view.render(mZh, { showSettings: true, settingsTab: 'general' });
  assert.ok(!htmlZhFree.includes('data-pro-card'));
  assert.ok(!htmlZhFree.includes('data-act="pro-connect"'));
  assert.ok(htmlZhFree.includes('data-act="pro-panel"'));
  assert.ok(htmlZhFree.includes('data-act="export-log"'));

  const mZhActive = view.buildModel(acct, Object.assign({}, baseSettings, {
    proActive: true,
    proEmail: 'creator@example.com',
    proPlan: 'yearly',
    proPeriodEnd: '2027-12-11T00:00:00Z',
    proSyncedAt: new Date(now - 60000).toISOString(),
  }), now);
  const htmlZhSetActive = view.render(mZhActive, { showSettings: true, settingsTab: 'general' });
  assert.ok(!htmlZhSetActive.includes('data-pro-card'));

  const proZhActive = view.render(mZhActive, { showPro: true });
  assert.ok(proZhActive.includes('XGuru Pro · YEARLY'));
  assert.ok(proZhActive.includes('data-act="pro-sync-push"'));
  assert.ok(proZhActive.includes('data-act="pro-sync-pull"'));
  assert.ok(proZhActive.includes('https://xguru.org/zh/account/'));

  const spiritZh = view.render(mZhActive, { showSettings: true, settingsTab: 'spirit' });
  const idxGrok = spiritZh.indexOf('data-v="x-grok"');
  const idxProChoice = spiritZh.indexOf('data-v="xguru-pro"');
  const idxCustom = spiritZh.indexOf('data-v="openai-compatible"');
  assert.ok(idxGrok > 0 && idxProChoice > idxGrok && idxCustom > idxProChoice);

  const spiritZhFreePro = view.render(
    view.buildModel(acct, Object.assign({}, baseSettings, { aiProvider: 'xguru-pro', proActive: false }), now),
    { showSettings: true, settingsTab: 'spirit' }
  );
  assert.ok(spiritZhFreePro.includes('xguru-pro-mascot'));
  assert.ok(spiritZhFreePro.includes('需开通会员才能使用'));
  assert.ok(spiritZhFreePro.includes('data-act="pro-panel">立即开通</button>'));

  const spiritEnFreePro = view.render(
    view.buildModel(acct, Object.assign({}, baseSettings, { lang: 'en', aiProvider: 'xguru-pro', proActive: false }), now),
    { showSettings: true, settingsTab: 'spirit' }
  );
  assert.ok(spiritEnFreePro.includes('Pro membership required'));
  assert.ok(spiritEnFreePro.includes('data-act="pro-panel">Get Pro</button>'));
  assert.equal(/[\u4e00-\u9fff]/.test(spiritEnFreePro.replace('简体中文', '')), false);

  const spiritZhActivePro = view.render(
    view.buildModel(acct, Object.assign({}, baseSettings, { aiProvider: 'xguru-pro', proActive: true }), now),
    { showSettings: true, settingsTab: 'spirit' }
  );
  assert.ok(spiritZhActivePro.includes('XGuru Pro 已启用'));
  assert.ok(!spiritZhActivePro.includes('立即开通'));

  const mEnFree = view.buildModel(acct, Object.assign({}, baseSettings, { lang: 'en' }), now);
  const htmlEnFree = view.render(mEnFree, { showSettings: true, settingsTab: 'general' });
  assert.ok(!htmlEnFree.includes('data-pro-card'));
  assert.ok(htmlEnFree.includes('data-act="pro-panel"'));
  const htmlEnWithoutLangSwitch = htmlEnFree.replace('简体中文', '');
  assert.equal(/[\u4e00-\u9fff]/.test(htmlEnWithoutLangSwitch), false);
});

test('Header Pro entry button and dedicated Pro Benefits panel render in ZH and EN', () => {
  const acct = store.emptyAccount('Mileson07');
  acct.displayName = '超级峰';
  const now = Date.now();
  const sFreeZh = Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh', proActive: false });
  const mainHtmlFree = view.render(view.buildModel(acct, sFreeZh, now), {});
  const idxSync = mainHtmlFree.indexOf('data-act="sync-now"');
  const idxPro = mainHtmlFree.indexOf('data-act="pro-panel"');
  const idxSet = mainHtmlFree.indexOf('data-act="settings"');
  assert.ok(idxSync > 0 && idxPro > idxSync && idxSet > idxPro);
  assert.ok(mainHtmlFree.includes('<span>Pro</span>'));
  assert.ok(!mainHtmlFree.includes('pro-cloud-strip'));

  const sProZh = Object.assign({}, sFreeZh, {
    proActive: true,
    proPlan: 'yearly',
    proEmail: 'a@b.com',
    proSyncedAt: new Date(now - 5 * 60000).toISOString(),
  });
  const mainHtmlPro = view.render(view.buildModel(acct, sProZh, now), {});
  assert.ok(mainHtmlPro.includes('pro-head-btn is-pro'));
  assert.ok(mainHtmlPro.includes('Pro ✓'));
  assert.ok(mainHtmlPro.includes('pro-cloud-strip'));
  assert.ok(mainHtmlPro.includes('已自动云同步（5 分钟前）'));

  const panelHtmlPro = view.render(view.buildModel(acct, sProZh, now), { showPro: true });
  assert.ok(panelHtmlPro.includes('已自动云同步（5 分钟前）'));

  const mainHtmlProSyncing = view.render(view.buildModel(acct, sProZh, now), { proSyncing: true });
  assert.ok(mainHtmlProSyncing.includes('pro-cloud-strip is-syncing'));
  assert.ok(mainHtmlProSyncing.includes('正在自动云同步'));

  const mainHtmlProEn = view.render(view.buildModel(acct, Object.assign({}, sProZh, { lang: 'en' }), now), {});
  assert.ok(mainHtmlProEn.includes('Auto cloud-synced (5m ago)'));

  const panelZh = view.render(view.buildModel(acct, sFreeZh, now), { showPro: true });
  assert.ok(panelZh.includes('data-pro-panel="1"'));
  assert.ok(!panelZh.includes('data-act="sync-now"'));
  assert.ok(!panelZh.includes('data-act="pro-panel"'));
  assert.ok(panelZh.includes('data-act="settings"'));
  assert.ok(panelZh.includes('data-act="collapse"'));
  assert.ok(panelZh.includes('开通 XGuru 会员'));
  const idxMonthly = panelZh.indexOf('data-tier="monthly"');
  const idxYearly = panelZh.indexOf('data-tier="yearly"');
  const idxQuarterly = panelZh.indexOf('data-tier="quarterly"');
  assert.ok(idxMonthly > 0 && idxYearly > idxMonthly && idxQuarterly > idxYearly);
  assert.ok(panelZh.includes('pro-tier is-featured'));
  assert.ok(panelZh.includes('$99.99'));
  assert.ok(panelZh.includes('$27.99'));
  assert.ok(panelZh.includes('$9.99'));
  assert.ok(panelZh.includes('https://xguru.org/zh/pricing/?plan=monthly&amp;checkout=1&amp;source=extension'));
  assert.ok(panelZh.includes('https://xguru.org/zh/pricing/?plan=yearly&amp;checkout=1&amp;source=extension'));
  assert.ok(panelZh.includes('https://xguru.org/zh/pricing/?plan=quarterly&amp;checkout=1&amp;source=extension'));
  assert.ok(panelZh.includes('data-act="pro-connect"') && panelZh.includes('>激活<'));

  const panelEn = view.render(view.buildModel(acct, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'en' }), now), { showPro: true });
  assert.ok(panelEn.includes('Unlock XGuru Pro'));
  assert.ok(panelEn.includes('https://xguru.org/pricing/?plan=monthly&amp;checkout=1&amp;source=extension'));
  assert.ok(panelEn.includes('https://xguru.org/pricing/?plan=yearly&amp;checkout=1&amp;source=extension'));
  assert.ok(panelEn.includes('https://xguru.org/pricing/?plan=quarterly&amp;checkout=1&amp;source=extension'));
  assert.ok(panelEn.includes('>Activate<'));
  const panelEnNoName = panelEn.replace(/超级峰/g, '');
  assert.equal(/[\u4e00-\u9fff]/.test(panelEnNoName), false);
});

test('Wealthy Spirit and scene perk spirit SVGs render in header pill, Pro hero, perks, and Settings card', () => {
  assert.ok(typeof view.PRO_MASCOT_SVG === 'string' && view.PRO_MASCOT_SVG.includes('xguru-pro-mascot'));
  assert.ok(typeof view.PRO_MASCOT_MINI_SVG === 'string' && view.PRO_MASCOT_MINI_SVG.includes('xguru-pro-mascot-mini'));
  assert.ok(view.PRO_PERK_SPIRITS && view.PRO_PERK_SPIRITS.cloud && view.PRO_PERK_SPIRITS.ai && view.PRO_PERK_SPIRITS.packs);
  const allSvgText = view.PRO_MASCOT_SVG + view.PRO_MASCOT_MINI_SVG + view.PRO_PERK_SPIRITS.cloud + view.PRO_PERK_SPIRITS.ai + view.PRO_PERK_SPIRITS.packs;
  assert.equal(/[\u4e00-\u9fff]/.test(allSvgText), false);

  const acct = store.emptyAccount('Mileson07');
  const now = Date.now();
  const sFreeZh = Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh', proActive: false });
  const mainHtml = view.render(view.buildModel(acct, sFreeZh, now), {});
  assert.ok(mainHtml.includes('pro-head-btn'));
  assert.ok(mainHtml.includes('xguru-pro-mascot-mini'));

  const panelHtml = view.render(view.buildModel(acct, sFreeZh, now), { showPro: true });
  assert.ok(panelHtml.includes('pro-hero-mascot'));
  assert.ok(panelHtml.includes('pro-hero-glow'));
  assert.ok(panelHtml.includes('xguru-pro-mascot'));
  assert.ok(panelHtml.includes('pro-perk-spirit'));
  assert.ok(panelHtml.includes('xguru-perk-spirit-cloud'));
  assert.ok(panelHtml.includes('xguru-perk-spirit-ai'));
  assert.ok(panelHtml.includes('xguru-perk-spirit-packs'));

  const proActiveHtml = view.render(view.buildModel(acct, Object.assign({}, sFreeZh, { proActive: true, proPlan: 'yearly', proEmail: 'a@b.com' }), now), { showPro: true });
  assert.ok(proActiveHtml.includes('<span class="pro-badge on"><svg class="xguru-pro-mascot-mini"'));
});

test('Pro payment logos are visual-first and localized for ZH (Alipay/WeChat/Cards) vs EN (Visa/Mastercard/Apple Pay/Google Pay)', () => {
  assert.ok(view.PRO_PAY_LOGOS);
  for (const key of ['alipay', 'wechat', 'card', 'visa', 'mastercard', 'apple', 'google', 'shield']) {
    const svg = view.PRO_PAY_LOGOS[key];
    assert.ok(typeof svg === 'string' && svg.includes('<svg'), `missing SVG for ${key}`);
    assert.equal(/[\u4e00-\u9fff]/.test(svg), false, `SVG ${key} must not contain Chinese characters`);
  }

  const acct = store.emptyAccount('Mileson07');
  const now = Date.now();
  const mZh = view.buildModel(acct, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh', proActive: false }), now);
  const zhHtml = view.render(mZh, { showPro: true });
  assert.ok(zhHtml.includes('data-pay="alipay"'));
  assert.ok(zhHtml.includes('data-pay="wechat"'));
  assert.ok(zhHtml.includes('data-pay="card"'));
  assert.ok(zhHtml.includes('支付宝'));
  assert.ok(zhHtml.includes('微信'));
  assert.ok(zhHtml.includes('银行卡'));
  assert.ok(zhHtml.includes('7 天无理由退款'));
  assert.ok(!zhHtml.includes('data-pay="google-pay"'));

  const mEn = view.buildModel(acct, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'en', proActive: false }), now);
  const enHtml = view.render(mEn, { showPro: true });
  assert.ok(enHtml.includes('data-pay="visa"'));
  assert.ok(enHtml.includes('data-pay="mastercard"'));
  assert.ok(enHtml.includes('data-pay="apple-pay"'));
  assert.ok(enHtml.includes('data-pay="google-pay"'));
  assert.ok(enHtml.includes('7-day refund guarantee'));
  assert.ok(!enHtml.includes('data-pay="alipay"'));
  assert.ok(!enHtml.includes('Alipay'));
  assert.ok(!enHtml.includes('WeChat'));
  assert.equal(/[\u4e00-\u9fff]/.test(enHtml), false);
});

test('Settings AI engine cards display custom Spirit SVGs for X Grok, Pro Cloud, and Custom API in ZH and EN', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  assert.ok(view.AI_ENGINE_SPIRITS);
  for (const key of ['grok', 'pro', 'custom']) {
    const svg = view.AI_ENGINE_SPIRITS[key];
    assert.ok(typeof svg === 'string' && svg.includes('<svg') && svg.includes(`xguru-eng-${key}`), `missing AI engine SVG for ${key}`);
    assert.equal(/[\u4e00-\u9fff]/.test(svg), false, `AI engine SVG ${key} must not contain Chinese characters`);
  }

  const acct = store.emptyAccount('Mileson07');
  const now = Date.now();
  const base = Object.assign({}, store.DEFAULT_SETTINGS);

  const zhGrok = view.render(view.buildModel(acct, Object.assign({}, base, { lang: 'zh', aiProvider: 'x-grok' }), now), { showSettings: true, settingsTab: 'spirit' });
  assert.ok(zhGrok.includes('class="ai-engine-grid" data-set-choice="aiProvider" data-val="x-grok"'));
  const idxGrok = zhGrok.indexOf('data-v="x-grok"');
  const idxPro = zhGrok.indexOf('data-v="xguru-pro"');
  const idxCustom = zhGrok.indexOf('data-v="openai-compatible"');
  assert.ok(idxGrok > 0 && idxPro > idxGrok && idxCustom > idxPro);
  assert.ok(zhGrok.includes('class="ai-engine-card on" data-act="set-choice" data-v="x-grok"'));
  assert.ok(zhGrok.includes('xguru-eng-grok') && zhGrok.includes('xguru-eng-pro') && zhGrok.includes('xguru-eng-custom'));
  assert.ok(zhGrok.includes('X Grok') && zhGrok.includes('免费') && zhGrok.includes('Pro 云端') && zhGrok.includes('官方托管') && zhGrok.includes('自定义 API') && zhGrok.includes('自带 Key'));

  const zhPro = view.render(view.buildModel(acct, Object.assign({}, base, { lang: 'zh', aiProvider: 'xguru-pro' }), now), { showSettings: true, settingsTab: 'spirit' });
  assert.ok(zhPro.includes('class="ai-engine-card on" data-act="set-choice" data-v="xguru-pro"'));

  const enCustom = view.render(view.buildModel(acct, Object.assign({}, base, { lang: 'en', aiProvider: 'openai-compatible' }), now), { showSettings: true, settingsTab: 'spirit' });
  assert.ok(enCustom.includes('class="ai-engine-grid" data-set-choice="aiProvider" data-val="openai-compatible"'));
  assert.ok(enCustom.includes('class="ai-engine-card on" data-act="set-choice" data-v="openai-compatible"'));
  assert.ok(enCustom.includes('Free') && enCustom.includes('Pro Cloud') && enCustom.includes('Hosted') && enCustom.includes('Custom API') && enCustom.includes('BYO Key'));
  assert.equal(/[\u4e00-\u9fff]/.test(enCustom.replace('简体中文', '')), false);

  const stylesSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  for (const sel of ['.ai-engine-grid', '.ai-engine-card', '.ai-eng-art', '.bm-opack-card', '.bm-opack-lock']) {
    assert.ok(stylesSrc.includes(sel), `styles.js missing ${sel}`);
  }
});

test('Official Curated Persona Packs: preview bridge, benchmark install state, Pro/Free UI in ZH & EN', async () => {
  const benchmarks = require('../src/core/benchmarks.js');

  const origFetch = global.fetch;
  let capturedUrl = '';
  let capturedAuth = undefined;
  global.fetch = async (url, init) => {
    capturedUrl = url;
    capturedAuth = init && init.headers ? init.headers.authorization : undefined;
    return new Response(JSON.stringify({ ok: true, version: '2026.12.1', packs: [] }), { status: 200 });
  };
  try {
    const prev = await bg.fetchPublicPacksPreview();
    assert.equal(prev.ok, true);
    assert.equal(capturedUrl, 'https://xguru.org/api/packs/preview');
    assert.equal(capturedAuth, undefined);
  } finally {
    global.fetch = origFetch;
  }

  global.fetch = async () => new Response(JSON.stringify({ ok: false, error: 'server_error' }), { status: 500 });
  try {
    await assert.rejects(
      () => bg.fetchPublicPacksPreview(),
      (err) => err.status === 500 && err.message === 'server_error'
    );
  } finally {
    global.fetch = origFetch;
  }

  const samplePack = {
    id: 'ai-tools-builders',
    version: '2026.12.1',
    track: 'ai_tools',
    titleZh: 'AI 工具实测派',
    titleEn: 'AI Tools & Builders',
    descZh: '实战工作流拆解。',
    descEn: 'Practical workflow breakdowns.',
    creators: [
      { handle: 'dotey', name: '宝玉', avatar: 'https://pbs.twimg.com/profile_images/dotey.jpg', track: 'ai_tools', styleCard: '先给核心结论再拆细节' },
      { handle: 'op7418', name: '归藏', avatar: 'https://pbs.twimg.com/profile_images/op7418.jpg', track: 'ai_tools', styleCard: '开场给工具名与实测步骤' },
    ],
  };

  const acct = store.emptyAccount('Mileson07');
  const beforeState = benchmarks.computeOfficialPackInstallState(acct, samplePack);
  assert.equal(beforeState.total, 2);
  assert.equal(beforeState.allInstalled, false);

  const imported = benchmarks.importBenchmarkPack(acct, samplePack, { updateExistingStyleCard: true, now: Date.now() });
  assert.deepEqual(imported.addedHandles, ['dotey', 'op7418']);
  assert.equal(benchmarks.findBenchmark(acct, 'dotey').avatar, 'https://pbs.twimg.com/profile_images/dotey.jpg');
  const afterState = benchmarks.computeOfficialPackInstallState(acct, samplePack);
  assert.equal(afterState.allInstalled, true);
  assert.equal(afterState.needsCardUpdate, false);

  const now = Date.now();
  const previewPack = {
    id: 'ai-tools-builders',
    track: 'ai_tools',
    titleZh: 'AI 工具实测派',
    titleEn: 'AI Tools & Builders',
    descZh: '实战工作流拆解。',
    descEn: 'Practical workflow breakdowns.',
    creatorCount: 2,
    creatorPreviews: [
      { handle: 'dotey', name: '宝玉', avatar: '' },
      { handle: 'op7418', name: '归藏', avatar: '' },
    ],
  };

  // Free user in Benchmarks tab sees Pro unlock CTA, never Install
  const acctFree = store.emptyAccount('Mileson07');
  const mFreeZh = view.buildModel(acctFree, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh', panelTab: 'benchmarks', proActive: false }), now);
  const htmlFreeZh = view.render(mFreeZh, { bmPackMode: 'official', officialPacks: [previewPack], officialPacksVersion: '2026.12.1' });
  assert.ok(htmlFreeZh.includes('data-official-packs-box="1"'));
  assert.ok(htmlFreeZh.includes('AI 工具实测派'));
  assert.ok(htmlFreeZh.includes('Pro 解锁'));
  assert.ok(!htmlFreeZh.includes('data-act="bm-pack-official-install"'));

  const mFreeEn = view.buildModel(acctFree, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'en', panelTab: 'benchmarks', proActive: false }), now);
  const htmlFreeEn = view.render(mFreeEn, { bmPackMode: 'official', officialPacks: [previewPack], officialPacksVersion: '2026.12.1' });
  assert.ok(htmlFreeEn.includes('Official Curated Packs'));
  assert.ok(htmlFreeEn.includes('Unlock Pro'));
  assert.ok(!htmlFreeEn.includes('data-act="bm-pack-official-install"'));

  // Active Pro user sees Install before importing, then Installed + Update Cards after importing
  const mProZhBefore = view.buildModel(acctFree, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh', panelTab: 'benchmarks', proActive: true }), now);
  const htmlProZhBefore = view.render(mProZhBefore, { bmPackMode: 'official', officialPacks: [samplePack], officialPacksVersion: '2026.12.1' });
  assert.ok(htmlProZhBefore.includes('data-act="bm-pack-official-install" data-v="ai-tools-builders"'));
  assert.ok(htmlProZhBefore.includes('>一键导入</button>'));

  const mProZhAfter = view.buildModel(acct, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh', panelTab: 'benchmarks', proActive: true }), now);
  const htmlProZhAfter = view.render(mProZhAfter, { bmPackMode: 'official', officialPacks: [samplePack], officialPacksVersion: '2026.12.1' });
  assert.ok(htmlProZhAfter.includes('已安装'));
  assert.ok(htmlProZhAfter.includes('更新风格卡'));

  const mProEnBefore = view.buildModel(acctFree, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'en', panelTab: 'benchmarks', proActive: true }), now);
  const htmlProEnBefore = view.render(mProEnBefore, {
    bmPackMode: 'official',
    bmAddOpen: false,
    officialPacks: [Object.assign({}, samplePack, { creators: [{ handle: 'levelsio', name: 'Pieter Levels', avatar: '', styleCard: 'Short numbers' }] })],
    officialPacksVersion: '2026.12.1',
  });
  assert.ok(htmlProEnBefore.includes('>Install</button>'));
  assert.equal(/[\u4e00-\u9fff]/.test(htmlProEnBefore.replace('简体中文', '')), false);

  const proPanelHtml = view.render(mProZhAfter, { showPro: true });
  assert.ok(proPanelHtml.includes('data-act="pro-open-packs"'));
});
