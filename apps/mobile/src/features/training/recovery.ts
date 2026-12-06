import type { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import { Data, Option } from "effect";

export type RecoverySignal = Data.TaggedEnum<{
  NoTelemetry: {};
  Normal: { readonly headline: string; readonly verdict: string };
  Depressed: {
    readonly severity: "watch" | "alert";
    readonly headline: string;
    readonly recommendation: Option.Option<string>;
  };
}>;

export const RecoverySignal = Data.taggedEnum<RecoverySignal>();

export const recoverySignalOf = (cockpit: DailyCockpit): RecoverySignal => {
  const today = cockpit.dayStrip.find((status) => status.day === cockpit.day);

  if (today === undefined || !today.hasTelemetry) return RecoverySignal.NoTelemetry();

  if (cockpit.overallSeverity === "ok") {
    return RecoverySignal.Normal({ headline: cockpit.headline, verdict: cockpit.verdict });
  }

  return RecoverySignal.Depressed({
    severity: cockpit.overallSeverity,
    headline: cockpit.headline,
    recommendation: Option.fromNullishOr(cockpit.findings[0]?.recommendation),
  });
};
