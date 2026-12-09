import type {
  RenderedTemplateBundle,
  SanitizeIssue,
  SanitizeResult,
  TemplateAuditResult,
} from "./types.js";
import { validateRubiiRegex } from "./regex.js";

const DANGEROUS_CONTAINER_TAGS = [
  "script",
  "iframe",
  "object",
  "embed",
  "applet",
  "style",
  "noscript",
  "template",
  "foreignobject",
];

const DANGEROUS_VOID_OR_OPEN_TAGS = [
  "iframe",
  "object",
  "embed",
  "applet",
  "base",
  "meta",
  "link",
  "script",
  "style",
  "form",
];

const URL_ATTRIBUTES = new Set([
  "href",
  "src",
  "xlink:href",
  "action",
  "formaction",
  "poster",
  "background",
  "cite",
  "data",
]);

const MAX_SAFE_Z_INDEX = 100;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#([0-9]+);?/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n");
}

function normalizeProtocolCandidate(value: string): string {
  const decoded = decodeHtmlEntities(value);
  return decoded.replace(/[\u0000-\u0020\u007f]+/g, "").toLowerCase();
}

export function isDangerousUrl(value: string): boolean {
  const normalized = normalizeProtocolCandidate(value);
  if (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("livescript:") ||
    normalized.startsWith("file:")
  ) {
    return true;
  }
  if (normalized.startsWith("data:")) {
    if (
      normalized.startsWith("data:text/html") ||
      normalized.startsWith("data:application/xhtml+xml") ||
      normalized.startsWith("data:image/svg+xml") ||
      normalized.startsWith("data:text/javascript") ||
      normalized.startsWith("data:application/javascript")
    ) {
      return true;
    }
  }
  return false;
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function sanitizeInlineStyleValue(
  rawStyle: string,
  issues: SanitizeIssue[]
): string {
  const cssResult = sanitizeCss(`.inline-check { ${rawStyle} }`);
  for (const issue of cssResult.issues) {
    issues.push({
      ...issue,
      code: `HTML_INLINE_${issue.code}`,
      message: `Inline style violation: ${issue.message}`,
    });
  }
  const match = cssResult.sanitized.match(/\.inline-check\s*\{([\s\S]*)\}/);
  return match ? match[1].trim() : "";
}

/**
 * Sanitizes HTML snippets and Rubii tag templates against script injection,
 * active embeds, event handler attributes, dangerous URI protocols, and
 * unsafe inline overlay styles.
 */
export function sanitizeHtml(html: string): SanitizeResult {
  const issues: SanitizeIssue[] = [];
  if (typeof html !== "string") {
    return {
      safe: false,
      sanitized: "",
      issues: [
        {
          code: "HTML_INVALID_INPUT",
          severity: "error",
          message: "HTML input must be a string.",
        },
      ],
    };
  }

  let output = html;

  // 1. Remove dangerous paired container elements and their contents.
  for (const tag of DANGEROUS_CONTAINER_TAGS) {
    const pairedRe = new RegExp(
      `<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`,
      "gi"
    );
    output = output.replace(pairedRe, (match) => {
      issues.push({
        code: "HTML_FORBIDDEN_TAG",
        severity: "error",
        message: `Blocked forbidden <${tag}> element.`,
        match: match.slice(0, 80),
      });
      return "";
    });
  }

  // 2. Remove any remaining dangling opening/self-closing/closing dangerous tags.
  for (const tag of DANGEROUS_VOID_OR_OPEN_TAGS) {
    const singleRe = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi");
    output = output.replace(singleRe, (match) => {
      issues.push({
        code: "HTML_FORBIDDEN_TAG",
        severity: "error",
        message: `Blocked forbidden <${tag}> tag.`,
        match: match.slice(0, 80),
      });
      return "";
    });
  }

  // 3. Inspect attributes on all remaining tags.
  output = output.replace(
    /<([a-zA-Z][a-zA-Z0-9:-]*)(\s[^>]*?)?(\/?)>/g,
    (fullTag, tagName: string, rawAttrs: string | undefined, selfClose: string) => {
      if (!rawAttrs) return fullTag;

      const keptAttrs: string[] = [];
      const attrRe =
        /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let match: RegExpExecArray | null;

      while ((match = attrRe.exec(rawAttrs)) !== null) {
        const attrName = match[1];
        const lowerName = attrName.toLowerCase();
        const attrValue =
          match[2] ?? match[3] ?? match[4] ?? "";
        const hasValue =
          match[2] !== undefined ||
          match[3] !== undefined ||
          match[4] !== undefined;
        const quote =
          match[2] !== undefined ? '"' : match[3] !== undefined ? "'" : '"';

        if (/^on[a-z0-9_-]*$/i.test(lowerName)) {
          issues.push({
            code: "HTML_EVENT_HANDLER",
            severity: "error",
            message: `Blocked inline event attribute "${attrName}".`,
            match: match[0].slice(0, 80),
          });
          continue;
        }

        if (lowerName === "srcdoc") {
          issues.push({
            code: "HTML_FORBIDDEN_ATTR",
            severity: "error",
            message: 'Blocked "srcdoc" attribute.',
            match: match[0].slice(0, 80),
          });
          continue;
        }

        if (URL_ATTRIBUTES.has(lowerName) && hasValue) {
          if (isDangerousUrl(attrValue)) {
            issues.push({
              code: "HTML_DANGEROUS_URL",
              severity: "error",
              message: `Blocked dangerous URL in "${attrName}" attribute.`,
              match: match[0].slice(0, 80),
            });
            continue;
          }
        }

        if (lowerName === "style" && hasValue) {
          const cleanedStyle = sanitizeInlineStyleValue(attrValue, issues);
          if (cleanedStyle) {
            keptAttrs.push(`style=${quote}${cleanedStyle}${quote}`);
          }
          continue;
        }

        if (hasValue) {
          keptAttrs.push(`${attrName}=${quote}${attrValue}${quote}`);
        } else {
          keptAttrs.push(attrName);
        }
      }

      const attrStr = keptAttrs.length > 0 ? ` ${keptAttrs.join(" ")}` : "";
      const closeSlash = selfClose ? " /" : "";
      return `<${tagName}${attrStr}${closeSlash}>`;
    }
  );

  const hasError = issues.some((item) => item.severity === "error");
  return {
    safe: !hasError,
    sanitized: output,
    issues,
  };
}

/**
 * Sanitizes Global CSS for Rubii Styles by blocking @import, legacy CSS
 * execution constructs (expression(), behavior, -moz-binding), dangerous URLs,
 * </style> breakout tags, and out-of-bounds overlay / clickjacking positioning.
 */
export function sanitizeCss(css: string): SanitizeResult {
  const issues: SanitizeIssue[] = [];
  if (typeof css !== "string") {
    return {
      safe: false,
      sanitized: "",
      issues: [
        {
          code: "CSS_INVALID_INPUT",
          severity: "error",
          message: "CSS input must be a string.",
        },
      ],
    };
  }

  let output = css;

  // 1. Block </style> or <script> breakout attempts inside CSS text.
  output = output.replace(/<\/?style\b[^>]*>|<\/?script\b[^>]*>/gi, (m) => {
    issues.push({
      code: "CSS_TAG_BREAKOUT",
      severity: "error",
      message: `Blocked HTML tag breakout inside CSS: ${m}.`,
      match: m,
    });
    return "";
  });

  // 2. Block @import rules (external stylesheet loading / tracking).
  output = output.replace(/@import\b[^;{}]*(?:;|$)/gi, (m) => {
    issues.push({
      code: "CSS_FORBIDDEN_IMPORT",
      severity: "error",
      message: "Blocked @import rule in Global CSS.",
      match: m.trim().slice(0, 80),
    });
    return "";
  });

  // 3. Block CSS expression(), -moz-binding, and behavior declarations.
  output = output.replace(
    /[a-zA-Z-]+\s*:\s*[^;{}]*expression\s*\([^;{}]*(?:;|(?=\})|$)/gi,
    (m) => {
      issues.push({
        code: "CSS_FORBIDDEN_EXPRESSION",
        severity: "error",
        message: "Blocked CSS expression() declaration.",
        match: m.trim().slice(0, 80),
      });
      return "";
    }
  );

  output = output.replace(
    /(?:-moz-binding|behavior)\s*:\s*[^;{}]*(?:;|(?=\})|$)/gi,
    (m) => {
      issues.push({
        code: "CSS_FORBIDDEN_BINDING",
        severity: "error",
        message: "Blocked unsafe legacy CSS binding property.",
        match: m.trim().slice(0, 80),
      });
      return "";
    }
  );

  // 4. Block dangerous url(...) protocols (javascript:, vbscript:, data:text/html, data:image/svg+xml).
  output = output.replace(
    /[a-zA-Z-]+\s*:\s*[^;{}]*url\s*\(\s*(['"]?)([\s\S]*?)\1\s*\)[^;{}]*(?:;|(?=\})|$)/gi,
    (fullDecl, _quote: string, urlBody: string) => {
      if (isDangerousUrl(urlBody)) {
        issues.push({
          code: "CSS_DANGEROUS_URL",
          severity: "error",
          message: "Blocked dangerous URL inside CSS url(...).",
          match: fullDecl.trim().slice(0, 80),
        });
        return "";
      }
      return fullDecl;
    }
  );

  // 5. Block fixed/sticky overlay positioning that escapes message bounds.
  output = output.replace(
    /position\s*:\s*(fixed|sticky)\s*(?:!important\s*)?(?:;|(?=\})|$)/gi,
    (m, val: string) => {
      issues.push({
        code: "CSS_OVERLAY_POSITION",
        severity: "error",
        message: `Blocked out-of-bounds "position: ${val.toLowerCase()}" overlay declaration.`,
        match: m.trim(),
      });
      return "";
    }
  );

  // 6. Block full-viewport cover masks (100vw / 100vh / 100dvh / 100svh / 100lvh).
  output = output.replace(
    /(?:min-|max-)?(?:width|height)\s*:\s*[^;{}]*\b(?:100|[1-9][0-9]{2,})(?:v[wh]|dv[wh]|sv[wh]|lv[wh])\b[^;{}]*(?:;|(?=\})|$)/gi,
    (m) => {
      issues.push({
        code: "CSS_VIEWPORT_OVERLAY",
        severity: "error",
        message: "Blocked full-viewport sizing that can mask chat controls.",
        match: m.trim().slice(0, 80),
      });
      return "";
    }
  );

  // 7. Block inset: 0 overlay covers (when paired with absolute or standalone full cover).
  output = output.replace(
    /\binset\s*:\s*0(?:px|%|rem|em)?(?:\s+0(?:px|%|rem|em)?){0,3}\s*(?:!important\s*)?(?:;|(?=\})|$)/gi,
    (m) => {
      issues.push({
        code: "CSS_OVERLAY_INSET",
        severity: "error",
        message: 'Blocked "inset: 0" full-cover overlay declaration.',
        match: m.trim(),
      });
      return "";
    }
  );

  // 8. Block extreme z-index values that hijack page chrome.
  output = output.replace(
    /z-index\s*:\s*(-?\d+)\s*(?:!important\s*)?(?:;|(?=\})|$)/gi,
    (m, numStr: string) => {
      const z = Number.parseInt(numStr, 10);
      if (Number.isFinite(z) && Math.abs(z) > MAX_SAFE_Z_INDEX) {
        issues.push({
          code: "CSS_EXCESSIVE_Z_INDEX",
          severity: "error",
          message: `Blocked excessive z-index (${z}); keep z-index within ±${MAX_SAFE_Z_INDEX}.`,
          match: m.trim(),
        });
        return "";
      }
      return m;
    }
  );

  // 9. Clean up empty double blank lines left after stripping lines.
  const sanitized = output
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const hasError = issues.some((item) => item.severity === "error");
  return {
    safe: !hasError,
    sanitized,
    issues,
  };
}

/**
 * Checks whether a CSS stylesheet scopes its rules using Rubii message
 * role classes (.rubii-message-character or .rubii-message-user).
 */
export function hasRubiiMessageScope(css: string): boolean {
  const cleaned = stripCssComments(css).toLowerCase();
  return (
    cleaned.includes(".rubii-message-character") ||
    cleaned.includes(".rubii-message-user")
  );
}

/**
 * Audits a complete rendered template bundle (HTML template, Global CSS,
 * Rubii $1 slot contract, message CSS scoping, and regex rules).
 */
export function auditTemplateBundle(
  bundle: RenderedTemplateBundle
): TemplateAuditResult {
  const html = sanitizeHtml(bundle.htmlTemplate);
  const css = sanitizeCss(bundle.globalCss);
  const structuralIssues: SanitizeIssue[] = [];

  const slotMatches = bundle.htmlTemplate.match(/\$1/g) ?? [];
  if (slotMatches.length === 0) {
    structuralIssues.push({
      code: "TEMPLATE_SLOT_REQUIRED",
      severity: "error",
      message: "HTML template must contain a $1 content slot.",
    });
  } else if (slotMatches.length > 1) {
    structuralIssues.push({
      code: "TEMPLATE_SLOT_MULTIPLE",
      severity: "error",
      message: "HTML template must contain exactly one $1 content slot.",
    });
  }

  if (!hasRubiiMessageScope(bundle.globalCss)) {
    structuralIssues.push({
      code: "CSS_MISSING_RUBII_SCOPE",
      severity: "warning",
      message:
        "Global CSS should scope selectors under .rubii-message-character or .rubii-message-user.",
    });
  }

  const regex = bundle.regexRules.map((rule) => ({
    ruleId: rule.id,
    result: validateRubiiRegex(rule.expression),
  }));

  const regexAllValid = regex.every((item) => item.result.valid);
  const noStructuralErrors = structuralIssues.every(
    (item) => item.severity !== "error"
  );

  return {
    safe: html.safe && css.safe && regexAllValid && noStructuralErrors,
    html,
    css,
    regex,
    structuralIssues,
  };
}
