import { tester } from "../../../rule-tester.ts";
import { hermesBuiltinsRule } from "./hermes-builtins.ts";

const filename = "apps/mobile/src/features/analysis/patterns.ts";

tester.run("@body-os/frontend/hermes-builtins", hermesBuiltinsRule, {
  valid: [
    { code: "const sorted = [...items].sort((a, b) => a - b);", filename },
    { code: "const last = items.at(-1);", filename },
    { code: 'const value = record["toSorted"];', filename },
  ],
  invalid: [
    {
      code: "const sorted = items.toSorted((a, b) => a - b);",
      filename,
      errors: [{ messageId: "missing" }],
    },
    { code: "const reversed = items.toReversed();", filename, errors: [{ messageId: "missing" }] },
    { code: "const rest = items.toSpliced(0, 1);", filename, errors: [{ messageId: "missing" }] },
  ],
});
