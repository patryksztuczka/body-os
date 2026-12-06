import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { usNavyEstimate, whtr } from "./body-fat.ts";

describe("whtr", () => {
  it("divides the Waist by the height", () => {
    assert.strictEqual(whtr(90, 180), 0.5);
  });
});

describe("usNavyEstimate", () => {
  it("estimates a man's body fat from Waist, neck and height", () => {
    const estimate = usNavyEstimate({
      sex: "male",
      heightCm: 180,
      waistCm: 90,
      neckCm: 40,
      hipsCm: Option.none(),
    });

    assert.closeTo(Option.getOrThrow(estimate), 18.37, 0.01);
  });

  it("estimates a woman's body fat from Waist, hips, neck and height", () => {
    const estimate = usNavyEstimate({
      sex: "female",
      heightCm: 165,
      waistCm: 75,
      neckCm: 33,
      hipsCm: Option.some(100),
    });

    assert.closeTo(Option.getOrThrow(estimate), 29.43, 0.01);
  });

  it("has no estimate for a woman without hips", () => {
    const estimate = usNavyEstimate({
      sex: "female",
      heightCm: 165,
      waistCm: 75,
      neckCm: 33,
      hipsCm: Option.none(),
    });

    assert.isTrue(Option.isNone(estimate));
  });

  it("has no estimate when the neck is not smaller than the Waist", () => {
    const estimate = usNavyEstimate({
      sex: "male",
      heightCm: 180,
      waistCm: 40,
      neckCm: 40,
      hipsCm: Option.none(),
    });

    assert.isTrue(Option.isNone(estimate));
  });
});
