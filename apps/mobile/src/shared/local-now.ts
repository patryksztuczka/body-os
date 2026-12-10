import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

const atLocal = (moment: DateTime.Utc) =>
  DateTime.makeZonedUnsafe(moment, { timeZone: DateTime.zoneMakeLocal() });

export const localNow = () => atLocal(DateTime.nowUnsafe());

export const dayOf = (moment: DateTime.Zoned): Day => Day.make(DateTime.formatIsoDate(moment));

export const localDayOf = (moment: DateTime.Utc): Day => dayOf(atLocal(moment));
