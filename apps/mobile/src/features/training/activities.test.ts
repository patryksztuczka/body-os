import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { palette } from "../../shared/ui/palette.ts";
import {
  activitiesOfDay,
  activityCaption,
  activityDetails,
  activityFigures,
  activityKind,
  activityLook,
  activityTimeText,
  activityTitle,
  daySummaryFacts,
  daySummaryOf,
  distanceText,
  heartRateZones,
  heartRateZonesLabel,
  movementTitle,
  nonStrengthActivities,
  paceText,
  speedText,
} from "./activities.ts";
import { activityOf } from "./testing/training-in-memory.ts";

const day = Day.make("2026-12-06");

const warsaw = DateTime.zoneMakeNamedUnsafe("Europe/Warsaw");

describe("activities", () => {
  it("leaves out strength Activities, which come as Workout Drafts", () => {
    const run = activityOf("00000000-0000-4000-8000-0000000000d1", { day });

    const lifting = activityOf("00000000-0000-4000-8000-0000000000d2", {
      day,
      activityType: "strength_training",
    });

    expect(nonStrengthActivities([run, lifting])).toStrictEqual([run]);
  });

  it("keeps the selected Day's Activities in the order they started", () => {
    const evening = activityOf("00000000-0000-4000-8000-0000000000d1", {
      day,
      startedAt: DateTime.makeUnsafe("2026-12-06T17:00:00.000Z"),
    });

    const morning = activityOf("00000000-0000-4000-8000-0000000000d2", {
      day,
      startedAt: DateTime.makeUnsafe("2026-12-06T06:00:00.000Z"),
    });

    const otherDay = activityOf("00000000-0000-4000-8000-0000000000d3", {
      day: Day.make("2026-12-07"),
    });

    expect(activitiesOfDay([evening, otherDay, morning], day)).toStrictEqual([morning, evening]);
  });

  it("names a known type in Polish, else uses the watch's name, else a generic word", () => {
    const of = (activityType: string, name: string | null) =>
      activityTitle(
        activityOf("00000000-0000-4000-8000-0000000000d1", { day, activityType, name }),
      );

    expect(of("running", "Warszawa Bieganie")).toBe("Bieg");
    expect(of("indoor_cardio", null)).toBe("Cardio");
    expect(of("kayaking", "Kajak po Wiśle")).toBe("Kajak po Wiśle");
    expect(of("kayaking", "  ")).toBe("Aktywność");
    expect(of("kayaking", null)).toBe("Aktywność");
  });

  it("shows the watch's name as a caption only when it says more than the title", () => {
    const of = (activityType: string, name: string | null) =>
      activityCaption(
        activityOf("00000000-0000-4000-8000-0000000000d1", { day, activityType, name }),
      );

    expect(of("running", "Warszawa Bieganie")).toBe("Warszawa Bieganie");
    expect(of("running", "bieg")).toBeUndefined();
    expect(of("kayaking", "Kajak")).toBeUndefined();
    expect(of("running", null)).toBeUndefined();
  });

  it("shows the local start time and the duration", () => {
    const run = (durationSeconds: number | null) =>
      activityOf("00000000-0000-4000-8000-0000000000d1", {
        day,
        startedAt: DateTime.makeUnsafe("2026-12-06T16:05:00.000Z"),
        durationSeconds,
      });

    expect(activityTimeText(run(3_900), warsaw)).toBe("17:05 · 1 h 5 min");
    expect(activityTimeText(run(null), warsaw)).toBe("17:05");
  });

  it("writes a distance in kilometres, or in metres under one kilometre", () => {
    expect(distanceText(7_049)).toBe("7,0 km");
    expect(distanceText(12_360)).toBe("12,4 km");
    expect(distanceText(850.4)).toBe("850 m");
  });

  it("groups the watch's types into kinds, each with its own glyph and colour", () => {
    const kind = (activityType: string) => activityKind({ activityType });

    expect(["running", "treadmill_running", "trail_running"].map(kind)).toStrictEqual([
      "run",
      "run",
      "run",
    ]);
    expect(["walking", "hiking"].map(kind)).toStrictEqual(["walk", "walk"]);
    expect(["cycling", "indoor_cycling", "mountain_biking", "road_biking"].map(kind)).toStrictEqual(
      ["ride", "ride", "ride", "ride"],
    );
    expect(["swimming", "lap_swimming", "open_water_swimming"].map(kind)).toStrictEqual([
      "swim",
      "swim",
      "swim",
    ]);
    expect(["yoga", "kayaking"].map(kind)).toStrictEqual(["other", "other"]);
    expect(activityLook({ activityType: "hiking" })).toStrictEqual({
      glyph: "walk",
      colour: palette.activityWalk,
    });
    expect(activityLook({ activityType: "tennis" })).toStrictEqual({
      glyph: "activity",
      colour: palette.activityOther,
    });
  });

  it("writes a pace per kilometre and a speed", () => {
    expect(paceText(2_520, 7_030)).toBe("5:58 /km");
    expect(paceText(1_799.8, 5_000)).toBe("6:00 /km");
    expect(speedText(4_200, 24_800)).toBe("21,3 km/h");
  });

  it("sums the Day: count, time, distance, load and calories the watch recorded", () => {
    const of = (id: string, changes: Partial<Parameters<typeof activityOf>[1]>) =>
      activityOf(id, { day, ...changes });

    const summary = daySummaryOf([
      of("00000000-0000-4000-8000-0000000000d1", {
        durationSeconds: 2_520,
        distanceMeters: 7_030,
        trainingLoad: 96.4,
        calories: 560,
      }),
      of("00000000-0000-4000-8000-0000000000d2", {
        durationSeconds: 3_300,
        distanceMeters: 4_300,
        trainingLoad: 12,
        calories: 930,
      }),
      of("00000000-0000-4000-8000-0000000000d3", { activityType: "yoga", distanceMeters: 0 }),
    ]);

    expect(summary).toStrictEqual({
      count: 3,
      totalSeconds: 5_820,
      distanceMeters: 11_330,
      trainingLoad: 108.4,
      calories: 1_490,
    });
    expect(movementTitle(summary)).toBe("3 aktywności · 1 h 37 min");
    expect(daySummaryFacts(summary)).toStrictEqual([
      { key: "distance", value: "11,3", label: "km" },
      { key: "load", value: "108", label: "obciążenie" },
      { key: "calories", value: "1\u00a0490", label: "kcal" },
    ]);
  });

  it("leaves out of the Day's summary what the watch did not record", () => {
    const summary = daySummaryOf([
      activityOf("00000000-0000-4000-8000-0000000000d1", { day, activityType: "yoga" }),
      activityOf("00000000-0000-4000-8000-0000000000d2", { day, activityType: "yoga" }),
    ]);

    expect(movementTitle(summary)).toBe("2 aktywności");
    expect(daySummaryFacts(summary)).toStrictEqual([]);
  });

  it("shows no summary row for a single Activity", () => {
    const summary = daySummaryOf([
      activityOf("00000000-0000-4000-8000-0000000000d1", {
        day,
        durationSeconds: 2_520,
        distanceMeters: 7_030,
      }),
    ]);

    expect(movementTitle(summary)).toBe("1 aktywność · 42 min");
    expect(daySummaryFacts(summary)).toStrictEqual([]);
  });

  it.each([
    [1, "1 aktywność"],
    [4, "4 aktywności"],
    [5, "5 aktywności"],
    [12, "12 aktywności"],
    [22, "22 aktywności"],
  ])("counts %i Activities as %s", (count, text) => {
    expect(
      movementTitle({
        count,
        totalSeconds: null,
        distanceMeters: null,
        trainingLoad: null,
        calories: null,
      }),
    ).toBe(text);
  });

  it("puts the distance first with pace, speed or heart rate under it, else the heart rate alone", () => {
    const figures = (changes: Partial<Parameters<typeof activityOf>[1]>) =>
      activityFigures(activityOf("00000000-0000-4000-8000-0000000000d1", { day, ...changes }));

    expect(
      figures({ activityType: "running", durationSeconds: 2_520, distanceMeters: 7_030 }),
    ).toStrictEqual({ primary: "7,0 km", secondary: "5:58 /km" });
    expect(
      figures({
        activityType: "cycling",
        durationSeconds: 4_200,
        distanceMeters: 24_800,
        averageHeartRate: 131,
      }),
    ).toStrictEqual({ primary: "24,8 km", secondary: "21,3 km/h" });
    expect(
      figures({ activityType: "swimming", distanceMeters: 1_500, averageHeartRate: 128.4 }),
    ).toStrictEqual({ primary: "1,5 km", secondary: "128 bpm" });
    expect(
      figures({ activityType: "walking", distanceMeters: 4_300, averageHeartRate: 98 }),
    ).toStrictEqual({ primary: "4,3 km", secondary: "98 bpm" });
    expect(
      figures({ activityType: "yoga", distanceMeters: 0, averageHeartRate: 88 }),
    ).toStrictEqual({ primary: "88 bpm", secondary: undefined });
    expect(figures({ activityType: "yoga" })).toStrictEqual({
      primary: undefined,
      secondary: undefined,
    });
  });

  it("lists only the details the watch recorded", () => {
    const details = (changes: Partial<Parameters<typeof activityOf>[1]>) =>
      activityDetails(activityOf("00000000-0000-4000-8000-0000000000d1", { day, ...changes }));

    expect(
      details({
        averageHeartRate: 147.6,
        trainingLoad: 96.4,
        calories: 1_560,
        maxHeartRate: 171,
        elevationGainMeters: 84.4,
      }),
    ).toStrictEqual([
      { key: "heart-rate", value: "148", label: "tętno śr." },
      { key: "load", value: "96", label: "obciążenie" },
      { key: "calories", value: "1\u00a0560", label: "kcal" },
      { key: "max-heart-rate", value: "171", label: "tętno maks." },
      { key: "elevation", value: "84 m", label: "przewyższenie" },
    ]);
    expect(details({})).toStrictEqual([]);
  });

  it("splits the time in heart-rate zones into shares, or gives none without zone time", () => {
    const zones = heartRateZones(
      activityOf("00000000-0000-4000-8000-0000000000d1", {
        day,
        hrZone1Seconds: 200,
        hrZone2Seconds: 900,
        hrZone3Seconds: 600,
        hrZone4Seconds: 300,
        hrZone5Seconds: null,
      }),
    );

    expect(zones.map(({ zone, share }) => [zone, share])).toStrictEqual([
      [1, 0.1],
      [2, 0.45],
      [3, 0.3],
      [4, 0.15],
      [5, 0],
    ]);
    expect(zones.map(({ colour }) => colour)).toStrictEqual([
      "#c5cbe6",
      "#8a98dc",
      palette.tintPrimary,
      palette.statusWatch,
      palette.statusAlert,
    ]);
    expect(heartRateZonesLabel(zones)).toBe(
      "Czas w strefach tętna: strefa 1: 3 min, strefa 2: 15 min, strefa 3: 10 min, strefa 4: 5 min, strefa 5: 0 min",
    );
    expect(
      heartRateZones(
        activityOf("00000000-0000-4000-8000-0000000000d1", { day, hrZone1Seconds: 0 }),
      ),
    ).toStrictEqual([]);
  });
});
