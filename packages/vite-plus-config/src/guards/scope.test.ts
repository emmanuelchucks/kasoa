import type { OxlintOverride } from "vite-plus/lint";
import { describe, expect, it } from "vite-plus/test";
import {
  appliesToScope,
  escapeGlob,
  mergeOverridesPerFile,
  mergeRestrictedImports,
  mergeRestrictedNames,
} from "./scope.ts";

const ruleFor = (matching: readonly { name: string }[]): OxlintOverride["rules"] => ({
  "custom/rule": ["error", ...matching.map(({ name }) => name)],
});

describe("ownership scope helpers", () => {
  it("matches files inside scope and excludes owners", () => {
    const scope = { files: ["src/**"], excludeFiles: ["src/db/**"] };

    expect(appliesToScope(scope, "src/routes/users.ts")).toBe(true);
    expect(appliesToScope(scope, "src/db/client.ts")).toBe(false);
    expect(appliesToScope(scope, "scripts/seed.ts")).toBe(false);
  });

  it("escapes glob metacharacters including Expo route groups", () => {
    expect(escapeGlob("app/(tabs)/[id]/index.tsx")).toBe("app/[(]tabs[)]/[[]id[]]/index.tsx");
  });

  it("groups files sharing identical active bans into one override", () => {
    const bans = [
      { name: "a", files: ["src/**"], excludeFiles: ["src/owner-a.ts"] },
      { name: "b", files: ["src/areas/**"] },
    ];
    const files = ["src/owner-a.ts", "src/shared-1.ts", "src/shared-2.ts", "src/areas/orders.ts"];

    const overrides = mergeOverridesPerFile(bans, files, ruleFor);

    expect(overrides).toStrictEqual([
      {
        files: ["src/shared-1.ts", "src/shared-2.ts"],
        rules: { "custom/rule": ["error", "a"] },
      },
      {
        files: ["src/areas/orders.ts"],
        rules: { "custom/rule": ["error", "a", "b"] },
      },
    ]);
  });

  it("merges restricted imports while preserving Kasoa's vitest ban", () => {
    const overrides = mergeRestrictedImports(
      [
        {
          files: ["src/areas/**"],
          excludeFiles: ["src/areas/db.ts"],
          paths: [{ name: "drizzle-orm", message: "Use db helpers." }],
          patterns: [{ group: ["drizzle-orm/*"], message: "Use db helpers." }],
        },
      ],
      ["src/areas/orders.ts", "src/areas/db.ts"],
    );

    expect(overrides).toStrictEqual([
      {
        files: ["src/areas/orders.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [
                { name: "vitest", message: "Import test APIs from vite-plus/test." },
                { name: "drizzle-orm", message: "Use db helpers." },
              ],
              patterns: [
                { group: ["vitest/*"], message: "Import test APIs from vite-plus/test." },
                { group: ["drizzle-orm/*"], message: "Use db helpers." },
              ],
            },
          ],
        },
      },
    ]);
  });

  it("merges scoped restricted-names bans per file", () => {
    const overrides = mergeRestrictedNames(
      [
        {
          files: ["src/**"],
          bans: [{ key: "refetchInterval", message: "No polling." }],
        },
        {
          files: ["src/http/**"],
          bans: [{ member: "req.json", message: "Read validated body." }],
        },
      ],
      ["src/app.ts", "src/http/routes.ts"],
    );

    expect(overrides).toStrictEqual([
      {
        files: ["src/app.ts"],
        rules: {
          "kasoa/restricted-names": ["error", { key: "refetchInterval", message: "No polling." }],
        },
      },
      {
        files: ["src/http/routes.ts"],
        rules: {
          "kasoa/restricted-names": [
            "error",
            { key: "refetchInterval", message: "No polling." },
            { member: "req.json", message: "Read validated body." },
          ],
        },
      },
    ]);
  });
});
