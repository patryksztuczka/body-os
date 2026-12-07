import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import { describe, expect, it } from "vite-plus/test";

import { EMPTY_LABEL_FRAME, readLabel } from "./label-parser.ts";
import type { LabelFrame } from "./label-parser.ts";
import {
  CONFIRMATIONS,
  FieldState,
  STUCK_AFTER_MS,
  confirmedCount,
  fieldStateOf,
  highlightsOf,
  isComplete,
  isStuck,
  labelReadingOf,
  scannedFrame,
  startLabelScan,
} from "./label-scan.ts";
import type { LabelScan } from "./label-scan.ts";
import type { NutritionReading } from "./product-draft.ts";
import { LABEL_TEXTS, linesOf, twarogPolttlusty } from "./testing/label-texts.ts";

const BOX = { x: 0.5, y: 0.5, width: 0.1, height: 0.02 };

const FRAME_MS = 250;

const frameOf = (values: NutritionReading, basis: NutritionBasis = "g"): LabelFrame => ({
  basis: { value: basis, box: BOX },
  values: Object.fromEntries(
    Object.entries(values).map(([field, value]) => [field, { value, box: BOX }]),
  ),
});

const scanOf = (frames: ReadonlyArray<LabelFrame>, scan: LabelScan = startLabelScan()) =>
  frames.reduce(
    (current, frame) =>
      scannedFrame(current, frame, current.at === undefined ? 0 : current.at + FRAME_MS),
    scan,
  );

const times = <A>(count: number, item: A): ReadonlyArray<A> =>
  Array.from({ length: count }, () => item);

const twarog = { calories: 131, protein: 19, carbohydrates: 3.5, fat: 4 };

describe("scannedFrame", () => {
  it("confirms a field only after it reads the same in several frames in a row", () => {
    const early = scanOf(times(CONFIRMATIONS - 1, frameOf({ protein: 19 })));
    const confirmed = scanOf([frameOf({ protein: 19 })], early);

    expect(labelReadingOf(early)).toBeUndefined();
    expect(fieldStateOf(early, "protein")).toStrictEqual(FieldState.Confirming());
    expect(labelReadingOf(confirmed)).toStrictEqual({ basis: "g", values: { protein: 19 } });
  });

  it("starts over when a frame reads another value or misses the field", () => {
    const changed = scanOf([
      frameOf({ protein: 19 }),
      frameOf({ protein: 19 }),
      frameOf({ protein: 18 }),
      frameOf({ protein: 19 }),
      frameOf({ protein: 19 }),
    ]);

    const missed = scanOf([
      frameOf({ protein: 19 }),
      frameOf({ protein: 19 }),
      frameOf({}),
      frameOf({ protein: 19 }),
      frameOf({ protein: 19 }),
    ]);

    expect(labelReadingOf(changed)?.values.protein).toBeUndefined();
    expect(labelReadingOf(missed)?.values.protein).toBeUndefined();
    expect(labelReadingOf(scanOf([frameOf({ protein: 19 })], missed))?.values.protein).toBe(19);
  });

  it("keeps a confirmed field when later frames read something else", () => {
    const scan = scanOf([
      ...times(CONFIRMATIONS, frameOf({ protein: 19 })),
      ...times(CONFIRMATIONS, frameOf({ protein: 9 })),
    ]);

    expect(labelReadingOf(scan)?.values.protein).toBe(19);
  });

  it("counts the basis and the four main fields, and is complete at 5 of 5", () => {
    const partial = scanOf(
      times(CONFIRMATIONS, frameOf({ calories: 131, protein: 19, salt: 0.1 })),
    );

    const complete = scanOf(times(CONFIRMATIONS, frameOf(twarog)));

    expect(confirmedCount(partial)).toBe(3);
    expect(isComplete(partial)).toBe(false);
    expect(confirmedCount(complete)).toBe(5);
    expect(isComplete(complete)).toBe(true);
  });

  it("checks calories against the macronutrients with the backend's Consistency Check", () => {
    const scan = scanOf(times(CONFIRMATIONS * 3, frameOf({ ...twarog, calories: 313 })));

    expect(labelReadingOf(scan)?.values).toStrictEqual({
      protein: 19,
      carbohydrates: 3.5,
      fat: 4,
    });
    expect(fieldStateOf(scan, "calories")).toStrictEqual(FieldState.Inconsistent());
    expect(isComplete(scan)).toBe(false);

    const corrected = scanOf(times(CONFIRMATIONS, frameOf(twarog)), scan);

    expect(labelReadingOf(corrected)?.values.calories).toBe(131);
  });

  it("drops sugars read above the carbohydrates", () => {
    const scan = scanOf(times(CONFIRMATIONS, frameOf({ ...twarog, sugars: 35 })));

    expect(labelReadingOf(scan)?.values.sugars).toBeUndefined();
    expect(labelReadingOf(scan)?.values.calories).toBe(131);
  });

  it("starts over when the basis changes before it is confirmed", () => {
    const scan = scanOf([
      frameOf({ protein: 19 }, "g"),
      frameOf({ protein: 19 }, "g"),
      frameOf({ protein: 19 }, "ml"),
      frameOf({ protein: 19 }, "ml"),
    ]);

    expect(labelReadingOf(scan)).toBeUndefined();
    expect(labelReadingOf(scanOf([frameOf({ protein: 19 }, "ml")], scan))).toStrictEqual({
      basis: "ml",
      values: { protein: 19 },
    });
  });

  it("ignores frames from a table with another basis once the basis is confirmed", () => {
    const scan = scanOf([
      ...times(CONFIRMATIONS, frameOf({}, "g")),
      ...times(CONFIRMATIONS, frameOf({ protein: 3.4 }, "ml")),
    ]);

    expect(labelReadingOf(scan)).toStrictEqual({ basis: "g", values: {} });
  });

  it("says it is stuck when nothing new is confirmed for a while", () => {
    const frames = CONFIRMATIONS + STUCK_AFTER_MS / FRAME_MS - 1;
    const waiting = scanOf(times(frames, frameOf({ protein: 19 })));
    const stuck = scanOf([frameOf({ protein: 19 })], waiting);

    expect(isStuck(waiting)).toBe(false);
    expect(isStuck(stuck)).toBe(true);
    expect(fieldStateOf(stuck, "protein")).toStrictEqual(FieldState.Confirmed({ value: 19 }));
    expect(fieldStateOf(stuck, "fat")).toStrictEqual(FieldState.Unreadable());
    expect(isStuck(scanOf(times(CONFIRMATIONS, frameOf({ fat: 4 })), stuck))).toBe(false);
  });

  it("highlights what the latest frame read and whether it is confirmed", () => {
    const scan = scanOf([
      ...times(CONFIRMATIONS, frameOf({ protein: 19 })),
      frameOf({ protein: 19, fat: 4 }),
    ]);

    expect(highlightsOf(scan).map(({ field, confirmed }) => [field, confirmed])).toStrictEqual([
      ["basis", true],
      ["protein", true],
      ["fat", false],
    ]);
  });
});

describe("a Label Scan of real labels", () => {
  it.each(LABEL_TEXTS.map((label) => [label.name, label] as const))(
    "confirms what %s reads after a few frames",
    (_name, label) => {
      const frame = readLabel(linesOf(label.text));
      const scan = scanOf(times(CONFIRMATIONS, frame));

      expect(labelReadingOf(scan)).toStrictEqual(
        label.basis === undefined ? undefined : { basis: label.basis, values: label.values },
      );
    },
  );

  it("never returns a value it has not read the same in several frames in a row", () => {
    const layouts = [linesOf(twarogPolttlusty.text), linesOf(twarogPolttlusty.text, "rows")];

    const noisy = (seed: number): LabelFrame => {
      const lines = layouts[seed % 2] ?? [];

      const corrupted = lines.map((line, index) =>
        (seed * 7 + index) % 5 === 0
          ? {
              words: line.words.map((word) => ({
                ...word,
                text: word.text.replace(/\d/, String((seed + index) % 10)),
              })),
            }
          : line,
      );

      return seed % 4 === 3 ? EMPTY_LABEL_FRAME : readLabel(corrupted);
    };

    let confirmed = 0;

    for (let run = 0; run < 40; run += 1) {
      const frames = Array.from({ length: 12 }, (_, index) => noisy(run * 31 + index * 17));
      const reading = labelReadingOf(scanOf(frames));

      confirmed += Object.keys(reading?.values ?? {}).length;

      for (const [field, value] of Object.entries(reading?.values ?? {})) {
        const inARow = frames.some((_, start) => {
          const window = frames.slice(start, start + CONFIRMATIONS);

          return (
            window.length === CONFIRMATIONS &&
            window.every((frame) =>
              Object.entries(frame.values).some(
                ([read, item]) => read === field && item.value === value,
              ),
            )
          );
        });

        expect(inARow, `${field} ${value} in run ${run}`).toBe(true);
      }
    }

    expect(confirmed).toBeGreaterThan(0);
  });
});
