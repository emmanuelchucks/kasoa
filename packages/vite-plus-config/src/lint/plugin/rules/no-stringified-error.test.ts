import { ruleTester } from "../rule-tester.ts";
import { noStringifiedError } from "./no-stringified-error.ts";

const interpolated = (expr: string) => `\`\${${expr}}\``;

ruleTester.run("no-stringified-error", noStringifiedError, {
  valid: [
    "try { work(); } catch (error) { logger.error({ error }); }",
    "try { work(); } catch (error) { if (error instanceof Error) logger.error({ name: error.name, cause: error.cause }); }",
    "try { work(); } catch (error) { const msg = error instanceof Error ? error.message : String(error); logger.error({ msg }); }",
    "try { work(); } catch (error) { const msg = !(error instanceof Error) ? String(error) : error.message; logger.error({ msg }); }",
    "Promise.resolve().catch((error) => { logger.error({ error }); });",
    `const count = 42;\nexport const text = String(count) + ${interpolated("count")};`,
    "Promise.resolve().then((value) => String(value));",
  ],
  invalid: [
    {
      code: "try { work(); } catch (error) { logger.error({ error: String(error) }); }",
      errors: [{ messageId: "stringified", data: { name: "error" } }],
    },
    {
      code: `try { work(); } catch (err) { logger.error(${interpolated("err")}); }`,
      errors: [{ messageId: "stringified", data: { name: "err" } }],
    },
    {
      code: 'try { work(); } catch (error) { logger.error("failed: " + error); }',
      errors: [{ messageId: "stringified", data: { name: "error" } }],
    },
    {
      code: 'try { work(); } catch (error) { logger.error("failed: " + code + error); }',
      errors: [{ messageId: "stringified", data: { name: "error" } }],
    },
    {
      code: 'try { work(); } catch (error) { let msg = "failed: "; msg += error; logger.error(msg); }',
      errors: [{ messageId: "stringified", data: { name: "error" } }],
    },
    {
      code: "try { work(); } catch (error) { logger.error(error.toString()); }",
      errors: [{ messageId: "stringified", data: { name: "error" } }],
    },
    {
      code: "Promise.resolve().catch((error) => logger.error(String(error)));",
      errors: [{ messageId: "stringified", data: { name: "error" } }],
    },
    {
      code: `Promise.resolve().then(ok, (reason) => ${interpolated("reason")});`,
      errors: [{ messageId: "stringified", data: { name: "reason" } }],
    },
  ],
});
