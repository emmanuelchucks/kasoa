import type { Plugin } from "vite-plus/lint/plugins";
import { definePlugin } from "vite-plus/lint/plugins";
import { compiledRender } from "./rules/compiled-render.ts";
import { controlHasName } from "./rules/control-has-name.ts";
import { disableReason } from "./rules/disable-reason.ts";
import { effectsInHooks } from "./rules/effects-in-hooks.ts";
import { emptyCatchReason } from "./rules/empty-catch-reason.ts";
import { legendListOnly } from "./rules/legend-list-only.ts";
import { noDynamicImport } from "./rules/no-dynamic-import.ts";
import { noMappedScrollview } from "./rules/no-mapped-scrollview.ts";
import { noShadowedGlobals } from "./rules/no-shadowed-globals.ts";
import { restrictedNames } from "./rules/restricted-names.ts";
import { testTimeout } from "./rules/test-timeout.ts";
import { wholeEnv } from "./rules/whole-env.ts";

const kasoaPlugin: Plugin = definePlugin({
  meta: { name: "kasoa" },
  rules: {
    "compiled-render": compiledRender,
    "control-has-name": controlHasName,
    "disable-reason": disableReason,
    "effects-in-hooks": effectsInHooks,
    "empty-catch-reason": emptyCatchReason,
    "legend-list-only": legendListOnly,
    "no-dynamic-import": noDynamicImport,
    "no-mapped-scrollview": noMappedScrollview,
    "no-shadowed-globals": noShadowedGlobals,
    "restricted-names": restrictedNames,
    "test-timeout": testTimeout,
    "whole-env": wholeEnv,
  },
});

export { keyName } from "./key-name.ts";
export default kasoaPlugin;
