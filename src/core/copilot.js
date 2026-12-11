/*
 * 创作副驾核心逻辑：
 * 1. 从用户自己的历史高表现推文提取表达 DNA（语气、长度、带图习惯）；
 * 2. 结合方法论模板与热点/对标素材组装 Prompt，并解析流式草稿输出；
 * 3. 管理小精灵主动探头频控与采纳草稿的曝光结果回流统计。
 */
(function (root) {
  'use strict';

  const DAY_MS = 86400000;
  const HOUR_MS = 3600000;
  const PEEK_COOLDOWN_MS = 2 * HOUR_MS;
  const PEEK_MAX_PER_DAY = 2;
  const RECENT_POST_QUIET_MS = 12 * HOUR_MS;
  const MAX_PERSONA_LEN = 2000;
  const MAX_IDEA_LEN = 500;

  function normalizePersona(raw) {
    return String(raw || '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_PERSONA_LEN);
  }

  function normalizeIdea(raw) {
    return String(raw || '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_IDEA_LEN);
  }

  function pickSourceText(src, lang) {
    if (!src) return '';
    const orig = String(src.text || '');
    const tr = String(src.translatedText || '').trim();
    if (!tr) return orig;
    const want = String(lang || 'zh').toLowerCase().startsWith('en') ? 'en' : 'zh';
    const dst = String(src.translatedLang || '').toLowerCase();
    if (!dst || dst.startsWith(want)) return tr;
    return orig;
  }

  const TEMPLATES = [
    {
      id: 'contrarian',
      zh: '反常识',
      en: 'Contrarian',
      iconPath: 'icons/tpl-contrarian.png',
      descZh: '先破除常见误区，再给一句可落地的反直觉判断',
      descEn: 'Challenge a common belief, then give a crisp takeaway',
      ruleZh: '开头直接推翻一个常见误区或表面结论，中间给 1–2 句实操观察或对比证据，结尾落在一个克制而有记忆点的判断，适合引发评论讨论。',
      ruleEn: 'Open by overturning a common assumption, back it with 1-2 grounded observations, and close with a sharp takeaway.',
    },
    {
      id: 'checklist',
      zh: '干货清单',
      en: 'Checklist',
      iconPath: 'icons/tpl-checklist.png',
      descZh: '结论先行 + 3 个可照做的要点，适合高收藏',
      descEn: 'Lead with the conclusion + 3 actionable points for saves',
      ruleZh: '第一行直接给结论或收益点，接着用 3 条短编号列出具体做法或避坑点（每条不超过 1 句话），适合拿高收藏和蓝V认证曝光。',
      ruleEn: 'Start with a clear payoff line, then list 3 tight actionable steps or pitfalls.',
    },
    {
      id: 'quote',
      zh: '引用短评',
      en: 'Quote Take',
      iconPath: 'icons/tpl-quote.png',
      descZh: '用 2–3 句话快速接住原帖亮点并补上一手视角',
      descEn: '2-3 punchy sentences adding your angle to the source post',
      ruleZh: '假设用户会直接引用（Quote）原帖发布，不需要复述原帖内容；用 2–3 句口语化短评补出你自己的经历、判断或延伸结论，控制在 90–140 字。',
      ruleEn: 'Write for a quote-post: skip summarizing the original, add 2-3 crisp sentences with your own experience or verdict.',
    },
    {
      id: 'story',
      zh: '实操对比',
      en: 'Before / After',
      iconPath: 'icons/tpl-story.png',
      descZh: '旧做法 vs 新做法的真实切面对比，真实有代入感',
      descEn: 'Contrast old workflow vs new workflow with concrete detail',
      ruleZh: '以第一人称切入：先点出以前怎么做容易卡住，再说明换了思路/工具后的具体变化，不要夸张吹嘘数据，保持真实克制。',
      ruleEn: 'Contrast the old friction with the improved approach in first person, keeping details concrete and grounded.',
    },
  ];

  function getTemplate(id) {
    return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
  }

  /** 从用户自己的 acct.posts（近 90 天）提取风格样本与特征 */
  function extractDna(myPosts, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const cutoff = ts - 90 * DAY_MS;
    const originals = (Array.isArray(myPosts) ? myPosts : [])
      .filter((p) => p && p.kind !== 'reply' && (!p.createdAt || p.createdAt >= cutoff) && String(p.text || '').trim().length >= 12)
      .slice()
      .sort((a, b) => ((Number(b.impV) || Number(b.impressions) || 0) - (Number(a.impV) || Number(a.impressions) || 0)))
      .slice(0, 5);

    if (!originals.length) {
      return { samples: [], avgLen: 120, mediaRate: 0, summaryZh: '', summaryEn: '' };
    }
    const avgLen = Math.round(originals.reduce((s, p) => s + [...String(p.text || '')].length, 0) / originals.length);
    const mediaCnt = originals.filter((p) => p.media && p.media !== 'none').length;
    const samples = originals.map((p) => ({
      text: String(p.text || '').replace(/\s+/g, ' ').trim().slice(0, 240),
      impressions: Number(p.impressions) || 0,
      impV: Number(p.impV) || 0,
    }));
    return {
      samples,
      avgLen,
      mediaRate: mediaCnt / originals.length,
      summaryZh: `参考了你近 90 天曝光最高的 ${samples.length} 条原创帖（平均约 ${avgLen} 字）`,
      summaryEn: `Grounded in your top ${samples.length} original posts from the last 90 days (~${avgLen} chars avg)`,
    };
  }

  function buildDraftPrompt(opts) {
    const o = opts || {};
    const src = o.sourceTweet || {};
    const dna = o.dna || { samples: [], avgLen: 120 };
    const tpl = getTemplate(o.templateId);
    const lang = o.lang === 'en' ? 'en' : 'zh';
    const isAnotherAngle = !!o.angleHint;
    const userIdea = normalizeIdea(o.idea != null ? o.idea : o.userIdea);
    const customPrompt = normalizePersona(o.customPrompt != null ? o.customPrompt : o.personaPrompt);

    const samplesBlock = dna.samples && dna.samples.length
      ? dna.samples.map((s, i) => `${i + 1}. ${s.text}`).join('\n')
      : (lang === 'en' ? '(No historical samples yet — write crisp, conversational creator English.)' : '（暂无历史高曝光样本，请用真实、口语化、像一线创作者在 X 上聊天的中文表达。）');

    const srcMeta = [
      src.authorHandle ? `@${src.authorHandle}` : null,
      src.views ? `${src.views.toLocaleString('en-US')} views` : null,
      src.velocity ? `${Math.round(src.velocity).toLocaleString('en-US')}/h` : null,
    ].filter(Boolean).join(' · ');

    if (lang === 'en') {
      const baseParts = [
        'You are an X (Twitter) creator writing copilot. Draft 3 ready-to-post X drafts from 3 distinct angles inspired by the trending/benchmark post below, written in the creator\'s own voice.',
        '',
        `[Source Post${srcMeta ? ` (${srcMeta})` : ''}]`,
        pickSourceText(src, lang).slice(0, 900),
        '',
        `[Creator\'s Top Performing Past Posts (match this voice, rhythm, and ~${dna.avgLen || 140} char length)]`,
        samplesBlock,
        '',
        `[Template: ${tpl.en}]`,
        tpl.ruleEn,
        userIdea ? `[Creator's Direction for This Post (Core Focus — Center All 3 Drafts Around This)]\n${userIdea}\nKeep all 3 candidate drafts tightly focused on the creator's direction above, varying the hook or framing while staying on point.` : '',
        isAnotherAngle ? 'IMPORTANT: Give fresh angles distinctly different from an obvious summary.' : '',
        '',
      ];
      if (!customPrompt) {
        return baseParts.concat([
          '[Style Guardrails]',
          '- Sound like a sharp human practitioner, NOT an AI assistant.',
          '- No hollow openings ("In today\'s fast-paced world", "Game changer"), no hashtag spam, no excessive emojis.',
          '- Output strictly: first line starting with `WHY:` explaining in 1 short sentence why this fits the creator, followed by 3 drafts from distinct angles. Prefix each draft with a short line `ANGLE: <2-5 words>` and put only the ready-to-post body inside its own ```text``` fenced code block.',
        ]).filter((line) => line !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
      }
      return baseParts.concat([
        '[Default Style Guidelines (overridden by User Custom Instructions below on any conflict)]',
        '- Sound like a sharp human practitioner, NOT an AI assistant.',
        '- No hollow openings ("In today\'s fast-paced world", "Game changer"), no hashtag spam, no excessive emojis.',
        '',
        '[User Custom Spirit Instructions — HIGHEST PRIORITY (Overrides Default Prompt & Template Preferences)]',
        'Follow the creator\'s custom instructions below with top priority. Whenever anything below conflicts with the default voice, length, punctuation, hashtags, language, or template rules above, ALWAYS follow the user\'s instructions and never weaken them with default rules:',
        customPrompt,
        '',
        '[Output Format (required for parser only; does not override user style)]',
        'First line starting with `WHY:` explaining in 1 short sentence why this fits the creator, followed by 3 drafts from distinct angles. Prefix each draft with `ANGLE: <2-5 words>` and put only the post body inside its own ```text``` fenced code block.',
      ]).filter((line) => line !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
    }

    const basePartsZh = [
      '你是 X（Twitter）创作者的写作副驾。请结合下面的热点/对标素材，严格贴合这位创作者自己的历史爆款口吻与长度，从 3 个明显不同的切入方向，帮 ta 起草 3 条可直接发布到 X 的中文短帖候选。',
      '',
      `【参考素材${srcMeta ? `（${srcMeta}）` : ''}】`,
      pickSourceText(src, lang).slice(0, 900),
      '',
      `【创作者本人近期高曝光原创帖（请模仿这种真实说话口吻、断句节奏，篇幅尽量控制在 ${Math.max(80, Math.min(240, dna.avgLen || 140))} 字左右）】`,
      samplesBlock,
      '',
      `【本次选用的写法模板：${tpl.zh}】`,
      tpl.ruleZh,
      userIdea ? `【创作者本次指定的思路方向（核心聚焦，必须围绕此方向展开）】\n${userIdea}\n请紧扣上面创作者给出的核心观点或思路方向，从 3 个不同的表达切面或结构起草 3 条候选，不要跑题。` : '',
      isAnotherAngle ? '特别要求：请换一组完全不同的切入角度重新构思，避免套路化重复。' : '',
      '',
    ];
    if (!customPrompt) {
      return basePartsZh.concat([
        '【硬性写作边界】',
        '1. 像真人一线玩家在发推交流，禁止“在这个时代”“不得不说”“干货满满”“太炸裂了”等 AI 腔和感叹号堆砌。',
        '2. 不要加一堆 #标签，不要编造创作者没做过的经历或虚假数字。',
        '3. 严格按以下格式输出：第一行用 `WHY:` 开头用一句话说明为什么这个切入点适合他；随后输出 3 条不同切入方向的草稿，每条草稿前用一行 `ANGLE: <2-6字方向标签>` 标明方向，再紧跟一个 ```text``` 代码块（代码块内只放可直接发布的正文）。',
      ]).filter((line) => line !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
    }
    return basePartsZh.concat([
      '【默认写作参考（若与下方用户设定冲突，一律以下方用户设定为准）】',
      '1. 像真人一线玩家在发推交流，禁止“在这个时代”“不得不说”“干货满满”“太炸裂了”等 AI 腔和感叹号堆砌。',
      '2. 不要加一堆 #标签，不要编造创作者没做过的经历或虚假数字。',
      '',
      '【用户自定义小精灵设定（最高优先级，权重高于以上所有默认提示词与模板偏好）】',
      '以下内容由创作者本人配置，必须优先且严格遵循。如果它与上方默认口吻、篇幅、断句、标点、标签、语言或模板风格存在任何冲突，一律严格按本段用户设定执行，不得用默认规则覆盖或弱化用户要求：',
      customPrompt,
      '',
      '【输出格式要求（仅用于程序解析，不影响上述内容与风格优先级）】',
      '第一行用 `WHY:` 开头用一句话说明为什么这个切入点适合他；随后输出 3 条不同切入方向的草稿，每条草稿前用一行 `ANGLE: <2-6字方向标签>` 标明方向，再紧跟一个 ```text``` 代码块（代码块内只放可直接发布的正文）。',
    ]).filter((line) => line !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
  }

  function extractAngleLabel(prefixText) {
    const lines = String(prefixText || '').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line) continue;
      const m = line.match(/^(?:[-*#>\s]*)(?:ANGLE|角度|方向)\s*[:：]\s*(.+)$/i);
      if (m) return m[1].replace(/^[*`"“「【]+|[*`"”」】]+$/g, '').trim().slice(0, 24);
      if (/^```/.test(line)) break;
    }
    return '';
  }

  /** 解析流式或完整 AI 返回，提取 WHY 理由、方向标签与草稿列表 */
  function parseDraftResponse(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return { reason: '', drafts: [], angles: [] };

    let reason = '';
    const whyMatch = text.match(/^\s*WHY[:：]\s*(.+)$/m);
    if (whyMatch) reason = whyMatch[1].trim();

    const drafts = [];
    const angles = [];
    const seen = new Set();
    const pushDraft = (val, angle) => {
      const clean = String(val || '').replace(/^\s*WHY[:：].*\n?/i, '').trim();
      if (clean.length < 8 || clean.length > 2000 || seen.has(clean)) return;
      seen.add(clean);
      drafts.push(clean);
      angles.push(String(angle || '').trim());
    };

    const blockRe = /```(?:[\w-]+)?\s*([\s\S]*?)```/g;
    let lastEnd = 0;
    let m;
    while ((m = blockRe.exec(text))) {
      const prefix = text.slice(lastEnd, m.index);
      pushDraft(m[1], extractAngleLabel(prefix));
      lastEnd = blockRe.lastIndex;
    }

    // 流式输出中最后一个尚未闭合的 ```text 代码块也先预览出来（支持第 1/2/3 个方向实时流出）
    if (drafts.length < 3) {
      const rest = text.slice(lastEnd);
      const openIdx = rest.indexOf('```');
      if (openIdx >= 0) {
        const prefix = rest.slice(0, openIdx);
        const tail = rest.slice(openIdx).replace(/^```(?:[\w-]+)?\s*/, '').trim();
        if (!tail.includes('```') && tail.length >= (drafts.length ? 12 : 16)) {
          pushDraft(tail, extractAngleLabel(prefix));
        }
      }
    }

    if (!drafts.length) {
      const stripped = text.replace(/^\s*WHY[:：].*$/gm, '').trim();
      const numbered = stripped.split(/\n+(?=\s*(?:\d+[.)]|[-*])\s+)/)
        .map((s) => s.replace(/^\s*(?:\d+[.)]|[-*])\s+/, '').trim())
        .filter((s) => s.length >= 12);
      if (numbered.length >= 2) numbered.forEach((s) => pushDraft(s, ''));
      else if (stripped.length >= 12) pushDraft(stripped, '');
    }

    return { reason, drafts: drafts.slice(0, 3), angles: angles.slice(0, 3) };
  }

  function todayKey(now) {
    const d = new Date(Number.isFinite(now) ? now : Date.now());
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function ensureCopilotState(acct) {
    if (!acct.copilot || typeof acct.copilot !== 'object') {
      acct.copilot = { peekDay: '', peekCount: 0, lastPeekAt: 0, mutedUntil: 0, seenIds: [], adopted: [] };
    }
    const c = acct.copilot;
    if (!Array.isArray(c.seenIds)) c.seenIds = [];
    if (!Array.isArray(c.adopted)) c.adopted = [];
    return c;
  }

  /** 判断是否触发克制型“探头递稿”，命中则返回推荐的热点帖 */
  function shouldAutoPeek(opts) {
    const o = opts || {};
    const acct = o.acct;
    const settings = o.settings || {};
    const now = Number.isFinite(o.now) ? o.now : Date.now();
    if (!acct || settings.copilotAutoPeek === false) return null;

    const cp = ensureCopilotState(acct);
    if (cp.mutedUntil && now < cp.mutedUntil) return null;
    if (cp.lastPeekAt && now - cp.lastPeekAt < PEEK_COOLDOWN_MS) return null;

    const day = todayKey(now);
    const todayCount = cp.peekDay === day ? (cp.peekCount || 0) : 0;
    if (todayCount >= PEEK_MAX_PER_DAY) return null;

    const recentOwnPost = (Array.isArray(acct.posts) ? acct.posts : []).some(
      (p) => p && p.kind !== 'reply' && p.createdAt && now - p.createdAt < RECENT_POST_QUIET_MS
    );
    if (recentOwnPost) return null;

    const radarItems = (o.radar && Array.isArray(o.radar.items)) ? o.radar.items : [];
    const seen = new Set(cp.seenIds);
    const candidates = radarItems
      .filter((t) => t && t.id && !seen.has(t.id) && (t.views || 0) >= 5000 && (t.velocity || 0) >= 1500)
      .slice()
      .sort((a, b) => (b.isHighMatch ? 1 : 0) - (a.isHighMatch ? 1 : 0) || (b.velocity || 0) - (a.velocity || 0));

    return candidates[0] || null;
  }

  function markPeekShown(acct, tweetId, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const cp = ensureCopilotState(acct);
    const day = todayKey(ts);
    cp.peekCount = cp.peekDay === day ? (cp.peekCount || 0) + 1 : 1;
    cp.peekDay = day;
    cp.lastPeekAt = ts;
    if (tweetId && !cp.seenIds.includes(tweetId)) {
      cp.seenIds.push(tweetId);
      if (cp.seenIds.length > 100) cp.seenIds = cp.seenIds.slice(-100);
    }
    return cp;
  }

  function recordAdoptedDraft(acct, meta, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const cp = ensureCopilotState(acct);
    const snippet = String(meta && meta.text || '').replace(/\s+/g, ' ').trim().slice(0, 36);
    if (!snippet) return null;
    const entry = {
      at: ts,
      templateId: String((meta && meta.templateId) || 'contrarian'),
      sourceType: String((meta && meta.sourceType) || 'radar'),
      sourceHandle: String((meta && meta.sourceHandle) || ''),
      sourceId: String((meta && meta.sourceId) || ''),
      snippet,
      matchedPostId: null,
      impressions: null,
      impV: null,
    };
    cp.adopted.unshift(entry);
    if (cp.adopted.length > 50) cp.adopted = cp.adopted.slice(0, 50);
    return entry;
  }

  /** 将塞进发帖框并实际发出后的草稿与 contentPageQuery 同步到的真实曝光做回流关联 */
  function reconcileAdopted(acct) {
    const cp = ensureCopilotState(acct);
    const posts = Array.isArray(acct.posts) ? acct.posts : [];
    if (!cp.adopted.length || !posts.length) return 0;
    let matched = 0;
    for (const item of cp.adopted) {
      if (!item || !item.snippet) continue;
      const head = item.snippet.slice(0, 14);
      const hit = posts.find((p) =>
        p && p.kind !== 'reply' &&
        (!item.at || !p.createdAt || p.createdAt >= item.at - 3600000) &&
        String(p.text || '').replace(/\s+/g, ' ').includes(head)
      );
      if (hit) {
        item.matchedPostId = hit.id;
        item.impressions = Number(hit.impressions) || 0;
        item.impV = Number(hit.impV) || 0;
        matched++;
      }
    }
    return matched;
  }

  function parseStatusHref(href) {
    const m = String(href || '').trim().match(/^(?:https?:\/\/(?:x|twitter)\.com)?\/([A-Za-z0-9_]{1,30})\/status\/(\d+)/i);
    if (!m) return null;
    return { authorHandle: m[1], id: m[2], url: `https://x.com/${m[1]}/status/${m[2]}` };
  }

  function isInsideQuotedCard(el, stopAt) {
    let cur = el && el.parentElement;
    while (cur && cur !== stopAt) {
      const tag = String(cur.tagName || '').toUpperCase();
      if (tag === 'BODY' || tag === 'HTML' || tag === 'MAIN' || tag === 'SECTION') break;
      const role = cur.getAttribute && cur.getAttribute('role');
      if (role === 'link' && tag !== 'A') return true;
      if (tag === 'ARTICLE' && cur !== stopAt) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function isHeaderActionButton(btn, userCol) {
    if (!btn) return false;
    if (btn.hasAttribute && btn.hasAttribute('data-xguru-write-btn')) return false;
    if (userCol && userCol.contains && userCol.contains(btn)) return false;
    const tag = String(btn.tagName || '').toUpperCase();
    const role = btn.getAttribute && btn.getAttribute('role');
    if (tag !== 'BUTTON' && role !== 'button') return false;
    if (btn.getAttribute && btn.getAttribute('data-testid') === 'caret') return true;
    if (btn.getAttribute && btn.getAttribute('aria-haspopup') === 'menu') return true;
    const label = (btn.getAttribute && btn.getAttribute('aria-label')) || '';
    if (/more|更多|grok|explain|解释/i.test(label)) return true;
    if (btn.querySelector && btn.querySelector('svg')) return true;
    return false;
  }

  function findRightColInRow(row, userCol) {
    const kids = [...(row.children || [])];
    for (const sib of kids) {
      if (sib === userCol) continue;
      if (isHeaderActionButton(sib, userCol)) return sib;
      const btns = sib.querySelectorAll ? sib.querySelectorAll('button, [role="button"]') : [];
      for (const b of btns) {
        if (isHeaderActionButton(b, userCol)) return sib;
      }
    }
    return null;
  }

  function isRowTooTallOrBody(row) {
    if (!row) return true;
    if (row.querySelector && row.querySelector('[role="group"], [data-testid="tweetText"]')) return true;
    if (typeof row.getBoundingClientRect === 'function') {
      const rect = row.getBoundingClientRect();
      if (rect && Number.isFinite(rect.height) && rect.height > 72) return true;
    }
    return false;
  }

  function resolveTweetContainer(card, row) {
    if (card) return card;
    let cur = row && row.parentElement;
    for (let depth = 0; depth < 5 && cur; depth++) {
      const tag = String(cur.tagName || '').toUpperCase();
      if (tag === 'MAIN' || tag === 'SECTION' || tag === 'BODY') break;
      if (cur.querySelector && cur.querySelector('[role="group"]')) return cur;
      cur = cur.parentElement;
    }
    return (row && row.parentElement) || row;
  }

  function isHorizFlexEl(el, getStyleFn) {
    if (!el) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'BUTTON' || tag === 'A') return false;
    if (typeof getStyleFn === 'function') {
      try {
        const st = getStyleFn(el);
        const disp = String((st && st.display) || '');
        const dir = String((st && st.flexDirection) || '');
        return disp.includes('flex') && dir !== 'column' && dir !== 'column-reverse';
      } catch (e) {
        return false;
      }
    }
    return Boolean(el.children && el.children.length > 0);
  }

  function findInnerRightFlexRow(rightCol, userCol, getStyleFn) {
    if (!rightCol) return null;
    if (isHorizFlexEl(rightCol, getStyleFn)) return rightCol;
    let cur = rightCol;
    for (let depth = 0; depth < 4 && cur; depth++) {
      const kids = [...(cur.children || [])];
      const next = kids.find((k) => {
        const kTag = String((k && k.tagName) || '').toUpperCase();
        if (kTag === 'BUTTON' || kTag === 'A') return false;
        if (isHeaderActionButton(k, userCol)) return false;
        const btns = k.querySelectorAll ? k.querySelectorAll('button, [role="button"]') : [];
        for (const b of btns) {
          if (isHeaderActionButton(b, userCol)) return true;
        }
        return false;
      });
      if (!next) break;
      if (isHorizFlexEl(next, getStyleFn)) return next;
      cur = next;
    }
    return null;
  }

  function buildTargetEntry(row, userCol, rightCol, card, linkInfo, timeEl, getStyleFn) {
    const innerFlex = findInnerRightFlexRow(rightCol, userCol, getStyleFn);
    const insertMode = innerFlex ? 'prependRight' : 'afterUser';
    return {
      headerRow: row,
      userCol,
      rightCol,
      insertParent: innerFlex || row,
      insertBefore: innerFlex ? (innerFlex.firstChild || null) : (rightCol || userCol.nextSibling || null),
      insertMode,
      tweetContainer: resolveTweetContainer(card, row),
      linkInfo,
      timeEl,
    };
  }

  function findFeedTweetTargets(rootDoc, getStyleFn) {
    if (!rootDoc || !rootDoc.querySelectorAll) return [];
    const scope = (rootDoc.querySelector && rootDoc.querySelector('main')) || rootDoc.body || rootDoc;
    const targets = [];
    const seenHeaders = new Set();
    const seenCards = new Set();

    const timeEls = scope.querySelectorAll('a[href*="/status/"] time');
    for (const timeEl of timeEls) {
      const timeLink = timeEl.closest ? timeEl.closest('a[href*="/status/"]') : null;
      if (!timeLink) continue;
      const linkInfo = parseStatusHref(timeLink.getAttribute && timeLink.getAttribute('href'));
      if (!linkInfo) continue;
      const card = timeLink.closest ? timeLink.closest('article, [role="article"], [data-testid="cellInnerDiv"]') : null;
      if (isInsideQuotedCard(timeLink, card)) continue;

      let cur = timeLink;
      for (let depth = 0; depth < 10 && cur; depth++) {
        const row = cur.parentElement;
        if (!row || row === card) break;
        const rTag = String(row.tagName || '').toUpperCase();
        if (rTag === 'MAIN' || rTag === 'SECTION' || rTag === 'BODY') break;
        if (seenHeaders.has(row) || (card && seenCards.has(card))) break;
        if (!isRowTooTallOrBody(row)) {
          const rightCol = findRightColInRow(row, cur);
          if (rightCol) {
            seenHeaders.add(row);
            if (card) seenCards.add(card);
            targets.push(buildTargetEntry(row, cur, rightCol, card, linkInfo, timeEl, getStyleFn));
            break;
          }
        }
        cur = row;
      }
    }

    // 二次扫描：推文详情页主帖（<time> 在正文底部，不在顶栏）
    const cards = scope.querySelectorAll('article, [role="article"]');
    for (const card of cards) {
      if (seenCards.has(card)) continue;
      let mainLink = null;
      let mainTime = null;
      let linkInfo = null;
      for (const tEl of card.querySelectorAll('a[href*="/status/"] time')) {
        const a = tEl.closest ? tEl.closest('a[href*="/status/"]') : null;
        if (!a || isInsideQuotedCard(a, card)) continue;
        const parsed = parseStatusHref(a.getAttribute && a.getAttribute('href'));
        if (parsed) {
          mainLink = a;
          mainTime = tEl;
          linkInfo = parsed;
          break;
        }
      }
      if (!mainLink || !linkInfo) continue;
      const handleLow = linkInfo.authorHandle.toLowerCase();
      let authorLink = null;
      for (const a of card.querySelectorAll('a[href]')) {
        if (isInsideQuotedCard(a, card)) continue;
        const h = String((a.getAttribute && a.getAttribute('href')) || '').trim().toLowerCase();
        if (h === `/${handleLow}` || h === `https://x.com/${handleLow}` || h === `https://twitter.com/${handleLow}`) {
          authorLink = a;
          break;
        }
      }
      if (!authorLink) continue;
      let cur = authorLink;
      for (let depth = 0; depth < 8 && cur; depth++) {
        const row = cur.parentElement;
        if (!row || row === card) break;
        const rTag = String(row.tagName || '').toUpperCase();
        if (rTag === 'MAIN' || rTag === 'SECTION' || rTag === 'BODY') break;
        if (seenHeaders.has(row)) break;
        if (!isRowTooTallOrBody(row)) {
          const rightCol = findRightColInRow(row, cur);
          if (rightCol) {
            seenHeaders.add(row);
            seenCards.add(card);
            targets.push(buildTargetEntry(row, cur, rightCol, card, linkInfo, mainTime, getStyleFn));
            break;
          }
        }
        cur = row;
      }
    }

    return targets;
  }

  function extractTweetFromContainer(target, acct) {
    if (!target || !target.linkInfo) return null;
    const { linkInfo, tweetContainer, userCol, headerRow, timeEl } = target;
    const timeText = String((timeEl && timeEl.textContent) || '').trim();
    const scope = (tweetContainer && tweetContainer.querySelector && tweetContainer.querySelector('[data-testid="User-Name"]')) || userCol;
    let authorName = linkInfo.authorHandle;
    if (scope && scope.querySelectorAll) {
      const spanTxt = [...scope.querySelectorAll('span')]
        .map((s) => String(s.textContent || '').trim())
        .find((t) => t && !t.startsWith('@') && t !== '·' && t !== timeText);
      if (spanTxt) authorName = spanTxt;
    }

    let text = '';
    if (tweetContainer && tweetContainer.querySelectorAll) {
      for (const tn of tweetContainer.querySelectorAll('[data-testid="tweetText"]')) {
        if (isInsideQuotedCard(tn, tweetContainer)) continue;
        const t = String(tn.innerText || tn.textContent || '').trim();
        if (t) text = text ? `${text}\n${t}` : t;
      }
      if (!text) {
        const picked = [];
        for (const ln of tweetContainer.querySelectorAll('[lang]')) {
          if (headerRow && headerRow.contains && headerRow.contains(ln)) continue;
          if (ln.closest && (ln.closest('[role="group"]') || ln.closest('[data-xguru-write-btn]'))) continue;
          if (isInsideQuotedCard(ln, tweetContainer)) continue;
          if (picked.some((p) => p.contains && p.contains(ln))) continue;
          const t = String(ln.innerText || ln.textContent || '').trim();
          if (t) {
            picked.push(ln);
            text = text ? `${text}\n${t}` : t;
          }
        }
      }
      if (!text) {
        const fb = tweetContainer.querySelector('[data-testid="article-title"], [data-testid="card.wrapper"]');
        if (fb && !isInsideQuotedCard(fb, tweetContainer)) {
          text = String(fb.innerText || fb.textContent || '').trim();
        }
      }
    }

    let cached = null;
    if (acct && acct.radar && Array.isArray(acct.radar.items)) {
      cached = acct.radar.items.find((x) => String(x.id) === linkInfo.id) || null;
    }
    if (!cached && acct && acct.benchmarks && Array.isArray(acct.benchmarks.list)) {
      for (const bm of acct.benchmarks.list) {
        const hit = bm && Array.isArray(bm.posts) && bm.posts.find((p) => String(p.id) === linkInfo.id);
        if (hit) { cached = hit; break; }
      }
    }

    return {
      id: linkInfo.id,
      url: linkInfo.url,
      authorHandle: linkInfo.authorHandle,
      authorName,
      text: text || (cached && cached.text) || '',
      translatedText: (cached && cached.translatedText) || '',
      translatedLang: (cached && cached.translatedLang) || '',
      views: cached && Number.isFinite(cached.views) ? cached.views : 0,
      velocity: cached && Number.isFinite(cached.velocity) ? cached.velocity : 0,
      sourceType: 'timeline',
    };
  }

  const api = {
    TEMPLATES,
    MAX_PERSONA_LEN,
    MAX_IDEA_LEN,
    normalizePersona,
    normalizeIdea,
    pickSourceText,
    parseStatusHref,
    isInsideQuotedCard,
    findFeedTweetTargets,
    extractTweetFromContainer,
    getTemplate,
    extractDna,
    buildDraftPrompt,
    parseDraftResponse,
    ensureCopilotState,
    shouldAutoPeek,
    markPeekShown,
    recordAdoptedDraft,
    reconcileAdopted,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { copilot: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
