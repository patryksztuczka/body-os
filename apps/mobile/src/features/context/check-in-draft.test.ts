import { CheckIn, Energy, Note, Soreness, Tag } from "@body-os/domain/context/check-in";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  customTagFrom,
  draftOf,
  newCheckInFrom,
  tagsOffered,
  toggleTag,
} from "./check-in-draft.ts";

const savedAt = DateTime.makeUnsafe("2026-12-06T20:00:00.000Z");

const saved = new CheckIn({
  day: Day.make("2026-12-06"),
  tags: [Tag.make("sauna"), Tag.make("joga")],
  energy: Energy.make(4),
  soreness: null,
  note: Note.make("Długi spacer"),
  createdAt: savedAt,
  updatedAt: savedAt,
});

describe("check-in draft", () => {
  it("starts empty for a Day nobody logged", () => {
    expect(newCheckInFrom(draftOf(Option.none()))).toStrictEqual({ tags: [] });
  });

  it("starts from the saved Check-in and sends every field back", () => {
    expect(newCheckInFrom(draftOf(Option.some(saved)))).toStrictEqual({
      tags: ["sauna", "joga"],
      energy: 4,
      note: "Długi spacer",
    });
  });

  it("turns a Tag on and off", () => {
    const empty = draftOf(Option.none());
    const sauna = Tag.make("sauna");

    expect(toggleTag(empty, sauna).tags).toStrictEqual([sauna]);
    expect(toggleTag(toggleTag(empty, sauna), sauna).tags).toStrictEqual([]);
  });

  it("stops adding Tags at twenty", () => {
    const full = Array.from({ length: 20 }, (_, index) => Tag.make(`tag ${index}`));
    const draft = { ...draftOf(Option.none()), tags: full };

    expect(toggleTag(draft, Tag.make("sauna")).tags).toHaveLength(20);
  });

  it("writes a custom Tag in lower case and refuses an empty or too long one", () => {
    expect(customTagFrom("  Zimny Prysznic ")).toStrictEqual(Option.some("zimny prysznic"));
    expect(Option.isNone(customTagFrom("   "))).toBe(true);
    expect(Option.isNone(customTagFrom("x".repeat(41)))).toBe(true);
  });

  it("offers the known Tags first, then the ones only this Check-in has", () => {
    const draft = draftOf(Option.some(saved));

    expect(tagsOffered([Tag.make("alkohol"), Tag.make("sauna")], draft)).toStrictEqual([
      "alkohol",
      "sauna",
      "joga",
    ]);
  });

  it("leaves out a Note of only spaces and trims the rest", () => {
    const draft = draftOf(Option.none());

    expect(newCheckInFrom({ ...draft, note: "   " })).toStrictEqual({ tags: [] });
    expect(newCheckInFrom({ ...draft, note: " Źle spałem " })).toStrictEqual({
      tags: [],
      note: "Źle spałem",
    });
  });

  it("sends Energy and Soreness only once they are picked", () => {
    const draft = {
      ...draftOf(Option.none()),
      energy: Option.some(Energy.make(2)),
      soreness: Option.some(Soreness.make(5)),
    };

    expect(newCheckInFrom(draft)).toStrictEqual({ tags: [], energy: 2, soreness: 5 });
  });
});
