import { ruleTester } from "../rule-tester.ts";
import { emptyCatchReason } from "./empty-catch-reason.ts";

ruleTester.run("empty-catch-reason", emptyCatchReason, {
  valid: [
    "send().catch(() => {\n  // best-effort telemetry\n});",
    "send().catch(function () {\n  /* best-effort telemetry */\n});",
    "send().catch((error) => { report(error); });",
    "send().catch(report);",
    "try { send(); } catch {}",
  ],
  invalid: [
    { code: "send().catch(() => {});", errors: [{ messageId: "reason" }] },
    { code: "send().catch(() => undefined);", errors: [{ messageId: "reason" }] },
    { code: "send().catch(() => void 0);", errors: [{ messageId: "reason" }] },
    { code: "send().catch(function () {});", errors: [{ messageId: "reason" }] },
    { code: 'send()["catch"](() => {});', errors: [{ messageId: "reason" }] },
    {
      code: "// harmless\nsend().catch(() => {});",
      errors: [{ messageId: "reason" }],
    },
  ],
});
