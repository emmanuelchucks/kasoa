import { createServer } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";
import { createReactCompilerPlugin, createReactNativeTestProject } from "./index.ts";

describe("react-native test helpers", () => {
  it("builds a standalone vitest-native project config with sensible defaults", () => {
    const project = createReactNativeTestProject();

    expect(project.test?.name).toBe("native");
    expect(Array.isArray(project.plugins)).toBe(true);
    expect(project.plugins).toHaveLength(1);
    expect(project.test?.setupFiles).toBeUndefined();
  });

  it("prepends jest-compat setup once and includes the React Compiler plugin when enabled", () => {
    const project = createReactNativeTestProject({
      root: "..",
      name: "mobile",
      reactCompiler: true,
      jestCompat: true,
      test: {
        include: ["**/*.test.tsx"],
        setupFiles: ["testing/vitest.setup.ts"],
        testTimeout: 30_000,
      },
    });

    expect(project.root).toBe("..");
    expect(project.test?.name).toBe("mobile");
    expect(project.test?.include).toStrictEqual(["**/*.test.tsx"]);
    expect(project.test?.setupFiles).toStrictEqual([
      "vitest-native/jest-compat/setup",
      "testing/vitest.setup.ts",
    ]);
    expect(project.test?.testTimeout).toBe(30_000);
    expect(Array.isArray(project.plugins)).toBe(true);
    expect(project.plugins).toHaveLength(2);
  });

  it("skips test and node_modules files and reports missing compiler packages on matched app files", async () => {
    const plugin = createReactCompilerPlugin({ cwd: "/nonexistent-kasoa-dir" });
    const server = await createServer({
      configFile: false,
      logLevel: "silent",
      plugins: [
        {
          name: "virtual-fixture",
          resolveId(id) {
            return id.startsWith("/virtual/") ? id : undefined;
          },
          load(id) {
            return id.startsWith("/virtual/") ? "export const value = 1;" : undefined;
          },
        },
        plugin,
      ],
    });

    try {
      const skippedTest = await server.transformRequest("/virtual/src/button.test.tsx");
      const skippedNodeModule = await server.transformRequest(
        "/virtual/node_modules/pkg/index.tsx",
      );

      expect(skippedTest?.code).toContain("value = 1");
      expect(skippedNodeModule?.code).toContain("value = 1");
      let caught: unknown;
      try {
        await server.transformRequest("/virtual/src/button.tsx");
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(Error);
      expect(caught instanceof Error ? caught.message : "").toMatch(
        /createReactCompilerPlugin requires "(?:@babel\/core|babel-plugin-react-compiler)" installed under \/nonexistent-kasoa-dir\./u,
      );
    } finally {
      await server.close();
    }
  });
});
