# Rubii Styles & Regex Studio

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**Rubii Styles & Regex Studio** is an open-source, zero-dependency TypeScript library, CLI, and zero-permission Manifest V3 browser extension for designing, auditing, and testing native **Rubii AI** Styles & Regex status bars.

> Try the full interactive web studio at **[https://rubii.ai/tools/status-bar-studio](https://rubii.ai/tools/status-bar-studio)**.

## What It Includes

1. **5 Original Rubii Styles & Regex Status Bar Templates**
   - `imperial-whisper` (**Imperial Whisper** / 古风心声窗) — `<whisper>...</whisper>` gilded inner-thought card for historical & wuxia drama
   - `rpg-hud` (**RPG Stats Panel** / RPG 属性面板) — `<rpghud>...</rpghud>` obsidian tactical HUD with HP/MP badge pills & quest tracker
   - `phone-thread` (**Phone Chat Frame** / 手机聊天框) — `<phone>...</phone>` dark-glass smartphone frame turning `IN|Sender|Message` and `OUT|Sender|Message` lines into chat bubbles
   - `bond-meter` (**Bond & Affection Bar** / 羁绊好感度条) — `<bond>...</bond>` twilight resonance card with percentage badges & story bond notes
   - `mystery-dossier` (**Mystery Case Dossier** / 悬疑调查档案) — `<dossier>...</dossier>` archival detective case-file layout with `[CLUE]` / `[VERIFIED]` / `[LEAD]` stamps

   Every template outputs authentic Rubii syntax:
   - Custom `<tag>...</tag>` HTML template with a single `$1` content slot
   - Scoped Global CSS targeting `.rubii-message-character` and/or `.rubii-message-user`
   - Native Rubii regex rules (`/pattern/flags`, `replacement`, `scope`: `raw` | `displayed`, `applyTo`: `all` | `character` | `user`)
   - Ready-to-paste AI formatting prompt snippet for Rubii Moment settings

2. **Safe HTML & CSS Sanitizer**
   - Blocks `<script>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<base>`, `<meta>`, `<link>`, `<style>`, `srcdoc`, and all `on*` inline event attributes
   - Blocks `javascript:`, `vbscript:`, `data:text/html`, and `data:image/svg+xml` URLs (including HTML-entity & whitespace obfuscation)
   - Blocks CSS `@import`, `expression()`, `-moz-binding`, `behavior:`, `</style>` breakout tags, `position: fixed/sticky`, `inset: 0`, full-viewport `100vw`/`100vh` masks, and excessive `z-index` values

3. **Rubii Regex Parser, Formatter, Validator & Local Tester**
   - Matches native Rubii literal regex syntax (`/pattern/flags`)
   - Enforces Rubii's allowed unique flags subset (`gimsu`) and `65,536`-character pattern limit
   - Detects empty patterns, invalid syntax, and static catastrophic backtracking / ReDoS risks (nested quantifiers, overlapping alternation loops, adjacent wildcard quantifiers, quantified backreferences)
   - Runs safe local replacement previews filtered by `scope` (`raw` | `displayed`) and `applyTo` (`all` | `character` | `user`)

4. **Zero-Permission MV3 Browser Extension (Chrome & Firefox)**
   - Located in [`extension/`](extension/), requesting `permissions: []` with zero `host_permissions` and zero network requests
   - Live Shadow-DOM sandbox preview built exclusively with DOM APIs (no `innerHTML` or `eval`), live template customizer, one-click copy buttons, interactive Regex Tester, and HTML/CSS Sanitizer

---

## Installation

```bash
npm install rubii-styles-regex-studio
```

## Programmatic API (ESM & CommonJS)

```ts
import {
  auditTemplateBundle,
  listTemplates,
  renderTemplate,
  renderTemplatePreview,
  sanitizeCss,
  sanitizeHtml,
  testRubiiRegex,
  validateRubiiRegex,
} from "rubii-styles-regex-studio";

// 1. Render & customize one of the 5 original templates
const hud = renderTemplate("rpg-hud", {
  accentColor: "#38bdf8",
  title: "CHRONICLE HUD",
  badge: "Ashen Citadel · Floor 4",
  applyTo: "character",
});

// 2. Audit HTML template ($1 slot), scoped Global CSS, and regex rules
const audit = auditTemplateBundle(hud);
console.log("Safe for Rubii Moment:", audit.safe);

// 3. Validate & test a Rubii regex rule locally
const validation = validateRubiiRegex("/\\[(\\d{1,4}\\/\\d{1,4})\\]/g");
const testResult = testRubiiRegex(
  {
    expression: "/\\[(\\d{1,4}\\/\\d{1,4})\\]/g",
    replacement: '<span class="rsrs-meter">$1</span>',
    scope: "displayed",
    applyTo: "character",
    enabled: true,
  },
  "HP: [86/100] Steady",
  { role: "character", scope: "displayed" }
);
console.log(testResult.output);

// 4. Sanitize untrusted HTML or Global CSS
const htmlCheck = sanitizeHtml('<div onclick="alert(1)"><script>x()</script>Hello</div>');
const cssCheck = sanitizeCss('@import url("https://example.com"); .rubii-message-character .card { position: fixed; color: #fff; }');
```

## CLI Usage

```bash
# List all 5 templates
npx rubii-styles-regex list

# Render a customized template bundle
npx rubii-styles-regex render imperial-whisper --accent "#d4a853" --title "Inner Whisper"

# Validate a Rubii /pattern/flags regex (checks gimsu flags, 65536 cap, syntax, ReDoS)
npx rubii-styles-regex validate-regex '/\[(CLUE|VERIFIED|LEAD)\]/g'

# Test a regex rule locally
npx rubii-styles-regex test-regex '/\[(CLUE|LEAD)\]/g' '<span class="rsrs-stamp">$1</span>' '[CLUE] Velvet ribbon'

# Sanitize HTML or CSS
npx rubii-styles-regex sanitize-html '<section class="rsrs-card" onclick="x()">$1</section>'
npx rubii-styles-regex sanitize-css '.rubii-message-character .rsrs-card { color: #f8fafc; }'

# Audit a template bundle
npx rubii-styles-regex audit bond-meter
```

## Building the Browser Extension

See [`BUILD.md`](BUILD.md) for full reproducible build instructions:

```bash
npm ci
npm test
npm run build:extension
npx --yes addons-linter dist/firefox.xpi
```

Outputs:
- `dist/chrome.zip` — Chrome Web Store MV3 package
- `dist/firefox.xpi` — Firefox Add-ons MV3 package (`styles-regex-studio@rubii.ai`)
- `dist/source.zip` — Clean reproducible source archive for AMO review

## Links

- **Web Studio**: [https://rubii.ai/tools/status-bar-studio](https://rubii.ai/tools/status-bar-studio)
- **Rubii AI**: [https://rubii.ai](https://rubii.ai)
- **License**: [MIT](LICENSE)
