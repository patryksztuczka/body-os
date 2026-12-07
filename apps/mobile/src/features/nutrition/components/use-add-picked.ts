import { foodDay as foodDayAtom, logFood, recentFoods } from "@body-os/client-runtime/nutrition";
import { foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { Array as Arr, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";

import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { addFoodSession } from "../add-food-session.ts";
import type { AddFoodSession } from "../add-food-session.ts";
import { clockOf } from "../clock.ts";
import type { Clock } from "../clock.ts";
import { defaultPortionOf, pickOf, recentOf } from "../food-portion.ts";
import { clockFor, FoodTarget, toLog } from "../food-target.ts";
import type { PickedFood } from "../food-target.ts";
import { ingredientOfPick, recipeDraft, withIngredients } from "../recipe-draft.ts";
import { failureReason } from "./nutrition-failure.ts";

export type AddPicked = {
  readonly clock: Clock;
  readonly foodDay: FoodDay | undefined;
  readonly recents: ReadonlyArray<RecentFood>;
  readonly adding: boolean;
  readonly failure: string | undefined;
  readonly add: (picks: Arr.NonEmptyReadonlyArray<PickedFood>) => Promise<boolean>;
  readonly quickAdd: (food: Food) => void;
  readonly addOneServing: (food: Food) => void;
};

export const useAddPicked = (session: AddFoodSession): AddPicked => {
  const haptics = useHaptics();
  const navigation = useNavigation();
  const [now] = useState(localNow);
  const setSession = useAtomSet(addFoodSession);
  const setDraft = useAtomSet(recipeDraft);
  const [logging, log] = useAtom(logFood, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const today = dayOf(now);

  const day = FoodTarget.$match(session.target, {
    Meal: (target) => target.day,
    Ingredient: () => today,
  });

  const foodDay = AsyncResult.getOrElse(useAtomValue(foodDayAtom(day)), () => undefined);
  const recents = AsyncResult.getOrElse(useAtomValue(recentFoods), () => []);

  const clock = FoodTarget.$match(session.target, {
    Meal: (target) => clockFor(target, foodDay, now, today),
    Ingredient: () => clockOf(now),
  });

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
      Ingredient: () => {
        haptics.success();
        setDraft((draft) => withIngredients(draft, Arr.map(picks, ingredientOfPick)));
        navigation.dispatch(StackActions.popTo("FoodRecipe"));

        return Promise.resolve(true);
      },
    });

  const quickAdd = (food: Food) => {
    const portion = defaultPortionOf(food, recentOf(recents, foodReferenceOf(food)));

    void add([pickOf(food, portion)]);
  };

  const addOneServing = (food: Food) => void add([pickOf(food, defaultPortionOf(food, undefined))]);

  return {
    clock,
    foodDay,
    recents,
    adding: logging.waiting,
    failure,
    add,
    quickAdd,
    addOneServing,
  };
};
