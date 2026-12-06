import { BUILT_IN_TAGS, Tag } from "@body-os/domain/context/check-in";
import { assert, describe, it } from "@effect/vitest";

import { distinctTags, tagDictionary } from "./tags.ts";

describe("distinctTags", () => {
  it("keeps the first of each Tag in the order given", () => {
    const tags = distinctTags([Tag.make("sauna"), Tag.make("alkohol"), Tag.make("sauna")]);

    assert.deepStrictEqual<ReadonlyArray<string>>(tags, ["sauna", "alkohol"]);
  });
});

describe("tagDictionary", () => {
  it("lists the built-in Tags when nothing was logged", () => {
    assert.deepStrictEqual(tagDictionary([]), BUILT_IN_TAGS);
  });

  it("adds custom Tags after the built-in ones, once each and in Polish alphabetical order", () => {
    const tags = tagDictionary([
      Tag.make("zimny prysznic"),
      Tag.make("alkohol"),
      Tag.make("ćwiczenia wieczorem"),
      Tag.make("zimny prysznic"),
      Tag.make("drzemka"),
    ]);

    assert.deepStrictEqual<ReadonlyArray<string>>(tags, [
      ...BUILT_IN_TAGS,
      "ćwiczenia wieczorem",
      "drzemka",
      "zimny prysznic",
    ]);
  });
});
