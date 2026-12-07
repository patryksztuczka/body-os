import { checkConsistency } from "@body-os/domain/nutrition/consistency-check";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import type { InconsistentField } from "@body-os/domain/nutrition/nutrition.errors";
import { Data, Result } from "effect";

import { EMPTY_LABEL_FRAME } from "./label-parser.ts";
import type { LabelFrame, TextBox } from "./label-parser.ts";
import { EXTRA_FIELDS, MAIN_FIELDS } from "./product-draft.ts";
import type { ExtraField, LabelReading, NutritionField } from "./product-draft.ts";

export const CONFIRMATIONS = 3;

export const STUCK_AFTER_MS = 6000;

export const SCAN_FIELDS = ["basis", ...MAIN_FIELDS] as const;

export type ScanField = (typeof SCAN_FIELDS)[number];

const FIELDS: ReadonlyArray<NutritionField> = [...MAIN_FIELDS, ...EXTRA_FIELDS];

type Track<A> = {
  readonly candidate: A | undefined;
  readonly streak: number;
  readonly confirmed: A | undefined;
  readonly rejected: ReadonlyArray<A>;
};

export type LabelScan = {
  readonly basis: Track<NutritionBasis>;
  readonly values: Readonly<Record<NutritionField, Track<number>>>;
  readonly frame: LabelFrame;
  readonly startedAt: number | undefined;
  readonly progressAt: number | undefined;
  readonly at: number | undefined;
};

export type FieldState = Data.TaggedEnum<{
  Confirmed: { readonly value: number | NutritionBasis };
  Confirming: {};
  Searching: {};
  Unreadable: {};
  Inconsistent: {};
}>;

export const FieldState = Data.taggedEnum<FieldState>();

export type Highlight = {
  readonly field: ScanField | NutritionField;
  readonly box: TextBox;
  readonly confirmed: boolean;
};

const emptyTrack = <A>(): Track<A> => ({
  candidate: undefined,
  streak: 0,
  confirmed: undefined,
  rejected: [],
});

const emptyValues = (): Readonly<Record<NutritionField, Track<number>>> => ({
  calories: emptyTrack(),
  protein: emptyTrack(),
  carbohydrates: emptyTrack(),
  fat: emptyTrack(),
  sugars: emptyTrack(),
  salt: emptyTrack(),
  fibre: emptyTrack(),
  saturatedFat: emptyTrack(),
});

export const startLabelScan = (): LabelScan => ({
  basis: emptyTrack(),
  values: emptyValues(),
  frame: EMPTY_LABEL_FRAME,
  startedAt: undefined,
  progressAt: undefined,
  at: undefined,
});

const tracked = <A>(track: Track<A>, read: A | undefined): Track<A> => {
  if (track.confirmed !== undefined) return track;

  if (read === undefined || track.rejected.includes(read)) return { ...track, streak: 0 };

  const streak = read === track.candidate ? track.streak + 1 : 1;

  return {
    ...track,
    candidate: read,
    streak,
    confirmed: streak >= CONFIRMATIONS ? read : undefined,
  };
};

const rejected = <A>(track: Track<A>): Track<A> =>
  track.confirmed === undefined
    ? track
    : {
        candidate: undefined,
        streak: 0,
        confirmed: undefined,
        rejected: [...track.rejected, track.confirmed],
      };

const blamed = (field: InconsistentField): ReadonlyArray<NutritionField> =>
  field === "macronutrients" ? ["protein", "carbohydrates", "fat"] : [field];

const confirmedOf = (
  values: Readonly<Record<NutritionField, Track<number>>>,
  field: NutritionField,
): number | undefined => values[field].confirmed;

const checked = (
  values: Readonly<Record<NutritionField, Track<number>>>,
): Readonly<Record<NutritionField, Track<number>>> => {
  const [calories, protein, carbohydrates, fat] = MAIN_FIELDS.map((field) =>
    confirmedOf(values, field),
  );

  if (
    calories === undefined ||
    protein === undefined ||
    carbohydrates === undefined ||
    fat === undefined
  ) {
    return values;
  }

  const result = checkConsistency(
    new NutritionValues({
      calories,
      protein,
      carbohydrates,
      fat,
      sugars: confirmedOf(values, "sugars") ?? null,
      saturatedFat: confirmedOf(values, "saturatedFat") ?? null,
      fibre: confirmedOf(values, "fibre") ?? null,
      salt: confirmedOf(values, "salt") ?? null,
    }),
  );

  if (Result.isSuccess(result)) return values;

  const fields = blamed(result.failure.field);
  const next = { ...values };

  for (const field of fields) next[field] = rejected(values[field]);

  return checked(next);
};

const countOf = (scan: Pick<LabelScan, "basis" | "values">): number =>
  (scan.basis.confirmed === undefined ? 0 : 1) +
  MAIN_FIELDS.filter((field) => scan.values[field].confirmed !== undefined).length +
  EXTRA_FIELDS.filter((field) => scan.values[field].confirmed !== undefined).length;

export const scannedFrame = (scan: LabelScan, frame: LabelFrame, at: number): LabelScan => {
  const startedAt = scan.startedAt ?? at;
  const confirmedBasis = scan.basis.confirmed;
  const read = frame.basis?.value;

  if (confirmedBasis !== undefined && read !== undefined && read !== confirmedBasis) {
    return { ...scan, frame: EMPTY_LABEL_FRAME, startedAt, at };
  }

  const fresh =
    confirmedBasis === undefined &&
    read !== undefined &&
    scan.basis.candidate !== undefined &&
    read !== scan.basis.candidate;

  const before = fresh ? { ...scan, values: emptyValues() } : scan;
  const basis = tracked(before.basis, read);
  const values = { ...before.values };

  for (const field of FIELDS)
    values[field] = tracked(before.values[field], frame.values[field]?.value);

  const next = { basis, values: checked(values) };
  const progressed = countOf(next) > countOf(before);

  return {
    ...next,
    frame,
    startedAt,
    progressAt: progressed ? at : (scan.progressAt ?? startedAt),
    at,
  };
};

export const confirmedCount = (scan: LabelScan): number =>
  (scan.basis.confirmed === undefined ? 0 : 1) +
  MAIN_FIELDS.filter((field) => scan.values[field].confirmed !== undefined).length;

export const isComplete = (scan: LabelScan): boolean => confirmedCount(scan) === SCAN_FIELDS.length;

export const isStuck = (scan: LabelScan): boolean =>
  !isComplete(scan) &&
  scan.at !== undefined &&
  scan.progressAt !== undefined &&
  scan.at - scan.progressAt >= STUCK_AFTER_MS;

export const labelReadingOf = (scan: LabelScan): LabelReading | undefined => {
  const basis = scan.basis.confirmed;

  if (basis === undefined) return undefined;

  const values: Partial<Record<NutritionField, number>> = {};

  for (const field of FIELDS) {
    const value = scan.values[field].confirmed;

    if (value !== undefined) values[field] = value;
  }

  return { basis, values };
};

const stateOf = <A extends number | NutritionBasis>(
  track: Track<A>,
  stuck: boolean,
): FieldState => {
  if (track.confirmed !== undefined) return FieldState.Confirmed({ value: track.confirmed });

  if (stuck) return track.rejected.length > 0 ? FieldState.Inconsistent() : FieldState.Unreadable();

  if (track.rejected.length > 0 && track.candidate === undefined) return FieldState.Inconsistent();

  return track.candidate === undefined ? FieldState.Searching() : FieldState.Confirming();
};

export const fieldStateOf = (scan: LabelScan, field: ScanField | NutritionField): FieldState =>
  field === "basis"
    ? stateOf(scan.basis, isStuck(scan))
    : stateOf(scan.values[field], isStuck(scan));

export const confirmedExtras = (scan: LabelScan): ReadonlyArray<ExtraField> =>
  EXTRA_FIELDS.filter((field) => scan.values[field].confirmed !== undefined);

export const highlightsOf = (scan: LabelScan): ReadonlyArray<Highlight> => {
  const { basis, values } = scan.frame;

  const fieldHighlights = FIELDS.flatMap((field): ReadonlyArray<Highlight> => {
    const read = values[field];

    return read === undefined
      ? []
      : [{ field, box: read.box, confirmed: scan.values[field].confirmed === read.value }];
  });

  return basis === undefined
    ? fieldHighlights
    : [
        { field: "basis", box: basis.box, confirmed: scan.basis.confirmed === basis.value },
        ...fieldHighlights,
      ];
};
