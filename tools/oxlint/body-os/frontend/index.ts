import { eslintCompatPlugin } from "vite-plus/lint/plugins";

import { accessibleControlsRule } from "./rules/accessible-controls.ts";
import { featureBoundariesRule } from "./rules/feature-boundaries.ts";
import { hermesBuiltinsRule } from "./rules/hermes-builtins.ts";

const frontendPlugin = eslintCompatPlugin({
  meta: { name: "frontend" },
  rules: {
    "accessible-controls": accessibleControlsRule,
    "feature-boundaries": featureBoundariesRule,
    "hermes-builtins": hermesBuiltinsRule,
  },
});

export default frontendPlugin;
