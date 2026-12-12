import { eslintCompatPlugin } from "vite-plus/lint/plugins";

import { accessibleControlsRule } from "./rules/accessible-controls.ts";
import { featureBoundariesRule } from "./rules/feature-boundaries.ts";
import { hermesArrayMethodsRule } from "./rules/hermes-array-methods.ts";
import { sheetModalRule } from "./rules/sheet-modal.ts";

const frontendPlugin = eslintCompatPlugin({
  meta: { name: "frontend" },
  rules: {
    "accessible-controls": accessibleControlsRule,
    "feature-boundaries": featureBoundariesRule,
    "hermes-array-methods": hermesArrayMethodsRule,
    "sheet-modal": sheetModalRule,
  },
});

export default frontendPlugin;
