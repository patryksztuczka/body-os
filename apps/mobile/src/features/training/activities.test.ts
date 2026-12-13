import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  activitiesOfDay,
  activityCaption,
  activityFacts,
  activityTimeText,
  activityTitle,
  distanceText,
  nonStrengthActivities,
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

  it("lists only what the watch recorded", () => {
    const facts = (changes: Parameters<typeof activityOf>[1]) =>
      activityFacts(activityOf("00000000-0000-4000-8000-0000000000d1", changes));

    expect(
      facts({
        day,
        distanceMeters: 5_230,
        averageHeartRate: 141.6,
        trainingLoad: 87.2,
        calories: 412,
      }),
    ).toStrictEqual([
      { key: "distance", text: "5,2 km" },
      { key: "heart-rate", text: "Tętno śr. 142 bpm" },
      { key: "load", text: "Obciążenie 87" },
      { key: "calories", text: "412 kcal" },
    ]);
    expect(facts({ day, distanceMeters: 0 })).toStrictEqual([]);
  });
});
