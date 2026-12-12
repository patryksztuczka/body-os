import {
  deleteDrink,
  DRINK_NOTICE_SECONDS,
  drinkDay,
  loggedDrinkNotice,
} from "@body-os/client-runtime/context";
import type { Drink } from "@body-os/domain/context/drink";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { kindName, ordinalLabel, positionOf, timeOf } from "../drink-day-view.ts";
import { openDrinkSheet } from "./drink-sheet.tsx";

const DRINK_NOTICE_MS = DRINK_NOTICE_SECONDS * 1000;

const styles = StyleSheet.create({
  bar: { boxShadow: "0 18px 34px -16px rgba(14, 19, 48, 0.72)" },
  editButton: { backgroundColor: "rgba(255, 255, 255, 0.12)" },
  progressTrack: { backgroundColor: "rgba(255, 255, 255, 0.08)" },
  progressFill: {
    height: "100%",
    width: "100%",
    backgroundColor: "#9aa6ff",
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to right",
        colorStops: [{ color: "#7c8cf8" }, { color: "#b9c0f5" }],
      },
    ],
  },
  numeric: { fontVariant: ["tabular-nums"] },
});

const LoggedBar = ({ drink, bottom }: { readonly drink: Drink; readonly bottom: number }) => {
  const haptics = useHaptics();
  const day = useAtomValue(drinkDay(drink.day));
  const remove = useAtomSet(deleteDrink, { mode: "promiseExit" });
  const setNotice = useAtomSet(loggedDrinkNotice);
  const setSheet = useAtomSet(openDrinkSheet);
  const [trackWidth, setTrackWidth] = useState(0);
  const [remaining] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const countdown = Animated.timing(remaining, {
      toValue: 0,
      duration: DRINK_NOTICE_MS,
      easing: (value) => Easing.linear(value),
      useNativeDriver: true,
    });

    countdown.start();

    return () => countdown.stop();
  }, [remaining]);

  const drinks = Option.getOrElse(
    Option.map(AsyncResult.value(day), (value) => value.drinks),
    () => [],
  );

  const edit = () => {
    haptics.selection();
    setNotice(Option.none());
    setSheet(drink.kind);
  };

  const undo = () => {
    haptics.selection();
    void remove(drink.id).then((exit) => (Exit.isSuccess(exit) ? undefined : haptics.failure()));
  };

  const translateX = remaining.interpolate({
    inputRange: [0, 1],
    outputRange: [-trackWidth, 0],
  });

  return (
    <View
      className="absolute right-4 left-4 rounded-[24px] bg-ink-primary"
      style={[styles.bar, { bottom }]}
      accessibilityLiveRegion="polite"
      testID="drinks-logged-bar"
    >
      <View className="overflow-hidden rounded-[24px]">
        <View className="flex-row items-center gap-2.5 pt-2.5 pr-2.5 pb-[13px] pl-4">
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
              numberOfLines={1}
              testID="drinks-logged-ordinal"
            >
              {ordinalLabel(positionOf(drinks, drink))}
            </Text>
          </View>
          <View className="flex-row items-center gap-1.5">
            <Pressable
              className="h-9 items-center justify-center rounded-full px-3.5 active:opacity-75"
              style={styles.editButton}
              onPress={edit}
              accessibilityRole="button"
              testID="drinks-logged-edit"
            >
              <Text className="font-sans-semibold text-[14px] leading-[18px] text-[#eef0ff]">
                {m.drinks_edit()}
              </Text>
            </Pressable>
            <Pressable
              className="h-9 items-center justify-center rounded-full bg-surface-card px-3.5 active:opacity-80"
              onPress={undo}
              accessibilityRole="button"
              testID="drinks-logged-undo"
            >
              <Text className="font-sans-semibold text-[14px] leading-[18px] text-ink-primary">
                {m.drinks_undo()}
              </Text>
            </Pressable>
          </View>
        </View>
        <View
          className="absolute right-0 bottom-0 left-0 h-[3px]"
          style={styles.progressTrack}
          onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
          testID="drinks-logged-progress"
        >
          <Animated.View style={[styles.progressFill, { transform: [{ translateX }] }]} />
        </View>
      </View>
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
