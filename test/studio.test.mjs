import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import {
  RUBII_REGEX_ALLOWED_FLAGS,
  RUBII_REGEX_MAX_PATTERN_LENGTH,
  applyRubiiRegexRules,
  auditTemplateBundle,
  detectRedosRisks,
  formatRubiiRegex,
  hasRubiiMessageScope,
  listTemplates,
  parseRubiiRegex,
  renderTemplate,
  renderTemplatePreview,
  sanitizeCss,
  sanitizeHtml,
  testRubiiRegex,
  validateRubiiRegex,
} from "../dist/esm/index.js";

const require = createRequire(import.meta.url);
const cjs = require("../dist/cjs/index.js");

const EXPECTED_TEMPLATE_IDS = [
  "imperial-whisper",
  "rpg-hud",
  "phone-thread",
  "bond-meter",
  "mystery-dossier",
];

test("dual ESM and CJS builds expose identical public API", () => {
  assert.equal(typeof cjs.renderTemplate, "function");
  assert.equal(typeof cjs.sanitizeHtml, "function");
  assert.equal(typeof cjs.sanitizeCss, "function");
  assert.equal(typeof cjs.parseRubiiRegex, "function");
  assert.equal(typeof cjs.validateRubiiRegex, "function");
  assert.equal(cjs.listTemplates().length, 5);
});

test("lists all 5 original Rubii templates with distinct tags", () => {
  const list = listTemplates();
  assert.deepEqual(
    list.map((t) => t.id),
    EXPECTED_TEMPLATE_IDS
  );
  const tagSet = new Set(list.map((t) => t.tagName));
  assert.equal(tagSet.size, 5);
});

test("every template bundle passes HTML/CSS sanitization, $1 slot, scoping, regex audit, and live preview", () => {
  for (const id of EXPECTED_TEMPLATE_IDS) {
    const bundle = renderTemplate(id);
    const audit = auditTemplateBundle(bundle);
    assert.equal(
      audit.safe,
      true,
      `Template ${id} failed audit: ${JSON.stringify(audit)}`
    );
    assert.equal(audit.html.issues.length, 0);
    assert.equal(audit.css.issues.length, 0);
    assert.equal(audit.structuralIssues.length, 0);
    assert.equal(hasRubiiMessageScope(bundle.globalCss), true);

    const slotMatches = bundle.htmlTemplate.match(/\$1/g) ?? [];
    assert.equal(slotMatches.length, 1, `Template ${id} must contain one $1 slot`);

    // Verify all regex rules are valid and carry zero ReDoS warnings.
    assert.ok(bundle.regexRules.length >= 2);
    for (const rule of bundle.regexRules) {
      const v = validateRubiiRegex(rule.expression);
      assert.equal(v.valid, true, `Rule ${rule.id} invalid`);
      assert.equal(v.redosRisks.length, 0, `Rule ${rule.id} flagged ReDoS`);
      assert.ok(["raw", "displayed"].includes(rule.scope));
      assert.ok(["all", "character", "user"].includes(rule.applyTo));
    }

    // Verify prompt snippet mentions custom tag and sampleInput transforms cleanly.
    assert.ok(bundle.promptSnippet.includes(`<${bundle.tagName}>`));
    const preview = renderTemplatePreview(bundle);
    assert.equal(preview.safe, true);
    assert.ok(preview.html.includes("rsrs-card"));
    assert.ok(!preview.html.includes(`<${bundle.tagName}>`));
    if (id === "phone-thread") {
      assert.equal((preview.html.match(/rsrs-msg /g) ?? []).length, 3);
    } else {
      assert.equal(
        (preview.html.match(/class="rsrs-row"/g) ?? []).length,
        bundle.fields.length,
        `Template ${id} should render every field as an .rsrs-row`
      );
    }
  }
});

test("template customization overrides color, title, badge, target, and fields safely", () => {
  const custom = renderTemplate("rpg-hud", {
    accentColor: "#a855f7",
    title: "ARCANE <script>alert(1)</script> PANEL",
    badge: "Tower 9",
    applyTo: "user",
    fields: [{ label: "HP", value: "[99/100] Full" }],
  });

  assert.equal(custom.accentColor, "#a855f7");
  assert.ok(custom.globalCss.includes(".rubii-message-user .rsrs-rpg"));
  assert.ok(!custom.globalCss.includes(".rubii-message-character"));
  assert.ok(!custom.htmlTemplate.includes("<script>"));
  assert.ok(custom.htmlTemplate.includes("&lt;script&gt;"));
  assert.equal(auditTemplateBundle(custom).safe, true);

  const preview = renderTemplatePreview(custom, custom.sampleInput, "user");
  assert.equal(preview.roleClass, "rubii-message-user");
  assert.ok(preview.html.includes("rsrs-meter"));
  assert.ok(preview.html.includes("99/100"));
});

test("raw scope regex unwraps fenced status bar blocks before preview expansion", () => {
  const bundle = renderTemplate("mystery-dossier");
  const fenced = "```html\n" + bundle.sampleInput.split("\n\n")[0] + "\n```\n\nFootsteps echoed.";
  const preview = renderTemplatePreview(bundle, fenced);
  assert.equal(preview.safe, true);
  assert.ok(preview.html.includes("rsrs-dossier"));
  assert.ok(preview.html.includes("rsrs-stamp"));
  assert.ok(!preview.html.includes("```"));
});

test("HTML sanitizer blocks script, iframe, object, embed, event handlers, and dangerous URLs", () => {
  const dirty = [
    '<div class="card" onclick="alert(1)" ONMOUSEOVER=steal()>',
    '  <script>fetch("https://evil.example")</script>',
    '  <iframe src="https://evil.example"></iframe>',
    '  <object data="https://evil.example/x.swf"></object>',
    '  <embed src="https://evil.example/x.swf">',
    '  <a href="javascript:alert(1)">click</a>',
    '  <a href="&#x6a;avascript:alert(2)">entity</a>',
    '  <a href="vbscript:msgbox(1)">vb</a>',
    '  <a href="data:text/html,<script>alert(1)</script>">data</a>',
    '  <span style="position:fixed;inset:0;background:url(javascript:alert(1))">safe text</span>',
    "</div>",
  ].join("\n");

  const res = sanitizeHtml(dirty);
  assert.equal(res.safe, false);
  assert.ok(res.issues.length >= 9);
  assert.ok(!/<script/i.test(res.sanitized));
  assert.ok(!/<iframe/i.test(res.sanitized));
  assert.ok(!/<object/i.test(res.sanitized));
  assert.ok(!/<embed/i.test(res.sanitized));
  assert.ok(!/onclick|onmouseover/i.test(res.sanitized));
  assert.ok(!/javascript:|vbscript:|data:text\/html/i.test(res.sanitized));
  assert.ok(!/position\s*:\s*fixed/i.test(res.sanitized));
  assert.ok(res.sanitized.includes("safe text"));
});

test("HTML sanitizer preserves clean Rubii status bar markup", () => {
  const clean =
    '<section class="rsrs-card"><header class="rsrs-head"><span>Title</span></header><div class="rsrs-body">$1</div></section>';
  const res = sanitizeHtml(clean);
  assert.equal(res.safe, true);
  assert.equal(res.issues.length, 0);
  assert.equal(res.sanitized, clean);
});

test("CSS sanitizer blocks @import, expression(), dangerous url(), overlays, huge z-index, and style breakout", () => {
  const dirtyCss = `
    @import url("https://evil.example/track.css");
    .rubii-message-character .card {
      width: expression(alert(1));
      background: url("javascript:alert(1)");
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      z-index: 999999;
      color: #f8fafc;
    }
    </style><script>alert(1)</script>
  `;

  const res = sanitizeCss(dirtyCss);
  assert.equal(res.safe, false);
  const codes = new Set(res.issues.map((i) => i.code));
  assert.ok(codes.has("CSS_FORBIDDEN_IMPORT"));
  assert.ok(codes.has("CSS_FORBIDDEN_EXPRESSION"));
  assert.ok(codes.has("CSS_DANGEROUS_URL"));
  assert.ok(codes.has("CSS_OVERLAY_POSITION"));
  assert.ok(codes.has("CSS_OVERLAY_INSET"));
  assert.ok(codes.has("CSS_VIEWPORT_OVERLAY"));
  assert.ok(codes.has("CSS_EXCESSIVE_Z_INDEX"));
  assert.ok(codes.has("CSS_TAG_BREAKOUT"));
  assert.ok(res.sanitized.includes("color: #f8fafc;"));
  assert.ok(!/@import/i.test(res.sanitized));
  assert.ok(!/expression\s*\(/i.test(res.sanitized));
  assert.ok(!/position\s*:\s*fixed/i.test(res.sanitized));
});

test("Rubii regex parser and formatter match native /pattern/flags and gimsu rules", () => {
  assert.equal(RUBII_REGEX_ALLOWED_FLAGS, "gimsu");
  assert.equal(RUBII_REGEX_MAX_PATTERN_LENGTH, 65_536);

  const ok = parseRubiiRegex("/\\[(\\d+\\/\\d+)\\]/gimsu");
  assert.equal(ok.valid, true);
  assert.equal(ok.pattern, "\\[(\\d+/\\d+)\\]");
  assert.equal(ok.flags, "gimsu");
  assert.equal(formatRubiiRegex(ok.pattern, ok.flags), "/\\[(\\d+\\/\\d+)\\]/gimsu");

  // Slash inside character class does not terminate literal.
  const slashInClass = parseRubiiRegex("/[a/b]+/g");
  assert.equal(slashInClass.valid, true);
  assert.equal(slashInClass.pattern, "[a/b]+");

  // Empty pattern rejected.
  assert.equal(parseRubiiRegex("").errorCode, "REGEX_EMPTY");
  assert.equal(parseRubiiRegex("//g").errorCode, "REGEX_EMPTY");

  // Invalid / duplicate flags rejected.
  assert.equal(parseRubiiRegex("/abc/y").errorCode, "REGEX_FLAGS_INVALID");
  assert.equal(parseRubiiRegex("/abc/d").errorCode, "REGEX_FLAGS_INVALID");
  assert.equal(parseRubiiRegex("/abc/v").errorCode, "REGEX_FLAGS_INVALID");
  assert.equal(parseRubiiRegex("/abc/gg").errorCode, "REGEX_FLAGS_INVALID");

  // Bare pattern rejected by default, accepted with allowBarePattern.
  assert.equal(parseRubiiRegex("abc").valid, false);
  const bare = parseRubiiRegex("abc", { allowBarePattern: true });
  assert.equal(bare.valid, true);
  assert.equal(bare.expression, "/abc/");

  // Pattern over 65536 rejected.
  const huge = `/${"a".repeat(65_537)}/g`;
  assert.equal(parseRubiiRegex(huge).errorCode, "REGEX_PATTERN_LIMIT");

  // Unterminated character class fails literal termination; unbalanced group fails JS RegExp compilation.
  const unterminatedClass = validateRubiiRegex("/([unclosed/g");
  assert.equal(unterminatedClass.valid, false);
  assert.equal(unterminatedClass.errors[0].code, "REGEX_EXPRESSION_INVALID");

  const badSyntax = validateRubiiRegex("/(unclosed/g");
  assert.equal(badSyntax.valid, false);
  assert.equal(badSyntax.errors[0].code, "REGEX_SYNTAX_INVALID");
});

test("ReDoS detector flags catastrophic backtracking patterns and guards local test execution", () => {
  assert.ok(detectRedosRisks("(a+)+").some((r) => r.code === "NESTED_QUANTIFIER"));
  assert.ok(detectRedosRisks("([a-z]+)*").some((r) => r.code === "NESTED_QUANTIFIER"));
  assert.ok(detectRedosRisks("(a|aa)+").some((r) => r.code === "OVERLAPPING_ALTERNATION"));
  assert.ok(detectRedosRisks(".*.*").some((r) => r.code === "ADJACENT_WILDCARD_QUANTIFIERS"));
  assert.ok(detectRedosRisks("(\\w+)\\1+").some((r) => r.code === "BACKREFERENCE_LOOP"));

  const blocked = testRubiiRegex(
    {
      expression: "/(a+)+$/",
      replacement: "x",
      scope: "displayed",
      applyTo: "all",
      enabled: true,
    },
    "aaaaaaaaaaaaaaaaaaaaaaaa!"
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errors[0].code, "REDOS_BLOCKED_IN_TEST");
  assert.ok(blocked.redosRisks.length > 0);
});

test("regex tester and pipeline respect scope, applyTo, and capture replacements", () => {
  const rules = [
    {
      id: "r1",
      name: "Wrap tag",
      expression: "/\\[([A-Z]+)\\]/g",
      pattern: "\\[([A-Z]+)\\]",
      flags: "g",
      replacement: '<span class="badge">$1</span>',
      scope: "displayed",
      applyTo: "character",
      enabled: true,
      description: "badge",
    },
    {
      id: "r2",
      name: "Raw only rule",
      expression: "/SECRET/g",
      pattern: "SECRET",
      flags: "g",
      replacement: "REDACTED",
      scope: "raw",
      applyTo: "all",
      enabled: true,
      description: "raw",
    },
  ];

  const charDisplay = applyRubiiRegexRules(rules, "[CLUE] SECRET", {
    role: "character",
    scope: "displayed",
  });
  assert.equal(charDisplay.output, '<span class="badge">CLUE</span> SECRET');
  assert.equal(charDisplay.steps[0].matchCount, 1);
  assert.equal(charDisplay.steps[1].applied, false);

  const userDisplay = applyRubiiRegexRules(rules, "[CLUE] SECRET", {
    role: "user",
    scope: "displayed",
  });
  assert.equal(userDisplay.output, "[CLUE] SECRET");
});

test("CLI runs list, render, validate-regex, and audit cleanly", () => {
  const cliPath = resolve(process.cwd(), "dist/esm/cli.js");
  const listOut = execFileSync(process.execPath, [cliPath, "list"], {
    encoding: "utf8",
  });
  const parsedList = JSON.parse(listOut);
  assert.equal(parsedList.length, 5);

  const auditOut = execFileSync(
    process.execPath,
    [cliPath, "audit", "imperial-whisper"],
    { encoding: "utf8" }
  );
  assert.equal(JSON.parse(auditOut).safe, true);

  const regexOut = execFileSync(
    process.execPath,
    [cliPath, "validate-regex", "/\\[(\\d+\\/\\d+)\\]/g"],
    { encoding: "utf8" }
  );
  assert.equal(JSON.parse(regexOut).valid, true);
});
