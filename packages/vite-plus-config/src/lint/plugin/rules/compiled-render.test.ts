import { tsxRuleTester } from "../rule-tester.ts";
import { compiledRender } from "./compiled-render.ts";

tsxRuleTester.run("compiled-render", compiledRender, {
  valid: [
    'export const A = withForm({ render: function Render({ form }) { "use memo"; const on = useSelector(form.store, (s) => s.on); return <View>{on}</View>; } });',
    'export const B = withForm({ render: ({ form }) => { "use memo"; return form.useStore((s) => s.x); } });',
    'export const C = withForm({ render({ form }) { "use memo"; return <View>{useSelector(form.store, (s) => s.x)}</View>; } });',
    // A property that calls no hook isn't a component or a hook.
    "export const options = { queryFn: async () => fetchIt(), select: (data) => data.rows };",
    // A hook called inside a callback the property passes on is that callback's, not the property's.
    "export const c = { run: () => items.map((item) => useThing(item)) };",
    "export function useThing() { return useState(0); }",
  ],
  invalid: [
    {
      code: "export const A = withForm({ render: function Render({ form }) { const on = useSelector(form.store, (s) => s.on); return <View>{on}</View>; } });",
      errors: [{ messageId: "skipped" }],
    },
    {
      code: "export const B = withForm({ render: ({ form }) => { return form.useStore((s) => s.x); } });",
      errors: [{ messageId: "skipped" }],
    },
    {
      code: "export const C = { Row: () => <Text>{useName(id)}</Text> };",
      errors: [{ messageId: "skipped" }],
    },
    {
      code: "export const D = withForm({ render({ form }) { return <View>{useSelector(form.store, (s) => s.x)}</View>; } });",
      errors: [{ messageId: "skipped" }],
    },
  ],
});
