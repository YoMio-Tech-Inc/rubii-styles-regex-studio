#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  auditTemplateBundle,
  listTemplates,
  renderTemplate,
  sanitizeCss,
  sanitizeHtml,
  testRubiiRegex,
  validateRubiiRegex,
} from "./index.js";
import type { MessageApplyTo, MessageRole, RegexScope, TemplateId } from "./types.js";

function usage(): string {
  return [
    "Rubii Styles & Regex Studio CLI",
    "Web Studio: https://rubii.ai/tools/status-bar-studio",
    "",
    "Commands:",
    "  list",
    "  render <template-id> [--accent #hex] [--title text] [--badge text] [--apply-to all|character|user] [--json]",
    "  validate-regex <expression>",
    "  test-regex <expression> <replacement> <text> [--scope raw|displayed] [--apply-to all|character|user] [--role character|user]",
    "  sanitize-html <html-or-@file>",
    "  sanitize-css <css-or-@file>",
    "  audit <template-id>",
  ].join("\n");
}

function readArgOrFile(arg: string): string {
  if (arg.startsWith("@")) {
    return readFileSync(arg.slice(1), "utf8");
  }
  return arg;
}

function parseFlags(args: string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }
  return flags;
}

function main(argv: string[]): number {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") {
    console.log(usage());
    return 0;
  }

  switch (command) {
    case "list": {
      const templates = listTemplates().map((tpl) => ({
        id: tpl.id,
        name: tpl.name,
        localizedName: tpl.localizedName,
        tag: `<${tpl.tagName}>`,
        accentColor: tpl.defaultAccentColor,
      }));
      console.log(JSON.stringify(templates, null, 2));
      return 0;
    }

    case "render": {
      const id = rest[0] as TemplateId | undefined;
      if (!id) {
        console.error("Missing <template-id>. Run `list` to view available templates.");
        return 1;
      }
      const flags = parseFlags(rest.slice(1));
      const bundle = renderTemplate(id, {
        accentColor: typeof flags.accent === "string" ? flags.accent : undefined,
        title: typeof flags.title === "string" ? flags.title : undefined,
        badge: typeof flags.badge === "string" ? flags.badge : undefined,
        applyTo:
          typeof flags["apply-to"] === "string"
            ? (flags["apply-to"] as MessageApplyTo)
            : undefined,
      });
      if (flags.json) {
        console.log(JSON.stringify(bundle, null, 2));
      } else {
        console.log(`=== ${bundle.name} (${bundle.localizedName}) <${bundle.tagName}> ===\n`);
        console.log("--- HTML Template ---\n" + bundle.htmlTemplate + "\n");
        console.log("--- Global CSS ---\n" + bundle.globalCss + "\n");
        console.log("--- Regex Rules ---\n" + JSON.stringify(bundle.regexRules, null, 2) + "\n");
        console.log("--- AI Prompt Snippet ---\n" + bundle.promptSnippet);
      }
      return 0;
    }

    case "validate-regex": {
      const expression = rest[0];
      if (!expression) {
        console.error("Missing <expression>, e.g. '/\\[(\\d+\\/\\d+)\\]/g'");
        return 1;
      }
      const result = validateRubiiRegex(expression);
      console.log(JSON.stringify(result, null, 2));
      return result.valid ? 0 : 1;
    }

    case "test-regex": {
      const [expression, replacement, inputText, ...extra] = rest;
      if (!expression || replacement === undefined || inputText === undefined) {
        console.error("Usage: test-regex <expression> <replacement> <text>");
        return 1;
      }
      const flags = parseFlags(extra);
      const scope = (
        typeof flags.scope === "string" ? flags.scope : "displayed"
      ) as RegexScope;
      const applyTo = (
        typeof flags["apply-to"] === "string" ? flags["apply-to"] : "all"
      ) as MessageApplyTo;
      const role =
        typeof flags.role === "string" ? (flags.role as MessageRole) : undefined;
      const res = testRubiiRegex(
        {
          expression,
          replacement,
          scope,
          applyTo,
          enabled: true,
        },
        readArgOrFile(inputText),
        { role, scope }
      );
      console.log(JSON.stringify(res, null, 2));
      return res.ok ? 0 : 1;
    }

    case "sanitize-html": {
      const input = rest[0];
      if (!input) {
        console.error("Missing <html-or-@file>.");
        return 1;
      }
      const res = sanitizeHtml(readArgOrFile(input));
      console.log(JSON.stringify(res, null, 2));
      return res.safe ? 0 : 1;
    }

    case "sanitize-css": {
      const input = rest[0];
      if (!input) {
        console.error("Missing <css-or-@file>.");
        return 1;
      }
      const res = sanitizeCss(readArgOrFile(input));
      console.log(JSON.stringify(res, null, 2));
      return res.safe ? 0 : 1;
    }

    case "audit": {
      const id = rest[0] as TemplateId | undefined;
      if (!id) {
        console.error("Missing <template-id>.");
        return 1;
      }
      const bundle = renderTemplate(id);
      const audit = auditTemplateBundle(bundle);
      console.log(JSON.stringify(audit, null, 2));
      return audit.safe ? 0 : 1;
    }

    default:
      console.error(`Unknown command "${command}".\n\n${usage()}`);
      return 1;
  }
}

process.exitCode = main(process.argv.slice(2));
