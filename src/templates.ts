import { applyRubiiRegexRules, formatRubiiRegex } from "./regex.js";
import { sanitizeCss, sanitizeHtml } from "./sanitizer.js";
import type {
  MessageApplyTo,
  MessageRole,
  RenderedTemplateBundle,
  RubiiRegexRule,
  TemplateDefinition,
  TemplateField,
  TemplateId,
  TemplateRenderOptions,
} from "./types.js";

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeHexColor(input: string | undefined, fallback: string): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex, "#6366f1").slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function scopeSelectors(applyTo: MessageApplyTo, innerSelector: string): string {
  if (applyTo === "character") {
    return `.rubii-message-character ${innerSelector}`;
  }
  if (applyTo === "user") {
    return `.rubii-message-user ${innerSelector}`;
  }
  return `.rubii-message-character ${innerSelector},\n.rubii-message-user ${innerSelector}`;
}

export const TEMPLATE_DEFINITIONS: readonly TemplateDefinition[] = [
  {
    id: "imperial-whisper",
    name: "Imperial Whisper",
    localizedName: "古风心声窗",
    category: "Historical & Wuxia",
    description:
      "Gilded lacquer inner-thought window with a crimson seal header for historical drama, palace intrigue, and wuxia subtext.",
    tagName: "whisper",
    defaultAccentColor: "#d4a853",
    defaultTitle: "Inner Whisper",
    defaultBadge: "Lantern Pavilion",
    defaultApplyTo: "character",
    defaultFields: [
      { label: "Location", value: "East Courtyard · Rainy Dusk" },
      { label: "Composed Front", value: "Calm smile behind a folded fan" },
      {
        label: "Hidden Thought",
        value: "「If the imperial seal appears tonight, I must not falter.」",
      },
    ],
    defaultNarrative:
      "Shen Qinghe set the porcelain teacup down without a sound, his gaze lingering on the rain streaking the lattice window. \"You arrived earlier than the lantern watch,\" he said lightly.",
  },
  {
    id: "rpg-hud",
    name: "RPG Stats Panel",
    localizedName: "RPG 属性面板",
    category: "Fantasy & Adventure",
    description:
      "Obsidian tactical HUD card displaying zone coordinates, HP/MP numeric pills, active quest status, and inventory notes.",
    tagName: "rpghud",
    defaultAccentColor: "#38bdf8",
    defaultTitle: "CHRONICLE HUD",
    defaultBadge: "Ashen Citadel · Floor 4",
    defaultApplyTo: "character",
    defaultFields: [
      { label: "HP", value: "[86/100] Steady" },
      { label: "MP", value: "[64/80] Arcane Resonance" },
      { label: "Quest", value: "Unseal the Clockwork Observatory" },
      { label: "Inventory", value: "Brass Astrolabe, Moonstone Key" },
    ],
    defaultNarrative:
      "Blue runes flickered along the vaulted corridor as the iron gate groaned open. Ahead, the observatory dome hummed with dormant starlight.",
  },
  {
    id: "phone-thread",
    name: "Phone Chat Frame",
    localizedName: "手机聊天框",
    category: "Modern & Urban",
    description:
      "Realistic dark-glass smartphone message frame turning structured IN/OUT text lines into incoming and outgoing chat bubbles.",
    tagName: "phone",
    defaultAccentColor: "#22d3ee",
    defaultTitle: "Lin · Studio Line",
    defaultBadge: "22:41 · Read",
    defaultApplyTo: "all",
    defaultFields: [
      {
        label: "IN|Lin",
        value: "The last harbor ferry leaves in twelve minutes. Are you near Pier 7?",
      },
      {
        label: "OUT|You",
        value: "Just crossed the overpass. Keep the briefcase inside the café.",
      },
      {
        label: "IN|Lin",
        value: "Got it. Corner booth by the neon rain sign.",
      },
    ],
    defaultNarrative:
      "The phone screen dimmed in your palm as neon reflections trembled across the wet pavement outside Pier 7.",
  },
  {
    id: "bond-meter",
    name: "Bond & Affection Bar",
    localizedName: "羁绊好感度条",
    category: "Character Drama",
    description:
      "Twilight-indigo and rose-gold resonance panel highlighting relationship tier, percentage progress pills, mood, and story bond notes.",
    tagName: "bond",
    defaultAccentColor: "#f472b6",
    defaultTitle: "Story Resonance",
    defaultBadge: "Tier IV · Confidant",
    defaultApplyTo: "character",
    defaultFields: [
      { label: "Bond Score", value: "78% (+4% Shared Secret)" },
      { label: "Current Mood", value: "Guarded Warmth · Attentive" },
      {
        label: "Unspoken Note",
        value: "Still remembers the promise made under the observatory glass.",
      },
    ],
    defaultNarrative:
      "She paused by the observatory railing and handed over the spare scarf without looking back. \"Keep it until the wind drops,\" she murmured.",
  },
  {
    id: "mystery-dossier",
    name: "Mystery Case Dossier",
    localizedName: "悬疑调查档案",
    category: "Detective & Thriller",
    description:
      "Archival detective case-file card with classification badges, evidence stamp pills, alibi tracking, and lead summaries.",
    tagName: "dossier",
    defaultAccentColor: "#f59e0b",
    defaultTitle: "CASE FILE #042",
    defaultBadge: "Harbor Clocktower",
    defaultApplyTo: "character",
    defaultFields: [
      { label: "Status", value: "[VERIFIED] Midnight Chime Stopped at 00:14" },
      { label: "Evidence", value: "[CLUE] Torn velvet ribbon caught on Gear III" },
      { label: "Next Lead", value: "[LEAD] Cross-check the archivist's ledger" },
    ],
    defaultNarrative:
      "Inspector Vance tapped the brass magnifier against the ledger margin. \"Someone wound the tower manually ten minutes before the power cut.\"",
  },
] as const;

export function listTemplates(): TemplateDefinition[] {
  return TEMPLATE_DEFINITIONS.map((tpl) => ({
    ...tpl,
    defaultFields: tpl.defaultFields.map((f) => ({ ...f })),
  }));
}

export function getTemplateDefinition(
  id: TemplateId
): TemplateDefinition | undefined {
  return TEMPLATE_DEFINITIONS.find((tpl) => tpl.id === id);
}

function buildFenceUnwrapRule(
  idPrefix: string,
  tagName: string,
  applyTo: MessageApplyTo
): RubiiRegexRule {
  const pattern =
    "```(?:html|text)?\\n?(<" +
    tagName +
    ">[\\s\\S]*?<\\/" +
    tagName +
    ">)\\n?```";
  const flags = "g";
  return {
    id: `${idPrefix}-unwrap-fence`,
    name: `Unwrap <${tagName}> code fence`,
    expression: formatRubiiRegex(pattern, flags),
    pattern,
    flags,
    replacement: "$1",
    scope: "raw",
    applyTo,
    enabled: true,
    description: `Removes accidental Markdown code fences around <${tagName}>...</${tagName}> blocks before display expansion.`,
  };
}

function buildTemplateRules(
  id: TemplateId,
  tagName: string,
  applyTo: MessageApplyTo
): RubiiRegexRule[] {
  const unwrap = buildFenceUnwrapRule(id, tagName, applyTo);

  switch (id) {
    case "imperial-whisper": {
      const kvPattern = "^([^:\\n<>]{1,24}):[ \\t]*([^\\n<>]+)$";
      const quotePattern = "「([^「」\\n]+)」";
      return [
        unwrap,
        {
          id: "imperial-whisper-kv",
          name: "Format key-value rows",
          expression: formatRubiiRegex(kvPattern, "gm"),
          pattern: kvPattern,
          flags: "gm",
          replacement:
            '<div class="rsrs-row"><span class="rsrs-key">$1</span><span class="rsrs-val">$2</span></div>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Converts Label: Value lines inside the whisper card into aligned rows.",
        },
        {
          id: "imperial-whisper-quote",
          name: "Highlight inner-thought quotes",
          expression: formatRubiiRegex(quotePattern, "gu"),
          pattern: quotePattern,
          flags: "gu",
          replacement: '<span class="rsrs-seal-quote">「$1」</span>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Highlights corner-bracketed inner thoughts with warm gold styling.",
        },
      ];
    }

    case "rpg-hud": {
      const kvPattern = "^([^:\\n<>]{1,24}):[ \\t]*([^\\n<>]+)$";
      const meterPattern = "\\[(\\d{1,4}\\/\\d{1,4})\\]";
      return [
        unwrap,
        {
          id: "rpg-hud-kv",
          name: "Format HUD stat rows",
          expression: formatRubiiRegex(kvPattern, "gm"),
          pattern: kvPattern,
          flags: "gm",
          replacement:
            '<div class="rsrs-row"><span class="rsrs-key">$1</span><span class="rsrs-val">$2</span></div>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Aligns stat labels and values across the RPG HUD grid.",
        },
        {
          id: "rpg-hud-meter",
          name: "Style HP/MP ratio badges",
          expression: formatRubiiRegex(meterPattern, "g"),
          pattern: meterPattern,
          flags: "g",
          replacement: '<span class="rsrs-meter">$1</span>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Turns bracketed numeric meters like [86/100] into crisp HUD pills.",
        },
      ];
    }

    case "phone-thread": {
      const inPattern = "^IN\\|([^|\\n]{1,32})\\|([^\\n<>]+)$";
      const outPattern = "^OUT\\|([^|\\n]{1,32})\\|([^\\n<>]+)$";
      return [
        unwrap,
        {
          id: "phone-thread-in",
          name: "Format incoming chat bubbles",
          expression: formatRubiiRegex(inPattern, "gm"),
          pattern: inPattern,
          flags: "gm",
          replacement:
            '<div class="rsrs-msg rsrs-msg-in"><span class="rsrs-sender">$1</span><span class="rsrs-bubble">$2</span></div>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Converts IN|Sender|Message lines into left-aligned incoming chat bubbles.",
        },
        {
          id: "phone-thread-out",
          name: "Format outgoing chat bubbles",
          expression: formatRubiiRegex(outPattern, "gm"),
          pattern: outPattern,
          flags: "gm",
          replacement:
            '<div class="rsrs-msg rsrs-msg-out"><span class="rsrs-sender">$1</span><span class="rsrs-bubble">$2</span></div>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Converts OUT|Sender|Message lines into right-aligned outgoing chat bubbles.",
        },
      ];
    }

    case "bond-meter": {
      const kvPattern = "^([^:\\n<>]{1,24}):[ \\t]*([^\\n<>]+)$";
      const pctPattern = "\\b(100|[1-9]?\\d)%";
      return [
        unwrap,
        {
          id: "bond-meter-kv",
          name: "Format bond telemetry rows",
          expression: formatRubiiRegex(kvPattern, "gm"),
          pattern: kvPattern,
          flags: "gm",
          replacement:
            '<div class="rsrs-row"><span class="rsrs-key">$1</span><span class="rsrs-val">$2</span></div>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Formats Bond Score, Mood, and Unspoken Note lines into clean rows.",
        },
        {
          id: "bond-meter-percent",
          name: "Highlight bond percentage pills",
          expression: formatRubiiRegex(pctPattern, "g"),
          pattern: pctPattern,
          flags: "g",
          replacement: '<span class="rsrs-pct">$1%</span>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Highlights percentage scores (0%–100%) as luminous resonance pills.",
        },
      ];
    }

    case "mystery-dossier": {
      const kvPattern = "^([^:\\n<>]{1,24}):[ \\t]*([^\\n<>]+)$";
      const stampPattern = "\\[(CLUE|VERIFIED|UNCONFIRMED|LEAD)\\]";
      return [
        unwrap,
        {
          id: "mystery-dossier-kv",
          name: "Format case-file rows",
          expression: formatRubiiRegex(kvPattern, "gm"),
          pattern: kvPattern,
          flags: "gm",
          replacement:
            '<div class="rsrs-row"><span class="rsrs-key">$1</span><span class="rsrs-val">$2</span></div>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Aligns case metadata rows inside the dossier card.",
        },
        {
          id: "mystery-dossier-stamp",
          name: "Style evidence stamp badges",
          expression: formatRubiiRegex(stampPattern, "g"),
          pattern: stampPattern,
          flags: "g",
          replacement: '<span class="rsrs-stamp">$1</span>',
          scope: "displayed",
          applyTo,
          enabled: true,
          description:
            "Converts [CLUE], [VERIFIED], [UNCONFIRMED], and [LEAD] tags into archival stamps.",
        },
      ];
    }
  }
}

function buildHtmlTemplate(
  id: TemplateId,
  title: string,
  badge: string
): string {
  const safeTitle = escapeHtmlText(title);
  const safeBadge = escapeHtmlText(badge);

  switch (id) {
    case "imperial-whisper":
      return [
        '<section class="rsrs-card rsrs-whisper">',
        '  <header class="rsrs-head">',
        `    <span class="rsrs-seal" aria-hidden="true">印</span>`,
        `    <span class="rsrs-title">${safeTitle}</span>`,
        `    <span class="rsrs-badge">${safeBadge}</span>`,
        "  </header>",
        '  <div class="rsrs-body">$1</div>',
        "</section>",
      ].join("\n");

    case "rpg-hud":
      return [
        '<section class="rsrs-card rsrs-rpg">',
        '  <header class="rsrs-head">',
        '    <span class="rsrs-dot" aria-hidden="true"></span>',
        `    <span class="rsrs-title">${safeTitle}</span>`,
        `    <span class="rsrs-badge">${safeBadge}</span>`,
        "  </header>",
        '  <div class="rsrs-body">$1</div>',
        "</section>",
      ].join("\n");

    case "phone-thread":
      return [
        '<section class="rsrs-card rsrs-phone">',
        '  <header class="rsrs-head">',
        '    <span class="rsrs-signal" aria-hidden="true">5G</span>',
        `    <span class="rsrs-title">${safeTitle}</span>`,
        `    <span class="rsrs-badge">${safeBadge}</span>`,
        "  </header>",
        '  <div class="rsrs-body">$1</div>',
        "</section>",
      ].join("\n");

    case "bond-meter":
      return [
        '<section class="rsrs-card rsrs-bond">',
        '  <header class="rsrs-head">',
        '    <span class="rsrs-spark" aria-hidden="true">✦</span>',
        `    <span class="rsrs-title">${safeTitle}</span>`,
        `    <span class="rsrs-badge">${safeBadge}</span>`,
        "  </header>",
        '  <div class="rsrs-body">$1</div>',
        "</section>",
      ].join("\n");

    case "mystery-dossier":
      return [
        '<section class="rsrs-card rsrs-dossier">',
        '  <header class="rsrs-head">',
        '    <span class="rsrs-tab">ARCHIVE</span>',
        `    <span class="rsrs-title">${safeTitle}</span>`,
        `    <span class="rsrs-badge">${safeBadge}</span>`,
        "  </header>",
        '  <div class="rsrs-body">$1</div>',
        "</section>",
      ].join("\n");
  }
}

function buildGlobalCss(
  id: TemplateId,
  accent: string,
  applyTo: MessageApplyTo
): string {
  const s = (sel: string) => scopeSelectors(applyTo, sel);
  const softBg = hexToRgba(accent, 0.14);
  const borderCol = hexToRgba(accent, 0.42);
  const subtleLine = hexToRgba(accent, 0.22);

  switch (id) {
    case "imperial-whisper":
      return `${s(".rsrs-whisper")} {
  position: relative;
  margin: 0 0 12px 0;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid ${borderCol};
  background: linear-gradient(145deg, #1b1512 0%, #141117 100%);
  color: #f3e9d2;
  font-family: Georgia, "Noto Serif SC", "Songti SC", serif;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
}

${s(".rsrs-whisper .rsrs-head")} {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid ${subtleLine};
}

${s(".rsrs-whisper .rsrs-seal")} {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  background: #8f1d2c;
  color: #fdebd0;
  font-size: 12px;
  font-weight: 700;
}

${s(".rsrs-whisper .rsrs-title")} {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: ${accent};
}

${s(".rsrs-whisper .rsrs-badge")} {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: ${softBg};
  border: 1px solid ${subtleLine};
  color: #f6e7c5;
}

${s(".rsrs-whisper .rsrs-row")} {
  display: flex;
  gap: 10px;
  padding: 4px 0;
  font-size: 13px;
  line-height: 1.55;
}

${s(".rsrs-whisper .rsrs-key")} {
  min-width: 108px;
  color: ${accent};
  font-weight: 600;
}

${s(".rsrs-whisper .rsrs-val")} {
  color: #f5efe3;
  flex: 1;
}

${s(".rsrs-whisper .rsrs-seal-quote")} {
  color: ${accent};
  font-style: italic;
}`;

    case "rpg-hud":
      return `${s(".rsrs-rpg")} {
  position: relative;
  margin: 0 0 12px 0;
  padding: 13px 15px;
  border-radius: 12px;
  border: 1px solid ${borderCol};
  background: linear-gradient(155deg, #0d1626 0%, #0b1120 100%);
  color: #e2e8f0;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  box-shadow: 0 8px 22px rgba(2, 6, 23, 0.34);
}

${s(".rsrs-rpg .rsrs-head")} {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 9px;
  margin-bottom: 10px;
  border-bottom: 1px solid ${subtleLine};
}

${s(".rsrs-rpg .rsrs-dot")} {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: ${accent};
  box-shadow: 0 0 8px ${accent};
}

${s(".rsrs-rpg .rsrs-title")} {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: ${accent};
}

${s(".rsrs-rpg .rsrs-badge")} {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  background: ${softBg};
  color: #e0f2fe;
}

${s(".rsrs-rpg .rsrs-row")} {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 4px 0;
  font-size: 13px;
  line-height: 1.5;
}

${s(".rsrs-rpg .rsrs-key")} {
  min-width: 92px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #94a3b8;
}

${s(".rsrs-rpg .rsrs-val")} {
  color: #f1f5f9;
  flex: 1;
}

${s(".rsrs-rpg .rsrs-meter")} {
  display: inline-block;
  padding: 1px 7px;
  margin-right: 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  background: ${softBg};
  border: 1px solid ${borderCol};
  color: ${accent};
}`;

    case "phone-thread":
      return `${s(".rsrs-phone")} {
  position: relative;
  margin: 0 0 12px 0;
  padding: 12px 14px 14px;
  border-radius: 18px;
  border: 1px solid ${borderCol};
  background: linear-gradient(180deg, #111827 0%, #0b1220 100%);
  color: #f1f5f9;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.34);
}

${s(".rsrs-phone .rsrs-head")} {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
}

${s(".rsrs-phone .rsrs-signal")} {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 700;
  background: ${softBg};
  color: ${accent};
}

${s(".rsrs-phone .rsrs-title")} {
  font-size: 13px;
  font-weight: 700;
  color: #f8fafc;
}

${s(".rsrs-phone .rsrs-badge")} {
  margin-left: auto;
  font-size: 11px;
  color: #94a3b8;
}

${s(".rsrs-phone .rsrs-body")} {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

${s(".rsrs-phone .rsrs-msg")} {
  display: flex;
  flex-direction: column;
  max-width: 86%;
  gap: 2px;
}

${s(".rsrs-phone .rsrs-msg-in")} {
  align-self: flex-start;
}

${s(".rsrs-phone .rsrs-msg-out")} {
  align-self: flex-end;
  align-items: flex-end;
}

${s(".rsrs-phone .rsrs-sender")} {
  font-size: 10px;
  font-weight: 600;
  color: #94a3b8;
  padding: 0 4px;
}

${s(".rsrs-phone .rsrs-bubble")} {
  padding: 8px 11px;
  border-radius: 13px;
  font-size: 13px;
  line-height: 1.45;
}

${s(".rsrs-phone .rsrs-msg-in .rsrs-bubble")} {
  background: #1e293b;
  color: #f1f5f9;
  border-bottom-left-radius: 4px;
}

${s(".rsrs-phone .rsrs-msg-out .rsrs-bubble")} {
  background: ${softBg};
  border: 1px solid ${borderCol};
  color: #f8fafc;
  border-bottom-right-radius: 4px;
}`;

    case "bond-meter":
      return `${s(".rsrs-bond")} {
  position: relative;
  margin: 0 0 12px 0;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid ${borderCol};
  background: linear-gradient(145deg, #1d1428 0%, #141225 100%);
  color: #f5f3ff;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  box-shadow: 0 8px 24px rgba(15, 10, 30, 0.34);
}

${s(".rsrs-bond .rsrs-head")} {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid ${subtleLine};
}

${s(".rsrs-bond .rsrs-spark")} {
  color: ${accent};
  font-size: 14px;
}

${s(".rsrs-bond .rsrs-title")} {
  font-size: 13px;
  font-weight: 700;
  color: #fdf4ff;
}

${s(".rsrs-bond .rsrs-badge")} {
  margin-left: auto;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: ${softBg};
  border: 1px solid ${subtleLine};
  color: ${accent};
}

${s(".rsrs-bond .rsrs-row")} {
  display: flex;
  gap: 10px;
  padding: 4px 0;
  font-size: 13px;
  line-height: 1.5;
}

${s(".rsrs-bond .rsrs-key")} {
  min-width: 104px;
  font-size: 12px;
  font-weight: 600;
  color: #c4b5fd;
}

${s(".rsrs-bond .rsrs-val")} {
  color: #f5f3ff;
  flex: 1;
}

${s(".rsrs-bond .rsrs-pct")} {
  display: inline-block;
  padding: 1px 8px;
  margin-right: 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: ${softBg};
  border: 1px solid ${borderCol};
  color: ${accent};
}`;

    case "mystery-dossier":
      return `${s(".rsrs-dossier")} {
  position: relative;
  margin: 0 0 12px 0;
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid ${borderCol};
  border-left: 4px solid ${accent};
  background: linear-gradient(155deg, #1b1915 0%, #141312 100%);
  color: #f5f0e6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.32);
}

${s(".rsrs-dossier .rsrs-head")} {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 9px;
  margin-bottom: 10px;
  border-bottom: 1px dashed ${subtleLine};
}

${s(".rsrs-dossier .rsrs-tab")} {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  background: ${accent};
  color: #141312;
}

${s(".rsrs-dossier .rsrs-title")} {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #fef3c7;
}

${s(".rsrs-dossier .rsrs-badge")} {
  margin-left: auto;
  font-size: 11px;
  color: #d6cbb8;
}

${s(".rsrs-dossier .rsrs-row")} {
  display: flex;
  gap: 10px;
  padding: 4px 0;
  font-size: 12px;
  line-height: 1.55;
}

${s(".rsrs-dossier .rsrs-key")} {
  min-width: 84px;
  color: ${accent};
  font-weight: 700;
  text-transform: uppercase;
}

${s(".rsrs-dossier .rsrs-val")} {
  color: #f5f0e6;
  flex: 1;
}

${s(".rsrs-dossier .rsrs-stamp")} {
  display: inline-block;
  padding: 1px 6px;
  margin-right: 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  background: ${softBg};
  border: 1px solid ${borderCol};
  color: ${accent};
}`;
  }
}

function buildSampleBlock(
  id: TemplateId,
  tagName: string,
  fields: TemplateField[]
): string {
  const lines = fields.map((field) => {
    if (id === "phone-thread") {
      if (field.label.startsWith("IN|") || field.label.startsWith("OUT|")) {
        return `${field.label}|${field.value}`;
      }
      return `IN|${field.label}|${field.value}`;
    }
    return `${field.label}: ${field.value}`;
  });
  return `<${tagName}>\n${lines.join("\n")}\n</${tagName}>`;
}

function buildPromptSnippet(
  id: TemplateId,
  tagName: string,
  fields: TemplateField[]
): string {
  const sampleBlock = buildSampleBlock(id, tagName, fields);
  return [
    `[Rubii Moment Formatting — ${id}]`,
    `At the start of every character reply, include one <${tagName}>...</${tagName}> status block using the exact structure below, followed by the scene prose in plain narrative paragraphs.`,
    "Do not wrap the custom tag in Markdown code fences.",
    "",
    sampleBlock,
  ].join("\n");
}

/**
 * Renders one of the 5 original Rubii Styles & Regex templates into a complete
 * Moment-ready bundle (HTML template with $1, scoped Global CSS, Rubii regex
 * rules, AI prompt snippet, and sample input).
 */
export function renderTemplate(
  id: TemplateId,
  options: TemplateRenderOptions = {}
): RenderedTemplateBundle {
  const def = getTemplateDefinition(id);
  if (!def) {
    throw new Error(`Unknown template id "${String(id)}".`);
  }

  const accentColor = normalizeHexColor(
    options.accentColor,
    def.defaultAccentColor
  );
  const title = (options.title ?? def.defaultTitle).trim() || def.defaultTitle;
  const badge = (options.badge ?? def.defaultBadge).trim() || def.defaultBadge;
  const applyTo: MessageApplyTo = options.applyTo ?? def.defaultApplyTo;
  const fields =
    options.fields && options.fields.length > 0
      ? options.fields.map((f) => ({
          label: f.label.trim(),
          value: f.value.trim(),
        }))
      : def.defaultFields.map((f) => ({ ...f }));
  const narrative = (options.narrative ?? def.defaultNarrative).trim();

  const htmlTemplate = buildHtmlTemplate(id, title, badge);
  const globalCss = buildGlobalCss(id, accentColor, applyTo);
  const regexRules = buildTemplateRules(id, def.tagName, applyTo);
  const promptSnippet = buildPromptSnippet(id, def.tagName, fields);
  const sampleBlock = buildSampleBlock(id, def.tagName, fields);
  const sampleInput = narrative
    ? `${sampleBlock}\n\n${narrative}`
    : sampleBlock;

  return {
    id: def.id,
    name: def.name,
    localizedName: def.localizedName,
    category: def.category,
    description: def.description,
    tagName: def.tagName,
    accentColor,
    title,
    badge,
    applyTo,
    fields,
    htmlTemplate,
    globalCss,
    regexRules,
    promptSnippet,
    sampleInput,
  };
}

/**
 * Simulates Rubii's Styles & Regex display pipeline on a message string:
 * 1. Runs enabled `raw` scope regex rules.
 * 2. Expands `<tagName>...</tagName>` using the template's `$1` slot after
 *    running enabled `displayed` scope regex rules on the inner content.
 * 3. Sanitizes both HTML and CSS outputs.
 */
export function renderTemplatePreview(
  bundle: RenderedTemplateBundle,
  inputText: string = bundle.sampleInput,
  role: MessageRole = bundle.applyTo === "user" ? "user" : "character"
): {
  roleClass: "rubii-message-character" | "rubii-message-user";
  html: string;
  css: string;
  safe: boolean;
} {
  const roleClass =
    role === "user" ? "rubii-message-user" : "rubii-message-character";

  const rawPass = applyRubiiRegexRules(bundle.regexRules, inputText, {
    role,
    scope: "raw",
  });

  const tagRe = new RegExp(
    `<${bundle.tagName}>([\\s\\S]*?)<\\/${bundle.tagName}>`,
    "gi"
  );

  const parts: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(rawPass.output)) !== null) {
    const before = rawPass.output.slice(cursor, match.index).trim();
    if (before) {
      for (const para of before.split(/\n{2,}/)) {
        const cleanPara = para.trim();
        if (cleanPara) {
          parts.push(`<p class="rsrs-prose">${escapeHtmlText(cleanPara)}</p>`);
        }
      }
    }

    const innerRaw = match[1].trim();
    const escapedInner = escapeHtmlText(innerRaw);
    const displayedPass = applyRubiiRegexRules(
      bundle.regexRules,
      escapedInner,
      { role, scope: "displayed" }
    );
    const expanded = bundle.htmlTemplate.replace("$1", () => displayedPass.output);
    parts.push(expanded);
    cursor = match.index + match[0].length;
  }

  const tail = rawPass.output.slice(cursor).trim();
  if (tail) {
    for (const para of tail.split(/\n{2,}/)) {
      const cleanPara = para.trim();
      if (cleanPara) {
        parts.push(`<p class="rsrs-prose">${escapeHtmlText(cleanPara)}</p>`);
      }
    }
  }

  const htmlAudit = sanitizeHtml(parts.join("\n"));
  const cssAudit = sanitizeCss(bundle.globalCss);

  return {
    roleClass,
    html: htmlAudit.sanitized,
    css: cssAudit.sanitized,
    safe: htmlAudit.safe && cssAudit.safe,
  };
}
