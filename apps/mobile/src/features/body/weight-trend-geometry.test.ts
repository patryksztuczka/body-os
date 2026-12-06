import { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { weightTrendGeometry } from "./weight-trend-geometry.ts";

const point = (takenAt: string, weightKg: number, trendKg: number) =>
  new WeightTrendPoint({
    weighIn: new WeighIn({
      takenAt: DateTime.makeUnsafe(takenAt),
      weightKg,
      source: "apple-health",
      biaReading: Option.none(),
    }),
    trendKg,
  });

const SIZE = { width: 100, height: 50, inset: 5 };

describe("weightTrendGeometry", () => {
  it("needs two Weigh-ins to draw a line", () => {
    expect(weightTrendGeometry([point("2026-12-01T07:00:00Z", 82, 82)], SIZE)).toStrictEqual(
      Option.none(),
    );
  });

  it("spreads the Weigh-ins over time and puts the heaviest at the top", () => {
    const geometry = Option.getOrThrow(
      weightTrendGeometry(
        [
          point("2026-12-01T07:00:00Z", 84, 84),
          point("2026-12-02T07:00:00Z", 82, 83),
          point("2026-12-03T07:00:00Z", 83, 83),
        ],
        SIZE,
      ),
    );

    expect(geometry.weighIns).toStrictEqual([
      { x: 5, y: 5 },
      { x: 50, y: 45 },
      { x: 95, y: 25 },
    ]);
    expect(geometry.trendPath).toBe("M5 5 L50 25 L95 25");
    expect([geometry.lowestKg, geometry.highestKg]).toStrictEqual([82, 84]);
  });

  it("spans the width it is drawn at", () => {
    const geometry = Option.getOrThrow(
      weightTrendGeometry(
        [point("2026-12-01T07:00:00Z", 84, 84), point("2026-12-03T07:00:00Z", 82, 82)],
        { ...SIZE, width: 361 },
      ),
    );

    expect(geometry.trendPath).toBe("M5 5 L356 45");
  });

  it("keeps a flat trend in the middle instead of dividing by zero", () => {
    const geometry = Option.getOrThrow(
      weightTrendGeometry(
        [point("2026-12-01T07:00:00Z", 80, 80), point("2026-12-02T07:00:00Z", 80, 80)],
        SIZE,
      ),
    );

    expect(geometry.trendPath).toBe("M5 25 L95 25");
  });
});
