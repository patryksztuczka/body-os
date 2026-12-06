import { DateTime } from "effect";

export const localNow = () =>
  DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() });
