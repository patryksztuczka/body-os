import { amountLabel } from "@body-os/domain/nutrition/amount-label";
import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import { LoggedServing, SERVING_COUNT_MAX } from "@body-os/domain/nutrition/food-entry";
import type { FoodEntryChanges } from "@body-os/domain/nutrition/food-entry";
import { addIntakes, Intake, intakeOf } from "@body-os/domain/nutrition/intake";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import type { Product } from "@body-os/domain/nutrition/product";
import { AMOUNT_MAX } from "@body-os/domain/nutrition/serving";
import type { ServingName } from "@body-os/domain/nutrition/serving";
import { DateTime } from "effect";

export type ServingUnit = { readonly name: ServingName; readonly size: number };

export type EntryUnit = ServingUnit | null;

export type Portion = {
  readonly unit: EntryUnit;
  readonly quantity: number;
};

export type EntryDraft = Portion & {
  readonly meal: Meal;
  readonly eatenAt: DateTime.Zoned;
};

const SERVING_STEP = 0.5;

const BASIS_STEP = 10;

const sameName = (left: string, right: string) =>
  left.toLocaleLowerCase("pl") === right.toLocaleLowerCase("pl");

const toTenths = (value: number) => Math.round(value * 10) / 10;

const loggedUnitOf = (entry: FoodDayEntry): EntryUnit =>
  entry.serving === null
    ? null
    : { name: entry.serving.name, size: toTenths(entry.amount / entry.serving.count) };

export const unitsOf = (
  entry: FoodDayEntry,
  product: Product | undefined,
): ReadonlyArray<EntryUnit> => {
  const offered: ReadonlyArray<ServingUnit> = (product?.servings ?? []).map((serving) => ({
    name: serving.name,
    size: serving.amount,
  }));

  const logged = loggedUnitOf(entry);

  const withLogged =
    logged === null || offered.some((unit) => sameName(unit.name, logged.name))
      ? offered
      : [logged, ...offered];

  return [...withLogged, null];
};

export const isUnit = (draft: Portion, unit: EntryUnit): boolean =>
  draft.unit === null || unit === null ? draft.unit === unit : sameName(draft.unit.name, unit.name);

export const draftOf = (entry: FoodDayEntry): EntryDraft => ({
  unit: loggedUnitOf(entry),
  quantity: entry.serving === null ? entry.amount : entry.serving.count,
  meal: entry.meal,
  eatenAt: entry.eatenAt,
});

export const amountOf = (draft: Portion): number =>
  draft.unit === null ? draft.quantity : toTenths(draft.quantity * draft.unit.size);

export const servingOf = (draft: Portion): LoggedServing | null =>
  draft.unit === null ? null : new LoggedServing({ name: draft.unit.name, count: draft.quantity });

const countFor = (amount: number, unit: ServingUnit) =>
  Math.min(
    SERVING_COUNT_MAX,
    Math.max(SERVING_STEP, Math.round(amount / unit.size / SERVING_STEP) * SERVING_STEP),
  );

export const withUnit = <D extends Portion>(draft: D, unit: EntryUnit): D => {
  const amount = amountOf(draft);

  return {
    ...draft,
    unit,
    quantity: unit === null ? Math.max(1, Math.round(amount)) : countFor(amount, unit),
  };
};

const stepOf = (draft: Portion) => (draft.unit === null ? BASIS_STEP : SERVING_STEP);

const maximumOf = (draft: Portion) => (draft.unit === null ? AMOUNT_MAX : SERVING_COUNT_MAX);

export const canStepDown = (draft: Portion): boolean => draft.quantity > stepOf(draft);

export const canStepUp = (draft: Portion): boolean => draft.quantity < maximumOf(draft);

export const steppedDown = <D extends Portion>(draft: D): D => {
  const step = stepOf(draft);

  return { ...draft, quantity: Math.max(Math.min(draft.quantity, step), draft.quantity - step) };
};

export const steppedUp = <D extends Portion>(draft: D): D => ({
  ...draft,
  quantity: Math.min(maximumOf(draft), draft.quantity + stepOf(draft)),
});

export const intakeOfDraft = (entry: FoodDayEntry, draft: EntryDraft): Intake =>
  intakeOf(amountOf(draft), entry.nutritionValues);

export const changeOf = (entry: FoodDayEntry, draft: EntryDraft): Intake =>
  addIntakes([
    intakeOfDraft(entry, draft),
    new Intake({
      calories: -entry.intake.calories,
      protein: -entry.intake.protein,
      carbohydrates: -entry.intake.carbohydrates,
      fat: -entry.intake.fat,
      fibre: -entry.intake.fibre,
    }),
  ]);

export const quantityCaption = (basis: NutritionBasis, draft: Portion): string => {
  if (draft.unit === null) return basis;

  const label = amountLabel(amountOf(draft), servingOf(draft), basis);

  return label.slice(label.indexOf(" ") + 1);
};

const servingChanged = (entry: FoodDayEntry, serving: LoggedServing | null) =>
  serving === null || entry.serving === null
    ? serving !== entry.serving
    : !sameName(serving.name, entry.serving.name) || serving.count !== entry.serving.count;

const sameMoment = (left: DateTime.Zoned, right: DateTime.Zoned) =>
  DateTime.toEpochMillis(left) === DateTime.toEpochMillis(right) &&
  DateTime.zonedOffset(left) === DateTime.zonedOffset(right);

export const changesOf = (entry: FoodDayEntry, draft: EntryDraft): FoodEntryChanges => {
  const amount = amountOf(draft);
  const serving = servingOf(draft);

  const portion =
    amount !== entry.amount || servingChanged(entry, serving) ? { amount, serving } : {};

  const meal = draft.meal === entry.meal ? {} : { meal: draft.meal };
  const eatenAt = sameMoment(draft.eatenAt, entry.eatenAt) ? {} : { eatenAt: draft.eatenAt };

  return { ...portion, ...meal, ...eatenAt };
};

export const hasChanges = (entry: FoodDayEntry, draft: EntryDraft): boolean =>
  Object.keys(changesOf(entry, draft)).length > 0;
