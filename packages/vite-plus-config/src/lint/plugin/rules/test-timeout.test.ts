import { ruleTester } from "../rule-tester.ts";
import { testTimeout } from "./test-timeout.ts";

const options = [{ least: 60_000 }];

ruleTester.run("test-timeout", testTimeout, {
  valid: [
    'it("uses default", async () => {});',
    'it("raises above default", async () => {}, 15_000);',
    "beforeAll(async () => {}, 10_000);",
    { code: 'it("waits", async () => {});', options },
    { code: 'it("waits long", async () => {}, 90_000);', options },
    { code: 'it.for(cases)("%s", async () => {}, 60_000);', options },
    { code: 'test("waits", { timeout: 120_000 }, async () => {});', options },
    { code: "await vi.waitFor(async () => {}, 1_000);", options },
    { code: "let every = 1000;\nevery = 90_000;\nit('x', async () => {}, every);", options },
  ],
  invalid: [
    {
      code: 'it("too short for default", async () => {}, 1_000);',
      errors: [{ messageId: "short" }],
    },
    { code: "beforeAll(async () => {}, 2_000);", errors: [{ messageId: "short" }] },
    { code: 'it("waits", async () => {}, 30_000);', options, errors: [{ messageId: "short" }] },
    {
      code: 'it.for(cases)("%s", async ([name]) => {}, 45_000);',
      options,
      errors: [{ messageId: "short" }],
    },
    {
      code: 'test.skip("waits", { timeout: 5000 }, async () => {});',
      options,
      errors: [{ messageId: "short" }],
    },
    {
      code: 'describe("group", () => {}, 10_000);',
      options,
      errors: [{ messageId: "short" }],
    },
    {
      code: 'const quick = 20_000;\nit("waits", async () => {}, quick);',
      options,
      errors: [{ messageId: "short" }],
    },
  ],
});
