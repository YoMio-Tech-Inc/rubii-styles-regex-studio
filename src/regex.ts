import type {
  MessageRole,
  ParsedRubiiRegex,
  RedosRisk,
  RegexMatchDetail,
  RegexPipelineStep,
  RegexScope,
  RegexTestOptions,
  RegexTestResult,
  RegexValidationResult,
  RubiiRegexRule,
} from "./types.js";

export const RUBII_REGEX_MAX_PATTERN_LENGTH = 65_536;
export const RUBII_REGEX_ALLOWED_FLAGS = "gimsu";
const EXPRESSION_MAX_LENGTH = RUBII_REGEX_MAX_PATTERN_LENGTH * 6 + 2 + 5;
const DEFAULT_MAX_TEST_INPUT_LENGTH = 100_000;
const MAX_RECORDED_MATCHES = 100;

function escapeLineBreak(ch: string | undefined): string {
  switch (ch) {
    case "\n":
      return "\\n";
    case "\r":
      return "\\r";
    case "\u2028":
      return "\\u2028";
    case "\u2029":
      return "\\u2029";
    default:
      return "";
  }
}

export function isValidRubiiFlags(flags: string): boolean {
  if (typeof flags !== "string") return false;
  if (flags.length > RUBII_REGEX_ALLOWED_FLAGS.length) return false;
  const seen = new Set<string>();
  for (const ch of flags) {
    if (!RUBII_REGEX_ALLOWED_FLAGS.includes(ch) || seen.has(ch)) {
      return false;
    }
    seen.add(ch);
  }
  return true;
}

/**
 * Parses a Rubii regex literal expression (`/pattern/flags`).
 * Flags must be a unique subset of `gimsu` and pattern length <= 65536.
 * Set `allowBarePattern: true` to also accept legacy raw constructor strings.
 */
export function parseRubiiRegex(
  expression: string,
  options: { allowBarePattern?: boolean } = {}
): ParsedRubiiRegex {
  const { allowBarePattern = false } = options;

  if (typeof expression !== "string") {
    return {
      valid: false,
      pattern: "",
      flags: "",
      expression: "",
      errorCode: "REGEX_EXPRESSION_INVALID",
      errorMessage: "Regex expression must be a string.",
    };
  }

  if (expression.length === 0) {
    return {
      valid: false,
      pattern: "",
      flags: "",
      expression,
      errorCode: "REGEX_EMPTY",
      errorMessage: "Regex pattern cannot be empty.",
    };
  }

  if (expression[0] !== "/") {
    if (!allowBarePattern) {
      return {
        valid: false,
        pattern: "",
        flags: "",
        expression,
        errorCode: "REGEX_EXPRESSION_INVALID",
        errorMessage:
          "Rubii regex expressions must use /pattern/flags literal notation.",
      };
    }
    if (expression.length > RUBII_REGEX_MAX_PATTERN_LENGTH) {
      return {
        valid: false,
        pattern: "",
        flags: "",
        expression,
        errorCode: "REGEX_PATTERN_LIMIT",
        errorMessage: `Pattern exceeds Rubii's ${RUBII_REGEX_MAX_PATTERN_LENGTH}-character limit.`,
      };
    }
    return {
      valid: true,
      pattern: expression,
      flags: "",
      expression: formatRubiiRegex(expression, ""),
    };
  }

  if (expression.length > EXPRESSION_MAX_LENGTH) {
    return {
      valid: false,
      pattern: "",
      flags: "",
      expression,
      errorCode: "REGEX_PATTERN_LIMIT",
      errorMessage: `Pattern exceeds Rubii's ${RUBII_REGEX_MAX_PATTERN_LENGTH}-character limit.`,
    };
  }

  let pattern = "";
  let inCharClass = false;

  for (let i = 1; i < expression.length; i++) {
    const ch = expression[i];
    if (escapeLineBreak(ch)) {
      return {
        valid: false,
        pattern: "",
        flags: "",
        expression,
        errorCode: "REGEX_EXPRESSION_INVALID",
        errorMessage:
          "Unescaped line terminator inside /pattern/flags literal.",
      };
    }

    if (ch === "\\") {
      const next = expression[++i];
      if (next === undefined || escapeLineBreak(next)) {
        return {
          valid: false,
          pattern: "",
          flags: "",
          expression,
          errorCode: "REGEX_EXPRESSION_INVALID",
          errorMessage: "Incomplete escape sequence in regex expression.",
        };
      }
      if (next === "/") {
        pattern += "/";
      } else if (next === "n") {
        pattern += "\n";
      } else if (next === "r") {
        pattern += "\r";
      } else if (
        next === "u" &&
        (expression.slice(i + 1, i + 5) === "2028" ||
          expression.slice(i + 1, i + 5) === "2029")
      ) {
        pattern += expression[i + 4] === "8" ? "\u2028" : "\u2029";
        i += 4;
      } else {
        pattern += `\\${next}`;
      }
    } else if (ch === "/" && !inCharClass) {
      if (pattern.length === 0) {
        return {
          valid: false,
          pattern: "",
          flags: "",
          expression,
          errorCode: "REGEX_EMPTY",
          errorMessage: "Regex pattern between slashes cannot be empty.",
        };
      }
      const flags = expression.slice(i + 1);
      if (!isValidRubiiFlags(flags)) {
        return {
          valid: false,
          pattern: "",
          flags: "",
          expression,
          errorCode: "REGEX_FLAGS_INVALID",
          errorMessage: `Invalid regex flags "${flags}". Allowed unique subset: ${RUBII_REGEX_ALLOWED_FLAGS}.`,
        };
      }
      return {
        valid: true,
        pattern,
        flags,
        expression,
      };
    } else {
      if (ch === "[") inCharClass = true;
      else if (ch === "]") inCharClass = false;
      pattern += ch;
    }

    if (pattern.length > RUBII_REGEX_MAX_PATTERN_LENGTH) {
      return {
        valid: false,
        pattern: "",
        flags: "",
        expression,
        errorCode: "REGEX_PATTERN_LIMIT",
        errorMessage: `Pattern exceeds Rubii's ${RUBII_REGEX_MAX_PATTERN_LENGTH}-character limit.`,
      };
    }
  }

  return {
    valid: false,
    pattern: "",
    flags: "",
    expression,
    errorCode: "REGEX_EXPRESSION_INVALID",
    errorMessage: "Missing closing '/' delimiter in regex literal.",
  };
}

/**
 * Formats a raw regex pattern and Rubii flags into `/pattern/flags` notation.
 */
export function formatRubiiRegex(pattern: string, flags = ""): string {
  if (typeof pattern !== "string" || typeof flags !== "string") {
    return "";
  }
  const unicode = flags.includes("u");
  let body = "";
  let inCharClass = false;

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      const next = pattern[i + 1];
      const escapedLine = escapeLineBreak(next);
      if (escapedLine) {
        body += unicode ? "\\u{}" : escapedLine;
        i++;
      } else if (next !== undefined) {
        body += ch + next;
        i++;
      } else {
        return `/${body}/${flags}\\`;
      }
    } else {
      if (ch === "/" && !inCharClass) {
        body += "\\/";
      } else {
        body += escapeLineBreak(ch) || ch;
      }
      if (ch === "[") inCharClass = true;
      else if (ch === "]") inCharClass = false;
    }
  }

  return `/${body}/${flags}${inCharClass ? "\\" : ""}`;
}

function readQuantifier(pattern: string, start: number): {
  kind: "none" | "unbounded" | "bounded";
  end: number;
} {
  const ch = pattern[start];
  if (ch === "+" || ch === "*") {
    let end = start + 1;
    if (pattern[end] === "?") end++;
    return { kind: "unbounded", end };
  }
  if (ch === "{") {
    const rest = pattern.slice(start);
    const match = rest.match(/^\{(\d+)(?:,(\d*))?\}\??/);
    if (match) {
      const min = Number.parseInt(match[1], 10);
      const hasComma = match[0].includes(",");
      const maxStr = match[2];
      const max = maxStr ? Number.parseInt(maxStr, 10) : Infinity;
      const isLarge = hasComma ? max > 1 : min > 1;
      return {
        kind: isLarge ? "unbounded" : "bounded",
        end: start + match[0].length,
      };
    }
  }
  return { kind: "none", end: start };
}

/**
 * Performs static structural analysis to flag obvious catastrophic
 * backtracking / ReDoS risks before a rule runs on long narrative messages.
 */
export function detectRedosRisks(pattern: string): RedosRisk[] {
  const risks: RedosRisk[] = [];
  const seen = new Set<string>();
  const addRisk = (risk: RedosRisk) => {
    const key = `${risk.code}:${risk.snippet}`;
    if (!seen.has(key)) {
      seen.add(key);
      risks.push(risk);
    }
  };

  interface GroupFrame {
    start: number;
    hasInnerQuantifier: boolean;
    hasBackref: boolean;
    branches: string[];
    currentBranchStart: number;
  }

  const stack: GroupFrame[] = [];
  let inCharClass = false;

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      const next = pattern[i + 1];
      if (!inCharClass && next && next >= "1" && next <= "9") {
        if (stack.length > 0) {
          stack[stack.length - 1].hasBackref = true;
        }
        const quant = readQuantifier(pattern, i + 2);
        if (quant.kind === "unbounded") {
          addRisk({
            code: "BACKREFERENCE_LOOP",
            message:
              "Quantified backreference can cause severe backtracking.",
            snippet: pattern.slice(i, quant.end),
          });
        }
      }
      i++;
      continue;
    }

    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }

    if (ch === "[") {
      inCharClass = true;
      continue;
    }

    if (ch === "(") {
      let bodyStart = i + 1;
      if (pattern[bodyStart] === "?") {
        if (pattern[bodyStart + 1] === ":") bodyStart += 2;
        else if (
          pattern[bodyStart + 1] === "=" ||
          pattern[bodyStart + 1] === "!"
        ) {
          bodyStart += 2;
        } else if (
          pattern[bodyStart + 1] === "<" &&
          (pattern[bodyStart + 2] === "=" || pattern[bodyStart + 2] === "!")
        ) {
          bodyStart += 3;
        } else if (pattern[bodyStart + 1] === "<") {
          const closeAngle = pattern.indexOf(">", bodyStart + 2);
          if (closeAngle > 0) bodyStart = closeAngle + 1;
        }
      }
      stack.push({
        start: i,
        hasInnerQuantifier: false,
        hasBackref: false,
        branches: [],
        currentBranchStart: bodyStart,
      });
      continue;
    }

    if (ch === "|" && stack.length > 0) {
      const top = stack[stack.length - 1];
      top.branches.push(pattern.slice(top.currentBranchStart, i));
      top.currentBranchStart = i + 1;
      continue;
    }

    if (ch === ")" && stack.length > 0) {
      const frame = stack.pop()!;
      frame.branches.push(pattern.slice(frame.currentBranchStart, i));
      const quant = readQuantifier(pattern, i + 1);
      const snippet = pattern.slice(frame.start, quant.end);

      if (quant.kind === "unbounded") {
        if (frame.hasInnerQuantifier) {
          addRisk({
            code: "NESTED_QUANTIFIER",
            message:
              "Nested quantifier group can trigger exponential backtracking (ReDoS).",
            snippet,
          });
        }
        if (frame.hasBackref) {
          addRisk({
            code: "BACKREFERENCE_LOOP",
            message:
              "Backreference inside a repeated group can cause severe backtracking.",
            snippet,
          });
        }
        if (frame.branches.length > 1) {
          const nonEmpty = frame.branches.map((b) => b.trim()).filter(Boolean);
          let overlaps = false;
          for (let a = 0; a < nonEmpty.length && !overlaps; a++) {
            for (let b = a + 1; b < nonEmpty.length && !overlaps; b++) {
              const x = nonEmpty[a];
              const y = nonEmpty[b];
              if (
                x === y ||
                x.startsWith(y) ||
                y.startsWith(x) ||
                (x === "\\w" && y === "\\d") ||
                (x === "\\d" && y === "\\w") ||
                x === "." ||
                y === "."
              ) {
                overlaps = true;
              }
            }
          }
          if (overlaps) {
            addRisk({
              code: "OVERLAPPING_ALTERNATION",
              message:
                "Overlapping alternation branches inside a repeated group risk catastrophic backtracking.",
              snippet,
            });
          }
        }
        if (stack.length > 0) {
          stack[stack.length - 1].hasInnerQuantifier = true;
        }
      } else if (frame.hasInnerQuantifier && stack.length > 0) {
        stack[stack.length - 1].hasInnerQuantifier = true;
      }

      if (quant.end > i + 1) {
        i = quant.end - 1;
      }
      continue;
    }

    if (stack.length > 0 && (ch === "+" || ch === "*" || ch === "{")) {
      const quant = readQuantifier(pattern, i);
      if (quant.kind === "unbounded") {
        stack[stack.length - 1].hasInnerQuantifier = true;
      }
    }
  }

  // Detect adjacent unbounded greedy wildcard pairs like `.*.*`, `.+.+`, `\s*\s*`, `\w+\w+`.
  const adjacentWildcardRe =
    /(\.\*|\.\+|\\s\*|\\s\+|\\w\*|\\w\+|\\d\*|\\d\+)\1/g;
  let adjMatch: RegExpExecArray | null;
  while ((adjMatch = adjacentWildcardRe.exec(pattern)) !== null) {
    addRisk({
      code: "ADJACENT_WILDCARD_QUANTIFIERS",
      message:
        "Adjacent identical greedy quantifiers can cause quadratic/super-linear backtracking.",
      snippet: adjMatch[0],
    });
  }

  return risks;
}

/**
 * Validates a Rubii regex expression (`/pattern/flags`): checks structure,
 * pattern length <= 65536, flags subset of `gimsu`, native RegExp syntax,
 * and static ReDoS risks.
 */
export function validateRubiiRegex(
  expression: string,
  options: { allowBarePattern?: boolean } = {}
): RegexValidationResult {
  const parsed = parseRubiiRegex(expression, options);
  const errors: Array<{ code: string; message: string }> = [];
  const warnings: Array<{ code: string; message: string }> = [];

  if (!parsed.valid) {
    errors.push({
      code: parsed.errorCode ?? "REGEX_EXPRESSION_INVALID",
      message: parsed.errorMessage ?? "Invalid Rubii regex expression.",
    });
    return {
      valid: false,
      parsed,
      errors,
      warnings,
      redosRisks: [],
    };
  }

  try {
    // Compile only (never executed on author input here).
    new RegExp(parsed.pattern, parsed.flags);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    errors.push({
      code: "REGEX_SYNTAX_INVALID",
      message: `Invalid JavaScript regular expression syntax: ${detail}`,
    });
    return {
      valid: false,
      parsed,
      errors,
      warnings,
      redosRisks: [],
    };
  }

  const redosRisks = detectRedosRisks(parsed.pattern);
  for (const risk of redosRisks) {
    warnings.push({
      code: `REDOS_${risk.code}`,
      message: `${risk.message} (${risk.snippet})`,
    });
  }

  return {
    valid: true,
    parsed,
    errors,
    warnings,
    redosRisks,
  };
}

export function ruleAppliesToContext(
  rule: Pick<RubiiRegexRule, "enabled" | "scope" | "applyTo">,
  role?: MessageRole,
  scope?: RegexScope
): boolean {
  if (!rule.enabled) return false;
  if (scope && rule.scope !== scope) return false;
  if (role && rule.applyTo !== "all" && rule.applyTo !== role) return false;
  return true;
}

/**
 * Locally tests a Rubii regex rule against sample text with safety guards
 * for input length and ReDoS warnings.
 */
export function testRubiiRegex(
  rule: Pick<
    RubiiRegexRule,
    "expression" | "replacement" | "scope" | "applyTo" | "enabled"
  >,
  inputText: string,
  options: RegexTestOptions = {}
): RegexTestResult {
  const started = performance.now();
  const {
    role,
    scope,
    maxInputLength = DEFAULT_MAX_TEST_INPUT_LENGTH,
    allowHighRisk = false,
  } = options;

  const validation = validateRubiiRegex(rule.expression);
  if (!validation.valid) {
    return {
      ok: false,
      applied: false,
      output: inputText,
      matchCount: 0,
      matches: [],
      errors: validation.errors,
      warnings: validation.warnings,
      redosRisks: validation.redosRisks,
      durationMs: performance.now() - started,
    };
  }

  if (inputText.length > maxInputLength) {
    return {
      ok: false,
      applied: false,
      output: inputText,
      matchCount: 0,
      matches: [],
      errors: [
        {
          code: "TEST_INPUT_TOO_LARGE",
          message: `Test input exceeds local safety cap of ${maxInputLength} characters.`,
        },
      ],
      warnings: validation.warnings,
      redosRisks: validation.redosRisks,
      durationMs: performance.now() - started,
    };
  }

  if (validation.redosRisks.length > 0 && !allowHighRisk) {
    return {
      ok: false,
      applied: false,
      output: inputText,
      matchCount: 0,
      matches: [],
      errors: [
        {
          code: "REDOS_BLOCKED_IN_TEST",
          message:
            "Execution paused due to detected backtracking/ReDoS risk. Simplify the pattern or pass allowHighRisk: true on tiny inputs.",
        },
      ],
      warnings: validation.warnings,
      redosRisks: validation.redosRisks,
      durationMs: performance.now() - started,
    };
  }

  if (!ruleAppliesToContext(rule, role, scope)) {
    return {
      ok: true,
      applied: false,
      output: inputText,
      matchCount: 0,
      matches: [],
      errors: [],
      warnings: validation.warnings,
      redosRisks: validation.redosRisks,
      durationMs: performance.now() - started,
    };
  }

  const { pattern, flags } = validation.parsed;
  const matches: RegexMatchDetail[] = [];

  const inspectRe = new RegExp(pattern, flags);
  if (flags.includes("g")) {
    let m: RegExpExecArray | null;
    while ((m = inspectRe.exec(inputText)) !== null) {
      if (matches.length < MAX_RECORDED_MATCHES) {
        matches.push({
          match: m[0],
          index: m.index,
          groups: m.slice(1).map((g) => g ?? ""),
        });
      }
      if (m[0].length === 0) {
        inspectRe.lastIndex++;
      }
    }
  } else {
    const m = inspectRe.exec(inputText);
    if (m) {
      matches.push({
        match: m[0],
        index: m.index,
        groups: m.slice(1).map((g) => g ?? ""),
      });
    }
  }

  const replaceRe = new RegExp(pattern, flags);
  const output = inputText.replace(replaceRe, rule.replacement);

  return {
    ok: true,
    applied: true,
    output,
    matchCount: matches.length,
    matches,
    errors: [],
    warnings: validation.warnings,
    redosRisks: validation.redosRisks,
    durationMs: performance.now() - started,
  };
}

/**
 * Applies a sequence of Rubii regex rules in order for a given message role
 * and scope (`raw` or `displayed`).
 */
export function applyRubiiRegexRules(
  rules: RubiiRegexRule[],
  inputText: string,
  options: RegexTestOptions = {}
): {
  output: string;
  steps: RegexPipelineStep[];
  errors: Array<{ ruleId: string; code: string; message: string }>;
} {
  let current = inputText;
  const steps: RegexPipelineStep[] = [];
  const errors: Array<{ ruleId: string; code: string; message: string }> = [];

  for (const rule of rules) {
    const res = testRubiiRegex(rule, current, options);
    if (!res.ok) {
      for (const err of res.errors) {
        errors.push({ ruleId: rule.id, code: err.code, message: err.message });
      }
      steps.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        matchCount: 0,
        output: current,
      });
      continue;
    }
    if (res.applied) {
      current = res.output;
    }
    steps.push({
      ruleId: rule.id,
      ruleName: rule.name,
      applied: res.applied,
      matchCount: res.matchCount,
      output: current,
    });
  }

  return { output: current, steps, errors };
}
