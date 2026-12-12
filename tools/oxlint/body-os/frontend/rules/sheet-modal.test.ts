import { tester } from "../../../rule-tester.ts";
import { sheetModalRule } from "./sheet-modal.ts";

const screen = "apps/mobile/src/features/nutrition/components/copy-yesterday-sheet.tsx";

const allowed = "apps/mobile/src/shared/ui/sheet-modal.tsx";

tester.run("@body-os/frontend/sheet-modal", sheetModalRule, {
  valid: [
    { code: 'import { Modal } from "react-native";', filename: allowed },
    { code: 'import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";', filename: screen },
    { code: 'import { View } from "react-native";', filename: screen },
  ],
  invalid: [
    {
      code: 'import { Modal } from "react-native";',
      filename: screen,
      errors: [{ messageId: "rawModal" }],
    },
    {
      code: 'import { Modal as RNModal } from "react-native";',
      filename: screen,
      errors: [{ messageId: "rawModal" }],
    },
    {
      code: 'import * as RN from "react-native"; const C = () => <RN.Modal visible />;',
      filename: screen,
      errors: [{ messageId: "rawModal" }],
    },
  ],
});
