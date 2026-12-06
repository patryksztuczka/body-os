import type { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { Array as Arr, Option } from "effect";

export const SEARCH_WORDS_MAX = 8;

export const searchWords = (
  query: SearchQuery,
): Option.Option<Arr.NonEmptyReadonlyArray<string>> => {
  const words = Arr.dedupe(
    query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 0),
  ).slice(0, SEARCH_WORDS_MAX);

  return Arr.isReadonlyArrayNonEmpty(words) ? Option.some(words) : Option.none();
};
