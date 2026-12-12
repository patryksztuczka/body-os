import { DrinksUnavailableError } from "@body-os/client-runtime/context";
import type { DrinksApi } from "@body-os/client-runtime/context";
import {
  DEFAULT_WATER_GOAL,
  Drink,
  DrinkDay,
  dayOfDrunkAt,
  WaterGoal,
} from "@body-os/domain/context/drink";
import type { NewDrink } from "@body-os/domain/context/drink";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Deferred, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { HapticsProvider } from "../../../shared/haptics.tsx";
import type { HapticFeedback } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { timeOf } from "../drink-day-view.ts";
import { DrinkLoggedBar } from "./drink-logged-bar.tsx";
import { DrinksCard } from "./drinks-card.tsx";

const drinksInMemory = (overrides: Partial<DrinksApi> = {}) => {
  let stored: ReadonlyArray<Drink> = [];
  let goal = DEFAULT_WATER_GOAL;
  const logged: Array<NewDrink> = [];
  const goals: Array<WaterGoal> = [];

  const drinks: Partial<DrinksApi> = {
    getDay: (day) =>
      Effect.sync(
        () =>
          new DrinkDay({
            day,
            drinks: stored.filter((drink) => drink.day === day),
            waterGoal: goal,
          }),
      ),
    log: (input) =>
      Effect.sync(() => {
        logged.push(input);
        const drunkAt = input.drunkAt ?? localNow();

        const saved = new Drink({
          id: input.id,
          kind: input.kind,
          day: dayOfDrunkAt(drunkAt),
          drunkAt,
        });

        stored = [...stored, saved].sort(
          (left, right) =>
            DateTime.toEpochMillis(left.drunkAt) - DateTime.toEpochMillis(right.drunkAt),
        );

        return saved;
      }),
    delete: (id) =>
      Effect.sync(() => {
        stored = stored.filter((drink) => drink.id !== id);
      }),
    setWaterGoal: (next) =>
      Effect.sync(() => {
        goal = new WaterGoal(next);
        goals.push(goal);

        return goal;
      }),
    ...overrides,
  };

  return { drinks, logged, goals };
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

const renderCard = (
  drinks: Partial<DrinksApi>,
  haptics: HapticFeedback = recordingHaptics().haptics,
) =>
  renderSignedIn(
    <HapticsProvider value={haptics}>
      <DrinksCard today={dayOf(localNow())} />
      <DrinkLoggedBar bottom={110} />
    </HapticsProvider>,
    clientsWith(noCheckIns, noDiagnostics, undefined, undefined, drinks),
  );

const tap = (testID: string) => fireEvent.click(screen.getByTestId(testID));

const text = (testID: string) => screen.getByTestId(testID).textContent;

describe("DrinksCard", () => {
  it("shows an empty day with nothing drunk and the Water Goal", async () => {
    renderCard(drinksInMemory().drinks);

    expect(await screen.findByTestId("drinks-tile-coffee")).toBeTruthy();
    expect(text("drinks-tile-coffee-meta")).toBe("dziś nic");
    expect(text("drinks-tile-alcohol-meta")).toBe("dziś nic");
    expect(text("drinks-water-count")).toBe("0 / 8 szklanek");
  });

  it("logs a coffee with one tap, with the phone's offset, and offers to undo it", async () => {
    const { drinks, logged } = drinksInMemory();
    const { felt, haptics } = recordingHaptics();

    renderCard(drinks, haptics);
    await screen.findByTestId("drinks-tile-coffee");

    await act(async () => tap("drinks-tile-coffee"));

    expect(logged.map(({ kind }) => kind)).toStrictEqual(["coffee"]);

    const drunkAt = logged[0]?.drunkAt;

    expect(drunkAt?.zone._tag).toBe("Offset");
    expect(felt).toStrictEqual(["selection"]);

    const time = drunkAt === undefined ? "" : timeOf(drunkAt);

    expect(await screen.findByText(`1× · ${time}`)).toBeTruthy();
    expect(text("drinks-logged-title")).toBe(`Kawa · ${time}`);
    expect(text("drinks-logged-ordinal")).toBe("Pierwsza dziś");

    await act(async () => tap("drinks-logged-undo"));

    await waitFor(() => expect(text("drinks-tile-coffee-meta")).toBe("dziś nic"));
    expect(screen.queryByTestId("drinks-logged-bar")).toBeNull();
  });

  it("counts glasses of water against the goal and fills the segments", async () => {
    renderCard(drinksInMemory().drinks);
    await screen.findByTestId("drinks-water-add");

    await act(async () => tap("drinks-water-add"));
    await act(async () => tap("drinks-water-add"));

    expect(text("drinks-water-count")).toBe("2 / 8 szklanek");
    expect(screen.getByTestId("drinks-water-segments").children).toHaveLength(8);
  });

  it("adds a glass from the water sheet and changes the Water Goal", async () => {
    const { drinks, logged, goals } = drinksInMemory();

    renderCard(drinks);
    await screen.findByTestId("drinks-water-open");

    tap("drinks-water-open");

    expect(screen.getByText("Woda dziś")).toBeTruthy();
    expect(screen.getByText("Jedno dotknięcie, jedna szklanka · 250 ml")).toBeTruthy();
    expect(screen.getByTestId("drinks-sheet-empty")).toBeTruthy();

    await act(async () => tap("drinks-goal-more"));
    await act(async () => tap("drinks-glass-330"));

    expect(goals.map(({ glasses, glassMl }) => [glasses, glassMl])).toStrictEqual([
      [9, 250],
      [9, 330],
    ]);

    tap("drinks-sheet-moment-now");
    await act(async () => tap("drinks-sheet-add"));

    expect(logged.map(({ kind }) => kind)).toStrictEqual(["water"]);
    expect(screen.queryByTestId("drinks-sheet")).toBeNull();
  });

  it("refuses a time that has not come yet", async () => {
    const { drinks, logged } = drinksInMemory();
    const { felt, haptics } = recordingHaptics();

    renderCard(drinks, haptics);
    await screen.findByTestId("drinks-water-open");

    tap("drinks-water-open");
    tap("drinks-sheet-moment-other");
    fireEvent.change(screen.getByTestId("drinks-sheet-clock"), { target: { value: "99:99" } });
    await act(async () => tap("drinks-sheet-add"));

    expect(screen.getByTestId("drinks-sheet-invalid")).toBeTruthy();
    expect(logged).toStrictEqual([]);
    expect(felt.at(-1)).toBe("failure");
  });

  it("says why a Drink could not be logged", async () => {
    const { drinks } = drinksInMemory({
      log: () => Effect.fail(new DrinksUnavailableError({ reason: "brak sieci" })),
    });

    const { felt, haptics } = recordingHaptics();

    renderCard(drinks, haptics);
    await screen.findByTestId("drinks-tile-alcohol");

    await act(async () => tap("drinks-tile-alcohol"));

    expect(text("drinks-failure")).toBe("Nie udało się zapisać: brak sieci");
    expect(felt).toStrictEqual(["selection", "failure"]);
  });

  it("hides the tiles behind one quiet line when the Drinks cannot be read", async () => {
    renderCard({
      getDay: () => Effect.fail(new DrinksUnavailableError({ reason: "brak sieci" })),
    });

    expect(await screen.findByText("Szybkie wpisy wrócą, gdy będzie sieć.")).toBeTruthy();
    expect(screen.queryByTestId("drinks-tile-coffee")).toBeNull();
  });

  it("updates the tile and shows the toast with its countdown bar before the server answers", async () => {
    const gate = Deferred.makeUnsafe<void>();
    const base = drinksInMemory();

    const drinks: Partial<DrinksApi> = {
      ...base.drinks,
      log: (input) => Deferred.await(gate).pipe(Effect.andThen(base.drinks.log!(input))),
    };

    renderCard(drinks);
    await screen.findByTestId("drinks-tile-coffee");

    await act(async () => {
      tap("drinks-tile-coffee");
    });

    expect(text("drinks-tile-coffee-meta")).toMatch(/^1× · \d{1,2}:\d{2}$/);
    expect(screen.getByTestId("drinks-logged-bar")).toBeTruthy();
    expect(screen.getByTestId("drinks-logged-progress")).toBeTruthy();
    expect(text("drinks-logged-ordinal")).toBe("Pierwsza dziś");

    await act(async () => {
      Effect.runSync(Deferred.succeed(gate, undefined));
    });
  });

  it("opens the Drink sheet and closes the toast when Edytuj is tapped", async () => {
    renderCard(drinksInMemory().drinks);
    await screen.findByTestId("drinks-tile-coffee");

    await act(async () => tap("drinks-tile-coffee"));

    expect(screen.getByTestId("drinks-logged-edit")).toBeTruthy();

    await act(async () => tap("drinks-logged-edit"));

    expect(screen.queryByTestId("drinks-logged-bar")).toBeNull();
    expect(screen.getByTestId("drinks-sheet")).toBeTruthy();
    expect(screen.getByText("Kawa dziś")).toBeTruthy();
    expect(screen.queryByTestId("drinks-sheet-empty")).toBeNull();
  });

  it("removes the drink from the tile immediately on undo before deletion finishes", async () => {
    const gate = Deferred.makeUnsafe<void>();
    const base = drinksInMemory();

    const drinks: Partial<DrinksApi> = {
      ...base.drinks,
      delete: (id) => Deferred.await(gate).pipe(Effect.andThen(base.drinks.delete!(id))),
    };

    renderCard(drinks);
    await screen.findByTestId("drinks-tile-coffee");

    await act(async () => tap("drinks-tile-coffee"));
    expect(text("drinks-tile-coffee-meta")).toMatch(/^1× · /);

    await act(async () => tap("drinks-logged-undo"));

    expect(text("drinks-tile-coffee-meta")).toBe("dziś nic");
    expect(screen.queryByTestId("drinks-logged-bar")).toBeNull();

    await act(async () => {
      Effect.runSync(Deferred.succeed(gate, undefined));
    });
  });
});
