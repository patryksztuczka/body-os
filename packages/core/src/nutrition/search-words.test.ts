import { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { SEARCH_WORDS_MAX, searchWords } from "./search-words.ts";

describe("searchWords", () => {
  it("splits a query into lower-case words, keeping Polish letters and digits", () => {
    assert.deepStrictEqual(
      searchWords(SearchQuery.make("Twaróg  półtłusty, 3,5% Piątnica")),
      Option.some(["twaróg", "półtłusty", "3", "5", "piątnica"]),
    );
  });

  it("keeps each word once and at most the first eight", () => {
    const words = searchWords(SearchQuery.make("a b a c d e f g h i j"));

    assert.deepStrictEqual(
      Option.map(words, (all) => all.length),
      Option.some(SEARCH_WORDS_MAX),
    );
    assert.deepStrictEqual(
      Option.map(words, (all) => all[0]),
      Option.some("a"),
    );
  });

  it("finds no words in punctuation alone", () => {
    assert.isTrue(Option.isNone(searchWords(SearchQuery.make("%%% --"))));
  });
});
