import { ruleTester } from "../rule-tester.ts";
import { wholeEnv } from "./whole-env.ts";

const inDurableObject = (member: string) =>
  `export class Room extends DurableObject<Env> {\n  ${member}\n}`;

ruleTester.run("whole-env", wholeEnv, {
  valid: [
    inDurableObject('readonly #bindings: Pick<Env, "FILES"> = this.env;'),
    inDurableObject("constructor(ctx: DurableObjectState, env: Env) { super(ctx, env); }"),
    'export class Steps extends WorkflowEntrypoint<Pick<Env, "FILES">> { run = () => this.env.FILES.get("k"); }',
    "export class Plain { env = {}; read = () => this.env; }",
    'export class AppError extends Error { readonly env = "prod"; read = () => this.env; }',
  ],
  invalid: [
    {
      code: inDurableObject('put = async () => this.env.FILES.put("key", "value");'),
      errors: [{ messageId: "once" }],
    },
    {
      code: 'import { DurableObject as DO } from "cloudflare:workers";\nexport class Room extends DO { read = () => this.env.KV; }',
      errors: [{ messageId: "once" }],
    },
    { code: inDurableObject("readonly #all: Env = this.env;"), errors: [{ messageId: "whole" }] },
    { code: inDurableObject("readonly #all = this.env;"), errors: [{ messageId: "whole" }] },
    {
      code: inDurableObject("whole = () => { const { env } = this; return env; };"),
      errors: [{ messageId: "once" }],
    },
    {
      code: inDurableObject(
        "constructor(ctx: DurableObjectState, env: Env) { super(ctx, env); void refreshCopy(env); }",
      ),
      errors: [{ messageId: "constructor" }],
    },
  ],
});
