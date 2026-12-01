import type { OxlintOverride } from "vite-plus/lint";
import { matchesGlob } from "node:path";
import type { NameBan } from "../lint/plugin/rules/restricted-names.ts";
import {
  universalRestrictedImportPaths,
  universalRestrictedImportPatterns,
} from "../lint/rules/universal.ts";

export type { NameBan, ScopedNameBanOption } from "../lint/plugin/rules/restricted-names.ts";

/** Files a ban applies to; `excludeFiles` names the owners allowed to bypass it. */
export interface LintScope {
  readonly files: readonly string[];
  readonly excludeFiles?: readonly string[];
}

export interface RestrictedImportPath {
  readonly name: string;
  readonly importNames?: readonly string[];
  readonly allowImportNames?: readonly string[];
  readonly message?: string;
}

export interface RestrictedImportPattern {
  readonly group?: readonly string[];
  readonly regex?: string;
  readonly importNames?: readonly string[];
  readonly message?: string;
}

/** A scoped `no-restricted-imports` ban for per-file merging. */
export interface ScopedImportBan extends LintScope {
  readonly paths?: readonly RestrictedImportPath[];
  readonly patterns?: readonly RestrictedImportPattern[];
}

/** A scoped `kasoa/restricted-names` ban for per-file merging. */
export interface ScopedNameBan extends LintScope {
  readonly bans: readonly NameBan[];
}

/** Whether `file` falls inside `scope.files` and outside `scope.excludeFiles`. */
export function appliesToScope(scope: LintScope, file: string): boolean {
  return (
    scope.files.some((glob) => matchesGlob(file, glob)) &&
    !(scope.excludeFiles ?? []).some((glob) => matchesGlob(file, glob))
  );
}

/** Escapes glob metacharacters so a file path matches only itself in Oxlint overrides. */
export function escapeGlob(file: string): string {
  return file.replaceAll(/[[\]{}*?()!]/gu, "[$&]");
}

/**
 * Merges scoped bans into one Oxlint override per unique active set of bans.
 * Oxlint replaces an earlier override's rule options with a later matching override's,
 * so merging per file preserves every applicable ban on each file.
 */
export function mergeOverridesPerFile<Ban extends LintScope>(
  bans: readonly Ban[],
  files: readonly string[],
  buildRules: (matching: readonly Ban[]) => OxlintOverride["rules"],
): OxlintOverride[] {
  const groups = new Map<string, { bans: Ban[]; files: string[] }>();
  for (const file of files) {
    const matching = bans.filter((ban) => appliesToScope(ban, file));
    if (matching.length === 0) continue;
    const key = matching.map((ban) => bans.indexOf(ban)).join(",");
    const group = groups.get(key) ?? { bans: matching, files: [] };
    group.files.push(escapeGlob(file));
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    files: group.files,
    rules: buildRules(group.bans),
  }));
}

/**
 * Merges scoped `no-restricted-imports` bans per file while preserving Kasoa's default
 * `"vitest"` -> `"vite-plus/test"` restriction.
 */
export function mergeRestrictedImports(
  bans: readonly ScopedImportBan[],
  files: readonly string[],
): OxlintOverride[] {
  const basePaths = [...universalRestrictedImportPaths];
  const basePatterns = universalRestrictedImportPatterns.map(({ group, message }) => ({
    group: [...group],
    message,
  }));
  return mergeOverridesPerFile(bans, files, (matching) => {
    const paths = [
      ...basePaths,
      ...matching.flatMap(({ paths: each = [] }) =>
        each.map((entry) => ({
          name: entry.name,
          ...(entry.importNames === undefined ? {} : { importNames: [...entry.importNames] }),
          ...(entry.allowImportNames === undefined
            ? {}
            : { allowImportNames: [...entry.allowImportNames] }),
          ...(entry.message === undefined ? {} : { message: entry.message }),
        })),
      ),
    ];
    const patterns = [
      ...basePatterns,
      ...matching.flatMap(({ patterns: each = [] }) =>
        each.map((pattern) => ({
          ...(pattern.group === undefined ? {} : { group: [...pattern.group] }),
          ...(pattern.regex === undefined ? {} : { regex: pattern.regex }),
          ...(pattern.importNames === undefined ? {} : { importNames: [...pattern.importNames] }),
          ...(pattern.message === undefined ? {} : { message: pattern.message }),
        })),
      ),
    ];
    return {
      "no-restricted-imports": ["error", { paths, patterns }],
    };
  });
}

/** Merges scoped `kasoa/restricted-names` bans per file into Oxlint overrides. */
export function mergeRestrictedNames(
  bans: readonly ScopedNameBan[],
  files: readonly string[],
): OxlintOverride[] {
  return mergeOverridesPerFile(bans, files, (matching) => ({
    "kasoa/restricted-names": ["error", ...matching.flatMap((entry) => entry.bans)],
  }));
}
