import { brandOf } from "@body-os/domain/nutrition/food";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";

export type NamePart = { readonly text: string; readonly matched: boolean };

const POLISH_LETTERS = new Map([
  ["ą", "a"],
  ["ć", "c"],
  ["ę", "e"],
  ["ł", "l"],
  ["ń", "n"],
  ["ó", "o"],
  ["ś", "s"],
  ["ź", "z"],
  ["ż", "z"],
]);

const foldChar = (char: string) => {
  const lower = char.toLowerCase();

  return POLISH_LETTERS.get(lower) ?? lower;
};

const fold = (text: string) => Array.from(text, foldChar).join("");

const WORD = /[0-9a-z]+/g;

export const queryWords = (query: string): ReadonlyArray<string> =>
  Array.from(fold(query).matchAll(WORD), ([word]) => word);

export const matchesQuery = (text: string, query: string): boolean => {
  const words = Array.from(fold(text).matchAll(WORD), ([word]) => word);

  return queryWords(query).every((wanted) => words.some((word) => word.startsWith(wanted)));
};

export const highlighted = (name: string, query: string): ReadonlyArray<NamePart> => {
  const wanted = queryWords(query);
  const folded = fold(name);
  const characters = Array.from(name);

  const lengths = Array.from(folded.matchAll(WORD), (match) => {
    const longest = wanted
      .filter((word) => match[0].startsWith(word))
      .reduce((most, word) => Math.max(most, word.length), 0);

    return { start: match.index, length: longest };
  }).filter(({ length }) => length > 0);

  const parts: Array<{ text: string; matched: boolean }> = [];

  for (const [index, character] of characters.entries()) {
    const matched = lengths.some(({ start, length }) => index >= start && index < start + length);
    const last = parts.at(-1);

    if (last !== undefined && last.matched === matched) last.text += character;
    else parts.push({ text: character, matched });
  }

  return parts;
};

export const recentMatches = (
  recents: ReadonlyArray<RecentFood>,
  query: string,
): ReadonlyArray<RecentFood> =>
  recents.filter((recent) =>
    matchesQuery([recent.food.name, brandOf(recent.food) ?? ""].join(" "), query),
  );
