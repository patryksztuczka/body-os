import type { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

import { m } from "../../paraglide/messages.js";

const dayMonth = (day: Day) =>
  DateTime.format(DateTime.makeUnsafe(day), { locale: "pl-PL", day: "numeric", month: "short" });

export const periodLabel = (from: Day, to: Day) =>
  m.experiment_period({ from: dayMonth(from), to: dayMonth(to) });

export const longDayLabel = (day: Day) =>
  DateTime.format(DateTime.makeUnsafe(day), {
    locale: "pl-PL",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
