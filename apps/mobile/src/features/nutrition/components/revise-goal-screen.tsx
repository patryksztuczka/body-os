import { logBodyMeasurement } from "@body-os/client-runtime/body";
import type { BodyClientError } from "@body-os/client-runtime/body";
import { energyBalance as energyBalanceAtom } from "@body-os/client-runtime/diagnostics";
import { foodDay as foodDayAtom, setNutritionGoal } from "@body-os/client-runtime/nutrition";
import type { WeighInCoveredByAppleHealthError } from "@body-os/domain/body/body.errors";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { EnergyExpenditure } from "@body-os/domain/diagnostics/energy-balance";
import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import { toTenths } from "@body-os/domain/nutrition/intake";
import { derivedTargets } from "@body-os/domain/nutrition/nutrition-goal";
import type { NutritionGoal, Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { Cause, DateTime, Exit, Match, Option, Predicate } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal, formatWhole, parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  PACE_CHOICES,
  perKilogramText,
  proposalFor,
  PROTEIN_CHOICES,
  stepCalories,
} from "../energy-balance-view.ts";
import { formatTenths } from "../food-day-view.ts";
import {
  buildGoalRevisionPlan,
  initialReviseGoalDraft,
  parseGoalCalories,
  parseReferenceWeight,
  weightCalorieHint,
} from "../revise-goal-draft.ts";
import { CardSegments } from "./card-segments.tsx";
import { failureReason } from "./nutrition-failure.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
  stepper: {
    boxShadow: "inset 0 -3px 0 rgba(67, 85, 199, 0.09), 0 0 0 1px rgba(27, 34, 54, 0.06)",
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "#ffffff", positions: ["0%"] },
          { color: "#eff1fa", positions: ["100%"] },
        ],
      },
    ],
  },
});

const bodyFailureReason = (
  cause: Cause.Cause<WeighInCoveredByAppleHealthError | BodyClientError>,
): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => String(Cause.squash(cause)),
    onSome: (error) =>
      Match.valueTags(error, {
        BodyUnavailableError: ({ reason }) => reason,
        UnauthorizedError: () => m.auth_session_expired(),
        WeighInCoveredByAppleHealthError: ({ appleHealthWeighIn }) =>
          m.revise_goal_weigh_in_covered({
            weight: formatDecimal(appleHealthWeighIn.weightKg, 1),
          }),
      }),
  });

const paceLabel = (pace: Pace): string => {
  switch (pace) {
    case 0:
      return m.expenditure_pace_maintain();
    case -0.25:
      return m.expenditure_pace_quarter();
    case -0.5:
      return m.expenditure_pace_half();
  }
};

const paceTestID = (pace: Pace) => `revise-goal-pace-${String(Math.abs(pace) * 100)}`;

const StepperButton = ({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly testID: string;
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    testID={testID}
    className="size-11 items-center justify-center rounded-[14px] active:opacity-70 disabled:opacity-40"
    style={styles.stepper}
  >
    <Icon name={icon} color={palette.inkPrimary} size={18} />
  </Pressable>
);

const MacroCell = ({
  label,
  grams,
  testID,
}: {
  readonly label: string;
  readonly grams: number;
  readonly testID: string;
}) => (
  <View className="flex-1 gap-0.5 rounded-[16px] bg-surface-quiet px-3 py-2.5">
    <Text className="font-sans text-[12px] leading-4 text-ink-secondary" numberOfLines={1}>
      {label}
    </Text>
    <Text
      className="font-sans-semibold text-[15px] leading-5 text-ink-primary"
      style={styles.numeric}
      testID={testID}
    >
      {m.expenditure_protein_grams({ grams: formatWhole(grams) })}
    </Text>
  </View>
);

const HeaderBar = ({ onBack }: { readonly onBack: () => void }) => (
  <View className="gap-3">
    <View className="h-[5px] w-9 self-center rounded-full bg-ink-secondary opacity-30" />
    <View className="flex-row items-center gap-3">
      <Pressable
        onPress={onBack}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={m.food_back()}
        testID="revise-goal-back"
        className="size-11 items-center justify-center rounded-full bg-surface-card active:opacity-70"
      >
        <Icon name="back" color={palette.inkPrimary} size={20} />
      </Pressable>
      <View className="flex-1 gap-0.5">
        <Typography variant="title" accessibilityRole="header">
          {m.revise_goal_title()}
        </Typography>
        <Typography variant="caption">{m.revise_goal_subtitle()}</Typography>
      </View>
    </View>
  </View>
);

type ReviseGoalFormProps = {
  readonly today: Day;
  readonly todayGoal: NutritionGoal | null;
  readonly balance: EnergyBalance | null;
  readonly onBack: () => void;
  readonly onSaved: () => void;
};

const ReviseGoalForm = ({ today, todayGoal, balance, onBack, onSaved }: ReviseGoalFormProps) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [initial] = useState(() => initialReviseGoalDraft({ todayGoal, balance }));
  const [weightText, setWeightText] = useState(initial.weightText);
  const [weightTouched, setWeightTouched] = useState(false);
  const [weightFocused, setWeightFocused] = useState(false);
  const [caloriesText, setCaloriesText] = useState(() => String(initial.calories));
  const [caloriesTouched, setCaloriesTouched] = useState(false);
  const [caloriesFocused, setCaloriesFocused] = useState(false);
  const [proteinPerKilogram, setProteinPerKilogram] = useState(initial.proteinPerKilogram);
  const [pace, setPace] = useState<Pace | null>(initial.pace);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [loggingWeighIn, logMeasurement] = useAtom(logBodyMeasurement, { mode: "promiseExit" });
  const [savingGoal, saveGoal] = useAtom(setNutritionGoal, { mode: "promiseExit" });
  const inFlightRef = useRef(false);
  const weighInTakenAtRef = useRef<DateTime.Utc | null>(null);
  const savedWeighInKgRef = useRef<number | null>(null);

  const busy = submitting || loggingWeighIn.waiting || savingGoal.waiting;
  const currentWeightTrendKg = balance?.weightTrendKg ?? null;
  const parsedWeight = parseReferenceWeight(weightText);
  const parsedCalories = parseGoalCalories(caloriesText);

  const showWeightError =
    Option.isNone(parsedWeight) && (weightTouched || weightText.trim() !== "");

  const showCaloriesError =
    Option.isNone(parsedCalories) && (caloriesTouched || caloriesText.trim() !== "");

  const estimatedExpenditure =
    balance !== null && EnergyExpenditure.guards.Estimated(balance.expenditure)
      ? balance.expenditure
      : null;

  const willLogWeighIn =
    Option.isSome(parsedWeight) &&
    (currentWeightTrendKg === null || parsedWeight.value !== toTenths(currentWeightTrendKg));

  const hintKcal = Option.isSome(parsedWeight) ? weightCalorieHint(parsedWeight.value) : null;

  const showApplyHint =
    estimatedExpenditure === null &&
    hintKcal !== null &&
    (Option.isNone(parsedCalories) || parsedCalories.value !== hintKcal);

  const targets =
    Option.isSome(parsedWeight) && Option.isSome(parsedCalories)
      ? derivedTargets({
          calories: parsedCalories.value,
          proteinPerKilogram,
          referenceWeight: parsedWeight.value,
        })
      : null;

  const stepCalorieInput = (steps: number) => {
    haptics.selection();

    const base = Option.getOrElse(parsedCalories, () =>
      Option.getOrElse(parseDecimal(caloriesText), () => initial.calories),
    );

    const next = stepCalories(base, steps);

    setCaloriesText(String(next));
    setCaloriesTouched(true);
    setPace(null);
    setSaveError(undefined);
  };

  const handlePaceSelect = (choice: Pace) => {
    haptics.selection();
    setSaveError(undefined);

    if (choice === pace) {
      setPace(null);

      return;
    }

    setPace(choice);

    if (estimatedExpenditure === null) return;

    const proposal = proposalFor(estimatedExpenditure.goalProposals, choice);

    if (proposal !== undefined) {
      setCaloriesText(String(proposal.calories));
      setCaloriesTouched(true);
    }
  };

  const handleSave = () => {
    if (inFlightRef.current) return;

    if (Option.isNone(parsedWeight) || Option.isNone(parsedCalories)) return;

    const plan = buildGoalRevisionPlan({
      today,
      currentWeightTrendKg,
      weightKg: parsedWeight.value,
      calories: parsedCalories.value,
      proteinPerKilogram,
      pace,
    });

    inFlightRef.current = true;
    setSubmitting(true);
    setSaveError(undefined);

    void (async () => {
      try {
        const shouldLogWeighIn =
          savedWeighInKgRef.current === null
            ? plan.needsWeighIn
            : savedWeighInKgRef.current !== plan.weightKg;

        if (shouldLogWeighIn) {
          weighInTakenAtRef.current ??= DateTime.nowUnsafe();

          const weighInExit = await logMeasurement({
            weighIns: [
              new WeighIn({
                takenAt: weighInTakenAtRef.current,
                weightKg: plan.weightKg,
                source: "manual",
                biaReading: Option.none(),
              }),
            ],
          });

          const coveredByAppleHealth =
            Exit.isFailure(weighInExit) &&
            Option.exists(
              Cause.findErrorOption(weighInExit.cause),
              Predicate.isTagged("WeighInCoveredByAppleHealthError"),
            );

          if (Exit.isFailure(weighInExit) && !coveredByAppleHealth) {
            haptics.failure();
            setSaveError(
              m.revise_goal_weigh_in_failed({ reason: bodyFailureReason(weighInExit.cause) }),
            );

            return;
          }

          if (!coveredByAppleHealth) savedWeighInKgRef.current = plan.weightKg;
        }

        const goalExit = await saveGoal(plan.goal);

        if (Exit.isFailure(goalExit)) {
          haptics.failure();

          const reason = failureReason(goalExit.cause);

          setSaveError(
            savedWeighInKgRef.current !== null
              ? m.revise_goal_partial_failed({ reason })
              : m.expenditure_failed({ reason }),
          );

          return;
        }

        weighInTakenAtRef.current = null;
        savedWeighInKgRef.current = null;
        haptics.success();
        onSaved();
      } finally {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    })();
  };

  return (
    <SheetKeyboardAvoidingView className="flex-1 bg-surface-quiet">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-5"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        testID="revise-goal-screen"
      >
        <HeaderBar onBack={onBack} />

        <Card className="gap-3" testID="revise-goal-weight-card">
          <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
            {m.revise_goal_weight_title()}
          </Text>
          <View
            className={cn(
              "h-14 flex-row items-center rounded-[18px] bg-surface-quiet px-4",
              weightFocused ? "border-2 border-tint-primary" : "border-2 border-transparent",
            )}
          >
            <TextInput
              value={weightText}
              onChangeText={(text) => {
                setWeightText(text);
                setWeightTouched(true);
                setSaveError(undefined);
              }}
              onFocus={() => setWeightFocused(true)}
              onBlur={() => setWeightFocused(false)}
              placeholder="82,4"
              placeholderTextColor={palette.inkSecondary}
              keyboardType="decimal-pad"
              accessibilityLabel={m.body_weigh_in_weight()}
              testID="revise-goal-weight"
              className="flex-1 font-serif-medium text-[26px] leading-[30px] text-ink-primary"
              style={styles.numeric}
            />
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-secondary">kg</Text>
          </View>
          {showWeightError ? (
            <Typography
              variant="caption"
              className="text-status-alert"
              testID="revise-goal-weight-error"
            >
              {m.revise_goal_weight_invalid()}
            </Typography>
          ) : Option.isSome(parsedWeight) ? (
            <Typography
              variant="caption"
              testID={willLogWeighIn ? "revise-goal-weigh-in-note" : "revise-goal-weight-current"}
            >
              {willLogWeighIn ? m.revise_goal_weight_will_log() : m.revise_goal_weight_current()}
            </Typography>
          ) : undefined}
        </Card>

        <Card className="gap-3.5" testID="revise-goal-calories-card">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
              {m.starting_goal_calories()}
            </Text>
            {estimatedExpenditure === null ? undefined : (
              <Text
                className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                style={styles.numeric}
                testID="revise-goal-burn-caption"
              >
                {m.revise_goal_burn_caption({
                  kcal: formatWhole(estimatedExpenditure.calories),
                })}
              </Text>
            )}
          </View>

          {estimatedExpenditure === null ? undefined : (
            <CardSegments<Pace | null>
              segments={PACE_CHOICES.map((choice) => ({
                key: choice,
                label: paceLabel(choice),
                testID: paceTestID(choice),
              }))}
              selected={pace}
              onSelect={(choice) => {
                if (choice !== null) handlePaceSelect(choice);
              }}
              testID="revise-goal-pace-choices"
            />
          )}

          <View className="flex-row items-center justify-between gap-3">
            <StepperButton
              icon="minus"
              label={m.starting_goal_less()}
              onPress={() => stepCalorieInput(-1)}
              disabled={busy}
              testID="revise-goal-calories-less"
            />
            <View
              className={cn(
                "h-14 flex-1 flex-row items-center justify-center gap-1.5 rounded-[18px] bg-surface-quiet px-3",
                caloriesFocused ? "border-2 border-tint-primary" : "border-2 border-transparent",
              )}
            >
              <TextInput
                value={caloriesText}
                onChangeText={(text) => {
                  setCaloriesText(text);
                  setCaloriesTouched(true);
                  setPace(null);
                  setSaveError(undefined);
                }}
                onFocus={() => setCaloriesFocused(true)}
                onBlur={() => setCaloriesFocused(false)}
                keyboardType="number-pad"
                accessibilityLabel={m.starting_goal_calories()}
                testID="revise-goal-calories-input"
                className="min-w-[84px] text-center font-serif-medium text-[28px] leading-[32px] text-ink-primary"
                style={styles.numeric}
              />
              <Text className="font-sans-medium text-[14px] leading-[18px] text-ink-secondary">
                {m.food_kcal()}
              </Text>
            </View>
            <StepperButton
              icon="plus"
              label={m.starting_goal_more()}
              onPress={() => stepCalorieInput(1)}
              disabled={busy}
              testID="revise-goal-calories-more"
            />
          </View>

          {showCaloriesError ? (
            <Typography
              variant="caption"
              className="text-center text-status-alert"
              testID="revise-goal-calories-error"
            >
              {m.revise_goal_calories_invalid()}
            </Typography>
          ) : undefined}

          {estimatedExpenditure === null && Option.isSome(parsedWeight) && hintKcal !== null ? (
            <View className="items-center gap-2">
              <Text
                className="text-center font-sans text-[13px] leading-[18px] text-ink-secondary"
                style={styles.numeric}
                testID="revise-goal-calorie-hint"
              >
                {m.revise_goal_calorie_hint({
                  weight: formatTenths(parsedWeight.value),
                  kcal: formatWhole(hintKcal),
                })}
              </Text>
              {showApplyHint ? (
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setCaloriesText(String(hintKcal));
                    setCaloriesTouched(true);
                    setPace(null);
                    setSaveError(undefined);
                  }}
                  hitSlop={4}
                  accessibilityRole="button"
                  testID="revise-goal-apply-hint"
                  className="rounded-full bg-tint-soft px-3.5 py-1.5 active:opacity-70"
                >
                  <Text
                    className="font-sans-semibold text-[13px] leading-[17px] text-tint-primary"
                    style={styles.numeric}
                  >
                    {m.revise_goal_apply_hint({ kcal: formatWhole(hintKcal) })}
                  </Text>
                </Pressable>
              ) : undefined}
            </View>
          ) : undefined}
        </Card>

        <Card className="gap-3.5" testID="revise-goal-macros-card">
          <View className="flex-row items-baseline justify-between gap-2">
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
              {m.starting_goal_protein()}
            </Text>
            <Text
              className="font-sans-semibold text-[14px] leading-[18px] text-ink-secondary"
              style={styles.numeric}
              testID="revise-goal-protein-rate"
            >
              {`${perKilogramText(proteinPerKilogram)} g/kg`}
            </Text>
          </View>

          <CardSegments
            segments={PROTEIN_CHOICES.map((choice) => ({
              key: choice,
              label:
                choice === proteinPerKilogram
                  ? m.starting_goal_protein_choice({ perKilogram: perKilogramText(choice) })
                  : perKilogramText(choice),
              testID: `revise-goal-protein-${String(choice * 10)}`,
            }))}
            selected={proteinPerKilogram}
            onSelect={(choice) => {
              haptics.selection();
              setProteinPerKilogram(choice);
              setSaveError(undefined);
            }}
            testID="revise-goal-protein-choices"
          />

          {targets === null ? undefined : (
            <View
              className="gap-2 border-t border-surface-divider pt-3.5"
              testID="revise-goal-targets"
            >
              <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-secondary">
                {m.revise_goal_targets_title()}
              </Text>
              <View className="flex-row gap-2">
                <MacroCell
                  label={m.food_protein()}
                  grams={targets.protein}
                  testID="revise-goal-target-protein"
                />
                <MacroCell
                  label={m.food_carbohydrates()}
                  grams={targets.carbohydrates}
                  testID="revise-goal-target-carbs"
                />
              </View>
              <View className="flex-row gap-2">
                <MacroCell
                  label={m.food_fat()}
                  grams={targets.fat}
                  testID="revise-goal-target-fat"
                />
                <MacroCell
                  label={m.food_fibre()}
                  grams={targets.fibre}
                  testID="revise-goal-target-fibre"
                />
              </View>
            </View>
          )}
        </Card>

        {saveError === undefined ? undefined : (
          <Typography
            variant="caption"
            className="px-1 text-status-alert"
            testID="revise-goal-failure"
          >
            {saveError}
          </Typography>
        )}

        <PrimaryButton
          label={busy ? m.starting_goal_saving() : m.revise_goal_save()}
          onPress={handleSave}
          disabled={busy || Option.isNone(parsedWeight) || Option.isNone(parsedCalories)}
          testID="revise-goal-save"
        />
      </ScrollView>
    </SheetKeyboardAvoidingView>
  );
};

export const ReviseGoalScreen = () => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [today] = useState(() => dayOf(localNow()));
  const foodDayResult = useAtomValue(foodDayAtom(today));
  const balanceResult = useAtomValue(energyBalanceAtom(today));
  const refreshFoodDay = useAtomRefresh(foodDayAtom(today));
  const refreshBalance = useAtomRefresh(energyBalanceAtom(today));

  const retry = () => {
    refreshFoodDay();
    refreshBalance();
  };

  if (
    AsyncResult.isInitial(foodDayResult) ||
    (AsyncResult.isSuccess(foodDayResult) && AsyncResult.isInitial(balanceResult))
  ) {
    return (
      <ScrollView
        className="flex-1 bg-surface-quiet"
        contentContainerClassName="gap-4 px-5 pt-5"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        contentInsetAdjustmentBehavior="automatic"
        testID="revise-goal-skeleton"
      >
        <HeaderBar onBack={navigation.goBack} />
        <Card className="gap-3">
          <View
            className="gap-3"
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={m.revise_goal_loading()}
          >
            <SkeletonLine variant="body" width="35%" />
            <SkeletonLine variant="title" width="60%" />
            <SkeletonLine variant="caption" width="80%" />
          </View>
        </Card>
      </ScrollView>
    );
  }

  if (AsyncResult.isFailure(foodDayResult)) {
    return (
      <ScrollView
        className="flex-1 bg-surface-quiet"
        contentContainerClassName="gap-4 px-5 pt-5"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
        contentInsetAdjustmentBehavior="automatic"
        testID="revise-goal-unavailable"
      >
        <HeaderBar onBack={navigation.goBack} />
        <Card className="gap-3.5">
          <Typography variant="body">
            {m.account_goal_unavailable({ reason: failureReason(foodDayResult.cause) })}
          </Typography>
          <View className="flex-row">
            <QuietButton label={m.food_retry()} onPress={retry} testID="revise-goal-retry" />
          </View>
        </Card>
      </ScrollView>
    );
  }

  const balance = AsyncResult.isSuccess(balanceResult) ? balanceResult.value : null;

  return (
    <ReviseGoalForm
      today={today}
      todayGoal={foodDayResult.value.goal}
      balance={balance}
      onBack={navigation.goBack}
      onSaved={navigation.goBack}
    />
  );
};
