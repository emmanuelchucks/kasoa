import { ruleTester } from "../rule-tester.ts";
import { noInternalTestMocks } from "./no-internal-test-mocks.ts";

ruleTester.run("no-internal-test-mocks", noInternalTestMocks, {
  valid: [
    'vi.mock("react-native", () => ({ View: "View" }));',
    'vi.mock("expo-router", () => ({ useRouter: () => ({}) }));',
    'vi.mock("@legendapp/list/react-native", () => ({}));',
    'vi.doMock("expo-secure-store", () => ({}));',
    'vi.mock(import("expo-file-system"), () => ({}));',
    {
      code: 'vi.mock("@celedom/shared/global.css", () => ({}));',
      options: [{ internal: ["@celedom/shared/**"], allow: ["@celedom/shared/global.css"] }],
    },
    {
      code: 'vi.mock("#config/runtime-config", () => ({}));',
      options: [{ allow: ["#config/runtime-config"] }],
    },
    'other.mock("./local");',
  ],
  invalid: [
    {
      code: 'vi.mock("./db", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "./db" } }],
    },
    {
      code: 'vi.mock("../lib/session", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "../lib/session" } }],
    },
    {
      code: 'vi.doMock("#data/push", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "#data/push" } }],
    },
    {
      code: 'vi.mock("src/db/commit.ts", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "src/db/commit.ts" } }],
    },
    {
      code: 'vi.mock("~/lib/auth", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "~/lib/auth" } }],
    },
    {
      code: 'vi.mock("@/lib/auth", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "@/lib/auth" } }],
    },
    {
      code: 'vi.mock(import("../src/lib/names"), () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "../src/lib/names" } }],
    },
    {
      code: "vi.mock(`./db`, () => ({}));",
      errors: [{ messageId: "internal", data: { specifier: "./db" } }],
    },
    {
      code: 'vi.mock("@celedom/shared/app/providers", () => ({}));',
      options: [{ internal: ["@celedom/shared/**"] }],
      errors: [{ messageId: "internal", data: { specifier: "@celedom/shared/app/providers" } }],
    },
    {
      code: 'vi.mock("/src/db", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "/src/db" } }],
    },
    {
      code: 'import { vi as v } from "vite-plus/test";\nv.mock("./db", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "./db" } }],
    },
    {
      code: 'vitest.mock("./db", () => ({}));',
      errors: [{ messageId: "internal", data: { specifier: "./db" } }],
    },
    {
      code: 'const target = "./db";\nvi.mock(target, () => ({}));',
      errors: [{ messageId: "dynamic" }],
    },
    {
      code: `const name = "db";\nvi.mock(\`./\${name}\`, () => ({}));`,
      errors: [{ messageId: "dynamic" }],
    },
  ],
});
