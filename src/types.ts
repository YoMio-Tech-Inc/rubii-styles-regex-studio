export type RegexScope = "raw" | "displayed";
export type MessageApplyTo = "all" | "character" | "user";
export type MessageRole = "character" | "user";

export type TemplateId =
  | "imperial-whisper"
  | "rpg-hud"
  | "phone-thread"
  | "bond-meter"
  | "mystery-dossier";

export interface RubiiRegexRule {
  id: string;
  name: string;
  expression: string;
  pattern: string;
  flags: string;
  replacement: string;
  scope: RegexScope;
  applyTo: MessageApplyTo;
  enabled: boolean;
  description: string;
}

export interface TemplateField {
  label: string;
  value: string;
}

export interface TemplateDefinition {
  id: TemplateId;
  name: string;
  localizedName: string;
  category: string;
  description: string;
  tagName: string;
  defaultAccentColor: string;
  defaultTitle: string;
  defaultBadge: string;
  defaultApplyTo: MessageApplyTo;
  defaultFields: TemplateField[];
  defaultNarrative: string;
}

export interface TemplateRenderOptions {
  accentColor?: string;
  title?: string;
  badge?: string;
  applyTo?: MessageApplyTo;
  fields?: TemplateField[];
  narrative?: string;
}

export interface RenderedTemplateBundle {
  id: TemplateId;
  name: string;
  localizedName: string;
  category: string;
  description: string;
  tagName: string;
  accentColor: string;
  title: string;
  badge: string;
  applyTo: MessageApplyTo;
  fields: TemplateField[];
  htmlTemplate: string;
  globalCss: string;
  regexRules: RubiiRegexRule[];
  promptSnippet: string;
  sampleInput: string;
}

export type SanitizeSeverity = "error" | "warning";

export interface SanitizeIssue {
  code: string;
  severity: SanitizeSeverity;
  message: string;
  match?: string;
}

export interface SanitizeResult {
  safe: boolean;
  sanitized: string;
  issues: SanitizeIssue[];
}

export interface ParsedRubiiRegex {
  valid: boolean;
  pattern: string;
  flags: string;
  expression: string;
  errorCode?:
    | "REGEX_EMPTY"
    | "REGEX_EXPRESSION_INVALID"
    | "REGEX_FLAGS_INVALID"
    | "REGEX_PATTERN_LIMIT";
  errorMessage?: string;
}

export interface RedosRisk {
  code:
    | "NESTED_QUANTIFIER"
    | "OVERLAPPING_ALTERNATION"
    | "ADJACENT_WILDCARD_QUANTIFIERS"
    | "BACKREFERENCE_LOOP";
  message: string;
  snippet: string;
}

export interface RegexValidationResult {
  valid: boolean;
  parsed: ParsedRubiiRegex;
  errors: Array<{ code: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
  redosRisks: RedosRisk[];
}

export interface RegexMatchDetail {
  match: string;
  index: number;
  groups: string[];
}

export interface RegexTestOptions {
  role?: MessageRole;
  scope?: RegexScope;
  maxInputLength?: number;
  allowHighRisk?: boolean;
}

export interface RegexTestResult {
  ok: boolean;
  applied: boolean;
  output: string;
  matchCount: number;
  matches: RegexMatchDetail[];
  errors: Array<{ code: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
  redosRisks: RedosRisk[];
  durationMs: number;
}

export interface RegexPipelineStep {
  ruleId: string;
  ruleName: string;
  applied: boolean;
  matchCount: number;
  output: string;
}

export interface TemplateAuditResult {
  safe: boolean;
  html: SanitizeResult;
  css: SanitizeResult;
  regex: Array<{
    ruleId: string;
    result: RegexValidationResult;
  }>;
  structuralIssues: SanitizeIssue[];
}
