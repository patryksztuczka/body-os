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

export const foldText = (text: string): string => Array.from(text, foldChar).join("");

const WORD = /[0-9a-z]+/g;

export const searchWords = (text: string): ReadonlyArray<string> =>
  Array.from(foldText(text).matchAll(WORD), ([word]) => word);
