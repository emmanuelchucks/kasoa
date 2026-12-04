import { globSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

export interface ReactCompilerLocation {
  readonly start: {
    readonly line: number;
    readonly column?: number;
  };
}

/** Structural subset of `babel-plugin-react-compiler`'s `LoggerEvent`. */
export type ReactCompilerLogEvent =
  | {
      readonly kind: "CompileError";
      readonly fnLoc?: ReactCompilerLocation | null;
      readonly detail: { readonly reason: string };
    }
  | {
      readonly kind: "CompileSkip";
      readonly fnLoc?: ReactCompilerLocation | null;
      readonly loc?: ReactCompilerLocation | null;
      readonly reason: string;
    }
  | {
      readonly kind: "PipelineError";
      readonly fnLoc?: ReactCompilerLocation | null;
      readonly data: string;
    }
  | {
      readonly kind: string;
      readonly fnLoc?: ReactCompilerLocation | null;
    };

export interface ReactCompilerLoggerOption {
  readonly logger: {
    readonly logEvent: (filename: string | null, event: ReactCompilerLogEvent) => void;
  };
}

export interface ReactCompilerSkip {
  readonly line: number;
  readonly kind: string;
  readonly reason: string;
}

export interface CollectReactCompilerSkipsOptions {
  /** Allow `"use no memo"` / `"use no forget"` only when a linked issue URL is on the same line (default: true). */
  readonly allowOptOutWithIssueUrl?: boolean;
}

export interface ReactCompilerCompiledFile {
  readonly file: string;
  readonly code: string;
  readonly ast: unknown;
}

export interface CheckReactCompilerOptions extends CollectReactCompilerSkipsOptions {
  /** Repository root on disk. */
  readonly root: string;
  /** App directory used as Babel's `cwd` and package resolution root (defaults to `root`). */
  readonly cwd?: string;
  /** Glob patterns of files to compile, relative to `root`. */
  readonly files: readonly string[];
  /** Glob patterns excluded from compilation. */
  readonly exclude?: readonly string[];
  /**
   * Babel preset name to resolve from `cwd` and pass `"react-compiler": { logger }` to
   * (default: `"babel-preset-expo"`). Ignored when `buildBabelOptions` is provided.
   */
  readonly preset?: string;
  /** Extra options merged into `preset` alongside `"react-compiler"`. */
  readonly presetOptions?: Readonly<Record<string, unknown>>;
  /** Custom Babel options builder for non-Expo setups (for example, `babel-plugin-react-compiler`). */
  readonly buildBabelOptions?: (
    file: string,
    logger: ReactCompilerLoggerOption,
  ) => Record<string, unknown>;
  /** Skip `.ts` files that don't mention a React hook (`use[A-Z]`) for speed (default: false). */
  readonly onlyReactFiles?: boolean;
  /** Optional hook invoked after each file compiles with its Babel AST so callers can reuse the single compile pass. */
  readonly onFile?: (compiled: ReactCompilerCompiledFile) => void | Promise<void>;
}

export interface ReactCompilerFileSkip extends ReactCompilerSkip {
  readonly file: string;
}

export interface ReactCompilerCheckResult {
  readonly filesChecked: number;
  readonly skips: readonly ReactCompilerFileSkip[];
  readonly ok: boolean;
}

const FAILURE_KINDS = new Set(["CompileError", "CompileSkip", "PipelineError"]);
const OPT_OUT_DIRECTIVE = /(?<quote>["'])use no (?:memo|forget)\k<quote>/u;
const LINKED_ISSUE_URL = /https:\/\/\S+\/issues\/\d+/u;

/** Creates a `react-compiler` logger option that collects failure/skip events into `events`. */
export function createReactCompilerLogger(
  events: ReactCompilerLogEvent[],
): ReactCompilerLoggerOption {
  return {
    logger: {
      logEvent: (_filename, event) => {
        if (FAILURE_KINDS.has(event.kind)) events.push(event);
      },
    },
  };
}

function directiveLineOf(event: ReactCompilerLogEvent, lines: readonly string[]): string {
  if (
    event.kind !== "CompileSkip" ||
    !("loc" in event) ||
    event.loc === null ||
    event.loc === undefined
  ) {
    return "";
  }
  return lines[event.loc.start.line - 1] ?? "";
}

function reasonOf(event: ReactCompilerLogEvent, line: string): string {
  if (OPT_OUT_DIRECTIVE.test(line)) return "an opt-out without a linked issue";
  if (event.kind === "CompileError" && "detail" in event) return event.detail.reason;
  if (event.kind === "CompileSkip" && "reason" in event) return event.reason;
  if (event.kind === "PipelineError" && "data" in event) return event.data;
  return event.kind;
}

/** Turns collected React Compiler logger events into actionable skips/errors for a source file. */
export function collectReactCompilerSkips(
  code: string,
  events: readonly ReactCompilerLogEvent[],
  options: CollectReactCompilerSkipsOptions = {},
): ReactCompilerSkip[] {
  const allowOptOutWithIssueUrl = options.allowOptOutWithIssueUrl ?? true;
  const lines = code.split("\n");
  const skips: ReactCompilerSkip[] = [];

  for (const event of events) {
    if (!FAILURE_KINDS.has(event.kind)) continue;
    const lineText = directiveLineOf(event, lines);
    if (
      allowOptOutWithIssueUrl &&
      OPT_OUT_DIRECTIVE.test(lineText) &&
      LINKED_ISSUE_URL.test(lineText)
    ) {
      continue;
    }
    const line = event.fnLoc?.start.line ?? 0;
    skips.push({
      line,
      kind: event.kind,
      reason: reasonOf(event, lineText),
    });
  }

  return skips;
}

interface BabelModule {
  readonly transformAsync: (code: string, options: Record<string, unknown>) => Promise<unknown>;
}

function isBabelModule(value: unknown): value is BabelModule {
  return (
    typeof value === "object" &&
    value !== null &&
    "transformAsync" in value &&
    typeof value.transformAsync === "function"
  );
}

function loadBabel(cwd: string): {
  babel: BabelModule;
  resolveFromCwd: (specifier: string) => string;
} {
  const requireFromCwd = createRequire(join(cwd, "package.json"));
  let loaded: unknown;
  try {
    loaded = requireFromCwd("@babel/core");
  } catch (error) {
    throw new Error(`checkReactCompiler requires "@babel/core" installed under ${cwd}.`, {
      cause: error,
    });
  }
  if (!isBabelModule(loaded)) {
    throw new Error(`Resolved "@babel/core" under ${cwd} does not export transformAsync.`);
  }
  return {
    babel: loaded,
    resolveFromCwd: (specifier: string) => requireFromCwd.resolve(specifier),
  };
}

/**
 * Compiles matched files through the consumer's installed `@babel/core` with a React Compiler
 * logger and reports any component or hook the compiler skipped or failed to compile.
 */
export async function checkReactCompiler(
  options: CheckReactCompilerOptions,
): Promise<ReactCompilerCheckResult> {
  const cwd = options.cwd ?? options.root;
  const { babel, resolveFromCwd } = loadBabel(cwd);
  const presetName = options.preset ?? "babel-preset-expo";
  const resolvedPreset =
    options.buildBabelOptions === undefined ? resolveFromCwd(presetName) : undefined;

  const matched = globSync([...options.files], {
    cwd: options.root,
    exclude: [...(options.exclude ?? [])],
  }).map((file) => file.replaceAll("\\", "/"));

  const files =
    options.onlyReactFiles === true
      ? matched.filter(
          (file) =>
            file.endsWith(".tsx") ||
            file.endsWith(".jsx") ||
            /\buse[A-Z]/u.test(readFileSync(join(options.root, file), "utf8")),
        )
      : matched;

  const perFileSkips = await Promise.all(
    files.map(async (file): Promise<ReactCompilerFileSkip[]> => {
      const code = readFileSync(join(options.root, file), "utf8");
      const events: ReactCompilerLogEvent[] = [];
      const logger = createReactCompilerLogger(events);
      const babelOptions =
        options.buildBabelOptions === undefined
          ? {
              filename: join(options.root, file),
              cwd,
              babelrc: false,
              configFile: false,
              envName: "production",
              code: false,
              ast: options.onFile !== undefined,
              caller: {
                name: "metro",
                platform: /\.android\.tsx?$/u.test(file) ? "android" : "ios",
                isDev: false,
                supportsReactCompiler: true,
              },
              presets: [
                [
                  resolvedPreset,
                  {
                    ...options.presetOptions,
                    "react-compiler": logger,
                  },
                ],
              ],
            }
          : options.buildBabelOptions(file, logger);

      const result = await babel.transformAsync(code, babelOptions);
      if (options.onFile !== undefined) {
        const ast =
          typeof result === "object" && result !== null && "ast" in result ? result.ast : undefined;
        await options.onFile({ file, code, ast });
      }
      return collectReactCompilerSkips(code, events, options).map((skip) => ({
        file,
        line: skip.line,
        kind: skip.kind,
        reason: skip.reason,
      }));
    }),
  );

  const skips = perFileSkips.flat();
  return {
    filesChecked: files.length,
    skips,
    ok: skips.length === 0,
  };
}
