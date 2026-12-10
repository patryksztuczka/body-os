import { MUSCLE_GROUPS } from "@body-os/domain/training/exercise";
import type { Equipment, Exercise, MuscleGroup } from "@body-os/domain/training/exercise";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import type { ExerciseTab } from "../api/training-sqlite.ts";
import { exerciseSearch } from "../api/training-storage.atoms.ts";
import { equipmentLabel, exerciseCaption, muscleGroupLabel } from "../labels.ts";
import { isOnWatch } from "../workout-plan.ts";
import { Badge, Chip } from "./controls.tsx";
import { FavouriteStar } from "./favourite-star.tsx";
import { failureReason } from "./training-failure.ts";
import { useLastLoaded } from "./use-last-loaded.ts";

const PAGE = 50;

const SKELETON_ROWS = [1, 2, 3, 4, 5, 6];

export const EQUIPMENT: ReadonlyArray<Equipment> = [
  "barbell",
  "dumbbell",
  "machine",
  "cable",
  "bodyweight",
  "kettlebell",
  "other",
];

const TABS: ReadonlyArray<{ readonly key: ExerciseTab; readonly label: () => string }> = [
  { key: "recent", label: m.training_exercises_tab_recent },
  { key: "favourites", label: m.training_exercises_tab_favourites },
  { key: "all", label: m.training_exercises_tab_all },
  { key: "custom", label: m.training_exercises_tab_custom },
  { key: "unmapped", label: m.training_exercises_tab_unmapped },
];

const emptyText: Record<ExerciseTab, () => string> = {
  recent: m.training_exercises_empty_recent,
  favourites: m.training_exercises_empty_favourites,
  all: m.training_exercises_empty,
  custom: m.training_exercises_empty_custom,
  unmapped: m.training_exercises_empty,
};

export const useExerciseBrowser = () => {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<ExerciseTab>("all");
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup | undefined>(undefined);
  const [equipment, setEquipment] = useState<Equipment | undefined>(undefined);
  const [limit, setLimit] = useState(PAGE);

  const search = useMemo(
    () => exerciseSearch({ query: query.trim(), tab, muscleGroup, equipment, limit }),
    [query, tab, muscleGroup, equipment, limit],
  );

  const result = useAtomValue(search);
  const retry = useAtomRefresh(search);
  const { value: found } = useLastLoaded(result);

  const fromTheTop =
    <A,>(change: (value: A) => void) =>
    (value: A) => {
      setLimit(PAGE);
      change(value);
    };

  return {
    query,
    tab,
    muscleGroup,
    equipment,
    found,
    failure: AsyncResult.isFailure(result) ? failureReason(result.cause) : undefined,
    hasMore: found !== undefined && found.length >= limit,
    isFiltered: query.trim() !== "" || muscleGroup !== undefined || equipment !== undefined,
    retry,
    showMore: () => {
      if (AsyncResult.isSuccess(result) && result.value.length >= limit) setLimit(limit + PAGE);
    },
    changeQuery: fromTheTop(setQuery),
    changeTab: fromTheTop(setTab),
    changeMuscleGroup: fromTheTop(setMuscleGroup),
    changeEquipment: fromTheTop(setEquipment),
  };
};

export type ExerciseBrowser = ReturnType<typeof useExerciseBrowser>;

type BrowserPartProps = {
  readonly browser: ExerciseBrowser;
  readonly testID: string;
};

type Surface = "card" | "quiet";

export const ExerciseSearchField = ({
  browser,
  surface,
  testID,
}: BrowserPartProps & { readonly surface: Surface }) => (
  <View
    className={cn(
      "h-11 flex-row items-center gap-2.5 rounded-[14px] pl-4",
      surface === "card" ? "bg-surface-card" : "bg-surface-quiet",
    )}
  >
    <Icon name="search" color={palette.inkSecondary} size={18} />
    <TextInput
      className="h-11 flex-1 font-sans text-[15px] text-ink-primary"
      placeholderTextColorClassName="accent-ink-secondary"
      value={browser.query}
      onChangeText={browser.changeQuery}
      placeholder={m.training_exercises_search()}
      accessibilityLabel={m.training_exercises_search()}
      autoCorrect={false}
      returnKeyType="search"
      testID={`${testID}-search`}
    />
    {browser.query === "" ? (
      <View className="size-11" />
    ) : (
      <Pressable
        className="size-11 items-center justify-center active:opacity-70"
        onPress={() => browser.changeQuery("")}
        accessibilityRole="button"
        accessibilityLabel={m.training_exercises_search_clear()}
        testID={`${testID}-search-clear`}
      >
        <Icon name="close" color={palette.inkSecondary} size={16} />
      </Pressable>
    )}
  </View>
);

const ChipStrip = ({
  compact = false,
  children,
}: {
  readonly compact?: boolean;
  readonly children: ReactNode;
}) => (
  <ScrollView
    horizontal
    className="-mx-5"
    contentContainerClassName={cn("px-5", compact ? "gap-1.5" : "gap-2")}
    showsHorizontalScrollIndicator={false}
    keyboardShouldPersistTaps="handled"
  >
    {children}
  </ScrollView>
);

export const ExerciseTabs = ({
  browser,
  surface,
  testID,
}: BrowserPartProps & { readonly surface: Surface }) => (
  <ChipStrip compact>
    {TABS.map(({ key, label }) => (
      <Chip
        key={key}
        label={label()}
        picked={browser.tab === key}
        onPress={() => browser.changeTab(key)}
        role="tab"
        compact
        surface={surface}
        testID={`${testID}-tab-${key}`}
      />
    ))}
  </ChipStrip>
);

export const ExerciseFilters = ({
  browser,
  surface,
  testID,
}: BrowserPartProps & { readonly surface: Surface }) => (
  <View className="gap-3">
    <View className="gap-1.5">
      <Typography variant="caption">{m.training_exercises_filter_muscle()}</Typography>
      <ChipStrip>
        {MUSCLE_GROUPS.map((group) => {
          const picked = browser.muscleGroup === group;

          return (
            <Chip
              key={group}
              label={muscleGroupLabel(group)}
              picked={picked}
              onPress={() => browser.changeMuscleGroup(picked ? undefined : group)}
              role="checkbox"
              surface={surface}
              testID={`${testID}-muscle-${group}`}
            />
          );
        })}
      </ChipStrip>
    </View>
    <View className="gap-1.5">
      <Typography variant="caption">{m.training_exercises_filter_equipment()}</Typography>
      <ChipStrip>
        {EQUIPMENT.map((kind) => {
          const picked = browser.equipment === kind;

          return (
            <Chip
              key={kind}
              label={equipmentLabel(kind)}
              picked={picked}
              onPress={() => browser.changeEquipment(picked ? undefined : kind)}
              role="checkbox"
              surface={surface}
              testID={`${testID}-equipment-${kind}`}
            />
          );
        })}
      </ChipStrip>
    </View>
  </View>
);

export const ExerciseListEmpty = ({ browser, testID }: BrowserPartProps) => {
  if (browser.failure !== undefined) {
    return (
      <View className="items-start gap-3 py-3" testID={`${testID}-unavailable`}>
        <Typography variant="body">
          {m.training_unavailable({ reason: browser.failure })}
        </Typography>
        <QuietButton
          label={m.training_retry()}
          onPress={browser.retry}
          testID={`${testID}-retry`}
        />
      </View>
    );
  }

  if (browser.found === undefined) {
    return (
      <View
        className="gap-5 py-3"
        accessible
        accessibilityLabel={m.training_loading()}
        testID={`${testID}-skeleton`}
      >
        {SKELETON_ROWS.map((skeleton) => (
          <View key={skeleton} className="gap-1.5">
            <Skeleton height={20} width="70%" />
            <Skeleton height={17} width="50%" />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View className="items-start gap-3 py-3" testID={`${testID}-empty`}>
      <Typography variant="caption">
        {browser.isFiltered ? m.training_exercises_empty() : emptyText[browser.tab]()}
      </Typography>
      {browser.tab === "all" ? undefined : (
        <QuietButton
          label={m.training_exercises_show_all()}
          onPress={() => browser.changeTab("all")}
          testID={`${testID}-show-all`}
        />
      )}
    </View>
  );
};

type ExerciseRowProps = {
  readonly exercise: Exercise;
  readonly onPress: (exercise: Exercise) => void;
  readonly picked?: boolean;
  readonly onFavouriteFailure: (reason: string) => void;
  readonly testID: string;
};

export const ExerciseRow = ({
  exercise,
  onPress,
  picked,
  onFavouriteFailure,
  testID,
}: ExerciseRowProps) => {
  const onWatch = isOnWatch(exercise);
  const badge = onWatch ? m.training_exercise_on_watch() : m.training_exercise_not_on_watch();

  return (
    <View className="min-h-16 flex-row items-center border-b border-surface-divider">
      <Pressable
        className="flex-1 flex-row items-center gap-3 py-2.5 active:opacity-70"
        onPress={() => onPress(exercise)}
        accessibilityRole={picked === undefined ? "button" : "checkbox"}
        aria-checked={picked}
        accessibilityLabel={`${exercise.name}, ${exerciseCaption(exercise)}, ${badge}`}
        testID={`${testID}-${exercise.id}`}
      >
        {picked === undefined ? undefined : (
          <View
            className={cn(
              "size-6 items-center justify-center rounded-full",
              picked ? "bg-tint-primary" : "border border-ink-tertiary",
            )}
          >
            {picked ? <Icon name="check" color={palette.inkOnHaze} size={16} /> : undefined}
          </View>
        )}
        <View className="flex-1 gap-1">
          <Typography variant="label">{exercise.name}</Typography>
          <View className="flex-row items-center gap-2">
            <Typography variant="caption" className="shrink" numberOfLines={1}>
              {exerciseCaption(exercise)}
            </Typography>
            <Badge tone={onWatch ? "ok" : "quiet"} label={badge} />
          </View>
        </View>
      </Pressable>
      <FavouriteStar
        exercise={exercise}
        onFailure={onFavouriteFailure}
        testID={`${testID}-favourite-${exercise.id}`}
      />
    </View>
  );
};
