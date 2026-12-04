import { ruleTester } from "../rule-tester.ts";
import { noErrorTextMatching } from "./no-error-text-matching.ts";

const interpolated = (expr: string) => `\`\${${expr}}\``;

ruleTester.run("no-error-text-matching", noErrorTextMatching, {
  valid: [
    'try { work(); } catch (error) { if (error instanceof CustomError && error.code === "UNIQUE") return null; throw error; }',
    'const label = "hello world";\nexport const ok = label.includes("hello") && /world/.test(label);',
    "try { work(); } catch (error) { logger.error({ error }); }",
  ],
  invalid: [
    {
      code: 'try { work(); } catch (error) { if (error instanceof Error && error.message.includes("UNIQUE")) return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { if ((error as Error).message.includes("UNIQUE")) return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { if (error instanceof Error && error.message === "Not Found") return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { switch ((error as Error).message) { case "Not Found": return null; } }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { const { message } = error as Error; if (message.includes("UNIQUE")) return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { const e = error as Error; if (e.message.startsWith("SQLITE")) return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { if (error instanceof Error && error.message.toLowerCase().startsWith("unique")) return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: "try { work(); } catch (error) { if (/not.?found/i.test(String(error))) return null; }",
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: "try { work(); } catch (error) { if (String(error).includes(lastAdmin)) return null; }",
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: String.raw`try { work(); } catch (error) { if (/\bHTTP (\d{3})\b/.exec(String(error))) return null; }`,
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { if (error.toString().trim() === "boom") return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: `try { work(); } catch (error) { if (${interpolated("error")}.includes("x")) return null; }`,
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: 'try { work(); } catch (error) { const message = error instanceof Error ? error.message : String(error); if (message.includes("older than")) return null; }',
      errors: [{ messageId: "textMatch" }],
    },
    {
      code: "Promise.resolve().catch((error) => { if (error instanceof Error && /timeout/i.test(error.message)) return null; });",
      errors: [{ messageId: "textMatch" }],
    },
  ],
});
