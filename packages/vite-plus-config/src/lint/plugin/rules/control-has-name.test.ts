import { tsxRuleTester } from "../rule-tester.ts";
import { controlHasName } from "./control-has-name.ts";

const rn = 'import { Pressable } from "react-native";\n';
const aliasedRn = 'import { Pressable as Tap } from "react-native";\n';
const view = 'import { View } from "react-native";\n';
const web = 'import { Pressable } from "react-aria/Pressable";\n';

tsxRuleTester.run("control-has-name", controlHasName, {
  valid: [
    `${rn}export const A = ({ go }) => <Pressable accessibilityLabel="Send" onPress={go}><Icon /></Pressable>;`,
    `${rn}export const A = ({ go }) => <Pressable aria-label="Send" onPress={go}><Icon /></Pressable>;`,
    `${rn}export const A = ({ go }) => <Pressable onPress={go}><Text>Send</Text></Pressable>;`,
    `${rn}export const A = ({ go }) => <Pressable onPress={go}>Send</Pressable>;`,
    `${rn}export const A = ({ go, name }) => <Pressable onPress={go}>{() => <Text>{name}</Text>}</Pressable>;`,
    `${rn}export const A = ({ go }) => <Pressable onPress={go}><Icon accessibilityLabel="Muted" /></Pressable>;`,
    `${rn}export const A = ({ props }) => <Pressable {...props}><Icon /></Pressable>;`,
    `${rn}export const A = ({ go }) => <Pressable accessible={false} onPress={go}><Icon /></Pressable>;`,
    `${web}export const A = ({ children }) => <Pressable><div>{children}</div></Pressable>;`,
    'export const A = ({ go }) => <Stack.Toolbar.Button accessibilityLabel="Share" onPress={go} />;',
    "export const A = ({ go, label }) => <Stack.Toolbar.Button onPress={go}>{label}</Stack.Toolbar.Button>;",
    'export const A = () => <View><Icon name="x" /></View>;',
    `${view}export const A = () => <View accessible accessibilityLabel="Attach" accessibilityRole="button"><Icon /></View>;`,
    `${view}export const A = ({ a11y }) => <View accessibilityLabel="Attach" {...a11y}><Icon /></View>;`,
    `${view}export const A = () => <View accessible={false} accessibilityLabel="Map"><Icon /></View>;`,
    // Custom control names are unchecked unless added via `controls`.
    'export const A = ({ go }) => <CustomTap onPress={go}><Icon name="x" /></CustomTap>;',
  ],
  invalid: [
    {
      code: `${view}export const A = () => <View accessibilityLabel="Attach" accessibilityRole="button"><Icon /></View>;`,
      errors: [{ messageId: "notAStop" }],
    },
    {
      code: `${view}export const A = () => <View accessibilityRole="button"><Text>Change</Text></View>;`,
      errors: [{ messageId: "notAStop" }],
    },
    {
      code: `${rn}export const A = ({ go }) => <Pressable onPress={go}><Icon name="x" /></Pressable>;`,
      errors: [{ messageId: "unnamed" }],
    },
    {
      code: `${aliasedRn}export const A = ({ go }) => <Tap onPress={go}><Icon name="x" /></Tap>;`,
      errors: [{ messageId: "unnamed" }],
    },
    {
      code: `${rn}export const A = ({ go }) => <Pressable onPress={go} />;`,
      errors: [{ messageId: "unnamed" }],
    },
    {
      code: `${rn}export const A = ({ body }) => <Pressable>{body}</Pressable>;`,
      errors: [{ messageId: "unnamed" }],
    },
    {
      code: 'export const A = ({ go }) => <CustomTap onPress={go}><Icon name="x" /></CustomTap>;',
      options: [{ controls: ["CustomTap"] }],
      errors: [{ messageId: "unnamed" }],
    },
    {
      code: 'export const A = ({ go }) => <Stack.Toolbar.Button icon="plus" onPress={go} />;',
      errors: [{ messageId: "unnamed" }],
    },
    {
      code: `${rn}export const A = ({ go }) => <Pressable onPress={go}>{({ pressed }) => <View className={pressed ? "a" : "b"} />}</Pressable>;`,
      errors: [{ messageId: "unnamed" }],
    },
  ],
});
