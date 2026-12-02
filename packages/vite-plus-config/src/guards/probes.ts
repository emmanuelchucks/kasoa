import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

export interface LintRuleProbe {
  /** Repo-relative path where the temporary probe file is written. */
  readonly file: string;
  /** Source code written to the probe file. */
  readonly source: string;
  /** Rule names (for example `"no-restricted-imports"`, `"react/rules-of-hooks"`, or `"kasoa/whole-env"`) that must fire. */
  readonly fires: readonly string[];
  /** Rule names that must not fire on this probe. */
  readonly silent?: readonly string[];
}

export interface CheckRuleProbesOptions {
  /** Repository root on disk. */
  readonly root: string;
  /** Probes to write, lint together, and remove. */
  readonly probes: readonly LintRuleProbe[];
  /** Path to the `vp` binary (defaults to `<root>/node_modules/.bin/vp`). */
  readonly vpPath?: string;
}

export interface OxlintDiagnostic {
  readonly code: string;
  readonly filename: string;
  readonly message: string;
}

export interface RuleProbesResult {
  readonly problems: readonly string[];
  readonly probesChecked: number;
  readonly ok: boolean;
}

const pluginNamespaceAliases = new Map([["react-hooks", "react"]]);

/** Converts an Oxlint JSON diagnostic code (for example `eslint(no-console)` or `react-hooks(rules-of-hooks)`) into its configured rule name. */
export function normalizeOxlintRuleCode(code: string): string {
  const match = /^(?<plugin>[\w-]+)\((?<rule>[^)]+)\)$/u.exec(code);
  const plugin = match?.groups?.plugin;
  const rule = match?.groups?.rule;
  if (plugin === undefined || rule === undefined) return code;
  if (plugin === "eslint") return rule;
  const namespace = pluginNamespaceAliases.get(plugin) ?? plugin;
  return `${namespace}/${rule}`;
}

function toDiagnostic(entry: unknown): OxlintDiagnostic | undefined {
  if (typeof entry !== "object" || entry === null) return undefined;
  if (!("code" in entry) || !("filename" in entry)) return undefined;
  const { code, filename } = entry;
  if (typeof code !== "string" || typeof filename !== "string") return undefined;
  const message = "message" in entry && typeof entry.message === "string" ? entry.message : "";
  return { code, filename, message };
}

/** Parses `vp lint --format json` output into structured diagnostics. */
export function parseOxlintJsonDiagnostics(stdout: string): OxlintDiagnostic[] {
  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");
  if (start === -1 || end < start) return [];
  const parsed: unknown = JSON.parse(stdout.slice(start, end + 1));
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("diagnostics" in parsed) ||
    !Array.isArray(parsed.diagnostics)
  ) {
    return [];
  }
  const items: readonly unknown[] = parsed.diagnostics;
  return items.flatMap((entry) => {
    const diagnostic = toDiagnostic(entry);
    return diagnostic === undefined ? [] : [diagnostic];
  });
}

function collectMissingAncestors(root: string, filePath: string): string[] {
  const missing: string[] = [];
  let current = dirname(filePath);
  const prefix = `${root}${sep}`;
  while (current !== root && current.startsWith(prefix) && !existsSync(current)) {
    missing.push(current);
    current = dirname(current);
  }
  return missing;
}

function recordMissingDirs(root: string, fullPath: string, createdDirs: Set<string>): void {
  for (const dir of collectMissingAncestors(root, fullPath)) {
    createdDirs.add(dir);
  }
}

function resolveContainedPath(root: string, relativeFile: string): string {
  const fullPath = resolve(root, relativeFile);
  if (!fullPath.startsWith(`${root}${sep}`)) {
    throw new Error(`Probe file must stay inside repository root: ${relativeFile}`);
  }
  return fullPath;
}

function evaluateProbe(probe: LintRuleProbe, diagnostics: readonly OxlintDiagnostic[]): string[] {
  const normalizedFile = probe.file.replaceAll("\\", "/");
  const fired = new Set(
    diagnostics
      .filter((diagnostic) => {
        const name = diagnostic.filename.replaceAll("\\", "/");
        return name === normalizedFile || name.endsWith(`/${normalizedFile}`);
      })
      .map((diagnostic) => normalizeOxlintRuleCode(diagnostic.code)),
  );
  const summary = [...fired].join(", ") || "nothing";
  return [
    ...probe.fires
      .filter((expected) => !fired.has(expected))
      .map((expected) => `${probe.file}: expected ${expected}, got ${summary}`),
    ...(probe.silent ?? [])
      .filter((forbidden) => fired.has(forbidden))
      .map((forbidden) => `${probe.file}: ${forbidden} fired where it shouldn't`),
  ];
}

function validateProbeFiles(root: string, probes: readonly LintRuleProbe[]): string[] {
  const seen = new Set<string>();
  return probes.map((probe) => {
    const fullPath = resolveContainedPath(root, probe.file);
    if (seen.has(fullPath)) {
      throw new Error(`Duplicate probe file path: ${probe.file}`);
    }
    seen.add(fullPath);
    return fullPath;
  });
}

/**
 * Writes throwaway probe files, runs `vp lint --format json` across them, asserts that every
 * rule listed in `fires` triggers and every rule in `silent` stays quiet, and removes all
 * temporary files and created directories in `finally`.
 */
export function checkRuleProbes(options: CheckRuleProbesOptions): RuleProbesResult {
  if (options.probes.length === 0) {
    return { problems: [], probesChecked: 0, ok: true };
  }

  const root = resolve(options.root);
  const vpPath = options.vpPath ?? join(root, "node_modules/.bin/vp");
  const targetPaths = validateProbeFiles(root, options.probes);
  const createdDirs = new Set<string>();
  const writtenFiles: string[] = [];

  try {
    for (const [index, probe] of options.probes.entries()) {
      const fullPath = targetPaths[index];
      if (fullPath === undefined) continue;
      recordMissingDirs(root, fullPath, createdDirs);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, probe.source, { flag: "wx" });
      writtenFiles.push(fullPath);
    }

    const result = spawnSync(
      vpPath,
      ["lint", "--format", "json", ...options.probes.map((probe) => probe.file)],
      { cwd: root, encoding: "utf8" },
    );
    if (result.error !== undefined) {
      throw result.error;
    }

    let diagnostics: OxlintDiagnostic[];
    try {
      if (!result.stdout.includes("{")) {
        throw new Error("missing JSON payload");
      }
      diagnostics = parseOxlintJsonDiagnostics(result.stdout);
    } catch (error) {
      throw new Error(
        `vp lint did not produce valid JSON output (exit ${String(result.status)}):\n${result.stderr || result.stdout}`,
        { cause: error },
      );
    }

    const problems = options.probes.flatMap((probe) => evaluateProbe(probe, diagnostics));
    return { problems, probesChecked: options.probes.length, ok: problems.length === 0 };
  } finally {
    for (const file of writtenFiles) {
      rmSync(file, { force: true });
    }
    for (const dir of [...createdDirs].toSorted((left, right) => right.length - left.length)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
