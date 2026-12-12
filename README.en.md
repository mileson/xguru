<div align="center">

<img src="docs/assets/hero-banner.png" alt="XGuru Preview Banner" width="100%" />

# XGuru · 蓝V大神

**See how much you've earned so far, your next payout estimate, and your top posts right inside X**

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-1d9bf0?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/pbnggceodeakkmobobkkghmcdcjcdolb)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-00ba7c)](#privacy--boundaries)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-536471)](#fork--customize)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-f5b301)](LICENSE)

[简体中文](README.md) | English

[Live Previews](#live-previews) · [Features](#features) · [Install](#install) · [Fork & Customize](#fork--customize) · [Privacy & Boundaries](#privacy--boundaries) · [License](#license--brand-notice)

</div>

> Built with plain JavaScript and Chrome Manifest V3. Zero build step, zero runtime dependencies, and 100% local `chrome.storage.local`. If you find it useful, consider giving the repo a **Star ⭐** or **Fork** it to customize for your own workflow.

## Live Previews

<div align="center">
  <img src="docs/assets/preview-light-dark.png" alt="XGuru Light Chinese and Dark English UI comparison" width="88%" />
  <p><sub>Light (ZH) & Dark (EN) side-by-side: dual-layer Earned / Full-period payout bar, 14-day cycle progress, top posts, and quick GitHub repo link</sub></p>
</div>

<table width="100%">
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/01-hero-earnings.png" alt="Sidebar dashboard embedded inside X Home" width="100%" />
      <br /><sub><b>Native Sidebar Panel</b>: view total payouts, upcoming estimate, and 7-day trends without leaving X</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/02-rpm-calibration.png" alt="Personal RPM calibration breakdown" width="100%" />
      <br /><sub><b>Personal RPM Calibration</b>: calibrated from your own past payouts divided by Tuesday-cutoff verified views</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/03-top-posts-formula.png" alt="Top 5 Posts and X Articles insights" width="100%" />
      <br /><sub><b>Top Posts & X Articles</b>: 7d / 30d leaderboards by views or engagement rate with pattern summaries</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/04-share-card-templates.png" alt="One-click stats poster and 8 creator mood templates" width="100%" />
      <br /><sub><b>Share Stats Poster</b>: 8 creator mood templates with one-click composer attachment</sub>
    </td>
  </tr>
</table>

<div align="center">
  <img src="docs/assets/05-modes-privacy-progress.png" alt="Collapsed mini pill, eligibility progress, and local-only privacy" width="88%" />
  <p><sub>Includes 90-day 500K verified-views eligibility countdown, draggable mini pill, and local-only storage</sub></p>
</div>

## Features

| Module | What it gives you |
| --- | --- |
| **Earned-So-Far & Full-Cycle Estimate** | Calibrates your personal rate per 1K verified views from past payouts and Tuesday-cutoff windows; fills the upcoming payout bar with solid blue for **Earned so far** inside the dashed **Full est.** outline |
| **14-Day Cycle & Verified Ratio** | Tracks days remaining until payout, your current verified-view share against the 10% industry benchmark, and today's live breakdown |
| **Eligibility Countdown** | Before joining Original Content Rewards, tracks your 90-day verified views, verified followers, and estimated days to qualify |
| **Top 5 Posts & X Articles** | Ranks your best short posts and X Articles (7d / 30d by views or engagement rate) and highlights media usage, peak hours, and reply-view share |
| **One-Click Share Cards** | Generates a high-resolution stats poster with your payout chart, verified share, top 3 posts, and 8 mood copy templates |
| **Focused Route Allowlist** | Renders only on Home, Explore, Notifications, History, Creator Studio, Analytics, and your own profile tabs so DMs, article composer, and Grok stay unobstructed |

## Install

### Option 1: Chrome Web Store (Recommended)

Install directly from the [Chrome Web Store listing](https://chromewebstore.google.com/detail/pbnggceodeakkmobobkkghmcdcjcdolb).

### Option 2: Load Unpacked from GitHub

```bash
git clone https://github.com/mileson/xguru.git
```

1. Open `chrome://extensions/` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the cloned `xguru` directory (no build step required).
3. Visit [X Analytics](https://x.com/i/account_analytics) (3-month range recommended), [Analytics › Content](https://x.com/i/account_analytics/content), and [Creator Rewards](https://x.com/i/jf/creators/original_content_rewards) once to initialize sync.

## Fork & Customize

The codebase uses plain browser JavaScript with zero bundler overhead. Edit any file under `src/`, hit reload on `chrome://extensions/`, and see changes immediately.

1. Click **Fork** at the top right of this repository.
2. Run tests and syntax checks after making your changes:

```bash
npm test    # Node built-in test runner (zero dependencies)
npm run check   # Syntax check across all source files
npm run pack    # Build a distributable zip under dist/
```

| Path | Role |
| --- | --- |
| `manifest.json` | MV3 manifest: `storage` permission only; `x.com` / `twitter.com` / `xguru.org` hosts, plus on-demand `optional_host_permissions` for custom AI endpoints |
| `src/page/net-tap.js` | MAIN-world read-only response tap, timeline velocity capture, route watcher, and same-origin replay |
| `src/core/parse.js` | Analytics & Rewards parsers, dual classic/Relay adapters, and route allowlist |
| `src/core/estimate.js` / `tz.js` | Tuesday-cutoff RPM calibration, cycle projections, and multi-timezone rollups |
| `src/core/radar.js` / `benchmarks.js` | 24h viral velocity badges, creator benchmarks, style sampling, and pack import/export |
| `src/core/copilot.js` / `ai-brain.js` / `reply-guard.js` | Persona drafting prompts, 3-provider AI routing (X Grok / optional Pro / BYO key), and smart replies |
| `src/core/store.js` | Per-account serialized `chrome.storage.local` store |
| `src/content/view.js` / `styles.js` | Shadow DOM dashboard UI, AI Spirit controls, and automatic dark/light & ZH/EN support |
| `src/content/share.js` / `qr.js` | Stats poster Canvas renderer, QR generator, and X composer helper |
| `tests/*.test.js` | Unit tests for parsers, estimator, velocity, timezone, reply guard, benchmarks, Pro state, and sharing |

If XGuru helps you track your X creator growth, a **Star ⭐** is always appreciated, and PRs or forks are very welcome.

## Privacy & Boundaries

- **Local-First Core**: Requests only the `storage` permission (no `tabs`, `cookies`, or `<all_urls>`). All free core features—payout calibration, eligibility tracking, velocity radar, creator benchmarks, X Grok, and bring-your-own-key drafting—run strictly inside your browser's `chrome.storage.local`.
- **Optional Cloud Sync & Pro Services**: `https://xguru.org/*` is contacted only when you open the Curated Persona Packs preview or explicitly activate an optional XGuru Pro token for cloud backup, curated packs, and hosted AI. Custom OpenAI-compatible API endpoints request `optional_host_permissions` on demand only when configured by you.
- **Unofficial Tool**: Payout estimates are derived solely from your own historical payout records; actual payouts are determined by X.

## License & Brand Notice

- **Source Code License (GNU AGPLv3)**: The codebase in this repository is licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You are free to use, study, fork, and contribute to it. Any modified, redistributed, or network-hosted derivative work must also remain open-source under AGPLv3; closed-source repackaging or proprietary redistribution is not permitted.
- **Brand & Store Assets**: The names `XGuru` and `蓝V大神`, the extension icons (`icons/`), and the official Chrome Web Store listing assets remain the property of the author. Third-party builds or listings must use distinct branding and must not impersonate the official release.
- **Commercial Licensing**: For closed-source or commercial licensing inquiries, contact the author on X ([@Mileson07](https://x.com/Mileson07)).
