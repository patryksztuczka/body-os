import { TrainingUnavailableError } from "@body-os/client-runtime/training";
import { Cause } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { failureReason, uploadFailureReason, watchRefusalReason } from "./training-failure.ts";

describe("training failures", () => {
  it("says what went wrong in Polish, never the api's own words", () => {
    expect(
      failureReason(Cause.fail(new TrainingUnavailableError({ reason: "connection refused" }))),
    ).toBe("brak połączenia z serwerem.");
    expect(failureReason(Cause.die(new Error("boom")))).toBe("nieoczekiwany błąd.");
  });

  it("translates the stored reason of an upload", () => {
    expect(uploadFailureReason("ExerciseNotFoundError")).toBe("nie ma już takiego ćwiczenia.");
    expect(uploadFailureReason("The api did not answer in time.")).toBe(
      "brak połączenia z serwerem.",
    );
  });

  it("translates why Garmin refused a workout", () => {
    expect(watchRefusalReason("Not linked to a Garmin exercise: Przysiad")).toBe(
      "Jedno z ćwiczeń nie ma odpowiednika Garmina.",
    );
    expect(watchRefusalReason("HTTP 500")).toBe("Garmin nie przyjął treningu. Spróbuj ponownie.");
  });
});
