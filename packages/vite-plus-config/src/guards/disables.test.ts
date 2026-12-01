import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { checkDisables, findDisablesInSource } from "./disables.ts";

// Built dynamically so guards never mistake this test file for a suppression.
const oxlintDisable = ["oxlint", "disable", "next", "line"].join("-");
const tsExpect = `@${["ts", "expect", "error"].join("-")}`;
const tsIgnore = `@${["ts", "ignore"].join("-")}`;
const noMemo = `"${["use", "no", "memo"].join(" ")}"`;
const unknownCast = ["as", "unknown", "as"].join(" ");

describe("disables guard", () => {
  let root = "";

  beforeAll(async () => {
    const tmp = resolve(homedir(), "tmp");
    await mkdir(tmp, { recursive: true });
    root = await mkdtemp(resolve(tmp, "kasoa-disables-"));
    await mkdir(resolve(root, "src"), { recursive: true });
    await writeFile(
      resolve(root, "src/app.ts"),
      [
        `// ${oxlintDisable} max-params, no-bitwise -- external callback signature`,
        `// ${oxlintDisable} max-params -- second callback signature`,
        `// ${tsExpect} -- library types omit field`,
        `export const value = 1 ${unknownCast} string;`,
      ].join("\n"),
    );
    await writeFile(
      resolve(root, "src/app.test.ts"),
      `// ${oxlintDisable} no-console -- test fixture\nexport const ok = 1;\n`,
    );
  });

  afterAll(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("extracts lint disables, blanket disables, TS comments, use-no-memo, and unknown casts", () => {
    const source = [
      `// ${oxlintDisable} rule-a, rule-b -- needed for interop`,
      `// ${oxlintDisable} -- blanket disable`,
      `/* ${tsIgnore}: legacy signature */`,
      `export function Row() { ${noMemo}; return 1 ${unknownCast} string; }`,
    ].join("\n");

    expect(findDisablesInSource("src/row.tsx", source)).toStrictEqual([
      { file: "src/row.tsx", rule: "rule-a", reason: "needed for interop" },
      { file: "src/row.tsx", rule: "rule-b", reason: "needed for interop" },
      { file: "src/row.tsx", rule: "*", reason: "blanket disable" },
      { file: "src/row.tsx", rule: "@ts-ignore", reason: "legacy signature" },
      { file: "src/row.tsx", rule: "use-no-memo", reason: "" },
      { file: "src/row.tsx", rule: "as-unknown-as", reason: "" },
    ]);
  });

  it("enforces exact multiset counts and reports unlisted and stale entries", () => {
    const exact = checkDisables({
      root,
      files: ["src/**/*.ts"],
      exclude: ["**/*.test.ts"],
      allow: [
        { file: "src/app.ts", rule: "max-params" },
        { file: "src/app.ts", rule: "max-params" },
        { file: "src/app.ts", rule: "no-bitwise" },
        { file: "src/app.ts", rule: "@ts-expect-error" },
        { file: "src/app.ts", rule: "as-unknown-as" },
      ],
    });

    expect(exact.ok).toBe(true);
    expect(exact.unlisted).toStrictEqual([]);
    expect(exact.stale).toStrictEqual([]);

    const mismatch = checkDisables({
      root,
      files: ["src/**/*.ts"],
      exclude: ["**/*.test.ts"],
      allow: [
        { file: "src/app.ts", rule: "max-params" },
        { file: "src/app.ts", rule: "no-bitwise" },
        { file: "src/app.ts", rule: "@ts-expect-error" },
        { file: "src/app.ts", rule: "as-unknown-as" },
        { file: "src/gone.ts", rule: "no-console" },
      ],
    });

    expect(mismatch.ok).toBe(false);
    expect(mismatch.unlisted).toStrictEqual([
      { file: "src/app.ts", rule: "max-params", reason: "second callback signature" },
    ]);
    expect(mismatch.stale).toStrictEqual([{ file: "src/gone.ts", rule: "no-console" }]);
  });

  it("matches reasons when matchReason is enabled and merges extraFound", () => {
    const result = checkDisables({
      root,
      files: ["src/**/*.ts"],
      exclude: ["**/*.test.ts"],
      matchReason: true,
      extraFound: [{ file: "**", rule: "off: max-depth", reason: "" }],
      allow: [
        { file: "src/app.ts", rule: "max-params", reason: "external callback signature" },
        { file: "src/app.ts", rule: "max-params", reason: "wrong reason" },
        { file: "src/app.ts", rule: "no-bitwise", reason: "external callback signature" },
        { file: "src/app.ts", rule: "@ts-expect-error", reason: "library types omit field" },
        { file: "src/app.ts", rule: "as-unknown-as" },
        { file: "**", rule: "off: max-depth" },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.unlisted).toStrictEqual([
      { file: "src/app.ts", rule: "max-params", reason: "second callback signature" },
    ]);
    expect(result.stale).toStrictEqual([
      { file: "src/app.ts", rule: "max-params", reason: "wrong reason" },
    ]);
  });
});
