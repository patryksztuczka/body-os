import { CheckInsUnavailableError } from "@body-os/client-runtime/context";
import { BUILT_IN_TAGS, CheckIn, Energy, Note, Tag } from "@body-os/domain/context/check-in";
import type { NewCheckIn } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { HapticsProvider } from "../../../shared/haptics.tsx";
import type { HapticFeedback } from "../../../shared/haptics.tsx";
import { clientsWith } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { CheckInPrompt } from "./check-in-prompt.tsx";

const sunday = Day.make("2026-12-06");

const loggedAt = DateTime.makeUnsafe("2026-12-06T20:00:00.000Z");

const checkInsInMemory = (initial?: CheckIn) => {
  let stored = initial;
  const logged: Array<NewCheckIn> = [];

  const clients = clientsWith({
    get: (day) =>
      stored === undefined
        ? Effect.fail(new CheckInNotFoundError({ day }))
        : Effect.succeed(stored),
    listTags: Effect.succeed(BUILT_IN_TAGS),
    log: (day, input) =>
      Effect.sync(() => {
        logged.push(input);
        stored = new CheckIn({
          day,
          tags: input.tags ?? [],
          energy: input.energy ?? null,
          soreness: input.soreness ?? null,
          note: input.note ?? null,
          createdAt: loggedAt,
          updatedAt: loggedAt,
        });

        return stored;
      }),
  });

  return { clients, logged };
};

const recordingHaptics = () => {
  const felt: Array<keyof HapticFeedback> = [];

  return {
    felt,
    haptics: {
      selection: () => felt.push("selection"),
      success: () => felt.push("success"),
      failure: () => felt.push("failure"),
    },
  };
};

const renderPrompt = (
  clients: ReturnType<typeof clientsWith>,
  haptics: HapticFeedback = recordingHaptics().haptics,
) =>
  renderSignedIn(
    <HapticsProvider value={haptics}>
      <CheckInPrompt day={sunday} dayLabel="niedziela, 6 grudnia" />
    </HapticsProvider>,
    clients,
  );

const tap = (testID: string) => fireEvent.click(screen.getByTestId(testID));

const isChecked = (testID: string) =>
  screen.getByTestId(testID).getAttribute("aria-checked") === "true";

describe("CheckInPrompt", () => {
  it("asks for the check-in of a Day nobody logged", async () => {
    renderPrompt(checkInsInMemory().clients);

    expect(
      await screen.findByText("Tagi, energia i bolesność. Zajmie Ci to kilka sekund."),
    ).toBeTruthy();
    expect(screen.getByTestId("today-check-in-action").textContent).toBe("Zacznij");
  });

  it("logs Tags, Energy, Soreness and a Note in one sheet and shows them as saved", async () => {
    const { clients, logged } = checkInsInMemory();
    const { felt, haptics } = recordingHaptics();

    renderPrompt(clients, haptics);
    await screen.findByText("Zacznij");
    tap("today-check-in-action");

    expect(screen.getByTestId("check-in-day").textContent).toBe("niedziela, 6 grudnia");

    tap("check-in-tag-sauna");
    tap("check-in-tag-alkohol");
    tap("check-in-tag-alkohol");
    fireEvent.change(screen.getByTestId("check-in-custom-tag"), {
      target: { value: "Zimny Prysznic" },
    });
    tap("check-in-custom-tag-add");
    tap("check-in-energy-4");
    tap("check-in-soreness-2");
    fireEvent.change(screen.getByTestId("check-in-note"), {
      target: { value: "Krótki sen" },
    });

    expect(isChecked("check-in-tag-sauna")).toBe(true);
    expect(isChecked("check-in-tag-alkohol")).toBe(false);
    expect(isChecked("check-in-tag-zimny prysznic")).toBe(true);
    expect(isChecked("check-in-energy-4")).toBe(true);
    expect(screen.getByTestId("check-in-note-count").textContent).toBe("10/280");

    await act(async () => tap("check-in-save"));

    expect(logged).toStrictEqual([
      { tags: ["sauna", "zimny prysznic"], energy: 4, soreness: 2, note: "Krótki sen" },
    ]);
    expect(felt.at(-1)).toBe("success");
    await waitFor(() => expect(screen.queryByTestId("check-in-sheet")).toBeNull());
    expect(await screen.findByText("Check-in zapisany")).toBeTruthy();
    expect(screen.getByText("Energia 4/5 · Bolesność 2/5 · Tagi: 2 · Notatka")).toBeTruthy();
    expect(screen.getByTestId("today-check-in-action").textContent).toBe("Edytuj");
  });

  it("opens a saved Check-in with its Tags, Energy and Note already picked", async () => {
    const { clients, logged } = checkInsInMemory(
      new CheckIn({
        day: sunday,
        tags: [Tag.make("ekrany"), Tag.make("joga")],
        energy: Energy.make(2),
        soreness: null,
        note: Note.make("Ciężki dzień"),
        createdAt: loggedAt,
        updatedAt: loggedAt,
      }),
    );

    renderPrompt(clients);
    await screen.findByText("Edytuj");
    tap("today-check-in-action");

    expect(isChecked("check-in-tag-ekrany")).toBe(true);
    expect(isChecked("check-in-tag-joga")).toBe(true);
    expect(isChecked("check-in-tag-sauna")).toBe(false);
    expect(isChecked("check-in-energy-2")).toBe(true);
    expect(isChecked("check-in-soreness-1")).toBe(false);
    expect(screen.getByDisplayValue("Ciężki dzień")).toBeTruthy();

    tap("check-in-energy-2");
    await act(async () => tap("check-in-save"));

    expect(logged).toStrictEqual([{ tags: ["ekrany", "joga"], note: "Ciężki dzień" }]);
  });

  it("adds nothing and shows no error for an empty custom Tag, and refuses a too long one", async () => {
    renderPrompt(checkInsInMemory().clients);
    await screen.findByText("Zacznij");
    tap("today-check-in-action");

    fireEvent.change(screen.getByTestId("check-in-custom-tag"), { target: { value: "   " } });
    tap("check-in-custom-tag-add");

    expect(screen.queryByText("Tag ma od 1 do 40 znaków.")).toBeNull();

    fireEvent.change(screen.getByTestId("check-in-custom-tag"), {
      target: { value: "x".repeat(41) },
    });
    tap("check-in-custom-tag-add");

    expect(screen.getByText("Tag ma od 1 do 40 znaków.")).toBeTruthy();
  });

  it("keeps the sheet open and says why when the save fails", async () => {
    const { felt, haptics } = recordingHaptics();

    renderPrompt(
      clientsWith({
        get: (day) => Effect.fail(new CheckInNotFoundError({ day })),
        listTags: Effect.succeed(BUILT_IN_TAGS),
        log: () => Effect.fail(new CheckInsUnavailableError({ reason: "brak sieci" })),
      }),
      haptics,
    );
    await screen.findByText("Zacznij");
    tap("today-check-in-action");

    await act(async () => tap("check-in-save"));

    expect(screen.getByTestId("check-in-failure").textContent).toBe(
      "Nie udało się zapisać: brak sieci",
    );
    expect(screen.getByTestId("check-in-sheet")).toBeTruthy();
    expect(felt).toStrictEqual(["failure"]);
  });

  it("offers to retry when the Check-in cannot be read", async () => {
    renderPrompt(
      clientsWith({
        get: () => Effect.fail(new CheckInsUnavailableError({ reason: "brak sieci" })),
      }),
    );

    expect(await screen.findByText("Nie udało się wczytać check-inu: brak sieci")).toBeTruthy();
    expect(screen.getByTestId("today-check-in-action").textContent).toBe("Ponów");
  });
});
