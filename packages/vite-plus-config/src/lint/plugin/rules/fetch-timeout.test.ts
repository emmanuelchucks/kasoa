import { ruleTester } from "../rule-tester.ts";
import { fetchTimeout } from "./fetch-timeout.ts";

ruleTester.run("fetch-timeout", fetchTimeout, {
  valid: [
    'fetch("https://example.com", { signal: AbortSignal.timeout(10_000) });',
    'fetch(new Request("https://example.com", { signal: AbortSignal.timeout(10_000) }));',
    'globalThis.fetch("https://example.com", { method: "POST", signal });',
    "export function request(url: string, init: RequestInit) { return fetch(url, init); }",
    'export function wrapped(url: string, init: RequestInit) { return fetch(url, { ...init, method: "POST" }); }',
    "export function forward(...args: Parameters<typeof fetch>) { return fetch(...args); }",
    'export function selfFetch(env: { SELF: { fetch: (url: string) => Promise<Response> } }) { return env.SELF.fetch("https://example.com"); }',
    'const fetch = (url: string) => url;\nfetch("https://example.com");',
  ],
  invalid: [
    {
      code: 'fetch("https://example.com");',
      errors: [{ messageId: "missing" }],
    },
    {
      code: 'fetch("https://example.com", { method: "POST" });',
      errors: [{ messageId: "missing" }],
    },
    {
      code: 'globalThis.fetch("https://example.com");',
      errors: [{ messageId: "missing" }],
    },
    {
      code: 'globalThis.fetch("https://example.com", { headers: { accept: "application/json" } });',
      errors: [{ messageId: "missing" }],
    },
  ],
});
