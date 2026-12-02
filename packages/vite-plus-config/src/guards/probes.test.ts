import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { checkRuleProbes, normalizeOxlintRuleCode, parseOxlintJsonDiagnostics } from "./probes.ts";

const workspaceRoot = resolve(import.meta.dirname, "../../../..");
const packageEntry = resolve(import.meta.dirname, "../index.ts");
const vpPath = resolve(workspaceRoot, "node_modules/.bin/vp");

describe("rule probes guard", { timeout: 20_000 }, () => {
  let root = "";

  beforeAll(async () => {
    const tmp = resolve(homedir(), "tmp");
    await mkdir(tmp, { recursive: true });
    root = await mkdtemp(resolve(tmp, "kasoa-probes-"));
    await symlink(resolve(workspaceRoot, "node_modules"), resolve(root, "node_modules"));
    await writeFile(resolve(root, "package.json"), '{"private":true,"type":"module"}\n');
    await writeFile(
      resolve(root, "vite.config.ts"),
      [
        `import { baseToolingConfig, composeConfig } from ${JSON.stringify(packageEntry)};`,
        "export default composeConfig(baseToolingConfig, { lint: { options: { typeAware: false, typeCheck: false } } });",
        "",
      ].join("\n"),
    );
  });

  afterAll(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("normalizes Oxlint rule codes and parses JSON diagnostics", () => {
    expect(normalizeOxlintRuleCode("eslint(no-console)")).toBe("no-console");
    expect(normalizeOxlintRuleCode("typescript(no-explicit-any)")).toBe(
      "typescript/no-explicit-any",
    );
    expect(normalizeOxlintRuleCode("react-hooks(rules-of-hooks)")).toBe("react/rules-of-hooks");
    expect(normalizeOxlintRuleCode("kasoa(whole-env)")).toBe("kasoa/whole-env");

    const parsed = parseOxlintJsonDiagnostics(
      'prefix\n{"diagnostics":[{"code":"eslint(no-console)","filename":"src/a.ts","message":"No console"}]}',
    );
    expect(parsed).toStrictEqual([
      { code: "eslint(no-console)", filename: "src/a.ts", message: "No console" },
    ]);
  });

  it("rejects probe paths outside the repository root or duplicated", () => {
    expect(() =>
      checkRuleProbes({
        root,
        vpPath,
        probes: [{ file: "../escape.ts", source: "export const x = 1;\n", fires: [] }],
      }),
    ).toThrow("Probe file must stay inside repository root");

    expect(() =>
      checkRuleProbes({
        root,
        vpPath,
        probes: [
          { file: "src/dup.ts", source: "export const x = 1;\n", fires: [] },
          { file: "src/dup.ts", source: "export const y = 2;\n", fires: [] },
        ],
      }),
    ).toThrow("Duplicate probe file path");
  });

  it("runs probes, verifies expected and silent rules, and removes temporary files", () => {
    const result = checkRuleProbes({
      root,
      vpPath,
      probes: [
        {
          file: "src/zz-probe/fires.ts",
          source: "export const Symbol = 1;\n",
          fires: ["kasoa/no-shadowed-globals"],
          silent: ["no-console"],
        },
        {
          file: "src/zz-probe/clean.ts",
          source: "export const ok = 1;\n",
          fires: [],
          silent: ["kasoa/no-shadowed-globals"],
        },
      ],
    });

    expect(result).toStrictEqual({ problems: [], probesChecked: 2, ok: true });
    expect(existsSync(resolve(root, "src/zz-probe"))).toBe(false);
  });

  it("reports missing expected rules and unexpected silent violations", () => {
    const result = checkRuleProbes({
      root,
      vpPath,
      probes: [
        {
          file: "src/zz-probe-fail/mismatch.ts",
          source: "export const Symbol = 1;\n",
          fires: ["no-console"],
          silent: ["kasoa/no-shadowed-globals"],
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.problems).toStrictEqual([
      "src/zz-probe-fail/mismatch.ts: expected no-console, got kasoa/no-shadowed-globals",
      "src/zz-probe-fail/mismatch.ts: kasoa/no-shadowed-globals fired where it shouldn't",
    ]);
    expect(existsSync(resolve(root, "src/zz-probe-fail"))).toBe(false);
  });
});
