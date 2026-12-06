import type { LoggedServing } from "./food-entry.ts";
import type { NutritionBasis } from "./nutrition-values.ts";

interface ServingForms {
  readonly one: string;
  readonly few: string;
  readonly many: string;
  readonly fraction: string;
}

const KNOWN_SERVINGS: ReadonlyMap<string, ServingForms> = new Map([
  [
    "opakowanie",
    { one: "opakowanie", few: "opakowania", many: "opakowań", fraction: "opakowania" },
  ],
  ["porcja", { one: "porcja", few: "porcje", many: "porcji", fraction: "porcji" }],
]);

const polishNumber = (value: number) => String(Math.round(value * 10) / 10).replace(".", ",");

const formOf = (forms: ServingForms, count: number) => {
  if (!Number.isInteger(count)) {
    return forms.fraction;
  }

  if (count === 1) {
    return forms.one;
  }

  const lastDigit = count % 10;
  const lastTwoDigits = count % 100;

  return lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14)
    ? forms.few
    : forms.many;
};

const servingLabel = ({ name, count }: LoggedServing) => {
  const lowerCase = name.toLocaleLowerCase("pl");
  const forms = KNOWN_SERVINGS.get(lowerCase);

  return forms === undefined
    ? `${polishNumber(count)} × ${lowerCase}`
    : `${polishNumber(count)} ${formOf(forms, count)}`;
};

export const amountLabel = (
  amount: number,
  serving: LoggedServing | null,
  basis: NutritionBasis,
): string => {
  const measured = `${polishNumber(amount)} ${basis}`;

  return serving === null ? measured : `${servingLabel(serving)} · ${measured}`;
};
