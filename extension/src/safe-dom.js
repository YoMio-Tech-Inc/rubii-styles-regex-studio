/**
 * Pure DOM-API allowlist HTML renderer for sandboxed template previews.
 * Uses document.createElement / createTextNode exclusively (never innerHTML
 * or outerHTML) to satisfy strict MV3 & Firefox AMO static security checks.
 */

const ALLOWED_TAGS = new Set([
  "section",
  "header",
  "footer",
  "article",
  "div",
  "span",
  "p",
  "strong",
  "em",
  "small",
  "code",
  "pre",
  "ul",
  "ol",
  "li",
  "br",
  "hr",
  "details",
  "summary",
]);

const VOID_TAGS = new Set(["br", "hr"]);

const ALLOWED_ATTRS = new Set([
  "class",
  "aria-hidden",
  "aria-label",
  "role",
  "open",
]);

function decodeEntities(raw) {
  return raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseAttributes(rawAttrs) {
  const attrs = [];
  if (!rawAttrs) return attrs;
  const attrRe =
    /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const name = m[1].toLowerCase();
    const val = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
    if (ALLOWED_ATTRS.has(name) || name.startsWith("data-")) {
      attrs.push([name, val]);
    }
  }
  return attrs;
}

/**
 * Parses a sanitized HTML string into DOM nodes using strictly allowlisted
 * tags and attributes and appends them into `container`.
 */
export function renderSafeHtml(container, htmlString) {
  const doc = container.ownerDocument;
  const frag = doc.createDocumentFragment();
  const stack = [frag];
  const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(\s[^<>]*?)?(\/?)>|([^<]+)/g;

  let m;
  while ((m = tokenRe.exec(htmlString)) !== null) {
    const [, closingSlash, rawTag, rawAttrs, selfClose, textChunk] = m;

    if (textChunk !== undefined) {
      const decoded = decodeEntities(textChunk);
      if (decoded) {
        stack[stack.length - 1].appendChild(doc.createTextNode(decoded));
      }
      continue;
    }

    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      continue;
    }

    if (closingSlash) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tagName && stack[i].tagName.toLowerCase() === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const el = doc.createElement(tag);
    for (const [attrName, attrValue] of parseAttributes(rawAttrs)) {
      el.setAttribute(attrName, attrValue);
    }
    stack[stack.length - 1].appendChild(el);

    if (!selfClose && !VOID_TAGS.has(tag)) {
      stack.push(el);
    }
  }

  container.replaceChildren(frag);
}
