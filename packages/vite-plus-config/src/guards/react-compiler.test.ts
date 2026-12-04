import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import type { ReactCompilerLogEvent } from "./react-compiler.ts";
import {
  checkReactCompiler,
  collectReactCompilerSkips,
  createReactCompilerLogger,
} from "./react-compiler.ts";

// Built dynamically so guards never mistake this test file for an opt-out directive.
const optOut = `"${["use", "no", "memo"].join(" ")}";`;

describe("react compiler guard", () => {
  it("collects failure events through createReactCompilerLogger", () => {
    const events: ReactCompilerLogEvent[] = [];
    const { logger } = createReactCompilerLogger(events);

    logger.logEvent("a.tsx", { kind: "CompileSuccess" });
    logger.logEvent("a.tsx", {
      kind: "CompileError",
      fnLoc: { start: { line: 4 } },
      detail: { reason: "Unsupported syntax" },
    });

    expect(events).toHaveLength(1);
    expect(collectReactCompilerSkips("line1\nline2\nline3\nline4", events)).toStrictEqual([
      { line: 4, kind: "CompileError", reason: "Unsupported syntax" },
    ]);
  });

  it("requires a linked issue URL on opt-out directives by default", () => {
    const unlinkedCode = `export function Row() {\n  ${optOut}\n  return null;\n}`;
    const linkedCode = `export function Row() {\n  ${optOut} // https://github.com/facebook/react/issues/12345\n  return null;\n}`;
    const skipEvent: ReactCompilerLogEvent = {
      kind: "CompileSkip",
      fnLoc: { start: { line: 1 } },
      loc: { start: { line: 2 } },
      reason: "Skipped",
    };

    expect(collectReactCompilerSkips(unlinkedCode, [skipEvent])).toStrictEqual([
      { line: 1, kind: "CompileSkip", reason: "an opt-out without a linked issue" },
    ]);
    expect(collectReactCompilerSkips(linkedCode, [skipEvent])).toStrictEqual([]);
    expect(
      collectReactCompilerSkips(linkedCode, [skipEvent], { allowOptOutWithIssueUrl: false }),
    ).toStrictEqual([
      { line: 1, kind: "CompileSkip", reason: "an opt-out without a linked issue" },
    ]);
  });

  it("throws a clear error when @babel/core is absent from the consumer cwd", async () => {
    const tmp = resolve(homedir(), "tmp");
    await mkdir(tmp, { recursive: true });
    const root = await mkdtemp(resolve(tmp, "kasoa-no-babel-"));
    try {
      await writeFile(resolve(root, "package.json"), '{"private":true}\n');
      await expect(checkReactCompiler({ root, files: ["**/*.tsx"] })).rejects.toThrow(
        /requires "@babel\/core"/u,
      );
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("requests AST and invokes onFile so callers can reuse the single Babel compile pass", async () => {
    const tmp = resolve(homedir(), "tmp");
    await mkdir(tmp, { recursive: true });
    const root = await mkdtemp(resolve(tmp, "kasoa-babel-hook-"));
    try {
      await mkdir(resolve(root, "node_modules/@babel/core"), { recursive: true });
      await mkdir(resolve(root, "node_modules/babel-preset-expo"), { recursive: true });
      await mkdir(resolve(root, "src"), { recursive: true });
      await writeFile(resolve(root, "package.json"), '{"private":true}\n');
      await writeFile(
        resolve(root, "node_modules/babel-preset-expo/package.json"),
        '{"name":"babel-preset-expo","main":"index.cjs"}\n',
      );
      await writeFile(
        resolve(root, "node_modules/babel-preset-expo/index.cjs"),
        "module.exports = () => ({});\n",
      );
      await writeFile(
        resolve(root, "node_modules/@babel/core/package.json"),
        '{"name":"@babel/core","main":"index.cjs"}\n',
      );
      await writeFile(
        resolve(root, "node_modules/@babel/core/index.cjs"),
        [
          "exports.transformAsync = async (code, options) => ({",
          "  ast: options.ast ? { type: 'File', filename: options.filename } : null,",
          "  code: options.code ? code : null,",
          "  seenAstOption: options.ast,",
          "});",
          "",
        ].join("\n"),
      );
      await writeFile(resolve(root, "src/App.tsx"), "export function App() { return null; }\n");

      const seen: { file: string; ast: unknown }[] = [];
      const result = await checkReactCompiler({
        root,
        files: ["src/**/*.tsx"],
        onFile({ file, ast }) {
          seen.push({ file, ast });
        },
      });

      expect(result).toStrictEqual({ filesChecked: 1, skips: [], ok: true });
      expect(seen).toStrictEqual([
        {
          file: "src/App.tsx",
          ast: { type: "File", filename: resolve(root, "src/App.tsx") },
        },
      ]);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});
