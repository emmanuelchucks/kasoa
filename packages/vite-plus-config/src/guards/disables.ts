import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDirective } from "../lint/plugin/rules/disable-reason.ts";

export interface DisableFinding {
  readonly file: string;
  readonly rule: string;
  readonly reason: string;
}

export interface DisableAllowEntry {
  readonly file: string;
  readonly rule: string;
  readonly reason?: string;
}

export interface CheckDisablesOptions {
  /** Repository root on disk. */
  readonly root: string;
  /** Glob patterns of files to inspect, relative to `root`. */
  readonly files: readonly string[];
  /** Glob patterns excluded from inspection. */
  readonly exclude?: readonly string[];
  /** Exact allowlist of permitted suppressions. */
  readonly allow: readonly DisableAllowEntry[];
  /** Require each allowlist entry's `reason` to match the comment's reason (default: false). */
  readonly matchReason?: boolean;
  /** Additional suppressions collected outside source files (for example, config loosenings). */
  readonly extraFound?: readonly DisableFinding[];
}

export interface DisablesCheckResult {
  readonly found: readonly DisableFinding[];
  readonly unlisted: readonly DisableFinding[];
  readonly stale: readonly DisableAllowEntry[];
  readonly ok: boolean;
}

// A directive opens a comment; inside a string literal it doesn't start after comment delimiters.
const disableComment =
  /(?:^|[\s:;,(){}])(?:\/\/|\/\*)\s*(?<text>(?:oxlint|eslint)-disable[^\n]*?)\s*(?:\*\/|$)/gmu;
const tsComment =
  /(?:^|[\s:;,(){}])(?:\/\/|\/\*)\s*(?<rule>@ts-(?:expect-error|ignore))\b(?<reason>[^\n]*?)\s*(?:\*\/|$)/gmu;
const noMemo = /(?<quote>["'])use\sno\smemo\k<quote>/gu;
const unknownCast = /\bas\s+unknown\s+as\b/gu;

/** Finds lint disables, TS suppression comments, `"use no memo"`, and `as unknown as` in source. */
export function findDisablesInSource(file: string, source: string): DisableFinding[] {
  const found: DisableFinding[] = [];
  for (const match of source.matchAll(disableComment)) {
    const parsed = parseDirective(match.groups?.text ?? "");
    if (parsed === undefined || parsed.kind === "enable") continue;
    const rules = parsed.rules.length > 0 ? parsed.rules : ["*"];
    for (const rule of rules) {
      found.push({ file, rule, reason: parsed.reason });
    }
  }
  for (const match of source.matchAll(tsComment)) {
    const rule = match.groups?.rule ?? "@ts-expect-error";
    const reason = (match.groups?.reason ?? "").replace(/^\s*(?:--|:)?\s*/u, "").trim();
    found.push({ file, rule, reason });
  }
  for (const _ of source.matchAll(noMemo)) {
    found.push({ file, rule: "use-no-memo", reason: "" });
  }
  for (const _ of source.matchAll(unknownCast)) {
    found.push({ file, rule: "as-unknown-as", reason: "" });
  }
  return found;
}

function keyOf(
  entry: { file: string; rule: string; reason?: string },
  matchReason: boolean,
): string {
  if (!matchReason || entry.reason === undefined || entry.reason === "") {
    return `${entry.file}\0${entry.rule}`;
  }
  return `${entry.file}\0${entry.rule}\0${entry.reason}`;
}

/**
 * Checks that every suppression in the matched files appears in `allow` and every `allow` entry
 * still exists (exact multiset match).
 */
export function checkDisables(options: CheckDisablesOptions): DisablesCheckResult {
  const matchReason = options.matchReason ?? false;
  const matchedFiles = globSync([...options.files], {
    cwd: options.root,
    exclude: [...(options.exclude ?? [])],
  }).map((file) => file.replaceAll("\\", "/"));

  const found: DisableFinding[] = [
    ...matchedFiles.flatMap((file) =>
      findDisablesInSource(file, readFileSync(join(options.root, file), "utf8")),
    ),
    ...(options.extraFound ?? []),
  ];

  const allowCounts = new Map<string, number>();
  for (const entry of options.allow) {
    const key = keyOf(entry, matchReason);
    allowCounts.set(key, (allowCounts.get(key) ?? 0) + 1);
  }

  const unlisted: DisableFinding[] = [];
  const remainingAllow = new Map(allowCounts);
  for (const finding of found) {
    const key = keyOf(finding, matchReason);
    const count = remainingAllow.get(key) ?? 0;
    if (count > 0) {
      remainingAllow.set(key, count - 1);
    } else {
      unlisted.push(finding);
    }
  }

  const foundCounts = new Map<string, number>();
  for (const finding of found) {
    const key = keyOf(finding, matchReason);
    foundCounts.set(key, (foundCounts.get(key) ?? 0) + 1);
  }

  const stale: DisableAllowEntry[] = [];
  const remainingFound = new Map(foundCounts);
  for (const entry of options.allow) {
    const key = keyOf(entry, matchReason);
    const count = remainingFound.get(key) ?? 0;
    if (count > 0) {
      remainingFound.set(key, count - 1);
    } else {
      stale.push(entry);
    }
  }

  return {
    found,
    unlisted,
    stale,
    ok: unlisted.length === 0 && stale.length === 0,
  };
}
