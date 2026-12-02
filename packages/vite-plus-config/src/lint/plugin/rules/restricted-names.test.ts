import { tsxRuleTester } from "../rule-tester.ts";
import { restrictedNames } from "./restricted-names.ts";

const scoped = {
  files: ["src/screens/**"],
  excludeFiles: ["src/screens/owner.tsx"],
  ban: { member: "client.setQueryData", message: "Update cache through mutations." },
};

tsxRuleTester.run("restricted-names", restrictedNames, {
  valid: [
    {
      code: "export const ok = { staleTime: 1000 };",
      options: [{ key: "refetchInterval", message: "No polling." }],
    },
    {
      code: 'import { Button } from "react-aria";\nexport const A = () => <Button onClick={go} />;',
      options: [{ attribute: "onClick", onDom: true, message: "Use onPress." }],
    },
    {
      code: 'import { Picker } from "@ui/picker";\nexport const A = () => <Picker onChange={go} />;',
      options: [
        { attribute: "onChange", exceptFrom: ["@ui/picker"], message: "Use onValueChange." },
      ],
    },
    {
      code: "export const ok = (client) => client.setQueryData();",
      filename: "src/screens/owner.tsx",
      options: [scoped],
    },
    {
      code: "export const ok = (client) => client.setQueryData();",
      filename: "src/lib/cache.ts",
      options: [scoped],
    },
    {
      code: "export const ok = () => write(() => acceptRequest());",
      options: [
        { call: "acceptRequest", unlessInside: ["write", "act"], message: "Wrap in write()." },
      ],
    },
    {
      code: "export const ok = () => useQuery({ queryKey: ['a'], meta: live });",
      options: [{ call: "useQuery", withoutKey: "meta", message: "Set meta." }],
    },
    {
      code: "export const ok = (ms: number) => new Date(ms);",
      options: [{ new: "Date", noArgs: true, message: "Use injected clock." }],
    },
  ],
  invalid: [
    {
      code: "export const bad = { refetchInterval: 1000 };",
      options: [{ key: ["refetchInterval", "refetchOnWindowFocus"], message: "No polling." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = (c) => c.req.json();",
      options: [{ member: "req.json", message: "Read validated body." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = (queryClient) => { const { setQueryData } = queryClient; return setQueryData; };",
      options: [{ member: "setQueryData", message: "Use cache helper." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const A = () => <button onClick={go} />;",
      options: [{ attribute: "onClick", onDom: true, message: "Use onPress." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const A = () => <Stack.Toolbar><Item /></Stack.Toolbar>;",
      options: [{ member: "Stack.Toolbar", message: "Use ScreenToolbar." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = (client) => client.setQueryData();",
      filename: "src/screens/chat.tsx",
      options: [scoped],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = (client) => client.setQueryData();",
      filename: "/repo/src/screens/chat.tsx",
      options: [{ ...scoped, root: "/repo" }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = () => acceptRequest();",
      options: [
        { call: "acceptRequest", unlessInside: ["write", "act"], message: "Wrap in write()." },
      ],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = () => useQuery({ queryKey: ['a'] });",
      options: [{ call: "useQuery", withoutKey: "meta", message: "Set meta." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = () => useQuery();",
      options: [{ call: "useQuery", withoutKey: "meta", message: "Set meta." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = () => ownRows('items');",
      options: [{ call: "ownRows", arg: 1, withoutKey: "meta", message: "Set meta." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = () => ownRows('items', { queryKey: ['a'] });",
      options: [{ call: "ownRows", arg: 1, withoutKey: "meta", message: "Set meta." }],
      errors: [{ messageId: "banned" }],
    },
    {
      code: "export const bad = () => new Date();",
      options: [{ new: "Date", noArgs: true, message: "Use injected clock." }],
      errors: [{ messageId: "banned" }],
    },
  ],
});
