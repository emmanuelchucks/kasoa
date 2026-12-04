import { globSync, readFileSync, statSync } from "node:fs";
import { dirname, join, matchesGlob, normalize } from "node:path";

export interface DocBudget {
  /** Globs selecting docs counted toward the budget (default: `["docs/**\/*.md"]`). */
  readonly files?: readonly string[];
  readonly maxFiles?: number;
  readonly maxLines?: number;
}

export interface CheckDocReferencesOptions {
  /** Globs selecting Markdown files to inspect (default: all `.md` files in `files`). */
  readonly docFiles?: readonly string[];
  /** Explicit top-level path prefixes treated as repo paths in backticks (defaults to folders present in `files`). */
  readonly repoPrefixes?: readonly string[];
  /** Also check `docs/<path>.md#anchor` references inside non-Markdown source files (default: false). */
  readonly scanCodeForDocs?: boolean;
  /** Explicit repo-relative file or folder paths (for example structural anchors named in lint messages) that must exist. */
  readonly anchorPaths?: readonly string[];
  /** Globs of non-Markdown files (supports `!` exclusions) to scan for concrete repo-rooted path references in strings or comments. */
  readonly pathReferenceFiles?: readonly string[];
  /** Generated or untracked paths treated as valid targets. */
  readonly ignorePaths?: readonly string[] | ((path: string) => boolean);
  /** Top-level folder names outside the repo that no file may reference (for example, local scratch dirs). */
  readonly forbiddenPrefixes?: readonly string[];
  /** Optional file and line count caps for docs. */
  readonly budget?: DocBudget;
}

export interface CheckRepoDocsOptions extends CheckDocReferencesOptions {
  /** Repository root on disk. */
  readonly root: string;
  /** Globs of repo files to index (default: all files under `root`). */
  readonly include?: readonly string[];
  /** Globs excluded from indexing (default: build/cache/git folders). */
  readonly exclude?: readonly string[];
}

export interface DocReferencesResult {
  readonly problems: readonly string[];
  readonly docFilesChecked: number;
  readonly ok: boolean;
}

const DEFAULT_EXCLUDE = [
  "**/node_modules/**",
  "**/.git/**",
  "**/dist/**",
  "**/dist-ssr/**",
  "**/.expo/**",
  "**/.wrangler/**",
  "**/.cloudflare/**",
];

const TEXT_FILE =
  /\.(?:md|mdx|ts|tsx|js|jsx|cjs|mjs|mts|cts|sql|json|jsonc|ya?ml|toml|css|html|patch|swift|kt|mm|sh)$/u;
const FILE_EXTENSION =
  /\.(?:[cm]?[jt]sx?|json|jsonc|md|mdx|sql|sh|toml|ya?ml|png|svg|kt|swift|plist|gradle)$/u;
const PATH_LIKE = /^[\w()[\]+-][\w.()[\]+-]*(?:\/[\w.()[\]+-]+)*\/?$/u;
const FENCED_CODE = /^\s*(?<fence>```|~~~)[\s\S]*?^\s*\k<fence>/gmu;
const MARKDOWN_LINK = /\]\((?!https?:|mailto:)(?<link>[^)\s#]*)(?:#(?<anchor>[^)\s]+))?\)/gu;
const DOC_LINK = /(?<![\w/.-])docs\/(?<path>[\w./-]+\.md)(?:#(?<anchor>[\w-]+))?/gu;
const BACKTICKED = /`(?<token>[^`\n]+)`/gu;
const OUTSIDE_PATH = /(?<![\w./@-])(?<path>(?<top>[a-z]+)\/[\w.-]+(?:\/[\w.-]*)*)/gu;
const CODE_REPO_PATH =
  /(?<![\w./@:-])(?<path>(?<top>[a-zA-Z][\w-]*)\/[^\s"'`(),;]+)(?=$|[\s"'`(),;])/gu;

/** A heading's anchor as GitHub makes it, from the heading's text. */
export function slugifyHeading(heading: string): string {
  return heading
    .replaceAll(/\[(?<text>[^\]]*)\]\([^)]*\)/gu, "$<text>")
    .replaceAll("`", "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replaceAll(/\s/gu, "-");
}

/** Every anchor a Markdown file's headings produce, skipping fenced code blocks. */
export function markdownAnchors(markdown: string): Set<string> {
  const made = new Set<string>();
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*(?:```|~~~)/u.test(line)) fenced = !fenced;
    const heading = fenced
      ? undefined
      : /^#{1,6}\s+(?<text>.+?)\s*#*\s*$/u.exec(line)?.groups?.text;
    if (heading === undefined) continue;
    const base = slugifyHeading(heading);
    let anchor = base;
    for (let repeat = 1; made.has(anchor); repeat += 1) {
      anchor = `${base}-${String(repeat)}`;
    }
    made.add(anchor);
  }
  return made;
}

function makeIgnorePredicate(
  ignorePaths: CheckDocReferencesOptions["ignorePaths"],
): (path: string) => boolean {
  if (ignorePaths === undefined) return () => false;
  if (typeof ignorePaths === "function") return ignorePaths;
  return (path) => ignorePaths.some((glob) => path === glob || matchesGlob(path, glob));
}

function targetExists(
  files: ReadonlyMap<string, string>,
  path: string,
  allowSuffix: boolean,
): boolean {
  for (const file of files.keys()) {
    if (file === path || file.startsWith(`${path}/`)) return true;
    if (allowSuffix && (file.endsWith(`/${path}`) || file.includes(`/${path}/`))) return true;
  }
  return false;
}

const LINE_SUFFIX = /:\d+(?:-\d+)?$/u;

function stripLineSuffix(token: string): string {
  return token.replace(LINE_SUFFIX, "").replace(/\/$/u, "");
}

interface PathTokenContext {
  readonly folders: ReadonlySet<string>;
  readonly top: ReadonlySet<string>;
  readonly explicitPrefixes: readonly string[] | undefined;
}

function isRepoPathToken(token: string, context: PathTokenContext): boolean {
  if (token.includes("*") || token.includes("<") || token.includes("{") || token.includes(" ")) {
    return false;
  }
  const cleaned = stripLineSuffix(token);
  if (!PATH_LIKE.test(cleaned) || cleaned.includes("..")) return false;
  if (context.explicitPrefixes !== undefined) {
    return (
      context.explicitPrefixes.some(
        (prefix) => cleaned.startsWith(prefix) && cleaned.length > prefix.length,
      ) &&
      (FILE_EXTENSION.test(cleaned) || token.endsWith("/"))
    );
  }
  if (!cleaned.includes("/")) return false;
  const [first = ""] = cleaned.split("/");
  return FILE_EXTENSION.test(cleaned) ? context.folders.has(first) : context.top.has(first);
}

function matchesGlobList(file: string, patterns: readonly string[]): boolean {
  let matched = false;
  for (const pattern of patterns) {
    if (pattern.startsWith("!")) {
      if (matchesGlob(file, pattern.slice(1))) matched = false;
    } else if (matchesGlob(file, pattern)) {
      matched = true;
    }
  }
  return matched;
}

function checkCodeRepoPaths(
  entry: { readonly file: string; readonly text: string },
  context: PathTokenContext,
  checkTarget: (from: string, path: string, anchor?: string) => void,
): void {
  const allowedTop =
    context.explicitPrefixes === undefined
      ? context.top
      : new Set(context.explicitPrefixes.map((prefix) => prefix.replace(/\/.*$/u, "")));

  for (const match of entry.text.matchAll(CODE_REPO_PATH)) {
    const raw = (match.groups?.path ?? "").replace(/[.:!?]+$/u, "");
    const top = match.groups?.top ?? "";
    if (!allowedTop.has(top)) continue;
    if (raw.includes("*") || raw.includes("<") || raw.includes("{") || raw.includes("$")) continue;
    const cleaned = stripLineSuffix(raw);
    if (!PATH_LIKE.test(cleaned) || cleaned.includes("..")) continue;
    if (
      context.explicitPrefixes !== undefined &&
      !context.explicitPrefixes.some(
        (prefix) => cleaned.startsWith(prefix) && cleaned.length > prefix.length,
      )
    ) {
      continue;
    }
    checkTarget(entry.file, cleaned);
  }
}

function checkForbiddenPrefixes(
  entry: { readonly file: string; readonly text: string },
  context: {
    readonly forbidden: ReadonlySet<string>;
    readonly top: ReadonlySet<string>;
    readonly problems: Set<string>;
  },
): void {
  if (context.forbidden.size === 0) return;
  for (const { groups } of entry.text.matchAll(OUTSIDE_PATH)) {
    const path = (groups?.path ?? "").replace(/\.+$/u, "");
    const prefix = groups?.top ?? "";
    const named = /\.[a-z]+$/u.test(path) || path.slice(prefix.length + 1).includes("/");
    if (context.forbidden.has(prefix) && !context.top.has(prefix) && named) {
      context.problems.add(`${entry.file}: ${path} — outside the repo`);
    }
  }
}

function checkCodeDocLinks(
  file: string,
  text: string,
  checkTarget: (from: string, path: string, anchor?: string) => void,
): void {
  for (const { groups } of text.matchAll(DOC_LINK)) {
    const docPath = groups?.path;
    if (docPath !== undefined) checkTarget(file, `docs/${docPath}`, groups?.anchor);
  }
}

function checkBudget(
  files: ReadonlyMap<string, string>,
  budget: DocBudget,
  problems: Set<string>,
): void {
  const globs = budget.files ?? ["docs/**/*.md"];
  const counted = [...files.keys()].filter((file) => globs.some((glob) => matchesGlob(file, glob)));
  if (budget.maxFiles !== undefined && counted.length > budget.maxFiles) {
    problems.add(
      `Doc budget: ${String(counted.length)} files exceeds maxFiles (${String(budget.maxFiles)})`,
    );
  }
  if (budget.maxLines !== undefined) {
    const lines = counted.reduce(
      (sum, file) => sum + (files.get(file) ?? "").split("\n").length,
      0,
    );
    if (lines > budget.maxLines) {
      problems.add(
        `Doc budget: ${String(lines)} lines across ${String(counted.length)} files exceeds maxLines (${String(budget.maxLines)})`,
      );
    }
  }
}

/**
 * Pure reference checker over an in-memory map of repo-relative paths to contents.
 * Validates relative Markdown links and `#heading` anchors, backticked repo paths,
 * optional forbidden outside-repo prefixes, and optional doc budgets.
 */
export function checkDocReferences(
  files: ReadonlyMap<string, string>,
  options: CheckDocReferencesOptions = {},
): DocReferencesResult {
  const problems = new Set<string>();
  const ignored = makeIgnorePredicate(options.ignorePaths);
  const forbidden = new Set(options.forbiddenPrefixes);
  const folders = new Set([...files.keys()].flatMap((file) => file.split("/").slice(0, -1)));
  const top = new Set(
    [...files.keys()].flatMap((file) => file.split("/").slice(0, -1).slice(0, 1)),
  );
  const tokenContext: PathTokenContext = {
    folders,
    top,
    explicitPrefixes: options.repoPrefixes,
  };
  const anchorCache = new Map<string, Set<string>>();

  const getAnchors = (path: string, markdown: string): Set<string> => {
    const cached = anchorCache.get(path);
    if (cached !== undefined) return cached;
    const computed = markdownAnchors(markdown);
    anchorCache.set(path, computed);
    return computed;
  };

  const checkTarget = (from: string, path: string, anchor?: string) => {
    const named = `${from}: ${path}${anchor === undefined ? "" : `#${anchor}`}`;
    const markdown = files.get(path);
    if (markdown === undefined) {
      if (!targetExists(files, path, from.endsWith(".md")) && !ignored(path)) {
        problems.add(`${named} — no such file or folder`);
      }
      return;
    }
    if (anchor !== undefined && !getAnchors(path, markdown).has(anchor)) {
      problems.add(`${named} — no such heading`);
    }
  };

  const shouldCheckDoc = (file: string): boolean => {
    if (!file.endsWith(".md")) return false;
    if (options.docFiles === undefined) return true;
    return options.docFiles.some((glob) => matchesGlob(file, glob));
  };

  let docFilesChecked = 0;

  for (const anchor of options.anchorPaths ?? []) {
    checkTarget("anchorPaths", stripLineSuffix(anchor));
  }

  for (const [file, text] of files) {
    checkForbiddenPrefixes({ file, text }, { forbidden, top, problems });
    if (options.scanCodeForDocs === true) checkCodeDocLinks(file, text, checkTarget);
    if (
      options.pathReferenceFiles !== undefined &&
      !file.endsWith(".md") &&
      matchesGlobList(file, options.pathReferenceFiles)
    ) {
      checkCodeRepoPaths({ file, text }, tokenContext, checkTarget);
    }
    if (!shouldCheckDoc(file)) continue;

    docFilesChecked += 1;
    const prose = text.replaceAll(FENCED_CODE, "");

    for (const { groups } of prose.matchAll(MARKDOWN_LINK)) {
      const link = groups?.link ?? "";
      const target =
        link === "" ? file : normalize(join(dirname(file), link)).replaceAll("\\", "/");
      checkTarget(file, target, groups?.anchor);
    }

    for (const { groups } of prose.matchAll(BACKTICKED)) {
      const token = groups?.token ?? "";
      if (isRepoPathToken(token, tokenContext)) checkTarget(file, stripLineSuffix(token));
    }
  }

  if (options.budget !== undefined) checkBudget(files, options.budget, problems);

  return {
    problems: [...problems],
    docFilesChecked,
    ok: problems.size === 0,
  };
}

/** Reads repository files from disk and runs `checkDocReferences`. */
export function checkRepoDocs(options: CheckRepoDocsOptions): DocReferencesResult {
  const matched = globSync([...(options.include ?? ["**/*"])], {
    cwd: options.root,
    exclude: [...(options.exclude ?? DEFAULT_EXCLUDE)],
  }).map((file) => file.replaceAll("\\", "/"));

  const files = new Map<string, string>();
  for (const file of matched) {
    const fullPath = join(options.root, file);
    if (!statSync(fullPath).isFile()) continue;
    files.set(file, TEXT_FILE.test(file) ? readFileSync(fullPath, "utf8") : "");
  }

  return checkDocReferences(files, options);
}
