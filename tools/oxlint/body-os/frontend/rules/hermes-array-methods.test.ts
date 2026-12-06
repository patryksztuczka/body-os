import { tester } from "../../../rule-tester.ts";
import { hermesArrayMethodsRule } from "./hermes-array-methods.ts";

const screen = "apps/mobile/src/features/training/components/weekly-volume-card.tsx";

const valid = (code: string) => ({ code, filename: screen });

const invalid = (code: string) => ({ ...valid(code), errors: [{ messageId: "missing" }] });

tester.run("@body-os/frontend/hermes-array-methods", hermesArrayMethodsRule, {
  valid: [
    valid("const sorted = [...sets].sort((a, b) => a - b);"),
    valid("const reversed = [...sets].reverse();"),
    valid('const picked = sets["toSorted"];'),
    valid("const toSorted = (items) => items;"),
  ],
  invalid: [
    invalid("const sorted = sets.toSorted((a, b) => a - b);"),
    invalid("const reversed = sets.filter(Boolean).toReversed();"),
    invalid("const spliced = sets.toSpliced(1, 1);"),
  ],
});
