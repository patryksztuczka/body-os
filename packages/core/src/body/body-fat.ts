import type { Sex } from "@body-os/domain/body/body-profile";
import { Option } from "effect";

export const whtr = (waistCm: number, heightCm: number): number => waistCm / heightCm;

export interface UsNavyInput {
  readonly sex: Sex;
  readonly heightCm: number;
  readonly waistCm: number;
  readonly neckCm: number;
  readonly hipsCm: Option.Option<number>;
}

const navyPercent = (density: number) => 495 / density - 450;

export const usNavyEstimate = (input: UsNavyInput): Option.Option<number> => {
  if (input.sex === "male") {
    const girth = input.waistCm - input.neckCm;

    return girth > 0
      ? Option.some(
          navyPercent(1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(input.heightCm)),
        )
      : Option.none();
  }

  return Option.flatMap(input.hipsCm, (hipsCm) => {
    const girth = input.waistCm + hipsCm - input.neckCm;

    return girth > 0
      ? Option.some(
          navyPercent(1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(input.heightCm)),
        )
      : Option.none();
  });
};
