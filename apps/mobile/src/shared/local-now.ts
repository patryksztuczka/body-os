import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

export const localNow = () =>
  DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() });

export const dayOf = (moment: DateTime.Zoned): Day => Day.make(DateTime.formatIsoDate(moment));
