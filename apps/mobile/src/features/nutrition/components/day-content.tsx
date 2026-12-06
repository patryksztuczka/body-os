import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Typography } from "../../../shared/ui/typography.tsx";
import type { DayStanding } from "../food-day-view.ts";
import { hasEntries } from "../food-day-view.ts";
import { DayNote, EveningCard, GoalPromptCard } from "./day-cards.tsx";
import { MacroCard } from "./macro-card.tsx";
import { MealsCard } from "./meals-card.tsx";

type DayCardsProps = {
  readonly foodDay: FoodDay;
  readonly standing: DayStanding;
  readonly isToday: boolean;
  readonly asksToClose: boolean;
  readonly closing: boolean;
  readonly mealToAdd: Meal | undefined;
  readonly addHint: string;
  readonly failure: string | undefined;
  readonly onClose: () => void;
  readonly onMore: () => void;
  readonly onAdd: (meal: Meal) => void;
  readonly onSetGoal: () => void;
  readonly onOpenMeal: (meal: Meal) => void;
};

const noteOf = (foodDay: FoodDay, standing: DayStanding) => {
  switch (standing) {
    case "closed":
      return { text: m.food_note_closed(), testID: "food-day-note-closed" };
    case "over":
      return { text: m.food_note_over(), testID: "food-day-note-over" };
    case "noGoal":
      return hasEntries(foodDay)
        ? undefined
        : { text: m.food_note_first(), testID: "food-day-note-first" };
    case "open":
      return undefined;
  }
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
  onClose,
  onMore,
  onAdd,
  onSetGoal,
  onOpenMeal,
}: DayCardsProps) => {
  const note = noteOf(foodDay, standing);
  const closed = standing === "closed";

  return (
    <View>
      <View className="gap-3">
        {asksToClose ? (
          <EveningCard isToday={isToday} closing={closing} onMore={onMore} onClose={onClose} />
        ) : undefined}
        {standing === "noGoal" ? <GoalPromptCard onSetGoal={onSetGoal} /> : undefined}
        {foodDay.goal === null ? undefined : <MacroCard foodDay={foodDay} goal={foodDay.goal} />}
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
