import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Typography } from "../../../shared/ui/typography.tsx";
import { DrinksCard } from "../../context/index.ts";
import type { DayStanding } from "../food-day-view.ts";
import { hasEntries } from "../food-day-view.ts";
import { DayNote, EveningCard, GoalPromptCard } from "./day-cards.tsx";
import { MacroCard } from "./macro-card.tsx";
import { MealsCard } from "./meals-card.tsx";

export type DayNoteContent = { readonly text: string; readonly testID: string };

type DayCardsProps = {
  readonly foodDay: FoodDay;
  readonly standing: DayStanding;
  readonly isToday: boolean;
  readonly asksToClose: boolean;
  readonly closing: boolean;
  readonly mealToAdd: Meal | undefined;
  readonly addHint: string;
  readonly failure: string | undefined;
  readonly note: DayNoteContent | undefined;
  readonly onClose: () => void;
  readonly onMore: () => void;
  readonly onAdd: (meal: Meal) => void;
  readonly onSetGoal: () => void;
  readonly onOpenMeal: (meal: Meal) => void;
};

export const DayCardsFor = ({
  foodDay,
  standing,
  isToday,
  asksToClose,
  closing,
  mealToAdd,
  addHint,
  failure,
  note,
  onClose,
  onMore,
  onAdd,
  onSetGoal,
  onOpenMeal,
}: DayCardsProps) => {
  const closed = standing === "closed";

  return (
    <View>
      <View className="gap-3">
        {asksToClose ? (
          <EveningCard isToday={isToday} closing={closing} onMore={onMore} onClose={onClose} />
        ) : undefined}
        {standing === "noGoal" ? <GoalPromptCard onSetGoal={onSetGoal} /> : undefined}
        {foodDay.goal === null ? undefined : <MacroCard foodDay={foodDay} goal={foodDay.goal} />}
        {isToday ? <DrinksCard today={foodDay.day} /> : undefined}
        {closed && !hasEntries(foodDay) ? undefined : (
          <MealsCard
            meals={foodDay.meals}
            mealToAdd={closed ? undefined : mealToAdd}
            addHint={addHint}
            onOpenMeal={onOpenMeal}
            onAdd={onAdd}
          />
        )}
        {failure === undefined ? undefined : (
          <Typography variant="body" className="text-ink-on-haze" testID="food-day-failure">
            {m.food_failed({ reason: failure })}
          </Typography>
        )}
      </View>
      {note === undefined ? undefined : <DayNote text={note.text} testID={note.testID} />}
    </View>
  );
};
