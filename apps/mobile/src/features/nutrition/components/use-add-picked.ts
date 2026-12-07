import { foodDay as foodDayAtom, logFood, recentFoods } from "@body-os/client-runtime/nutrition";
import { foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Array as Arr, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";

import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { addFoodSession } from "../add-food-session.ts";
import type { AddFoodSession } from "../add-food-session.ts";
import type { Clock } from "../clock.ts";
import { defaultPortionOf, pickOf, recentOf } from "../food-portion.ts";
import { clockFor, FoodTarget, toLog } from "../food-target.ts";
import type { PickedFood } from "../food-target.ts";
import { failureReason } from "./nutrition-failure.ts";

export type AddPicked = {
  readonly clock: Clock;
  readonly foodDay: FoodDay | undefined;
  readonly recents: ReadonlyArray<RecentFood>;
  readonly adding: boolean;
  readonly failure: string | undefined;
  readonly add: (picks: Arr.NonEmptyReadonlyArray<PickedFood>) => Promise<boolean>;
  readonly quickAdd: (food: Food) => void;
};

export const useAddPicked = (session: AddFoodSession): AddPicked => {
  const haptics = useHaptics();
  const [now] = useState(localNow);
  const setSession = useAtomSet(addFoodSession);
  const [logging, log] = useAtom(logFood, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const foodDay = AsyncResult.getOrElse(
    useAtomValue(foodDayAtom(session.target.day)),
    () => undefined,
  );

  const recents = AsyncResult.getOrElse(useAtomValue(recentFoods), () => []);
  const clock = clockFor(session.target, foodDay, now, dayOf(now));

  const add = (picks: Arr.NonEmptyReadonlyArray<PickedFood>) =>
    FoodTarget.$match(session.target, {
      Meal: (target) =>
        log(Arr.map(picks, (picked) => toLog(target, clock, picked))).then((exit) => {
          if (Exit.isFailure(exit)) {
            haptics.failure();
            setFailure(failureReason(exit.cause));

            return false;
          }

          haptics.success();
          setFailure(undefined);
          setSession((current) =>
            current === undefined
              ? current
              : { ...current, added: [...current.added, ...exit.value] },
          );

          return true;
        }),
    });

  const quickAdd = (food: Food) => {
    const portion = defaultPortionOf(food, recentOf(recents, foodReferenceOf(food)));

    void add([pickOf(food, portion)]);
  };

  return { clock, foodDay, recents, adding: logging.waiting, failure, add, quickAdd };
};
