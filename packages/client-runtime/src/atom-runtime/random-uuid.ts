import { Array as Arr, Effect, Random } from "effect";

const hexDigits = (count: number) =>
  Effect.map(
    Effect.forEach(
      Arr.makeBy(count, () => 15),
      (highest) => Random.nextIntBetween(0, highest),
    ),
    (digits) => digits.map((digit) => digit.toString(16)).join(""),
  );

const UUID_VARIANT_DIGITS = ["8", "9", "a", "b"] as const;

export const randomUuid = Effect.gen(function* () {
  const variant = yield* Random.choice(UUID_VARIANT_DIGITS);

  const [first, second, third, fourth, fifth] = yield* Effect.all([
    hexDigits(8),
    hexDigits(4),
    hexDigits(3),
    hexDigits(3),
    hexDigits(12),
  ]);

  return `${first}-${second}-4${third}-${variant}${fourth}-${fifth}`;
});
