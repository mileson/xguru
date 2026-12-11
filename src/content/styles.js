(function (root) {
  'use strict';
  root.XP = Object.assign(root.XP || {}, {
    styles: `
:host { all: initial; }
.wrap {
  --bg: #ffffff; --fg: #0f1419; --mute: #536471; --line: #eff3f4; --soft: #f7f9f9;
  --blue: #1d9bf0; --gold: #f5b301; --ok: #00ba7c; --bad: #f4212e;
  position: relative;
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
  color: var(--fg);
}
.wrap.dark { --bg: #16181c; --fg: #e7e9ea; --mute: #8b98a5; --line: #2f3336; --soft: #202327; }
button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; padding: 0; }
a { color: var(--blue); text-decoration: none; }
a:hover { text-decoration: underline; }
b { font-weight: 700; }

.pill {
  display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px 0 10px;
  background: var(--bg); color: var(--fg); border-radius: 17px; font-weight: 700;
  box-shadow: 0 2px 12px rgba(0,0,0,.18), 0 0 0 1px var(--line); cursor: grab; white-space: nowrap;
}
.dot { width: 14px; height: 14px; border-radius: 50%; background: var(--blue); display: inline-block; position: relative; flex: none; }
.dot::after { content: ""; position: absolute; right: -1px; top: -1px; width: 6px; height: 6px; border-radius: 50%; background: var(--gold); }
.logo { width: 20px; height: 20px; object-fit: contain; flex: none; display: block; }
.pill .logo { width: 18px; height: 18px; }

.card {
  width: 340px; max-width: calc(100vw - 16px); box-sizing: border-box; max-height: min(640px, calc(100vh - 16px)); display: flex; flex-direction: column;
  background: var(--bg); border-radius: 16px; overflow: hidden;
  box-shadow: 0 8px 28px rgba(0,0,0,.18), 0 0 0 1px var(--line);
}
.head { display: flex; align-items: center; gap: 6px; padding: 11px 10px 8px 14px; cursor: grab; user-select: none; }
.brand { display: flex; align-items: center; gap: 6px; font-weight: 800; font-size: 14px; flex: none; }
.head-id { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.avatar { width: 36px; height: 36px; border-radius: 50%; object-fit: cover; flex: none; box-shadow: 0 0 0 1px var(--line); }
.head-meta { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; flex: 1; min-width: 0; }
.who {
  display: block; max-width: 100%; color: var(--fg); font-size: 14px; font-weight: 700; line-height: 1.25;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.head-brand {
  display: inline-flex; align-items: center; gap: 4px; max-width: 100%;
  padding: 1px 7px 1px 3px; border-radius: 999px;
  background: rgba(29, 155, 240, .1); color: var(--blue);
  font-size: 11px; font-weight: 700; line-height: 1.35;
}
.wrap.dark .head-brand { background: rgba(29, 155, 240, .16); }
.head-brand .logo { width: 14px; height: 14px; }
.head-brand .dot { width: 11px; height: 11px; }
.tools { margin-left: auto; display: flex; align-items: center; gap: 2px; flex: none; }
.tools .icon-btn {
  width: 28px; height: 28px; border-radius: 9px; color: var(--mute);
  display: inline-flex; align-items: center; justify-content: center;
  transition: background .15s ease, color .15s ease, transform .12s ease;
}
.tools .icon-btn:hover { background: var(--soft); color: var(--fg); }
.tools .share-btn { color: var(--blue); }
.tools .share-btn:hover { color: var(--blue); background: rgba(29,155,240,.1); }
.tools .icon-btn:active { transform: scale(.93); }
.tools .icon-btn.active { background: var(--soft); color: var(--blue); box-shadow: inset 0 0 0 1px var(--line); }
.tools .icon-btn.spinning svg { animation: xp-spin .9s linear infinite; color: var(--blue); }
@keyframes xp-spin { to { transform: rotate(360deg); } }

.acct-bar {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 0 14px 8px; margin-bottom: 4px; border-bottom: 1px solid var(--line);
  font-size: 12px; color: var(--mute); line-height: 1.3;
}
.acct-stat { display: inline-flex; align-items: center; gap: 3px; font-variant-numeric: tabular-nums; }
.acct-stat b { color: var(--fg); font-weight: 700; }
.acct-ver b { color: var(--blue); }
.acct-ver svg { width: 13px; height: 13px; flex: none; display: block; }
.acct-dot { color: var(--mute); opacity: .55; }

.body-wrap { position: relative; display: flex; flex-direction: column; min-height: 0; flex: 1; }
.content { padding: 2px 14px 10px; overflow-y: auto; flex: 1; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-top: 8px; }
.k { color: var(--mute); }
.v { font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
.sub { color: var(--mute); font-size: 12px; margin-top: 2px; }
.hint { color: var(--mute); font-size: 12px; margin-top: 6px; padding: 6px 8px; background: var(--soft); border-radius: 8px; }
.ok { color: var(--ok); font-weight: 700; }
.up { color: var(--ok); }
.down { color: var(--bad); }
.tag { display: inline-block; margin-top: 6px; padding: 2px 8px; border-radius: 10px; background: var(--soft); font-size: 12px; font-weight: 700; }
.tag.ok { color: var(--ok); }
.tag.bad { color: var(--bad); }

.bar { height: 6px; border-radius: 3px; background: var(--line); margin-top: 4px; overflow: hidden; }
.bar i { display: block; height: 100%; background: var(--blue); border-radius: 3px; }

.big-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 6px; margin-top: 2px; }
.big { font-size: 26px; font-weight: 800; letter-spacing: -.5px; margin-top: 2px; font-variant-numeric: tabular-nums; }
.big-row .big { margin-top: 0; }
.big-row.has-pill .big { font-size: 23px; }
.big .cap { font-size: 12px; font-weight: 400; color: var(--mute); margin-left: 8px; letter-spacing: 0; }
.hist-pill {
  flex: none; font-size: 10px; font-weight: 600; color: var(--blue);
  background: rgba(29, 155, 240, .1); padding: 2px 7px; border-radius: 999px; white-space: nowrap;
}
.wrap.dark .hist-pill { background: rgba(29, 155, 240, .16); }
.est { margin-top: 4px; padding: 8px 10px; border-radius: 10px; background: rgba(29,155,240,.08); }
.est b { font-size: 16px; color: var(--blue); }
.range { color: var(--mute); font-size: 12px; margin-left: 4px; }

.sep { height: 1px; background: var(--line); margin: 12px -14px 10px; }
.tophead { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.tophead.small { margin: 6px 0 4px; }
.title { font-weight: 800; font-size: 14px; }
.segs { display: inline-flex; background: var(--soft); border-radius: 8px; padding: 2px; }
.lang-segs { display: flex; margin-top: 6px; }
.lang-segs .seg { flex: 1; text-align: center; padding: 5px 0; font-size: 12px; }
.seg .tab-ic { display: inline-block; vertical-align: -2px; margin-right: 3px; }
.seg.on .tab-ic { color: var(--blue); }
.seg { padding: 2px 9px; border-radius: 6px; color: var(--mute); font-size: 12px; }
.seg.on { background: var(--bg); color: var(--fg); font-weight: 700; box-shadow: 0 0 0 1px var(--line); }

.post { display: flex; gap: 8px; padding: 7px 6px; margin: 0 -6px; border-radius: 8px; color: var(--fg); }
.post:hover { background: var(--soft); text-decoration: none; }
.post .n { flex: none; width: 18px; height: 18px; border-radius: 9px; background: var(--soft); color: var(--mute); font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-top: 1px; }
.post.r1 .n { background: var(--gold); color: #fff; }
.post.r2 .n { background: #8fa0b2; color: #fff; }
.post.r3 .n { background: #d4824a; color: #fff; }
.post .body { min-width: 0; display: flex; flex-direction: column; }
.post .txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.post .meta { color: var(--mute); font-size: 12px; font-variant-numeric: tabular-nums; }
.insight { margin: 8px 0 4px; font-size: 12px; line-height: 1.5; padding: 8px 12px; border-radius: 12px; background: var(--soft); }
.insight .ins-h { font-weight: 700; margin-bottom: 2px; }
.insight .ins-b { color: var(--fg); }
.empty { color: var(--mute); padding: 10px 0 4px; }

.foot { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 8px 10px 8px 12px; border-top: 1px solid var(--line); color: var(--mute); font-size: 11px; }
.sync-st { color: var(--mute); font-weight: 400; display: flex; align-items: center; gap: 6px; min-width: 0; cursor: default; }
.sync-st > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sync-st i { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--mute); }
.sync-st.st-ok i { background: #00ba7c; box-shadow: 0 0 0 3px rgba(0,186,124,.16); }
.sync-st.st-warn i { background: #f5a623; box-shadow: 0 0 0 3px rgba(245,166,35,.16); }
.sync-st.st-busy i { background: var(--blue); animation: xp-pulse 1s ease-in-out infinite; }
@keyframes xp-pulse { 50% { opacity: .35; } }
.foot .links { display: flex; gap: 4px; flex: none; align-items: center; }
.foot .chip {
  display: inline-flex; align-items: center; gap: 3px; height: 24px; padding: 0 7px; border-radius: 12px;
  background: var(--soft); color: var(--fg); font-size: 11.5px; font-weight: 600; text-decoration: none; white-space: nowrap;
  box-shadow: inset 0 0 0 1px var(--line); transition: background .15s, color .15s, box-shadow .15s;
}
.foot .chip svg { color: var(--mute); transition: color .15s; flex: none; display: block; }
.foot .chip.gh svg { color: var(--fg); }
.foot .chip:hover { text-decoration: none; color: var(--blue); background: rgba(29,155,240,.1); box-shadow: inset 0 0 0 1px rgba(29,155,240,.35); }
.foot .chip:hover svg { color: var(--blue); }
.foot .chip.rate { color: var(--blue); background: rgba(29,155,240,.1); box-shadow: inset 0 0 0 1px rgba(29,155,240,.28); }
.foot .chip.rate:hover { background: rgba(29,155,240,.18); box-shadow: inset 0 0 0 1px rgba(29,155,240,.45); }
.wrap.dark .foot .chip.rate { background: rgba(29,155,240,.16); }

.set-head {
  display: flex; align-items: center; gap: 8px; padding: 2px 0 10px;
  border-bottom: 1px solid var(--line); margin-bottom: 4px;
}
.back-btn {
  display: inline-flex; align-items: center; gap: 3px; height: 30px; padding: 0 10px 0 6px;
  border-radius: 9px; background: var(--soft); color: var(--fg); font-weight: 600; font-size: 12px;
  transition: background .15s ease, transform .12s ease;
}
.back-btn:hover { background: var(--line); }
.back-btn:active { transform: scale(.96); }
.set-group { padding: 4px 0 10px; border-bottom: 1px solid var(--line); }
.set-group:last-of-type { border-bottom: 0; padding-bottom: 2px; }
.set-field { margin-top: 6px; }
.set-lbl { font-size: 13px; margin-bottom: 8px; color: var(--fg); }

.mode-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.mode-card {
  display: flex; flex-direction: column; align-items: center; text-align: center;
  padding: 7px 7px 8px; border-radius: 12px; background: var(--soft);
  border: 1.5px solid var(--line); transition: border-color .16s ease, background .16s ease, box-shadow .16s ease;
}
.mode-card:hover { border-color: #b9cad3; }
.mode-card.on {
  border-color: var(--blue); background: rgba(29, 155, 240, .06);
  box-shadow: 0 0 0 1px rgba(29, 155, 240, .14);
}
.wrap.dark .mode-card.on { background: rgba(29, 155, 240, .12); }
.mode-svg { width: 100%; height: auto; display: block; border-radius: 6px; }
.mode-name { font-size: 12px; font-weight: 700; color: var(--fg); margin-top: 6px; line-height: 1.25; }
.mode-card.on .mode-name { color: var(--blue); }
.mode-desc { font-size: 10px; color: var(--mute); margin-top: 2px; line-height: 1.25; }

.mode-svg .ms-bg { fill: var(--bg); stroke: var(--line); stroke-width: 1; }
.mode-svg .ms-ln { stroke: var(--line); stroke-width: 1; }
.mode-svg .ms-card { fill: #f1f4f6; }
.mode-svg .ms-g { fill: #d8e0e6; }
.wrap.dark .mode-svg .ms-card { fill: #25292e; }
.wrap.dark .mode-svg .ms-g { fill: #3b4148; }
.mode-svg .ms-shadow { fill: rgba(15, 20, 25, .14); }
.wrap.dark .mode-svg .ms-shadow { fill: rgba(0, 0, 0, .42); }
.mode-svg .ms-hl { fill: rgba(29, 155, 240, .14); stroke: var(--blue); stroke-width: 1.5; }
.mode-svg .ms-hl-float { fill: var(--bg); stroke: var(--blue); stroke-width: 1.6; }
.mode-svg .ms-hl-dot { fill: var(--blue); }
.mode-svg .ms-hl-bar { fill: rgba(29, 155, 240, .55); }
.mode-svg .ms-hl-dash { fill: rgba(29, 155, 240, .18); stroke: var(--blue); stroke-width: 1; stroke-dasharray: 2 1.5; }

.settings label { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; }
.settings input[type="number"] {
  width: 108px; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--soft); color: var(--fg); font: inherit; font-size: 12px; text-align: right;
}

/* 滑动开关 */
.switch { position: relative; display: inline-block; width: 42px; height: 24px; flex: none; cursor: pointer; }
.switch input { position: absolute; opacity: 0; width: 0; height: 0; }
.switch .slider {
  position: absolute; inset: 0; border-radius: 12px; background: #cfd9de;
  transition: background .18s ease;
}
.wrap.dark .switch .slider { background: #3e4144; }
.switch .slider::before {
  content: ""; position: absolute; left: 2px; top: 2px; width: 20px; height: 20px;
  border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.22);
  transition: transform .18s cubic-bezier(.4, 0, .2, 1);
}
.switch input:checked + .slider { background: var(--blue); }
.switch input:checked + .slider::before { transform: translateX(18px); }
.switch input:focus-visible + .slider { box-shadow: 0 0 0 2px rgba(29,155,240,.35); }
.set-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
.rate-card {
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0; padding: 10px 11px; box-sizing: border-box;
  border-radius: 12px; background: rgba(29, 155, 240, .07);
  border: 1px solid rgba(29, 155, 240, .22); color: var(--fg); text-decoration: none;
  transition: background .15s ease, border-color .15s ease;
}
.rate-card:hover { background: rgba(29, 155, 240, .12); border-color: rgba(29, 155, 240, .45); text-decoration: none; }
.rate-stars { height: 26px; display: inline-flex; align-items: center; font-size: 12px; letter-spacing: 1px; color: var(--blue); flex: none; }
.rate-txt { width: 100%; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
.rate-txt b { font-size: 12px; color: var(--fg); }
.rate-txt span { font-size: 10px; color: var(--mute); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rate-go { margin-top: auto; padding-top: 2px; font-size: 11px; font-weight: 700; color: var(--blue); white-space: nowrap; }

.btns { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; }
.btns-right { display: flex; align-items: center; gap: 8px; }
.btns button { padding: 6px 13px; border-radius: 14px; border: 1px solid var(--line); font-weight: 700; font-size: 12px; }
.btns .primary { background: var(--blue); color: #fff; border-color: var(--blue); }
.btns .primary:hover { background: #1a8cd8; border-color: #1a8cd8; }
.btns .danger { color: var(--bad); border-color: transparent; font-weight: 400; }
.btns .danger:hover { background: rgba(244,33,46,.08); }

.enrolled-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; }
.mini-link { font-size: 12px; font-weight: 600; }

/* 同步态：仅首次空态加载时展示纯底色扫光骨架层 */
.skel-overlay {
  position: absolute; inset: 0; z-index: 5;
  background: var(--bg);
  padding: 6px 14px 12px; overflow: hidden;
  animation: xp-fade-in .18s ease-out;
}
@keyframes xp-fade-in { from { opacity: 0; } to { opacity: 1; } }

.skel-card { display: flex; flex-direction: column; gap: 10px; }
.skel-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.skel-sep { height: 1px; background: var(--line); margin: 2px -14px; }
.skel-list { display: flex; flex-direction: column; gap: 10px; margin-top: 2px; }
.skel-item { display: flex; align-items: center; gap: 9px; }
.skel-lines { flex: 1; display: flex; flex-direction: column; gap: 6px; }

.sk {
  --sk-base: #eceff2; --sk-shine: #f9fafb;
  display: block; border-radius: 8px;
  background: linear-gradient(105deg, var(--sk-base) 26%, var(--sk-shine) 46%, var(--sk-base) 66%);
  background-size: 240% 100%;
  animation: xp-shimmer 1.35s cubic-bezier(.4, 0, .2, 1) infinite;
}
.wrap.dark .sk { --sk-base: #23272d; --sk-shine: #313741; }
@keyframes xp-shimmer {
  0% { background-position: 120% 0; }
  100% { background-position: -120% 0; }
}
.sk-h1 { width: 46%; height: 22px; border-radius: 7px; }
.sk-h2 { width: 32%; height: 16px; border-radius: 6px; }
.sk-pill { width: 72px; height: 22px; border-radius: 11px; }
.sk-chart { width: 100%; height: 96px; border-radius: 12px; }
.sk-trend { width: 100%; height: 52px; border-radius: 10px; }
.sk-dot { width: 18px; height: 18px; border-radius: 50%; flex: none; }
.sk-l1 { width: 92%; height: 12px; border-radius: 6px; }
.sk-l2 { width: 62%; height: 9px; border-radius: 5px; }
.sk.w90 { width: 90%; } .sk.w80 { width: 80%; } .sk.w75 { width: 75%; }
.sk.w60 { width: 60%; } .sk.w55 { width: 55%; } .sk.w50 { width: 50%; }


.chart { display: flex; align-items: flex-end; gap: 8px; height: 118px; margin-top: 10px; padding: 0 2px; }
.col { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; height: 100%; }
.col .amt { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; margin-bottom: 3px; }
.col .track { position: relative; flex: 1; width: 100%; max-width: 48px; display: flex; align-items: flex-end; }
.col .track i { display: block; width: 100%; border-radius: 6px 6px 2px 2px; }
.col .d { font-size: 11px; color: var(--mute); margin-top: 4px; font-variant-numeric: tabular-nums; }
.col.past i { background: #cfd9de; }
.wrap.dark .col.past i { background: #3e4144; }
.col.next i {
  position: relative; overflow: hidden;
  box-sizing: border-box;
  background: rgba(29, 155, 240, .12);
  border: 1.5px dashed var(--blue);
  border-radius: 7px 7px 3px 3px;
}
.wrap.dark .col.next i { background: rgba(29, 155, 240, .18); }
.col.next .track i .so-far {
  position: absolute; left: 0; right: 0; bottom: 0;
  background: var(--blue); color: #fff;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
  padding: 2px 1px; box-sizing: border-box; border-radius: 0 0 1px 1px; pointer-events: none;
}
.col.next .track i .so-far .sf-k { font-size: 9px; font-weight: 600; line-height: 1.05; opacity: .92; white-space: nowrap; }
.col.next .track i .so-far .sf-v { font-size: 11px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; white-space: nowrap; }
.col.next .track i .so-far.compact .sf-v { font-size: 10px; }
.col.next.pending i {
  background: var(--soft);
  border: 1.5px dashed #b9cad3;
}
.wrap.dark .col.next.pending i { border-color: #4b525a; }
.col.next .amt { color: var(--blue); font-size: 13px; }
.col.next .d { color: var(--fg); font-weight: 700; }
.col.accrual i { background: repeating-linear-gradient(135deg, rgba(245,179,1,.9) 0 4px, rgba(245,179,1,.45) 4px 8px); }
.chart-split { display: flex; align-items: stretch; gap: 6px; height: 118px; margin-top: 10px; position: relative; }
.chart-pin { flex: none; width: 54px; padding-right: 6px; border-right: 1px solid var(--line); display: flex; }
.chart-pin .col { width: 100%; }
.chart-pin .col .track { max-width: 48px; }
.chart-scroll-wrap { position: relative; flex: 1; min-width: 0; display: flex; }
.chart-scroll {
  display: flex; align-items: flex-end; gap: 6px; width: 100%; height: 100%;
  overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; padding-right: 18px;
}
.chart-scroll::-webkit-scrollbar { display: none; }
.chart-scroll .col.slot-a { flex: none; width: 42px; }
.chart-scroll .col.slot-a .amt { font-size: 11px; }
.chart-scroll .col.slot-a .track { max-width: 28px; }
.scroll-fade {
  position: absolute; top: 0; right: 0; bottom: 0; width: 22px; pointer-events: none;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, .94));
}
.wrap.dark .scroll-fade { background: linear-gradient(90deg, rgba(22, 24, 28, 0), rgba(22, 24, 28, .94)); }
.legend { display: flex; flex-wrap: wrap; gap: 4px 12px; justify-content: center; font-size: 11px; color: var(--mute); margin-top: 6px; }
.legend span { display: flex; align-items: center; gap: 4px; }
.lg { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
.lg.past { background: #cfd9de; }
.lg.earned { background: var(--blue); }
.lg.next { box-sizing: border-box; background: rgba(29,155,240,.14); border: 1.5px dashed var(--blue); }
.legend .lg-val { color: var(--fg); font-weight: 700; font-variant-numeric: tabular-nums; }
.q-btn {
  width: 15px; height: 15px; margin-left: 4px; padding: 0; border-radius: 50%; border: 1px solid var(--mute);
  background: transparent; color: var(--mute); font: 700 10px/13px inherit; cursor: help; display: inline-flex;
  align-items: center; justify-content: center; transition: color .12s, border-color .12s, background .12s;
}
.q-btn:hover, .q-btn:focus-visible { color: #fff; background: var(--blue); border-color: var(--blue); outline: none; }
.lg.accrual { background: repeating-linear-gradient(135deg, rgba(245,179,1,.9) 0 2px, rgba(245,179,1,.45) 2px 4px); }

.cycle { margin-top: 10px; }
.row.tight { margin-top: 0; }
.info { color: var(--mute); cursor: help; font-weight: 400; margin-left: 2px; }
.seg14 { display: flex; gap: 2px; background: none; height: 6px; }
.seg14 i { flex: 1; height: 100%; border-radius: 2px; background: var(--line); }
.seg14 i.on { background: var(--blue); }

.trend { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; padding: 8px 10px; border-radius: 10px; background: var(--soft); }
.trend.trend-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr); gap: 10px; align-items: stretch; }
.trend-today { min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }
.trend-btn { cursor: pointer; border-radius: 8px; transition: background .14s ease; }
.trend-btn:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
.trend-today.trend-btn, .trend-7d.trend-btn { margin: -4px -5px; padding: 4px 5px; }
.trend-7d.trend-btn { padding-left: 10px; margin-left: 0; }
.trend-btn:hover { background: rgba(29,155,240,.08); }
.wrap.dark .trend-btn:hover { background: rgba(29,155,240,.13); }
.trend-go { color: var(--mute); font-size: 13px; line-height: 1; font-weight: 700; transition: transform .14s ease, color .14s ease; flex: none; }
.trend-btn:hover .trend-go { color: var(--blue); transform: translateX(1px); }
.trend-today .tv { white-space: nowrap; }
.trend-live { display: flex; align-items: center; justify-content: space-between; gap: 4px; font-size: 11px; color: var(--mute); white-space: nowrap; }
.trend-live > span:first-child { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); flex: none; }
.trend-v { display: inline-flex; align-items: center; gap: 3px; margin-top: 3px; font-size: 11px; font-weight: 700; color: var(--blue); font-variant-numeric: tabular-nums; white-space: nowrap; }
.trend-v svg { width: 11px; height: 11px; flex: none; }
.trend-v-pct { font-weight: 500; opacity: .82; }
.trend-7d { min-width: 0; border-left: 1px solid var(--line); padding-left: 10px; display: flex; flex-direction: column; justify-content: space-between; }
.trend-7d-h { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.trend-7d .tv { white-space: nowrap; }
.tv { font-weight: 800; font-size: 15px; font-variant-numeric: tabular-nums; }
.badge { font-size: 11px; font-weight: 700; padding: 1px 5px; border-radius: 6px; margin-left: 2px; }
.badge.up { color: var(--ok); background: rgba(0,186,124,.12); }
.badge.down { color: var(--bad); background: rgba(244,33,46,.1); }
.spark .ln { fill: none; stroke: var(--blue); stroke-width: 1.6; stroke-linejoin: round; }
.spark .area { fill: rgba(29,155,240,.12); }
.spark .pt { fill: var(--blue); }
.spark.compact { width: 100%; height: 22px; margin-top: 3px; display: block; }

.post .meta { display: flex; align-items: center; gap: 6px; }
.pbar { width: 64px; height: 5px; border-radius: 3px; background: var(--line); flex: none; overflow: hidden; }
.pbar i { display: block; height: 100%; background: var(--blue); border-radius: 3px; }
.post.r1 .pbar i { background: var(--gold); }
.post .meta b { color: var(--fg); font-weight: 700; }
.post .mm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 悬停卡片 */
.tip-layer {
  position: fixed; box-sizing: border-box; width: max-content;
  max-width: min(284px, calc(100vw - 16px)); min-width: min(224px, calc(100vw - 16px));
  overflow-wrap: anywhere; pointer-events: none;
  padding: 10px 12px 9px; border-radius: 12px; font-size: 12px; line-height: 1.5;
  color: #e7e9ea; background: rgba(15,20,25,.92);
  -webkit-backdrop-filter: blur(14px) saturate(1.4); backdrop-filter: blur(14px) saturate(1.4);
  box-shadow: 0 10px 30px rgba(0,0,0,.25), 0 0 0 1px rgba(255,255,255,.06) inset;
  opacity: 0; transform: translateY(4px) scale(.98); transition: opacity .14s ease, transform .14s ease;
}
.tip-layer.wide { max-width: min(326px, calc(100vw - 16px)); min-width: min(272px, calc(100vw - 16px)); }
.tip-layer[data-side="bottom"] { transform: translateY(-4px) scale(.98); }
.tip-layer.show { opacity: 1; transform: none; }
.tip-layer::after {
  content: ""; position: absolute; left: var(--ax, 50%); width: 10px; height: 10px; margin-left: -5px;
  background: inherit; transform: rotate(45deg); border-radius: 2px;
}
.tip-layer[data-side="top"]::after { bottom: -4px; }
.tip-layer[data-side="bottom"]::after { top: -4px; }
.wrap.dark .tip-layer { color: #0f1419; background: rgba(255,255,255,.94); box-shadow: 0 10px 30px rgba(0,0,0,.45); }
.tip-layer .tt { font-weight: 800; font-size: 12px; margin-bottom: 6px; letter-spacing: .2px; }
.tip-layer .tr { display: flex; justify-content: space-between; gap: 16px; padding: 2px 0; }
.tip-layer .tr span { opacity: .65; }
.tip-layer .tr b { font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
.tip-layer .tr b.hl { color: #6cc4ff; }
.wrap.dark .tip-layer .tr b.hl { color: var(--blue); }
.tip-layer .calc-f {
  margin-top: 2px; padding: 6px 8px; border-radius: 8px;
  background: rgba(29,155,240,.16); color: #6cc4ff; font-weight: 700; text-align: center;
}
.wrap.dark .tip-layer .calc-f { background: rgba(29,155,240,.1); color: var(--blue); }
.tip-layer .calc-s { margin-top: 8px; }
.tip-layer .calc-t { font-weight: 700; display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
.tip-layer .calc-t em {
  font-style: normal; width: 16px; height: 16px; border-radius: 50%; background: var(--blue); color: #fff;
  font-size: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none;
}
.tip-layer .calc-r { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0 2px 22px; color: rgba(231,233,234,.72); }
.wrap.dark .tip-layer .calc-r { color: rgba(15,20,25,.66); }
.tip-layer .calc-r i { font-style: normal; display: block; font-size: 11px; }
.tip-layer .calc-r b { color: #e7e9ea; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; text-align: right; }
.wrap.dark .tip-layer .calc-r b { color: #0f1419; }
.tip-layer .calc-r.sum { border-top: 1px dashed rgba(255,255,255,.16); margin-top: 3px; padding-top: 4px; }
.wrap.dark .tip-layer .calc-r.sum { border-top-color: rgba(15,20,25,.14); }
.tip-layer .calc-r.sum b { color: #6cc4ff; font-weight: 800; }
.wrap.dark .tip-layer .calc-r.sum b { color: var(--blue); }
.tip-layer .tn { margin-top: 7px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,.1); opacity: .62; font-size: 11px; }
.wrap.dark .tip-layer .tn { border-top-color: rgba(15,20,25,.1); }
.tip-layer .tn b { font-weight: 700; }
.tip-src { display: none !important; }
.info { display: inline-flex; width: 16px; height: 16px; align-items: center; justify-content: center; border-radius: 50%; outline: none; transition: background .12s, color .12s; }
.info:hover, .info:focus-visible { background: var(--soft); color: var(--blue); }
.col[data-tip] { cursor: default; }
.col[data-tip]:hover .track i { filter: brightness(1.06); box-shadow: 0 0 0 2px rgba(29,155,240,.18); }

/* 滚动条：细、半透明淡灰，鼠标移入浮层才显现 */
.content::-webkit-scrollbar { width: 10px; }
.content::-webkit-scrollbar-track { background: transparent; }
.content::-webkit-scrollbar-thumb {
  background-color: transparent; border-radius: 10px;
  border: 3px solid transparent; background-clip: padding-box; min-height: 40px;
}
.card:hover .content::-webkit-scrollbar-thumb { background-color: rgba(83,100,113,.22); }
.content::-webkit-scrollbar-thumb:hover { background-color: rgba(83,100,113,.42) !important; }
.content::-webkit-scrollbar-thumb:active { background-color: rgba(83,100,113,.55) !important; }
.wrap.dark .card:hover .content::-webkit-scrollbar-thumb { background-color: rgba(231,233,234,.18); }
.wrap.dark .content::-webkit-scrollbar-thumb:hover { background-color: rgba(231,233,234,.34) !important; }
.content::-webkit-scrollbar-corner { background: transparent; }

.since { margin-top: 10px; padding: 10px 12px; border-radius: 12px; background: var(--soft); }
.since-h { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.since-p { font-size: 11px; color: var(--mute); font-variant-numeric: tabular-nums; }
.since-d { font-size: 11px; color: var(--mute); }
.since-n { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }
.since .lbl { font-size: 11px; color: var(--mute); display: flex; align-items: center; gap: 4px; }
.since .num { font-size: 20px; font-weight: 800; letter-spacing: -.3px; font-variant-numeric: tabular-nums; line-height: 1.25; }
.since .num.blue { color: var(--blue); }
.ratio-row { display: flex; align-items: flex-end; gap: 8px; margin-top: 6px; }
.ratio-row .ratio-d { line-height: 18px; }
.ratio-d { font-size: 11px; color: var(--mute); font-variant-numeric: tabular-nums; flex: none; }
.ratio {
  flex: 1; height: 18px; border-radius: 9px; background: var(--line);
  overflow: hidden; display: flex; align-items: center;
}
.ratio i {
  display: flex; align-items: center; justify-content: flex-end; height: 100%; min-width: 4px;
  background: var(--blue); border-radius: 9px; padding: 0 6px; box-sizing: border-box;
}
.ratio i span { font-size: 10px; font-weight: 700; color: #fff; font-variant-numeric: tabular-nums; line-height: 1; }
.ratio-wrap { position: relative; flex: 1; display: flex; padding-top: 14px; }
.ratio-wrap .ratio { flex: 1; }
.ratio-avg { position: absolute; top: 12px; bottom: -2px; width: 0; border-left: 2px solid var(--fg); opacity: .55; pointer-events: none; }
.ratio-avg.passed { border-color: #fff; opacity: .9; }
.ratio-avg em { position: absolute; bottom: 100%; left: 0; transform: translateX(-50%); font-style: normal; font-size: 10px; line-height: 12px; color: var(--mute); white-space: nowrap; }
.ratio-avg.passed em { color: var(--mute); }
.ratio-out { font-size: 10px; font-weight: 700; color: var(--blue); margin-left: 5px; font-variant-numeric: tabular-nums; line-height: 1; }
/* 嵌入右侧栏模式：贴合 X 原生右侧卡片视觉 */
.wrap.embedded .card {
  width: 100%; max-width: none; box-sizing: border-box;
  /* 面板吸附在搜索框下方，高度不超过可视区，超出部分在面板内部滚动 */
  max-height: var(--xp-max-h, calc(100vh - 80px));
  box-shadow: none; border: 1px solid var(--line);
}
.wrap.embedded .head { cursor: default; }
.wrap.embedded .content { overflow-y: auto; }
/* 收起状态摘要卡 */
.mini {
  width: 300px; max-width: calc(100vw - 16px); box-sizing: border-box; padding: 10px 14px 11px; border-radius: 16px; background: var(--bg); color: var(--fg);
  box-shadow: 0 8px 28px rgba(0,0,0,.18), 0 0 0 1px var(--line); cursor: pointer; user-select: none;
  display: flex; flex-direction: column; gap: 8px; transition: box-shadow .15s ease;
}
.mini:hover { box-shadow: 0 10px 32px rgba(0,0,0,.22), 0 0 0 1px var(--blue); }
.mini:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
.mini-h { display: flex; align-items: center; gap: 8px; }
.mini-sub { font-size: 12px; color: var(--mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini-open { margin-left: auto; color: var(--mute); display: inline-flex; }
.mini:hover .mini-open { color: var(--blue); }
.mini-row { display: flex; gap: 6px; }
.mini-s { flex: 1; min-width: 0; }
.mini-k { font-size: 11px; color: var(--mute); white-space: nowrap; }
.mini-v { font-size: 17px; font-weight: 800; letter-spacing: -.3px; font-variant-numeric: tabular-nums; white-space: nowrap; line-height: 1.3; }
.mini-v.blue { color: var(--blue); }
.mini-v small { font-size: 11px; font-weight: 600; color: var(--mute); }
.mini-bar { margin-top: 0; }
.mini-bar i { background: var(--blue); }
.mini-bar.seg14 i { background: var(--line); }
.mini-bar.seg14 i.on { background: var(--blue); }
.mini-hot { display: flex; align-items: center; gap: 6px; font-size: 12px; padding-top: 7px; border-top: 1px solid var(--line); min-width: 0; }
.mini-hot b { flex: none; font-variant-numeric: tabular-nums; }
.mini-tag { flex: none; font-size: 10px; font-weight: 700; color: #b07d00; background: rgba(245,179,1,.16); padding: 1px 6px; border-radius: 6px; }
.wrap.dark .mini-tag { color: var(--gold); }
.mini-txt { color: var(--mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.wrap.embedded .mini { width: 100%; box-shadow: none; border: 1px solid var(--line); }
.wrap.embedded .mini:hover { border-color: var(--blue); }
.wrap.embedded .pill {
  width: 100%; justify-content: flex-start; cursor: pointer;
  box-shadow: none; border: 1px solid var(--line); height: 38px; border-radius: 16px;
}

/* 首次使用可视化引导 */
.ob { display: flex; flex-direction: column; gap: 8px; padding: 4px 0 2px; }
.ob-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
.ob-title { font-size: 14px; font-weight: 800; color: var(--fg); line-height: 1.3; }
.ob-sub { font-size: 11px; color: var(--mute); margin-top: 2px; }
.ob-prog {
  flex: none; font-size: 11px; font-weight: 700; color: var(--blue);
  background: rgba(29, 155, 240, .1); padding: 2px 8px; border-radius: 10px;
  font-variant-numeric: tabular-nums;
}
.ob-step, .ob-final {
  display: flex; align-items: center; gap: 10px; padding: 8px 9px;
  border-radius: 12px; background: var(--soft); border: 1px solid var(--line);
  color: var(--fg); text-decoration: none;
  transition: border-color .16s ease, background .16s ease, transform .12s ease;
}
.ob-step:hover { border-color: var(--blue); background: rgba(29, 155, 240, .05); text-decoration: none; }
.ob-step:active { transform: scale(.985); }
.ob-step.done { border-color: rgba(0, 186, 124, .35); background: rgba(0, 186, 124, .05); }
.ob-step.compact { margin-top: 8px; }
.ob-final { border-style: dashed; background: transparent; }
.ob-svg { width: 58px; height: 42px; flex: none; display: block; border-radius: 6px; }
.ob-svg .ms-bg { fill: var(--bg); stroke: var(--line); stroke-width: 1; }
.ob-svg .ms-card { fill: #eef2f5; }
.ob-svg .ms-g { fill: #d6dfe6; }
.wrap.dark .ob-svg .ms-card { fill: #25292e; }
.wrap.dark .ob-svg .ms-g { fill: #3b4148; }
.ob-svg .ms-hl { fill: rgba(29, 155, 240, .14); stroke: var(--blue); stroke-width: 1.4; }
.ob-svg .ms-hl-dot { fill: var(--blue); }
.ob-svg .ms-hl-bar { fill: rgba(29, 155, 240, .6); }
.ob-svg .ms-hl-dash { fill: rgba(29, 155, 240, .18); stroke: var(--blue); stroke-width: 1; stroke-dasharray: 2 1.5; }
.ob-svg .ob-ln { fill: none; stroke: var(--blue); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ob-info { flex: 1; min-width: 0; }
.ob-sh { display: flex; align-items: center; gap: 5px; font-size: 12px; line-height: 1.3; }
.ob-sd { font-size: 11px; color: var(--mute); margin-top: 2px; line-height: 1.3; }
.ob-num {
  width: 16px; height: 16px; border-radius: 50%; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--blue); color: #fff; font-size: 10px; font-weight: 800;
}
.ob-step.done .ob-num, .ob-num.ok { background: var(--ok); }
.ob-cta {
  flex: none; font-size: 11px; font-weight: 700; color: var(--blue);
  background: rgba(29, 155, 240, .1); padding: 4px 8px; border-radius: 9px; white-space: nowrap;
}
.ob-step.done .ob-cta { color: var(--ok); background: rgba(0, 186, 124, .12); }

/* 新用户居中遮罩引导弹窗 */
.ob-backdrop {
  position: fixed; inset: 0; z-index: 20;
  display: flex; align-items: center; justify-content: center; padding: 20px;
  background: rgba(15, 20, 25, .48);
  -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px);
  animation: xp-fade-in .18s ease-out;
}
.wrap.dark .ob-backdrop { background: rgba(0, 0, 0, .64); }
.ob-modal {
  width: 100%; max-width: 400px; padding: 16px 18px 14px; border-radius: 18px;
  background: var(--bg); color: var(--fg);
  box-shadow: 0 20px 56px rgba(0, 0, 0, .28), 0 0 0 1px var(--line);
  animation: xp-pop .2s cubic-bezier(.2, .8, .2, 1);
}
@keyframes xp-pop { from { opacity: 0; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: none; } }
.ob-mhead { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.ob-close {
  width: 30px; height: 30px; border-radius: 10px; color: var(--mute); font-size: 14px;
  display: inline-flex; align-items: center; justify-content: center;
  transition: background .15s ease, color .15s ease;
}
.ob-close:hover { background: var(--soft); color: var(--fg); }
.ob-modal .ob-title { font-size: 16px; }
.ob-modal .ob-sub { font-size: 12px; }
.ob-modal .ob-step, .ob-modal .ob-final { padding: 10px 11px; gap: 12px; }
.ob-modal .ob-svg { width: 66px; height: 48px; }
.ob-modal .ob-sh { font-size: 13px; }
.ob-mfoot {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line);
}
.ob-skip { font-size: 12px; font-weight: 600; color: var(--mute); padding: 4px 10px; border-radius: 8px; }
.ob-skip:hover { background: var(--soft); color: var(--fg); }

/* 设置页：导出诊断日志卡片 */
.diag-card {
  width: 100%; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 11px; box-sizing: border-box;
  border-radius: 12px; background: var(--soft); border: 1px solid var(--line);
  color: var(--fg); text-align: left; transition: background .15s ease, border-color .15s ease;
}
.diag-card:hover { border-color: var(--blue); background: rgba(29, 155, 240, .06); }
.diag-card.done { border-color: rgba(0, 186, 124, .38); background: rgba(0, 186, 124, .06); }
.diag-ic {
  width: 26px; height: 26px; border-radius: 7px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--bg); color: var(--blue); border: 1px solid var(--line);
}
.diag-card.done .diag-ic { color: var(--ok); border-color: rgba(0, 186, 124, .32); }
.diag-txt { width: 100%; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
.diag-txt b { font-size: 12px; color: var(--fg); }
.diag-txt span { font-size: 10px; color: var(--mute); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.diag-go { margin-top: auto; padding-top: 2px; font-size: 11px; font-weight: 700; color: var(--blue); white-space: nowrap; }
.diag-card.done .diag-go { color: var(--ok); }

/* 遮罩聚焦引导（Spotlight Portal） */
.spot-wrap { position: fixed; inset: 0; pointer-events: none; opacity: 0; transition: opacity .18s ease; }
.spot-wrap.show { opacity: 1; }
.spot-dim {
  position: fixed; inset: 0; background: rgba(15, 20, 25, .56);
  pointer-events: auto; cursor: pointer;
}
.wrap.dark .spot-dim { background: rgba(0, 0, 0, .68); }
.spot-ring {
  position: fixed; box-sizing: border-box; border-radius: 14px; pointer-events: none;
  border: 2.5px solid var(--blue);
  box-shadow: 0 0 0 4px rgba(29, 155, 240, .28), 0 8px 28px rgba(29, 155, 240, .24);
  animation: xp-spot-pulse 1.8s ease-in-out infinite;
  transition: top .18s ease, left .18s ease, width .18s ease, height .18s ease;
}
@keyframes xp-spot-pulse {
  0%, 100% { box-shadow: 0 0 0 3px rgba(29, 155, 240, .28), 0 8px 24px rgba(29, 155, 240, .2); }
  50% { box-shadow: 0 0 0 7px rgba(29, 155, 240, .14), 0 10px 30px rgba(29, 155, 240, .34); }
}
.spot-tip {
  position: fixed; width: 268px; box-sizing: border-box; pointer-events: auto;
  padding: 12px 14px; border-radius: 14px; background: var(--bg); color: var(--fg);
  box-shadow: 0 14px 36px rgba(0, 0, 0, .26), 0 0 0 1px var(--line);
  animation: xp-pop .2s cubic-bezier(.2, .8, .2, 1);
}
.spot-tip::after {
  content: ""; position: absolute; width: 10px; height: 10px;
  background: var(--bg); transform: rotate(45deg);
  box-shadow: -1px -1px 0 0 var(--line);
}
.spot-tip[data-side="left"]::after { right: -5px; top: var(--ay, 50%); margin-top: -5px; transform: rotate(135deg); }
.spot-tip[data-side="right"]::after { left: -5px; top: var(--ay, 50%); margin-top: -5px; transform: rotate(-45deg); }
.spot-tip[data-side="top"]::after { bottom: -5px; left: var(--ax, 50%); margin-left: -5px; transform: rotate(-135deg); }
.spot-tip[data-side="bottom"]::after { top: -5px; left: var(--ax, 50%); margin-left: -5px; transform: rotate(45deg); }
.spot-badge {
  display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 10px;
  font-size: 11px; font-weight: 700; color: var(--blue); background: rgba(29, 155, 240, .12);
}
.spot-title { font-size: 14px; font-weight: 800; margin-top: 6px; color: var(--fg); line-height: 1.35; }
.spot-desc { font-size: 12px; color: var(--mute); margin-top: 3px; line-height: 1.45; }
.spot-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
.spot-hint { font-size: 11px; color: var(--blue); font-weight: 600; text-decoration: none; }
.spot-hint:hover { text-decoration: underline; }
.spot-skip {
  font-size: 11px; font-weight: 600; color: var(--mute); padding: 4px 9px; border-radius: 8px;
  background: var(--soft); transition: background .15s ease, color .15s ease;
}
.spot-skip:hover { background: var(--line); color: var(--fg); }
.spot-skip.primary {
  background: var(--blue); color: #fff; padding: 5px 14px; border-radius: 14px; margin-left: auto;
}
.spot-skip.primary:hover { background: #1a8cd8; color: #fff; }

/* 引导完成庆祝弹窗 */
.ob-mhead.celeb-mhead { justify-content: flex-end; margin-bottom: 0; }
.ob-mhead.celeb-mhead.has-back { justify-content: space-between; }
.celeb-back {
  font-size: 12px; font-weight: 600; color: var(--mute); padding: 3px 6px; border-radius: 8px;
  transition: background .15s ease, color .15s ease;
}
.celeb-back:hover { background: var(--soft); color: var(--fg); }
.celeb-modal { max-width: 444px; text-align: center; overflow: hidden; }
.celeb-body { display: flex; flex-direction: column; align-items: center; padding: 4px 2px 4px; }
.celeb-stage {
  position: relative; width: 96px; height: 84px;
  display: flex; align-items: center; justify-content: center; margin: 2px 0 10px;
}
.celeb-badge {
  position: relative; z-index: 2; width: 68px; height: 68px; border-radius: 50%; padding: 0;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(145deg, rgba(29, 155, 240, .14), rgba(29, 155, 240, .05));
  border: 2px solid rgba(29, 155, 240, .28);
  box-shadow: 0 10px 26px rgba(29, 155, 240, .18);
  animation: xp-badge-pop .56s cubic-bezier(.2, 1.35, .4, 1) both;
}
.celeb-avatar { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block; }
.celeb-badge .logo { width: 38px; height: 38px; }
.celeb-badge .dot { width: 28px; height: 28px; }
.celeb-star {
  position: absolute; right: -2px; bottom: -2px; width: 22px; height: 22px; border-radius: 50%;
  background: var(--bg); box-shadow: 0 2px 8px rgba(0, 0, 0, .16);
  display: flex; align-items: center; justify-content: center;
}
.celeb-star svg { width: 16px; height: 16px; }
@keyframes xp-badge-pop {
  0% { opacity: 0; transform: scale(.5) translateY(8px); }
  70% { opacity: 1; transform: scale(1.06) translateY(-2px); }
  100% { opacity: 1; transform: scale(1) translateY(0); }
}
.celeb-sparks { position: absolute; inset: 0; pointer-events: none; }
.celeb-sparks .sp {
  position: absolute; left: 50%; top: 50%; width: 7px; height: 7px; border-radius: 2px;
  margin: -3.5px 0 0 -3.5px; opacity: 0;
  animation: xp-spark-burst .9s cubic-bezier(.16, 1, .3, 1) .15s both;
}
.celeb-sparks .sp-1 { --dx: -42px; --dy: -28px; --rot: 40deg; background: var(--blue); }
.celeb-sparks .sp-2 { --dx: 42px; --dy: -26px; --rot: -35deg; background: var(--gold); }
.celeb-sparks .sp-3 { --dx: -48px; --dy: 12px; --rot: 70deg; background: var(--ok); }
.celeb-sparks .sp-4 { --dx: 48px; --dy: 14px; --rot: -60deg; background: var(--blue); }
.celeb-sparks .sp-5 { --dx: -24px; --dy: -42px; --rot: 25deg; background: var(--gold); border-radius: 50%; width: 6px; height: 6px; }
.celeb-sparks .sp-6 { --dx: 24px; --dy: -42px; --rot: -25deg; background: var(--ok); border-radius: 50%; width: 6px; height: 6px; }
.celeb-sparks .sp-7 { --dx: -30px; --dy: 36px; --rot: 50deg; background: var(--gold); }
.celeb-sparks .sp-8 { --dx: 32px; --dy: 36px; --rot: -50deg; background: var(--ok); }
@keyframes xp-spark-burst {
  0% { opacity: 0; transform: translate(0, 0) scale(.4) rotate(0deg); }
  35% { opacity: 1; }
  100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(1.05) rotate(var(--rot)); }
}
.celeb-title { font-size: 18px; font-weight: 800; color: var(--fg); line-height: 1.3; }
.celeb-sub { font-size: 12px; color: var(--mute); margin-top: 6px; line-height: 1.45; max-width: 350px; }
.celeb-list {
  width: 100%; box-sizing: border-box; display: flex; justify-content: center; margin-top: 14px;
  padding: 12px 16px; border-radius: 12px; background: var(--soft); border: 1px solid var(--line);
}
.celeb-list-in { display: flex; flex-direction: column; gap: 6px; text-align: left; }
.celeb-list-in.celeb-grid { display: grid; grid-template-columns: auto auto; gap: 8px 22px; align-items: start; }
.celeb-col { display: flex; flex-direction: column; gap: 8px; }
.celeb-item { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--fg); white-space: nowrap; }
.celeb-ck {
  width: 18px; height: 18px; border-radius: 50%; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(0, 186, 124, .14); color: var(--ok); font-size: 11px; font-weight: 800;
}
.celeb-ck.perk { background: rgba(29, 155, 240, .14); color: var(--blue); font-size: 10px; }
@media (max-width: 440px) {
  .celeb-list-in.celeb-grid { grid-template-columns: 1fr; gap: 8px; }
  .celeb-item { white-space: normal; }
}
.celeb-actions { width: 100%; display: flex; justify-content: center; gap: 8px; margin-top: 16px; }
.celeb-actions.celeb-actions-stack { flex-direction: column; align-items: center; gap: 8px; }
.celeb-actions.split { margin-top: 12px; }
.celeb-actions.split .celeb-btn { flex: 1; min-width: 0; }
.celeb-btn {
  flex: 0 0 auto; min-width: 176px; height: 38px; padding: 0 22px; border-radius: 19px; font-size: 13px; font-weight: 700;
  transition: background .15s ease, transform .12s ease;
}
.celeb-btn:active { transform: scale(.98); }
.celeb-btn.primary { background: var(--blue); color: #fff; }
.celeb-btn.primary:hover { background: #1a8cd8; }
.celeb-btn.ghost { background: var(--soft); color: var(--fg); border: 1px solid var(--line); }
.celeb-btn.ghost:hover { background: var(--line); }
.celeb-skip-link, .celeb-foot-link {
  font-size: 11.5px; font-weight: 600; color: var(--mute); padding: 2px 6px; border-radius: 6px;
}
.celeb-skip-link:hover, .celeb-foot-link:hover { color: var(--blue); text-decoration: underline; }
.celeb-foot-link { margin-top: 8px; }
.celeb-spirit { max-width: 444px; }
.celeb-spirit-body { padding-top: 0; }
.celeb-spirit-hero {
  width: 100%; display: flex; align-items: center; justify-content: center; gap: 10px;
  margin-bottom: 6px;
}
.celeb-spirit-mascot {
  flex: none; width: 68px; height: 62px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  background: radial-gradient(circle, rgba(29, 155, 240, .18) 0%, rgba(29, 155, 240, 0) 72%);
}
.celeb-spirit-mascot .cp-mascot-svg { width: 62px; height: 56px; }
.celeb-speech {
  position: relative; max-width: 248px; padding: 8px 12px; border-radius: 12px;
  background: var(--soft); border: 1px solid rgba(29, 155, 240, .26);
  font-size: 11.5px; font-weight: 600; line-height: 1.4; color: var(--fg); text-align: left;
  box-shadow: 0 3px 10px rgba(29, 155, 240, .08);
}
.celeb-speech::before {
  content: ""; position: absolute; left: -5px; top: 50%; width: 8px; height: 8px; margin-top: -4px;
  background: var(--soft); border-left: 1px solid rgba(29, 155, 240, .26); border-bottom: 1px solid rgba(29, 155, 240, .26);
  transform: rotate(45deg);
}
.celeb-spirit-grid { width: 100%; margin: 10px 0 2px; }
.celeb-textarea {
  width: 100%; box-sizing: border-box; margin-top: 8px; padding: 8px 10px; border-radius: 11px;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg);
  font: inherit; font-size: 12px; line-height: 1.45; resize: vertical; min-height: 60px; text-align: left;
}
.celeb-textarea:focus { outline: none; border-color: var(--blue); box-shadow: 0 0 0 2px rgba(29, 155, 240, .12); }
.celeb-trust {
  width: 100%; box-sizing: border-box; margin-top: 10px; padding: 9px 11px; border-radius: 11px;
  background: var(--soft); border: 1px solid var(--line);
  display: flex; flex-direction: column; gap: 6px; text-align: left;
}
.celeb-trust-row {
  display: flex; align-items: center; gap: 7px; font-size: 11.5px; line-height: 1.38; color: var(--fg); font-weight: 500;
}
.celeb-trust-ic {
  flex: none; width: 16px; height: 16px; border-radius: 999px;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(29, 155, 240, .12); color: var(--blue); font-size: 10px; font-weight: 700;
}

/* 非蓝V账号专属状态卡 */
.prem-card { margin-top: 6px; padding: 12px; border-radius: 14px; background: var(--soft); border: 1px solid var(--line); }
.prem-badge {
  display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
  font-size: 11px; font-weight: 700; color: var(--blue); background: rgba(29, 155, 240, .12);
}
.prem-title { margin-top: 8px; font-size: 14px; font-weight: 800; color: var(--fg); line-height: 1.35; }
.prem-desc { margin-top: 4px; font-size: 12px; color: var(--mute); line-height: 1.45; }
.prem-prog { margin-top: 8px; padding: 8px 10px 10px; border-radius: 11px; background: var(--bg); border: 1px solid var(--line); }
.prem-prog .row:first-child { margin-top: 0; }
.prem-link { display: inline-block; margin-top: 8px; font-size: 12px; font-weight: 600; color: var(--blue); }
.prem-acts { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
.prem-btn {
  display: flex; align-items: center; justify-content: center; height: 34px; padding: 0 12px; border-radius: 999px;
  font-size: 12px; font-weight: 700; text-decoration: none; box-sizing: border-box;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg);
  transition: background .15s ease, border-color .15s ease;
}
.prem-btn:hover { background: var(--line); text-decoration: none; }
.prem-btn.pri { background: var(--blue); border-color: var(--blue); color: #fff; }
.prem-btn.pri:hover { background: #1a8cd8; color: #fff; }
.prem-note { margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--line); font-size: 11px; color: var(--mute); line-height: 1.45; }

/* 曝光明细全屏遮罩弹窗 */
.exp-backdrop {
  position: fixed; inset: 0; z-index: 20;
  display: flex; align-items: center; justify-content: center; padding: 20px;
  background: rgba(15, 20, 25, .48);
  -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px);
  animation: xp-fade-in .16s ease-out;
}
.wrap.dark .exp-backdrop { background: rgba(0, 0, 0, .66); }
.exp-modal {
  width: 100%; max-width: 520px; max-height: min(84vh, 740px);
  display: flex; flex-direction: column; overflow: hidden;
  border-radius: 18px; background: var(--bg); color: var(--fg);
  box-shadow: 0 22px 60px rgba(0, 0, 0, .3), 0 0 0 1px var(--line);
  animation: xp-pop .2s cubic-bezier(.2, .8, .2, 1);
}
.exp-head { padding: 14px 16px 10px; border-bottom: 1px solid var(--line); flex: none; }
.exp-title-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.exp-title { font-size: 16px; font-weight: 800; letter-spacing: -.2px; min-width: 0; }
.exp-actions { display: inline-flex; align-items: center; gap: 6px; flex: none; }
.exp-share-btn {
  height: 30px; padding: 0 11px; border-radius: 999px;
  border: 1px solid rgba(29, 155, 240, .26); background: rgba(29, 155, 240, .10); color: var(--blue);
  font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;
  cursor: pointer; flex: none; white-space: nowrap;
  transition: background .15s ease, border-color .15s ease, transform .1s ease;
}
.exp-share-btn svg { width: 14px; height: 14px; flex: none; }
.exp-share-btn:hover { background: rgba(29, 155, 240, .18); border-color: rgba(29, 155, 240, .48); }
.exp-share-btn:active { transform: scale(.97); }
.wrap.dark .exp-share-btn { background: rgba(29, 155, 240, .16); border-color: rgba(29, 155, 240, .34); color: #5bc0ff; }
.wrap.dark .exp-share-btn:hover { background: rgba(29, 155, 240, .25); border-color: rgba(29, 155, 240, .55); }
.exp-close {
  width: 30px; height: 30px; border-radius: 10px; color: var(--mute); font-size: 14px;
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  transition: background .15s ease, color .15s ease;
}
.exp-close:hover { background: var(--soft); color: var(--fg); }
.exp-note { margin-top: 3px; font-size: 12px; color: var(--mute); line-height: 1.4; }
.exp-summary {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px; margin-top: 10px;
}
.exp-kpi { padding: 7px 10px 8px; border-radius: 10px; background: var(--soft); min-width: 0; }
.exp-kpi-k { font-size: 11px; color: var(--mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.exp-kpi-v { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; margin-top: 1px; white-space: nowrap; }
.exp-kpi-v.hl { color: var(--blue); }
.exp-kpi-v.warn { color: #b07d00; }
.wrap.dark .exp-kpi-v.warn { color: var(--gold); }
.exp-kpi-sub { font-size: 10px; color: var(--mute); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.exp-untracked {
  margin-top: 6px; padding: 9px 10px; border-radius: 10px;
  border: 1px dashed var(--line); background: var(--soft);
  display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
}
.exp-untracked-b { flex: 1; min-width: 0; }
.exp-untracked-t { font-size: 12px; font-weight: 700; color: var(--fg); line-height: 1.35; }
.exp-untracked-d { font-size: 11px; color: var(--mute); margin-top: 2px; line-height: 1.4; }
.exp-untracked-v { font-size: 14px; font-weight: 800; color: var(--mute); font-variant-numeric: tabular-nums; white-space: nowrap; flex: none; }
.exp-mini-btn {
  margin-top: 7px; display: inline-flex; align-items: center; justify-content: center;
  padding: 4px 10px; border-radius: 12px; background: var(--blue); color: #fff;
  font-size: 11px; font-weight: 700; cursor: pointer; transition: background .14s ease;
}
.exp-mini-btn:hover { background: #1a8cd8; }
.exp-mini-btn:disabled { opacity: .6; cursor: default; }
.exp-chart { margin-top: 10px; padding: 9px 11px 7px; border-radius: 12px; background: var(--soft); }
.exp-chart-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.exp-chart-t { font-size: 11px; font-weight: 700; color: var(--mute); }
.exp-chart-cap { font-size: 10px; color: var(--mute); }
.exp-chart-segs { background: var(--bg); }
.exp-chart-segs .seg { padding: 1px 8px; font-size: 11px; }
.exp-chart-segs .seg.on { background: var(--soft); color: var(--blue); box-shadow: inset 0 0 0 1px var(--line); }
.exp-chart-body { display: flex; align-items: stretch; gap: 6px; }
.exp-chart-y {
  width: 38px; flex: none; height: 80px; padding: 9px 0 3px; box-sizing: border-box;
  display: flex; flex-direction: column; justify-content: space-between; text-align: right;
  font-size: 10px; line-height: 1; color: var(--mute); font-variant-numeric: tabular-nums;
}
.exp-chart-main { flex: 1; min-width: 0; }
.exp-chart-plot { position: relative; height: 80px; }
.exp-chart-svg { width: 100%; height: 100%; display: block; overflow: visible; }
.exp-chart-grid { stroke: var(--line); stroke-width: 1; stroke-dasharray: 2.5 3; }
.exp-chart-line { fill: none; stroke: var(--blue); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.exp-chart-area { fill: rgba(29,155,240,.13); }
.wrap.dark .exp-chart-area { fill: rgba(29,155,240,.18); }
.exp-chart-hits { position: absolute; inset: 0; }
.exp-chart-hit { position: absolute; top: 0; bottom: 0; width: 14%; transform: translateX(-50%); cursor: crosshair; outline: none; }
.exp-chart-vline {
  position: absolute; left: 50%; top: 14px; bottom: 8px; width: 1px;
  background: rgba(29,155,240,.35); opacity: 0; transition: opacity .12s ease; pointer-events: none;
}
.exp-chart-hit:hover .exp-chart-vline, .exp-chart-hit:focus-visible .exp-chart-vline { opacity: 1; }
.exp-chart-dot {
  position: absolute; left: 50%; width: 6px; height: 6px; border-radius: 50%;
  transform: translate(-50%, -50%); background: var(--bg); border: 2px solid var(--blue);
  transition: transform .12s ease, box-shadow .12s ease, background .12s ease; pointer-events: none; box-sizing: border-box;
}
.exp-chart-hit.is-peak .exp-chart-dot,
.exp-chart-hit:hover .exp-chart-dot,
.exp-chart-hit:focus-visible .exp-chart-dot {
  background: var(--blue); transform: translate(-50%, -50%) scale(1.25);
  box-shadow: 0 0 0 3px rgba(29,155,240,.22);
}
.exp-chart.dense .exp-chart-dot { width: 4px; height: 4px; border-width: 1.5px; }
.exp-chart.dense .exp-chart-hit.is-peak .exp-chart-dot,
.exp-chart.dense .exp-chart-hit:hover .exp-chart-dot,
.exp-chart.dense .exp-chart-hit:focus-visible .exp-chart-dot { width: 6px; height: 6px; border-width: 2px; }
.exp-chart-peak {
  position: absolute; left: 50%; transform: translate(-50%, calc(-100% - 5px));
  font-size: 10px; font-weight: 700; color: var(--blue); background: var(--bg);
  padding: 0 4px; border-radius: 4px; line-height: 15px; white-space: nowrap;
  font-variant-numeric: tabular-nums; box-shadow: 0 1px 4px rgba(0,0,0,.08); pointer-events: none;
}
.exp-chart-x { position: relative; height: 15px; margin-top: 2px; }
.exp-chart-x span {
  position: absolute; top: 0; transform: translateX(-50%); font-size: 10px; line-height: 15px;
  color: var(--mute); font-variant-numeric: tabular-nums; white-space: nowrap;
}
.exp-chart-wait {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  font-size: 11px; color: var(--mute); line-height: 1.45;
}
.exp-chart-wait .exp-mini-btn { margin-top: 0; flex: none; }
.exp-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.exp-filters .seg em { font-style: normal; font-size: 10px; color: var(--mute); margin-left: 3px; font-variant-numeric: tabular-nums; }
.exp-filters .seg.on em { color: var(--blue); font-weight: 700; }
.exp-list { flex: 1; overflow-y: auto; padding: 6px 10px 8px; min-height: 120px; }
.exp-list::-webkit-scrollbar { width: 8px; }
.exp-list::-webkit-scrollbar-track { background: transparent; }
.exp-list::-webkit-scrollbar-thumb {
  background-color: rgba(83,100,113,.24); border-radius: 8px;
  border: 2px solid transparent; background-clip: padding-box; min-height: 36px;
}
.wrap.dark .exp-list::-webkit-scrollbar-thumb { background-color: rgba(231,233,234,.22); }
.exp-item {
  display: flex; align-items: flex-start; gap: 10px; padding: 8px 8px; border-radius: 10px;
  color: var(--fg); text-decoration: none; transition: background .12s ease;
}
.exp-item:hover { background: var(--soft); text-decoration: none; }
.exp-item .n {
  flex: none; width: 20px; height: 20px; border-radius: 10px; background: var(--soft); color: var(--mute);
  font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-top: 2px;
}
.exp-item.r1 .n { background: var(--gold); color: #fff; }
.exp-item.r2 .n { background: #8fa0b2; color: #fff; }
.exp-item.r3 .n { background: #d4824a; color: #fff; }
.exp-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.exp-txt {
  font-size: 13px; line-height: 1.4; color: var(--fg);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  word-break: break-word;
}
.exp-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; font-size: 11px; color: var(--mute); font-variant-numeric: tabular-nums; }
.exp-chip { padding: 1px 6px; border-radius: 6px; background: var(--soft); color: var(--fg); font-weight: 600; font-size: 10px; }
.exp-chip.k-reply { background: rgba(245, 179, 1, .16); color: #b07d00; }
.wrap.dark .exp-chip.k-reply { color: var(--gold); }
.exp-chip.k-older { background: rgba(29, 155, 240, .12); color: var(--blue); }
.exp-val { flex: none; width: 82px; text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
.exp-delta { font-size: 14px; font-weight: 800; color: var(--blue); font-variant-numeric: tabular-nums; line-height: 1.25; }
.exp-pbar { width: 100%; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.exp-pbar i { display: block; height: 100%; background: var(--blue); border-radius: 2px; }
.exp-item.r1 .exp-pbar i { background: var(--gold); }
.exp-total { font-size: 10px; color: var(--mute); font-variant-numeric: tabular-nums; white-space: nowrap; }
.exp-empty { padding: 28px 16px; text-align: center; color: var(--mute); font-size: 13px; line-height: 1.5; }
.exp-empty p { margin: 0 0 12px; }
.exp-cta {
  display: inline-flex; align-items: center; justify-content: center; padding: 7px 14px; border-radius: 14px;
  background: var(--blue); color: #fff; font-size: 12px; font-weight: 700; text-decoration: none;
}
.exp-cta:hover { background: #1a8cd8; text-decoration: none; }
.exp-cta:disabled { opacity: .6; cursor: default; }
.exp-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 16px; border-top: 1px solid var(--line); font-size: 11px; color: var(--mute); flex: none;
}
.exp-pager { display: inline-flex; align-items: center; gap: 6px; flex: none; }
.exp-pg-btn {
  padding: 3px 9px; border-radius: 8px; border: 1px solid var(--line); background: var(--soft);
  color: var(--fg); font-size: 11px; font-weight: 600; cursor: pointer;
  transition: background .12s ease, border-color .12s ease, color .12s ease;
}
.exp-pg-btn:hover:not(:disabled) { border-color: var(--blue); color: var(--blue); background: rgba(29,155,240,.08); }
.exp-pg-btn:disabled { opacity: .4; cursor: default; }
.exp-pg-num { font-size: 11px; color: var(--mute); font-variant-numeric: tabular-nums; min-width: 34px; text-align: center; }

@media (prefers-reduced-motion: reduce) {
  .spot-ring, .spot-tip, .celeb-badge, .celeb-sparks .sp, .cp-mascot, .cp-spin {
    animation: none !important;
  }
  .celeb-sparks .sp { opacity: 0; }
}

/* 三段主导航：我的 | 热点 | 对标 */
.panel-tabs {
  display: flex; width: calc(100% - 28px); margin: 4px 14px 6px; padding: 3px;
  box-sizing: border-box; border-radius: 10px; background: var(--soft); gap: 2px;
}
.panel-tab {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  padding: 5px 6px; border-radius: 7px; font-size: 12.5px; color: var(--mute);
  position: relative; transition: background .15s ease, color .15s ease;
}
.panel-tab:hover { color: var(--fg); }
.panel-tab.on { background: var(--bg); color: var(--fg); font-weight: 700; box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 0 0 1px var(--line); }
.pt-badge {
  font-style: normal; font-size: 10px; font-weight: 700; line-height: 14px; min-width: 14px;
  padding: 0 4px; border-radius: 999px; background: var(--blue); color: #fff;
}

/* 热点雷达与对标通用工具栏 / 列表 */
.sub-bar { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin: 4px 0 4px; }
.pill-filters { display: flex; align-items: center; gap: 4px; min-width: 0; }
.pill-filters.scroll-x {
  overflow-x: auto; scrollbar-width: none; padding-bottom: 1px; padding-right: 10px;
  -webkit-mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 14px), transparent 100%);
  mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 14px), transparent 100%);
}
.pill-filters.scroll-x::-webkit-scrollbar { display: none; }
.pill-f {
  flex: none; padding: 3px 9px; border-radius: 999px; background: var(--soft); color: var(--mute);
  font-size: 11.5px; font-weight: 600; white-space: nowrap; transition: background .14s ease, color .14s ease;
}
.pill-f:hover { color: var(--fg); }
.pill-f.on { background: rgba(29,155,240,.13); color: var(--blue); font-weight: 700; }
.mini-act {
  flex: none; display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 9px;
  border-radius: 999px; border: 1px solid var(--line); background: var(--bg); color: var(--fg);
  font-size: 11.5px; font-weight: 600; white-space: nowrap;
}
.mini-act:hover:not(:disabled) { border-color: var(--blue); color: var(--blue); }
.mini-act.pri { color: var(--blue); border-color: rgba(29,155,240,.3); background: rgba(29,155,240,.08); }
.mini-act.solid { background: var(--blue); color: #fff; border-color: var(--blue); }
.mini-act.solid:hover:not(:disabled) { background: #1a8cd8; border-color: #1a8cd8; color: #fff; }
.mini-act:disabled { opacity: .5; cursor: default; }
.sub-status { font-size: 11px; color: var(--mute); margin-bottom: 6px; }
.sub-status.warn { color: var(--bad); font-weight: 600; }
.empty-card {
  margin-top: 8px; padding: 14px 12px; border-radius: 12px; background: var(--soft);
  color: var(--mute); font-size: 12px; line-height: 1.5; text-align: center;
}
.empty-card.warn { color: var(--bad); }

.cp-list { display: flex; flex-direction: column; gap: 2px; margin-top: 4px; }
.cp-row {
  display: flex; align-items: flex-start; gap: 8px; padding: 8px 6px; margin: 0 -6px;
  border-radius: 10px; transition: background .12s ease;
}
.cp-list .cp-row:not(:last-child) { border-bottom: 1px solid var(--line); }
.cp-row:hover { background: var(--soft); border-bottom-color: transparent; }
.cp-row .n {
  flex: none; width: 18px; height: 18px; border-radius: 9px; background: var(--soft); color: var(--mute);
  font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; margin-top: 2px;
}
.cp-row.r1 .n { background: var(--gold); color: #fff; }
.cp-row.r2 .n { background: #8fa0b2; color: #fff; }
.cp-row.r3 .n { background: #d4824a; color: #fff; }
.cp-row-main { flex: 1; min-width: 0; }
.cp-row-link { display: block; color: var(--fg); text-decoration: none; }
.cp-row-link:hover { color: var(--blue); text-decoration: none; }
.cp-row-txt {
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  font-size: 12.5px; line-height: 1.38; font-weight: 500; word-break: break-word;
}
.cp-row-meta {
  display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-top: 3px;
  font-size: 11px; color: var(--mute); font-variant-numeric: tabular-nums;
}
.cp-row-meta .pbar { width: 34px; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; display: inline-block; }
.cp-row-meta .pbar i { display: block; height: 100%; background: var(--blue); border-radius: 2px; }
.cp-row.r1 .cp-row-meta .pbar i { background: var(--gold); }
.cp-author-wrap { display: inline-flex; align-items: center; gap: 4px; max-width: 132px; min-width: 0; }
.cp-ava {
  width: 16px; height: 16px; border-radius: 50%; object-fit: cover; flex: none;
  box-shadow: 0 0 0 1px var(--line);
}
.cp-ava.fb {
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(29,155,240,.14); color: var(--blue); font-size: 9px; font-weight: 800;
}
.cp-author { color: var(--fg); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-tag {
  padding: 0 5px; border-radius: 999px; background: rgba(29,155,240,.12); color: var(--blue);
  font-size: 10px; font-weight: 700; line-height: 15px;
}
.vel-pill {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 1px 6px; border-radius: 999px;
  font-size: 10.5px; font-weight: 700; line-height: 15px;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.vel-calm { background: rgba(22,163,74,.12); color: #15803d; }
.vel-rising { background: rgba(234,88,12,.12); color: #c2410c; }
.vel-hot { background: rgba(220,38,38,.12); color: #dc2626; }
.wrap.dark .vel-calm { background: rgba(74,222,128,.16); color: #4ade80; }
.wrap.dark .vel-rising { background: rgba(251,146,60,.16); color: #fb923c; }
.wrap.dark .vel-hot { background: rgba(248,113,113,.16); color: #f87171; }
.cp-row-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 6px;
}
.cp-row-tags { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.cp-row-btns { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex: none; margin-top: 1px; }
.cp-row-foot .cp-row-btns {
  flex-direction: row; align-items: center; justify-content: flex-end; gap: 6px; margin-top: 0;
}
.chip-xs {
  display: inline-flex; align-items: center; gap: 3px; height: 22px; padding: 0 8px; border-radius: 999px;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 11px; font-weight: 600;
  white-space: nowrap; text-decoration: none;
}
.chip-xs:hover { border-color: var(--blue); color: var(--blue); text-decoration: none; }
.chip-xs.pri { background: rgba(29,155,240,.11); border-color: rgba(29,155,240,.28); color: var(--blue); font-weight: 700; }
.chip-xs.pri:hover { background: rgba(29,155,240,.2); }

/* 对标账号列表与详情 */
.bm-top .pill-filters.scroll-x { width: 100%; }
.bm-add-box {
  margin: 0 0 8px; padding: 9px 10px; border-radius: 12px; background: var(--soft);
  border: 1px solid var(--line);
}
.bm-add-row { display: flex; gap: 6px; align-items: center; margin: 6px 0 8px; }
.bm-add-row .mini-act { height: 28px; padding: 0 10px; }
.bm-discover-btn {
  padding: 0 8px; gap: 3px; color: var(--blue); border-color: rgba(29,155,240,.3);
  background: rgba(29,155,240,.08); transition: background .15s ease, border-color .15s ease;
}
.bm-discover-btn:hover:not(:disabled) { background: rgba(29,155,240,.14); border-color: var(--blue); color: var(--blue); }
.bm-discover-btn.open { background: rgba(29,155,240,.16); border-color: var(--blue); color: var(--blue); font-weight: 700; }
.bm-chev { flex: none; transition: transform .18s ease; }
.bm-discover-btn.open .bm-chev { transform: rotate(180deg); }
.bm-inp {
  flex: 1; min-width: 0; height: 28px; padding: 0 9px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg); font: inherit; font-size: 12px;
}
.bm-inp:focus { outline: none; border-color: var(--blue); }
.bm-err { margin: -4px 0 8px; font-size: 11px; color: var(--bad); }
.bm-preset-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  margin-top: 0; font-size: 11px; color: var(--mute);
}
.link-btn { color: var(--blue); font-size: 11.5px; font-weight: 700; white-space: nowrap; }
.link-btn:hover { text-decoration: underline; }
.bm-preset-grid {
  display: grid;
  grid-template-rows: repeat(2, 1fr);
  grid-auto-flow: column;
  grid-auto-columns: minmax(108px, 1fr);
  gap: 8px;
  margin-top: 8px;
  padding-bottom: 14px;
  margin-bottom: -4px;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scrollbar-width: thin;
  scrollbar-color: rgba(83, 100, 113, .32) transparent;
}
.bm-preset-grid::-webkit-scrollbar { height: 5px; }
.bm-preset-grid::-webkit-scrollbar-track { background: transparent; }
.bm-preset-grid::-webkit-scrollbar-thumb { background: rgba(83, 100, 113, .28); border-radius: 999px; }
.wrap.dark .bm-preset-grid::-webkit-scrollbar-thumb { background: rgba(139, 152, 165, .32); }
.preset-card {
  position: relative; box-sizing: border-box; overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; min-width: 0; padding: 10px 7px 17px; border-radius: 12px; scroll-snap-align: start;
  background: var(--bg); border: 1px solid var(--line); color: var(--fg); text-align: center;
  cursor: pointer; transition: border-color .15s, background-color .15s;
}
.preset-card:hover:not(.added):not(:disabled):not(:has(.preset-dismiss:hover)),
.preset-card:focus-visible:not(.added):not(:disabled) { border-color: var(--blue); background: rgba(29, 155, 240, .06); outline: none; }
.preset-card.is-cand:not(.added) { border-color: rgba(234, 88, 12, .22); }
.preset-card.is-cand:hover:not(.added):not(:has(.preset-dismiss:hover)),
.preset-card.is-cand:focus-visible:not(.added) { border-color: var(--blue); }
.preset-card:has(.preset-dismiss:hover) { border-color: rgba(244, 33, 46, .35); background: var(--bg); }
.preset-card.added { border-color: rgba(0, 186, 124, .35); background: rgba(0, 186, 124, .06); cursor: default; }
.preset-badge {
  position: absolute; top: 6px; right: 6px; width: 18px; height: 18px; border-radius: 999px;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700; line-height: 1;
  background: var(--soft); color: var(--mute); border: 1px solid var(--line);
}
.preset-card:hover:not(.added):not(:disabled):not(:has(.preset-dismiss:hover)) .preset-badge { background: var(--blue); border-color: var(--blue); color: #fff; }
.preset-card:has(.preset-dismiss:hover) .preset-badge { background: var(--soft); border-color: var(--line); color: var(--mute); }
.preset-card.added .preset-badge { background: var(--ok); border-color: var(--ok); color: #fff; }
.preset-dismiss {
  position: absolute; top: 4px; left: 4px; z-index: 2; width: 15px; height: 15px; padding: 0; border-radius: 999px;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700; line-height: 1;
  background: var(--soft); color: var(--mute); border: 1px solid var(--line);
  opacity: 0; pointer-events: none; transition: opacity .15s, color .15s, border-color .15s, background-color .15s;
}
.preset-card:hover .preset-dismiss, .preset-card:focus-within .preset-dismiss { opacity: 1; pointer-events: auto; }
.preset-dismiss:hover { background: rgba(244, 33, 46, .12); color: var(--bad); border-color: var(--bad); }
.preset-ava {
  position: relative; width: 34px; height: 34px; border-radius: 999px; overflow: hidden; margin-bottom: 4px;
  background: linear-gradient(135deg, rgba(29, 155, 240, .18), rgba(29, 155, 240, .08));
  border: 1px solid var(--line); display: inline-flex; align-items: center; justify-content: center; flex: none;
}
.preset-ava-fb { font-size: 14px; font-weight: 700; color: var(--blue); line-height: 1; user-select: none; }
.preset-ava-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.preset-name {
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 12px; font-weight: 700; color: var(--fg); line-height: 1.3;
}
.preset-handle {
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 10.5px; font-weight: 400; color: var(--mute); line-height: 1.25;
}
.preset-tag {
  position: absolute; right: 0; bottom: 0; max-width: 100%;
  padding: 1px 6px 2px 7px; border-radius: 8px 0 11px 0;
  font-size: 9.5px; font-weight: 700; line-height: 1.35; white-space: nowrap;
  background: linear-gradient(135deg, #fff1e6, #ffe4cc); color: #c2410c;
  border-top: 1px solid rgba(234, 88, 12, .16); border-left: 1px solid rgba(234, 88, 12, .16);
  pointer-events: none;
}
.wrap.dark .preset-tag {
  background: linear-gradient(135deg, rgba(249, 115, 22, .24), rgba(234, 88, 12, .16)); color: #fdba74;
  border-top-color: rgba(251, 146, 60, .28); border-left-color: rgba(251, 146, 60, .28);
}
.preset-card.added .preset-tag { opacity: .72; }
.bm-list { display: flex; flex-direction: column; margin-top: 4px; }
.bm-row {
  display: flex; align-items: center; gap: 8px; padding: 8px 6px; margin: 0 -6px;
  border-radius: 10px; cursor: pointer; transition: background .12s ease;
}
.bm-row:hover { background: var(--soft); }
.bm-ava { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; flex: none; box-shadow: 0 0 0 1px var(--line); }
.bm-ava.fb {
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(29,155,240,.14); color: var(--blue); font-weight: 800; font-size: 13px;
}
.bm-rmain { flex: 1; min-width: 0; }
.bm-rname { display: flex; align-items: center; gap: 5px; font-size: 12.5px; }
.bm-rname b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bm-tchip {
  flex: none; padding: 0 6px; border-radius: 999px; background: var(--soft); color: var(--mute);
  font-size: 10px; font-weight: 600; line-height: 16px;
}
.bm-rhandle { font-size: 11px; color: var(--mute); }
.bm-rmetric { flex: none; font-size: 11.5px; color: var(--mute); font-variant-numeric: tabular-nums; text-align: right; }
.bm-rmetric b { color: var(--fg); }
.bm-go { color: var(--mute); font-size: 16px; line-height: 1; flex: none; }
.bm-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line);
  font-size: 11px; color: var(--mute);
}
.bm-dhead { display: flex; align-items: center; justify-content: space-between; margin: 2px 0 8px; }
.bm-dtools { display: flex; align-items: center; gap: 2px; }
.bm-dtools .icon-btn { width: 28px; height: 28px; border-radius: 8px; color: var(--mute); display: inline-flex; align-items: center; justify-content: center; }
.bm-dtools .icon-btn:hover:not(:disabled) { background: var(--soft); color: var(--fg); }
.bm-dtools .icon-btn.spinning svg { animation: xp-spin .9s linear infinite; color: var(--blue); }
.bm-profile { display: flex; align-items: center; gap: 9px; padding: 6px 8px; border-radius: 10px; background: var(--soft); margin-bottom: 6px; }
.bm-pinfo { display: flex; flex-direction: column; min-width: 0; }
.bm-pinfo b { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bm-pinfo span { font-size: 11px; color: var(--mute); }

/* 蓝V小精灵探头递稿气泡 */
.cp-bubble {
  position: absolute; right: calc(100% + 14px); top: 94px; width: 328px; max-width: calc(100vw - 24px);
  background: var(--bg); color: var(--fg); border-radius: 16px; padding: 14px; box-sizing: border-box;
  box-shadow: 0 12px 34px rgba(0,0,0,.22), 0 0 0 1px var(--line); z-index: 30;
  animation: xp-pop .2s cubic-bezier(.2,.8,.2,1);
}
.cp-mascot {
  position: absolute; top: -44px; right: 40px; width: 66px; height: 60px; pointer-events: none;
  animation: cp-peek 3.2s ease-in-out infinite;
}
@keyframes cp-peek { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
.cp-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding-right: 28px; }
.cp-why { font-size: 12px; font-weight: 600; line-height: 1.45; color: var(--fg); }
.cp-x {
  position: absolute; top: 10px; right: 10px; width: 24px; height: 24px; border-radius: 50%;
  color: var(--mute); font-size: 12px; display: inline-flex; align-items: center; justify-content: center;
  background: var(--bg); box-shadow: 0 0 0 1px var(--line);
}
.cp-x:hover { background: var(--soft); color: var(--fg); }
.cp-tpl-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 10px 0 8px; }
.cp-tpl {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  min-width: 0; border: 1px solid var(--line); background: var(--bg); color: var(--fg);
  border-radius: 13px; padding: 7px 3px 6px; font-size: 11px; font-weight: 600; line-height: 1.25;
  text-align: center; cursor: pointer;
  transition: border-color .15s, background .15s, color .15s, transform .12s;
}
.cp-tpl:hover { background: var(--soft); border-color: rgba(29,155,240,.45); }
.cp-tpl:active { transform: scale(.97); }
.cp-tpl.on { border-color: var(--blue); background: rgba(29,155,240,.1); color: var(--blue); font-weight: 700; }
.wrap.dark .cp-tpl { background: var(--soft); border-color: var(--line); }
.wrap.dark .cp-tpl:hover { background: rgba(255,255,255,.08); }
.wrap.dark .cp-tpl.on { border-color: var(--blue); background: rgba(29,155,240,.18); color: #5bc0ff; }
.cp-tpl-ic { width: 36px; height: 36px; object-fit: contain; display: block; pointer-events: none; transition: transform .15s ease; }
.cp-tpl:hover .cp-tpl-ic { transform: translateY(-1px) scale(1.05); }
.cp-tpl.on .cp-tpl-ic { transform: translateY(-1px) scale(1.08); }
.cp-tpl-lb { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-tpl-pending {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: 0 0 8px; padding: 6px 9px; border-radius: 10px;
  background: rgba(29,155,240,.08); border: 1px solid rgba(29,155,240,.26);
}
.wrap.dark .cp-tpl-pending { background: rgba(29,155,240,.15); border-color: rgba(29,155,240,.35); }
.cp-tpl-pending-txt { font-size: 11px; font-weight: 600; color: var(--fg); line-height: 1.35; min-width: 0; }
.cp-tpl-pending-btn {
  flex: none; height: 24px; padding: 0 10px; border-radius: 999px;
  background: var(--blue); color: #fff; font-size: 11px; font-weight: 700; white-space: nowrap;
  transition: background .15s, transform .1s;
}
.cp-tpl-pending-btn:hover { background: #1a8cd8; }
.cp-tpl-pending-btn:active { transform: scale(.97); }
.cp-src-preview {
  margin: 7px 0 0; padding: 5px 8px; border-radius: 8px;
  background: var(--soft); border-left: 2.5px solid rgba(29,155,240,.55);
  color: var(--mute); font-size: 11px; line-height: 1.4;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  word-break: break-word;
}
.cp-idea-box {
  margin: 0 0 8px; padding: 7px 9px; border-radius: 10px;
  background: var(--soft); border: 1px solid var(--line);
  transition: border-color .15s, background .15s;
}
.cp-idea-box:focus-within { border-color: var(--blue); background: var(--bg); }
.cp-idea-head { display: flex; align-items: center; gap: 6px; margin-bottom: 5px; }
.cp-idea-lbl { font-size: 11.5px; font-weight: 700; color: var(--fg); }
.cp-idea-opt {
  padding: 0 5px; border-radius: 999px; background: var(--bg); color: var(--mute);
  border: 1px solid var(--line); font-size: 10px; font-weight: 600; line-height: 15px;
}
.cp-idea-clr { margin-left: auto; }
.cp-idea-inp {
  width: 100%; box-sizing: border-box; padding: 0; border: 0; background: transparent;
  color: var(--fg); font: inherit; font-size: 12px; line-height: 1.45; resize: vertical;
  min-height: 36px;
}
.cp-idea-inp:focus { outline: none; }
.cp-idea-inp::placeholder { color: var(--mute); opacity: .88; }
.cp-carousel {
  display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory;
  padding: 2px 2px 6px; margin: 0 -2px; overscroll-behavior-x: contain;
  scrollbar-width: thin; scrollbar-color: rgba(83,100,113,.28) transparent;
}
.cp-carousel::-webkit-scrollbar { height: 4px; }
.cp-carousel::-webkit-scrollbar-track { background: transparent; }
.cp-carousel::-webkit-scrollbar-thumb { background: rgba(83,100,113,.25); border-radius: 999px; }
.wrap.dark .cp-carousel::-webkit-scrollbar-thumb { background: rgba(139,152,165,.28); }
.cp-draft-card {
  flex: 0 0 100%; box-sizing: border-box; scroll-snap-align: start;
  border-radius: 12px; padding: 8px; background: var(--soft); border: 1.5px solid var(--line);
  transition: border-color .16s ease, box-shadow .16s ease, background .16s ease; cursor: pointer;
}
.cp-carousel.multi .cp-draft-card { flex: 0 0 calc(100% - 26px); }
.cp-draft-card:hover { border-color: rgba(29,155,240,.45); }
.cp-draft-card.on {
  border-color: var(--blue); background: var(--bg);
  box-shadow: 0 0 0 1px rgba(29,155,240,.16); cursor: default;
}
.cp-dc-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 4px; }
.cp-dc-tag {
  font-size: 11px; font-weight: 700; color: var(--mute);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cp-draft-card.on .cp-dc-tag { color: var(--blue); }
.cp-dc-pick {
  flex: none; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 600;
  background: var(--bg); color: var(--mute); border: 1px solid var(--line);
}
.cp-draft-card.on .cp-dc-pick {
  background: rgba(0,186,124,.12); border-color: rgba(0,186,124,.34); color: #008f5d; font-weight: 700;
}
.wrap.dark .cp-draft-card.on .cp-dc-pick {
  background: rgba(0,186,124,.18); border-color: rgba(0,186,124,.38); color: #34d399;
}
.cp-text {
  width: 100%; height: 188px; box-sizing: border-box; padding: 2px 4px 2px 2px; border-radius: 6px;
  border: 0; background: transparent; color: var(--fg);
  font: inherit; font-size: 12.5px; line-height: 1.5; resize: none; overflow-y: auto; overscroll-behavior-y: contain;
  scrollbar-width: thin; scrollbar-color: rgba(83,100,113,.25) transparent;
}
.cp-text::-webkit-scrollbar { width: 4px; }
.cp-text::-webkit-scrollbar-track { background: transparent; }
.cp-text::-webkit-scrollbar-thumb { background: rgba(83,100,113,.24); border-radius: 999px; }
.wrap.dark .cp-text::-webkit-scrollbar-thumb { background: rgba(139,152,165,.28); }
.cp-text:focus { outline: none; }
.cp-carousel-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.cp-dots { display: inline-flex; align-items: center; gap: 5px; }
.cp-dot {
  width: 6px; height: 6px; padding: 0; border-radius: 999px; background: var(--line);
  transition: width .16s ease, background .16s ease;
}
.cp-dot.on { width: 16px; background: var(--blue); }
.cp-swipe-tip { font-size: 10.5px; color: var(--mute); }
.cp-loading {
  position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center;
  min-height: 188px; border-radius: 12px; background: var(--soft); color: var(--mute); font-size: 12px; box-sizing: border-box;
}
.wrap.dark .cp-loading { background: #16181c; }
.ld-waves { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0; }
.ld-edge-blur { position: absolute; inset: 0; filter: blur(10px); opacity: .9; pointer-events: none; z-index: 1; }
@keyframes ld-glow { from { background-position: 0% 50%; } to { background-position: 100% 50%; } }
.ld-edge {
  box-sizing: border-box; position: absolute; inset: 0; padding: 6px; border-radius: 12px;
  background: linear-gradient(115deg,#bc82f3,#f5b9ea,#8d9fff,#ff6778,#ffba71,#c686ff,#bc82f3);
  background-size: 300% 300%;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor; mask-composite: exclude;
  animation: ld-glow 4.5s linear infinite alternate; pointer-events: none; z-index: 1;
}
.ld-edge-crisp { padding: 2px; opacity: .92; }
.ld-copy {
  position: relative; z-index: 2; display: inline-flex; align-items: center; gap: 7px;
  padding: 7px 13px; border-radius: 999px;
  background: rgba(255,255,255,.92); border: 1px solid rgba(15,20,25,.08);
  box-shadow: 0 4px 16px rgba(15,20,25,.08); color: #0f1419; font-size: 12px; font-weight: 600;
}
.wrap.dark .ld-copy {
  background: rgba(22,24,28,.88); border-color: rgba(255,255,255,.12);
  color: #e7e9ea; box-shadow: 0 6px 20px rgba(0,0,0,.35);
}
.cp-spin {
  width: 14px; height: 14px; flex: none; box-sizing: border-box; border-radius: 50%; border: 2px solid rgba(29,155,240,.24);
  border-top-color: var(--blue); animation: xp-spin .8s linear infinite;
}
.cp-streaming { margin-top: 4px; font-size: 11px; color: var(--blue); }
.cp-note { margin-top: 5px; font-size: 11.5px; color: var(--ok); font-weight: 600; }
.cp-err { padding: 10px; border-radius: 10px; background: rgba(244,33,46,.08); color: var(--bad); font-size: 12px; line-height: 1.45; }
.cp-err-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cp-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
.cp-mute { font-size: 11px; color: var(--mute); }
.cp-mute:hover { color: var(--fg); text-decoration: underline; }
.cp-foot-right { display: flex; align-items: center; gap: 6px; }
.cp-btn { height: 30px; padding: 0 13px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.cp-btn.pri { background: var(--blue); color: #fff; display: inline-flex; align-items: center; gap: 5px; }
.cp-btn.pri:hover:not(:disabled) { background: #1a8cd8; }
.cp-btn.sec { background: var(--soft); color: var(--fg); }
.cp-btn.sec:hover:not(:disabled) { background: var(--line); }
.cp-btn:disabled { opacity: .5; cursor: default; }

/* 设置页小精灵设定与形象微动效 */
.cp-mascot-svg { display: block; overflow: visible; }
.cp-m-body { transform-box: fill-box; transform-origin: center; animation: cp-m-float 3.4s ease-in-out infinite; }
.cp-m-eyes { transform-box: fill-box; transform-origin: center; animation: cp-m-blink 4.4s ease-in-out infinite; }
.cp-m-star { transform-box: fill-box; transform-origin: center; animation: cp-m-sparkle 2.6s ease-in-out infinite; }
.cp-m-arm-l { transform-box: fill-box; transform-origin: 90% 15%; animation: cp-m-wave-l 3.4s ease-in-out infinite; }
.cp-m-arm-r { transform-box: fill-box; transform-origin: 10% 15%; animation: cp-m-wave-r 3.4s ease-in-out infinite; }
@keyframes cp-m-float {
  0%, 100% { transform: translateY(0) rotate(0deg); }
  35% { transform: translateY(-2.4px) rotate(-2deg); }
  70% { transform: translateY(-1px) rotate(1.8deg); }
}
@keyframes cp-m-blink {
  0%, 88%, 100% { transform: scaleY(1); }
  93% { transform: scaleY(0.1); }
  97% { transform: scaleY(1); }
}
@keyframes cp-m-sparkle {
  0%, 100% { transform: scale(0.86) rotate(0deg); opacity: .72; }
  50% { transform: scale(1.1) rotate(12deg); opacity: 1; }
}
@keyframes cp-m-wave-l {
  0%, 100% { transform: rotate(0deg); }
  45% { transform: rotate(8deg); }
}
@keyframes cp-m-wave-r {
  0%, 100% { transform: rotate(0deg); }
  45% { transform: rotate(-8deg); }
}
@media (prefers-reduced-motion: reduce) {
  .cp-mascot, .cp-m-body, .cp-m-eyes, .cp-m-star, .cp-m-arm-l, .cp-m-arm-r { animation: none !important; }
  .cp-persona-collapse, .cp-portal-wrap .cp-bubble.positioned { transition: none !important; }
  .ld-edge, .cp-spin { animation: none !important; }
}
.set-persona-box { margin: 8px 0 10px; padding: 9px 10px; border-radius: 10px; background: var(--soft); border: 1px solid var(--line); }
.set-persona-head { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 7px; }
.set-mascot {
  flex: none; width: 38px; height: 34px; display: inline-flex; align-items: center; justify-content: center;
  border-radius: 9px; background: rgba(29,155,240,.1); border: 1px solid rgba(29,155,240,.18);
}
.set-mascot .cp-mascot-svg { width: 32px; height: 29px; }
.set-persona-meta { flex: 1; min-width: 0; }
.set-subhead { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 700; color: var(--fg); }
.set-hint { margin: 3px 0 0; font-size: 11px; line-height: 1.4; color: var(--mute); }
.set-textarea {
  width: 100%; box-sizing: border-box; min-height: 68px; padding: 7px 9px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg);
  font: inherit; font-size: 12px; line-height: 1.45; resize: vertical;
}
.set-textarea:focus { outline: none; border-color: var(--blue); }
.cp-persona-bar {
  width: 100%; display: flex; align-items: center; gap: 6px; margin: 0 0 8px; padding: 5px 9px;
  border-radius: 9px; background: var(--soft); border: 1px solid var(--line);
  font-size: 11.5px; color: var(--fg); text-align: left;
}
.cp-persona-bar:hover { border-color: rgba(29,155,240,.45); }
.cp-persona-bar.open { margin-bottom: 6px; border-color: rgba(29,155,240,.45); }
.cp-p-lbl { font-weight: 600; }
.cp-p-badge {
  padding: 0 6px; border-radius: 999px; background: var(--bg); color: var(--mute);
  border: 1px solid var(--line); font-size: 10px; font-weight: 600; line-height: 16px;
}
.cp-p-badge.on { background: rgba(29,155,240,.14); border-color: rgba(29,155,240,.28); color: var(--blue); font-weight: 700; }
.cp-p-act { margin-left: auto; font-size: 11px; color: var(--blue); font-weight: 600; }
.cp-persona-collapse {
  display: grid; grid-template-rows: 0fr; opacity: 0; visibility: hidden; pointer-events: none; margin-bottom: 0;
  transition: grid-template-rows .2s cubic-bezier(.2,.8,.2,1), opacity .16s ease, margin-bottom .2s cubic-bezier(.2,.8,.2,1), visibility 0s linear .2s;
}
.cp-persona-collapse.open {
  grid-template-rows: 1fr; opacity: 1; visibility: visible; pointer-events: auto; margin-bottom: 8px;
  transition: grid-template-rows .2s cubic-bezier(.2,.8,.2,1), opacity .16s ease, margin-bottom .2s cubic-bezier(.2,.8,.2,1), visibility 0s;
}
.cp-persona-collapse-inner { overflow: hidden; min-height: 0; }
.cp-persona-panel {
  padding: 8px 9px; border-radius: 10px;
  background: var(--soft); border: 1px solid var(--line);
}
.cp-p-hint { font-size: 11px; line-height: 1.4; color: var(--mute); margin-bottom: 6px; }
.cp-persona-inp {
  width: 100%; box-sizing: border-box; min-height: 76px; padding: 7px 9px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--bg); color: var(--fg);
  font: inherit; font-size: 12px; line-height: 1.45; resize: vertical;
}
.cp-persona-inp:focus { outline: none; border-color: var(--blue); }
.cp-p-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; }
.cp-p-meta { display: inline-flex; align-items: center; gap: 8px; }
.cp-p-cnt { font-size: 10.5px; color: var(--mute); font-variant-numeric: tabular-nums; }
.cp-p-acts { display: inline-flex; align-items: center; gap: 5px; }
.wrap.dark .chip-xs { background: #262a30; border-color: #3a4048; color: var(--fg); }
.wrap.dark .chip-xs.pri { background: rgba(29,155,240,.16); border-color: rgba(29,155,240,.35); color: #5bc0ff; }
.set-api-box { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.set-api-box.hidden { display: none; }
.set-inp {
  width: 100%; box-sizing: border-box; height: 30px; padding: 0 9px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--soft); color: var(--fg); font: inherit; font-size: 12px;
}
.set-inp:focus { outline: none; border-color: var(--blue); background: var(--bg); }

.cp-portal-wrap { position: fixed; inset: 0; pointer-events: none; z-index: 2147483400; }
.cp-portal-wrap .cp-bubble {
  position: fixed; right: auto; left: 0; top: 94px; pointer-events: auto; z-index: 2147483400;
}
.cp-portal-wrap .cp-bubble.positioned {
  transition: top .2s cubic-bezier(.2,.8,.2,1);
}

@media (max-width: 1080px) {
  .wrap:not(.cp-portal-wrap) .cp-bubble {
    position: fixed; right: 16px; bottom: 16px; top: auto; width: min(340px, calc(100vw - 32px));
  }
}
`,
  });
})(globalThis);
