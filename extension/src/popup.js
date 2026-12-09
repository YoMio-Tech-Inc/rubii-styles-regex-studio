import {
  auditTemplateBundle,
  getTemplateDefinition,
  listTemplates,
  renderTemplate,
  renderTemplatePreview,
  sanitizeCss,
  sanitizeHtml,
  testRubiiRegex,
  validateRubiiRegex,
} from "../shared/index.js";
import { renderSafeHtml } from "./safe-dom.js";

const templates = listTemplates();

const state = {
  activeTab: "studio",
  templateId: "rpg-hud",
  accentColor: "",
  title: "",
  badge: "",
  applyTo: "character",
  fieldsText: "",
  sanitizerMode: "html",
};

const els = {
  tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
  panels: Array.from(document.querySelectorAll(".panel-view")),
  templateList: document.getElementById("template-list"),
  inputColor: document.getElementById("input-color"),
  inputColorHex: document.getElementById("input-color-hex"),
  inputApplyTo: document.getElementById("input-apply-to"),
  inputTitle: document.getElementById("input-title"),
  inputBadge: document.getElementById("input-badge"),
  inputFields: document.getElementById("input-fields"),
  btnReset: document.getElementById("btn-reset"),
  activeName: document.getElementById("active-template-name"),
  activeTag: document.getElementById("active-template-tag"),
  activeLocal: document.getElementById("active-template-local"),
  activeDesc: document.getElementById("active-template-desc"),
  auditStrip: document.getElementById("audit-strip"),
  stageRoleClass: document.getElementById("stage-role-class"),
  sandboxHost: document.getElementById("sandbox-host"),
  codeTagMeta: document.getElementById("code-tag-meta"),
  codeHtml: document.getElementById("code-html"),
  codeCss: document.getElementById("code-css"),
  codeRegex: document.getElementById("code-regex"),
  codePrompt: document.getElementById("code-prompt"),
  regexPresetSelect: document.getElementById("regex-preset-select"),
  regexExpr: document.getElementById("regex-expr"),
  regexReplacement: document.getElementById("regex-replacement"),
  regexScope: document.getElementById("regex-scope"),
  regexApplyTo: document.getElementById("regex-apply-to"),
  regexRole: document.getElementById("regex-role"),
  regexStatus: document.getElementById("regex-status"),
  regexInput: document.getElementById("regex-input"),
  regexOutput: document.getElementById("regex-output"),
  regexMatchCount: document.getElementById("regex-match-count"),
  regexMatches: document.getElementById("regex-matches"),
  sanitizerModeBtns: Array.from(document.querySelectorAll(".mode-btn")),
  btnLoadDirty: document.getElementById("btn-load-dirty-sample"),
  sanitizerStatus: document.getElementById("sanitizer-status"),
  sanitizerInput: document.getElementById("sanitizer-input"),
  sanitizerOutput: document.getElementById("sanitizer-output"),
  sanitizerIssues: document.getElementById("sanitizer-issues"),
  btnCopySanitized: document.getElementById("btn-copy-sanitized"),
  toast: document.getElementById("toast"),
};

// Isolated Shadow DOM for live status bar preview (no style leakage, zero innerHTML).
const shadowRoot = els.sandboxHost.attachShadow({ mode: "open" });
const shadowStyle = document.createElement("style");
const shadowWrapper = document.createElement("div");
shadowRoot.append(shadowStyle, shadowWrapper);

const BASE_PREVIEW_CSS = `
.preview-bubble {
  border-radius: 14px;
  padding: 14px 16px;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.16);
}
.rsrs-prose {
  margin: 10px 0 0;
  color: #e2e8f0;
  font-size: 13.5px;
  line-height: 1.65;
  font-family: Georgia, "Noto Serif SC", serif;
}
`;

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove("visible");
  }, 1800);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Copied ${label}`);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "true");
    helper.style.position = "absolute";
    helper.style.left = "-9999px";
    document.body.appendChild(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
    showToast(`Copied ${label}`);
  }
}

function serializeFields(id, fields) {
  return fields
    .map((f) => {
      if (id === "phone-thread") {
        if (f.label.startsWith("IN|") || f.label.startsWith("OUT|")) {
          return `${f.label}|${f.value}`;
        }
        return `IN|${f.label}|${f.value}`;
      }
      return `${f.label}: ${f.value}`;
    })
    .join("\n");
}

function parseFieldsText(id, raw) {
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return undefined;

  return lines.map((line) => {
    if (id === "phone-thread") {
      const parts = line.split("|");
      if (parts.length >= 3) {
        return {
          label: `${parts[0].trim()}|${parts[1].trim()}`,
          value: parts.slice(2).join("|").trim(),
        };
      }
      return { label: "IN|Contact", value: line };
    }
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0) {
      return {
        label: line.slice(0, colonIdx).trim(),
        value: line.slice(colonIdx + 1).trim(),
      };
    }
    return { label: "Note", value: line };
  });
}

function loadTemplateDefaults(id) {
  const def = getTemplateDefinition(id) ?? templates[0];
  state.templateId = def.id;
  state.accentColor = def.defaultAccentColor;
  state.title = def.defaultTitle;
  state.badge = def.defaultBadge;
  state.applyTo = def.defaultApplyTo;
  state.fieldsText = serializeFields(def.id, def.defaultFields);

  els.inputColor.value = state.accentColor;
  els.inputColorHex.value = state.accentColor;
  els.inputTitle.value = state.title;
  els.inputBadge.value = state.badge;
  els.inputApplyTo.value = state.applyTo;
  els.inputFields.value = state.fieldsText;

  renderSidebarList();
  const bundle = currentBundle();
  populateRegexPresets(bundle);
  renderStudio(bundle);
}

function currentBundle() {
  return renderTemplate(state.templateId, {
    accentColor: state.accentColor,
    title: state.title,
    badge: state.badge,
    applyTo: state.applyTo,
    fields: parseFieldsText(state.templateId, state.fieldsText),
  });
}

function renderSidebarList() {
  const nodes = templates.map((tpl) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tpl-item${tpl.id === state.templateId ? " active" : ""}`;
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(tpl.id === state.templateId));

    const swatch = document.createElement("span");
    swatch.className = "tpl-swatch";
    swatch.style.backgroundColor = tpl.defaultAccentColor;

    const meta = document.createElement("span");
    meta.className = "tpl-meta";

    const name = document.createElement("span");
    name.className = "tpl-name";
    name.textContent = tpl.name;

    const sub = document.createElement("span");
    sub.className = "tpl-sub";
    sub.textContent = `${tpl.localizedName} · ${tpl.category}`;

    meta.append(name, sub);

    const tag = document.createElement("code");
    tag.className = "tpl-tag";
    tag.textContent = `<${tpl.tagName}>`;

    btn.append(swatch, meta, tag);
    btn.addEventListener("click", () => loadTemplateDefaults(tpl.id));
    return btn;
  });

  els.templateList.replaceChildren(...nodes);
}

function makeAuditPill(text, variant = "ok") {
  const pill = document.createElement("span");
  pill.className = variant === "ok" ? "audit-pill" : `audit-pill ${variant}`;
  pill.textContent = text;
  return pill;
}

function renderStudio(bundle = currentBundle()) {
  const audit = auditTemplateBundle(bundle);
  const preview = renderTemplatePreview(bundle);

  els.activeName.textContent = bundle.name;
  els.activeTag.textContent = `<${bundle.tagName}>`;
  els.activeLocal.textContent = bundle.localizedName;
  els.activeDesc.textContent = bundle.description;
  els.stageRoleClass.textContent = `.${preview.roleClass}`;

  const pills = [
    makeAuditPill(
      audit.html.safe ? "HTML Sanitized ✓" : `HTML Issues (${audit.html.issues.length})`,
      audit.html.safe ? "ok" : "err"
    ),
    makeAuditPill(
      audit.css.safe ? "Global CSS Scoped ✓" : `CSS Issues (${audit.css.issues.length})`,
      audit.css.safe ? "ok" : "err"
    ),
    makeAuditPill(
      `Regex Rules Valid (${audit.regex.filter((r) => r.result.valid).length}/${audit.regex.length}) ✓`,
      audit.regex.every((r) => r.result.valid) ? "ok" : "err"
    ),
    makeAuditPill(
      audit.regex.every((r) => r.result.redosRisks.length === 0)
        ? "0 ReDoS Risks ✓"
        : "ReDoS Warning",
      audit.regex.every((r) => r.result.redosRisks.length === 0) ? "ok" : "warn"
    ),
  ];
  els.auditStrip.replaceChildren(...pills);

  shadowStyle.textContent = `${BASE_PREVIEW_CSS}\n${preview.css}`;
  shadowWrapper.className = `preview-bubble ${preview.roleClass}`;
  renderSafeHtml(shadowWrapper, preview.html);

  els.codeTagMeta.textContent = `Custom Tag: <${bundle.tagName}>...</${bundle.tagName}>`;
  els.codeHtml.textContent = bundle.htmlTemplate;
  els.codeCss.textContent = bundle.globalCss;
  els.codeRegex.textContent = JSON.stringify(bundle.regexRules, null, 2);
  els.codePrompt.textContent = bundle.promptSnippet;
}

function populateRegexPresets(bundle) {
  const opts = bundle.regexRules.map((rule, index) => {
    const opt = document.createElement("option");
    opt.value = String(index);
    opt.textContent = `${bundle.name}: ${rule.name} (${rule.scope})`;
    return opt;
  });
  els.regexPresetSelect.replaceChildren(...opts);
  const preferredIdx = bundle.regexRules.length > 2 ? 2 : 0;
  els.regexPresetSelect.value = String(preferredIdx);
  loadRegexRuleFromIndex(bundle, preferredIdx);
}

function loadRegexRuleFromIndex(bundle, idx) {
  const rule = bundle.regexRules[idx] ?? bundle.regexRules[0];
  if (!rule) return;
  els.regexExpr.value = rule.expression;
  els.regexReplacement.value = rule.replacement;
  els.regexScope.value = rule.scope;
  els.regexApplyTo.value = rule.applyTo;
  els.regexRole.value = rule.applyTo === "user" ? "user" : "character";
  els.regexInput.value =
    rule.scope === "raw"
      ? "```html\n" + bundle.sampleInput.split("\n\n")[0] + "\n```"
      : serializeFields(bundle.id, bundle.fields);
  runRegexTester();
}

function runRegexTester() {
  const expression = els.regexExpr.value;
  const replacement = els.regexReplacement.value;
  const scope = els.regexScope.value;
  const applyTo = els.regexApplyTo.value;
  const role = els.regexRole.value;
  const inputText = els.regexInput.value;

  const validation = validateRubiiRegex(expression);
  const testResult = testRubiiRegex(
    { expression, replacement, scope, applyTo, enabled: true },
    inputText,
    { role, scope }
  );

  els.regexStatus.className = "status-banner";
  if (!validation.valid) {
    els.regexStatus.classList.add("err");
    els.regexStatus.textContent = validation.errors.map((e) => e.message).join(" ");
  } else if (validation.redosRisks.length > 0) {
    els.regexStatus.classList.add("warn");
    els.regexStatus.textContent = `Backtracking / ReDoS warning: ${validation.redosRisks[0].message} (${validation.redosRisks[0].snippet})`;
  } else if (!testResult.applied) {
    els.regexStatus.classList.add("warn");
    els.regexStatus.textContent = `Valid Rubii regex (${validation.parsed.flags || "no flags"}), skipped because applyTo="${applyTo}" does not match role="${role}".`;
  } else {
    els.regexStatus.textContent = `Valid Rubii regex · flags "${validation.parsed.flags || "(none)"}" · ${validation.parsed.pattern.length}/65536 chars · ${testResult.durationMs.toFixed(2)} ms`;
  }

  els.regexOutput.textContent = testResult.output;
  els.regexMatchCount.textContent = `${testResult.matchCount} ${testResult.matchCount === 1 ? "match" : "matches"}`;

  if (testResult.matches.length === 0) {
    const empty = document.createElement("div");
    empty.className = "match-row";
    empty.textContent = testResult.ok
      ? "No matches on current sample input."
      : testResult.errors.map((e) => e.message).join(" ");
    els.regexMatches.replaceChildren(empty);
    return;
  }

  const rows = testResult.matches.slice(0, 12).map((m, idx) => {
    const row = document.createElement("div");
    row.className = "match-row";

    const num = document.createElement("span");
    num.className = "match-idx";
    num.textContent = `#${idx + 1} @${m.index}`;

    const text = document.createElement("span");
    const groupsStr =
      m.groups.length > 0
        ? ` → ${m.groups.map((g, gi) => `$${gi + 1}="${g}"`).join(", ")}`
        : "";
    text.textContent = `"${m.match}"${groupsStr}`;

    row.append(num, text);
    return row;
  });
  els.regexMatches.replaceChildren(...rows);
}

const DIRTY_HTML_SAMPLE = `<section class="rsrs-card" onclick="alert(1)">
  <script>fetch("https://untrusted.example")</script>
  <iframe src="https://untrusted.example"></iframe>
  <a href="javascript:alert(1)">Open link</a>
  <div class="rsrs-body" style="position:fixed;inset:0;color:#e2e8f0;">$1</div>
</section>`;

const DIRTY_CSS_SAMPLE = `@import url("https://untrusted.example/external.css");
.rubii-message-character .rsrs-card {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  z-index: 99999;
  background: url("javascript:alert(1)");
  color: #f8fafc;
  border-radius: 12px;
}`;

function runSanitizerView() {
  const input = els.sanitizerInput.value;
  const result =
    state.sanitizerMode === "html" ? sanitizeHtml(input) : sanitizeCss(input);

  els.sanitizerStatus.className = "status-banner";
  if (result.safe) {
    els.sanitizerStatus.textContent = `Clean ${state.sanitizerMode.toUpperCase()} · 0 security issues detected.`;
  } else {
    els.sanitizerStatus.classList.add("err");
    els.sanitizerStatus.textContent = `Blocked ${result.issues.length} unsafe ${state.sanitizerMode.toUpperCase()} construct(s) and generated cleaned output.`;
  }

  els.sanitizerOutput.textContent = result.sanitized;

  if (result.issues.length === 0) {
    const okRow = document.createElement("div");
    okRow.className = "match-row";
    okRow.textContent = "All checks passed. Ready to paste into Rubii Styles.";
    els.sanitizerIssues.replaceChildren(okRow);
    return;
  }

  const issueRows = result.issues.map((issue) => {
    const row = document.createElement("div");
    row.className = "match-row";

    const code = document.createElement("span");
    code.className = "match-code";
    code.textContent = issue.code;

    const msg = document.createElement("span");
    msg.textContent = issue.match
      ? `${issue.message} [${issue.match}]`
      : issue.message;

    row.append(code, msg);
    return row;
  });
  els.sanitizerIssues.replaceChildren(...issueRows);
}

function switchTab(tabName) {
  state.activeTab = tabName;
  for (const btn of els.tabButtons) {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
  }
  for (const panel of els.panels) {
    panel.classList.toggle("active", panel.dataset.panel === tabName);
  }
}

// Event wiring
for (const btn of els.tabButtons) {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
}

els.inputColor.addEventListener("input", () => {
  state.accentColor = els.inputColor.value;
  els.inputColorHex.value = state.accentColor;
  renderStudio();
});

els.inputColorHex.addEventListener("input", () => {
  const val = els.inputColorHex.value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(val)) {
    state.accentColor = val.toLowerCase();
    els.inputColor.value = state.accentColor;
    renderStudio();
  }
});

els.inputApplyTo.addEventListener("change", () => {
  state.applyTo = els.inputApplyTo.value;
  renderStudio();
});

els.inputTitle.addEventListener("input", () => {
  state.title = els.inputTitle.value;
  renderStudio();
});

els.inputBadge.addEventListener("input", () => {
  state.badge = els.inputBadge.value;
  renderStudio();
});

els.inputFields.addEventListener("input", () => {
  state.fieldsText = els.inputFields.value;
  renderStudio();
});

els.btnReset.addEventListener("click", () => {
  loadTemplateDefaults(state.templateId);
  showToast("Template reset to defaults");
});

for (const copyBtn of document.querySelectorAll("[data-copy]")) {
  copyBtn.addEventListener("click", () => {
    const bundle = currentBundle();
    const kind = copyBtn.getAttribute("data-copy");
    if (kind === "html") copyText(bundle.htmlTemplate, "HTML Template");
    else if (kind === "css") copyText(bundle.globalCss, "Global CSS");
    else if (kind === "regex")
      copyText(JSON.stringify(bundle.regexRules, null, 2), "Regex Rules JSON");
    else if (kind === "prompt")
      copyText(bundle.promptSnippet, "AI Prompt Snippet");
  });
}

els.regexPresetSelect.addEventListener("change", () => {
  const idx = Number.parseInt(els.regexPresetSelect.value, 10);
  loadRegexRuleFromIndex(currentBundle(), Number.isFinite(idx) ? idx : 0);
});

for (const el of [
  els.regexExpr,
  els.regexReplacement,
  els.regexScope,
  els.regexApplyTo,
  els.regexRole,
  els.regexInput,
]) {
  el.addEventListener("input", runRegexTester);
  el.addEventListener("change", runRegexTester);
}

for (const btn of els.sanitizerModeBtns) {
  btn.addEventListener("click", () => {
    state.sanitizerMode = btn.dataset.sanMode;
    for (const b of els.sanitizerModeBtns) {
      b.classList.toggle("active", b.dataset.sanMode === state.sanitizerMode);
    }
    const bundle = currentBundle();
    els.sanitizerInput.value =
      state.sanitizerMode === "html" ? bundle.htmlTemplate : bundle.globalCss;
    runSanitizerView();
  });
}

els.btnLoadDirty.addEventListener("click", () => {
  els.sanitizerInput.value =
    state.sanitizerMode === "html" ? DIRTY_HTML_SAMPLE : DIRTY_CSS_SAMPLE;
  runSanitizerView();
});

els.sanitizerInput.addEventListener("input", runSanitizerView);

els.btnCopySanitized.addEventListener("click", () => {
  copyText(els.sanitizerOutput.textContent ?? "", "Sanitized Output");
});

// Initialize with optional query parameters (for direct tab/template views).
const params = new URLSearchParams(window.location.search);
const initialTemplate = params.get("template");
const initialTab = params.get("tab");
const initialSanDirty = params.get("dirty") === "1";
const initialSanMode = params.get("sanMode");

loadTemplateDefaults(
  initialTemplate && getTemplateDefinition(initialTemplate)
    ? initialTemplate
    : "rpg-hud"
);

if (initialSanMode === "css" || initialSanMode === "html") {
  state.sanitizerMode = initialSanMode;
  for (const b of els.sanitizerModeBtns) {
    b.classList.toggle("active", b.dataset.sanMode === state.sanitizerMode);
  }
}

const initBundle = currentBundle();
els.sanitizerInput.value = initialSanDirty
  ? state.sanitizerMode === "html"
    ? DIRTY_HTML_SAMPLE
    : DIRTY_CSS_SAMPLE
  : state.sanitizerMode === "html"
    ? initBundle.htmlTemplate
    : initBundle.globalCss;
runSanitizerView();

if (
  initialTab &&
  ["studio", "code", "regex", "sanitizer"].includes(initialTab)
) {
  switchTab(initialTab);
}
