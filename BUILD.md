# Reproducible Build Instructions (Firefox Add-ons Review)

`Rubii Styles & Regex Studio` is a zero-permission, offline Manifest V3 browser extension written in plain TypeScript and standard ES modules without any bundlers, minifiers, obfuscation, or runtime dependencies.

## Build Environment

- **Operating System**: Linux, macOS, or Windows
- **Node.js**: v18.0.0 or newer (verified on Node.js v22.23.0)
- **npm**: v10.x

## Exact Build Steps

From the extracted root directory of `source.zip`:

```bash
npm ci
npm test
npm run build:extension
```

### What each step does

1. `npm ci` installs only the two development packages (`typescript` and `@types/node`) declared in `package.json` / `package-lock.json`. There are **zero** runtime dependencies.
2. `npm test` compiles `src/*.ts` via `tsc` into readable, unminified ES modules (`dist/esm/*.js`) and runs the full unit test suite (`node --test`).
3. `npm run build:extension` runs `scripts/build-extension.mjs`, which copies `extension/manifest.firefox.json`, `extension/src/*`, `extension/icons/icon-*.png`, and the readable compiled ESM modules (`dist/esm/{index,regex,sanitizer,templates,types}.js` into `shared/`) and deterministically packages:
   - `dist/firefox.xpi` (Firefox MV3 add-on archive)
   - `dist/chrome.zip` (Chrome Web Store MV3 archive)

## Optional Linter Verification

```bash
npx --yes addons-linter dist/firefox.xpi
```

Expected result: `0 errors`.

## Architecture & Security Notes for Reviewers

- **Zero permissions**: `permissions` is empty (`[]`), no `host_permissions`, no background scripts, no content scripts, no remote fetches, and no analytics/telemetry (`data_collection_permissions.required: ["none"]`).
- **No unsafe DOM sinks**: `extension/src/safe-dom.js` renders preview markup using `document.createElement` and `document.createTextNode` with an explicit tag/attribute allowlist. Neither `innerHTML` nor `eval` is used anywhere in the extension.
