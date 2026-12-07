import { drinkDay, logDrink, showLoggedDrink } from "@body-os/client-runtime/context";
import type { DrinkDay, DrinkKind } from "@body-os/domain/context/drink";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Array as Arr, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { localNow } from "../../../shared/local-now.ts";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { drinksOf, kindName, nowDrunkAt, segmentsFilled, tileMetaOf } from "../drink-day-view.ts";
import { drinkFailureReason } from "./drink-failure.ts";
import { DrinkSheet } from "./drink-sheet.tsx";
import type { LogDrinkAt } from "./drink-sheet.tsx";

const styles = StyleSheet.create({
  filled: {
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 10px 18px -8px rgba(67, 85, 199, 0.7)",
  },
  empty: {
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [{ color: "#ffffff" }, { color: "#eff1fa" }],
      },
    ],
    boxShadow: "inset 0 -3px 0 rgba(67, 85, 199, 0.09), 0 0 0 1px rgba(27, 34, 54, 0.06)",
  },
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const TILE_HEIGHT = 61;

const tileIcons: Record<Exclude<DrinkKind, "water">, IconName> = {
  coffee: "coffee",
  alcohol: "alcohol",
};

const DrinkTile = ({
  kind,
  drinkDay: day,
  onLog,
  onOpen,
}: {
  readonly kind: Exclude<DrinkKind, "water">;
  readonly drinkDay: DrinkDay;
  readonly onLog: () => void;
  readonly onOpen: () => void;
}) => {
  const drinks = drinksOf(day.drinks, kind);
  const filled = drinks.length > 0;

  return (
    <Pressable
      className={cn(
        "flex-1 basis-0 flex-row items-center gap-3 rounded-[20px] px-3.5 py-3 active:opacity-80",
        filled ? "bg-tint-primary" : undefined,
      )}
      style={filled ? styles.filled : styles.empty}
      onPress={onLog}
      onLongPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={m.drinks_tile_log({ kind: kindName[kind]() })}
      accessibilityHint={m.drinks_tile_hint()}
      accessibilityActions={[{ name: "longpress" }]}
      onAccessibilityAction={onOpen}
      testID={`drinks-tile-${kind}`}
    >
      <Icon
        name={tileIcons[kind]}
        color={filled ? palette.inkOnHaze : palette.inkPrimary}
        size={26}
      />
      <View className="flex-1 gap-px">
        <Text
          className={cn(
            "font-sans-semibold text-[15px] leading-5",
            filled ? "text-ink-on-haze" : "text-ink-primary",
          )}
        >
          {kindName[kind]()}
        </Text>
        <Text
          className={cn(
            "font-sans text-[12px] leading-4",
            filled ? "text-white/80" : "text-ink-secondary",
          )}
          style={styles.numeric}
          testID={`drinks-tile-${kind}-meta`}
        >
          {tileMetaOf(drinks)}
        </Text>
      </View>
    </Pressable>
  );
};

const WaterRow = ({
  drinkDay: day,
  onLog,
  onOpen,
}: {
  readonly drinkDay: DrinkDay;
  readonly onLog: () => void;
  readonly onOpen: () => void;
}) => {
  const glasses = drinksOf(day.drinks, "water").length;
  const filled = segmentsFilled(glasses, day.waterGoal);

  return (
    <View className="flex-row items-center gap-3.5 border-t border-surface-divider pt-3">
      <Pressable
        className="flex-1 gap-2 active:opacity-70"
        onPress={onOpen}
        onLongPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={m.drinks_water_progress({
          count: glasses,
          goal: day.waterGoal.glasses,
        })}
        accessibilityHint={m.drinks_water_open()}
        testID="drinks-water-open"
      >
        <View className="flex-row items-baseline justify-between">
          <View className="flex-row items-center gap-1.5">
            <Icon name="drop" color={palette.tintPrimary} size={16} filled />
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
              {m.drinks_water()}
            </Text>
          </View>
          <Text
            className="font-sans text-[13px] leading-7 text-ink-secondary"
            style={styles.numeric}
            testID="drinks-water-count"
          >
            <Text className="font-serif-medium text-[22px] leading-7 text-ink-primary">
              {glasses}
            </Text>
            {` ${m.drinks_water_of({ goal: day.waterGoal.glasses })}`}
          </Text>
        </View>
        <View className="flex-row gap-1" testID="drinks-water-segments">
          {Arr.makeBy(day.waterGoal.glasses, (index) => (
            <View
              key={index}
              className={cn(
                "h-2 flex-1 basis-0 rounded",
                index < filled ? "bg-tint-primary" : "bg-surface-quiet",
              )}
            />
          ))}
        </View>
      </Pressable>
      <Pressable
        className="h-11 flex-row items-center gap-1 rounded-full bg-tint-soft pr-3.5 pl-2.5 active:opacity-70"
        onPress={onLog}
        onLongPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={m.drinks_water_add_label()}
        testID="drinks-water-add"
      >
        <Icon name="plus" color={palette.tintPrimary} size={16} />
        <Text className="font-sans-semibold text-[14px] leading-[18px] text-tint-primary">
          {m.drinks_water_add()}
        </Text>
      </Pressable>
    </View>
  );
};

const DrinksLoading = () => (
  <View className="flex-row gap-2.5" testID="drinks-loading">
    <Skeleton height={TILE_HEIGHT} radius={20} className="flex-1" />
    <Skeleton height={TILE_HEIGHT} radius={20} className="flex-1" />
  </View>
);

const DrinksContent = ({
  drinkDay: day,
  onLogAt,
}: {
  readonly drinkDay: DrinkDay;
  readonly onLogAt: LogDrinkAt;
}) => {
  const haptics = useHaptics();
  const [sheet, setSheet] = useState<DrinkKind | undefined>(undefined);

  const logNow = (kind: DrinkKind) => {
    haptics.selection();
    void onLogAt(kind, nowDrunkAt(localNow()));
  };

  const open = (kind: DrinkKind) => {
    haptics.selection();
    setSheet(kind);
  };

  return (
    <>
      <View className="flex-row gap-2.5">
        <DrinkTile
          kind="coffee"
          drinkDay={day}
          onLog={() => logNow("coffee")}
          onOpen={() => open("coffee")}
        />
        <DrinkTile
          kind="alcohol"
          drinkDay={day}
          onLog={() => logNow("alcohol")}
          onOpen={() => open("alcohol")}
        />
      </View>
      <WaterRow drinkDay={day} onLog={() => logNow("water")} onOpen={() => open("water")} />
      <DrinkSheet
        kind={sheet}
        drinkDay={day}
        onLogAt={onLogAt}
        onClose={() => setSheet(undefined)}
      />
    </>
  );
};

export const DrinksCard = ({ today }: { readonly today: Day }) => {
  const result = useAtomValue(drinkDay(today));
  const log = useAtomSet(logDrink, { mode: "promiseExit" });
  const show = useAtomSet(showLoggedDrink);
  const haptics = useHaptics();
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const logAt: LogDrinkAt = (kind, drunkAt) =>
    log({ kind, drunkAt }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        setFailure(undefined);
        show(exit.value);

        return undefined;
      }

      const reason = drinkFailureReason(exit.cause);

      haptics.failure();
      setFailure(reason);

      return reason;
    });

  return (
    <HeroCard className="gap-3.5 py-4" testID="drinks-card">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
          {m.drinks_title()}
        </Text>
        {AsyncResult.isSuccess(result) ? (
          <Text className="shrink font-sans text-[12px] leading-4 text-ink-secondary">
            {m.drinks_hold_hint()}
          </Text>
        ) : undefined}
      </View>
      {AsyncResult.match(result, {
        onInitial: () => <DrinksLoading />,
        onFailure: () => (
          <Text
            className="font-sans text-[13px] leading-[17px] text-ink-secondary"
            testID="drinks-unavailable"
          >
            {m.drinks_offline()}
          </Text>
        ),
        onSuccess: ({ value }) => <DrinksContent drinkDay={value} onLogAt={logAt} />,
      })}
      {failure === undefined ? undefined : (
        <Text
          className="font-sans text-[13px] leading-[17px] text-status-alert"
          testID="drinks-failure"
        >
          {m.drinks_failed({ reason: failure })}
        </Text>
      )}
    </HeroCard>
  );
};
