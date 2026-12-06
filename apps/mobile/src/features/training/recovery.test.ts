import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { RecoverySignal, recoverySignalOf } from "./recovery.ts";
import { cockpit } from "./testing/training-in-memory.ts";

describe("recoverySignalOf", () => {
  it("stays quiet on a Day the watch has not synced", () => {
    expect(
      recoverySignalOf(cockpit({ hasTelemetry: false, headline: "Brak danych z zegarka" })),
    ).toStrictEqual(RecoverySignal.NoTelemetry());
  });

  it("says recovery is normal with the cockpit's own words", () => {
    expect(recoverySignalOf(cockpit())).toStrictEqual(
      RecoverySignal.Normal({
        headline: "Organizm w normie",
        verdict: "Sygnały są blisko Twojej normy.",
      }),
    );
  });

  it("passes on a depressed recovery with the lead Finding's recommendation", () => {
    expect(
      recoverySignalOf(
        cockpit({
          severity: "alert",
          headline: "Wczesny sygnał infekcji lub stanu zapalnego",
          recommendation: "Odpuść dziś ciężki trening.",
        }),
      ),
    ).toStrictEqual(
      RecoverySignal.Depressed({
        severity: "alert",
        headline: "Wczesny sygnał infekcji lub stanu zapalnego",
        recommendation: Option.some("Odpuść dziś ciężki trening."),
      }),
    );
  });
});
