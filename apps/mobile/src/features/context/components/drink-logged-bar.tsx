import { deleteDrink, drinkDay, loggedDrinkNotice } from "@body-os/client-runtime/context";
import type { Drink } from "@body-os/domain/context/drink";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { kindName, ordinalLabel, positionOf, timeOf } from "../drink-day-view.ts";

const styles = StyleSheet.create({
  bar: { boxShadow: "0 18px 34px -16px rgba(14, 19, 48, 0.7)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

const LoggedBar = ({ drink, bottom }: { readonly drink: Drink; readonly bottom: number }) => {
  const haptics = useHaptics();
  const day = useAtomValue(drinkDay(drink.day));
  const remove = useAtomSet(deleteDrink, { mode: "promiseExit" });
  const setNotice = useAtomSet(loggedDrinkNotice);

  const drinks = Option.getOrElse(
    Option.map(AsyncResult.value(day), (value) => value.drinks),
    () => [],
  );

  const undo = () => {
    haptics.selection();
    setNotice(Option.none());
    void remove(drink.id).then((exit) => (Exit.isSuccess(exit) ? undefined : haptics.failure()));
  };

  return (
    <View
      className="absolute right-4 left-4 flex-row items-center gap-3 rounded-[24px] bg-ink-primary py-2.5 pr-2.5 pl-[18px]"
      style={[styles.bar, { bottom }]}
      accessibilityLiveRegion="polite"
      testID="drinks-logged-bar"
    >
      <View className="flex-1 gap-px">
        <Text
          className="font-sans-semibold text-[15px] leading-5 text-ink-on-haze"
          style={styles.numeric}
          numberOfLines={1}
          testID="drinks-logged-title"
        >
          {m.drinks_logged({ kind: kindName[drink.kind](), time: timeOf(drink.drunkAt) })}
        </Text>
        <Text
          className="font-sans text-[13px] leading-[17px] text-[#b9c0f5]"
          testID="drinks-logged-ordinal"
        >
          {ordinalLabel(positionOf(drinks, drink))}
        </Text>
      </View>
      <Pressable
        className="h-10 items-center justify-center rounded-full bg-surface-card px-[18px] active:opacity-80"
        onPress={undo}
        accessibilityRole="button"
        testID="drinks-logged-undo"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {m.drinks_undo()}
        </Text>
      </Pressable>
    </View>
  );
};

export const DrinkLoggedBar = ({ bottom }: { readonly bottom: number }) => {
  const notice = useAtomValue(loggedDrinkNotice);

  return Option.match(notice, {
    onNone: () => undefined,
    onSome: (drink) => <LoggedBar key={drink.id} drink={drink} bottom={bottom} />,
  });
};
