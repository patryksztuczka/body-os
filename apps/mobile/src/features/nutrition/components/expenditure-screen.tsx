import { energyBalance as energyBalanceAtom } from "@body-os/client-runtime/diagnostics";
import { foodDay as foodDayAtom, setNutritionGoal } from "@body-os/client-runtime/nutrition";
import type { EnergyBalance, GoalProposal } from "@body-os/domain/diagnostics/energy-balance";
import {
  DEFAULT_PROTEIN_PER_KILOGRAM,
  EnergyExpenditure,
} from "@body-os/domain/diagnostics/energy-balance";
import type {
  NewNutritionGoal,
  NutritionGoal,
  Pace,
} from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { causeReasonOf } from "../../diagnostics/index.ts";
import { nextDay } from "../calendar.ts";
import { DEFAULT_PACE, estimatedCalories, goalProposalsOf } from "../energy-balance-view.ts";
import { FoodStackFrame } from "./food-stack-frame.tsx";
import { PaceGoalCard, StartingGoalCard } from "./goal-cards.tsx";
import type { GoalFiguresValue } from "./goal-cards.tsx";
import { IntakeChartCard } from "./intake-chart-card.tsx";
import type { GoalLine } from "./intake-chart-card.tsx";
import { failureReason } from "./nutrition-failure.ts";
import { StartingGoalSheet } from "./starting-goal-sheet.tsx";
import type { StartingGoalChoice } from "./starting-goal-sheet.tsx";

const FALLBACK_CALORIES = 2000;

const styles = StyleSheet.create({
  figure: {
    fontVariant: ["lining-nums", "tabular-nums"],
    textShadowColor: "rgba(34, 48, 116, 0.28)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 30,
  },
});

type HeroProps = {
  readonly label: string;
  readonly figure: string;
  readonly unit: string;
  readonly body: string;
  readonly testID: string;
};

const Hero = ({ label, figure, unit, body, testID }: HeroProps) => (
  <View className="items-center gap-1 px-1 pt-6 pb-5.5" testID={testID}>
    <Text className="font-sans-medium text-[13px] leading-[17px] tracking-[0.26px] text-white/85">
      {label}
    </Text>
    <Text
      className="font-serif text-[64px] leading-[68px] tracking-[-1.92px] text-ink-on-haze"
      style={styles.figure}
      testID="food-expenditure-figure"
    >
      {figure}
      <Text className="text-[24px] tracking-normal">{unit}</Text>
    </Text>
    <Text className="text-center font-sans text-[14px] leading-5 text-white/90">{body}</Text>
  </View>
);

const collectingHeroOf = (
  balance: EnergyBalance,
  {
    minimumFullDays,
    minimumWeighIns,
  }: { readonly minimumFullDays: number; readonly minimumWeighIns: number },
): HeroProps => {
  const short = balance.fullDays < minimumFullDays;

  return {
    label: m.expenditure_collecting(),
    figure: String(short ? balance.fullDays : balance.weighIns),
    unit: short
      ? m.expenditure_days_of({ minimum: String(minimumFullDays) })
      : m.expenditure_weigh_ins_of({ minimum: String(minimumWeighIns) }),
    body: m.expenditure_collecting_body({
      days: String(minimumFullDays),
      weighIns: String(minimumWeighIns),
    }),
    testID: "food-expenditure-collecting",
  };
};

const heroOf = (balance: EnergyBalance): HeroProps =>
  EnergyExpenditure.match(balance.expenditure, {
    Estimated: ({ calories }) => ({
      label: m.expenditure_burn_label(),
      figure: formatWhole(calories),
      unit: ` ${m.food_kcal()}`,
      body: m.expenditure_source(),
      testID: "food-expenditure-estimated",
    }),
    BelowMinimumSample: (minimums) => collectingHeroOf(balance, minimums),
  });

const figuresOf = (goal: NutritionGoal | GoalProposal): GoalFiguresValue => ({
  calories: goal.calories,
  protein: goal.targets.protein,
  proteinPerKilogram: goal.proteinPerKilogram,
});

const startingLineOf = (
  latestGoal: NutritionGoal | null,
  balance: EnergyBalance,
): GoalLine | null => {
  if (latestGoal !== null)
    return { calories: latestGoal.calories, starting: latestGoal.pace === null };

  return balance.startingGoal === null
    ? null
    : { calories: balance.startingGoal.calories, starting: true };
};

type ExpenditureContentProps = {
  readonly balance: EnergyBalance;
  readonly latestGoal: NutritionGoal | null;
  readonly today: Day;
  readonly editGoal: boolean;
  readonly onSaved: () => void;
};

const ExpenditureContent = ({
  balance,
  latestGoal,
  today,
  editGoal,
  onSaved,
}: ExpenditureContentProps) => {
  const haptics = useHaptics();
  const [pace, setPace] = useState<Pace>(latestGoal?.pace ?? DEFAULT_PACE);
  const estimated = estimatedCalories(balance) !== null;
  const [sheetOpen, setSheetOpen] = useState(editGoal && !estimated);
  const [saving, save] = useAtom(setNutritionGoal, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const { startingGoal } = balance;

  const referenceWeight =
    balance.weightTrendKg ?? startingGoal?.referenceWeight ?? latestGoal?.referenceWeight ?? null;

  const saveGoal = (goal: NewNutritionGoal) =>
    void save({ day: today, ...goal }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        setFailure(undefined);
        setSheetOpen(false);
        onSaved();

        return;
      }

      haptics.failure();
      setFailure(failureReason(exit.cause));
    });

  const saveStartingGoal = ({ calories, proteinPerKilogram }: StartingGoalChoice) => {
    if (referenceWeight === null) return;

    saveGoal({ calories, proteinPerKilogram, referenceWeight, pace: null });
  };

  const startingFigures =
    latestGoal === null
      ? startingGoal === null
        ? null
        : figuresOf(startingGoal)
      : figuresOf(latestGoal);

  const proposals = goalProposalsOf(balance);

  const selected = proposals.find((proposal) => proposal.pace === pace);

  return (
    <View>
      <Hero {...heroOf(balance)} />
      <View className="gap-3">
        <IntakeChartCard
          balance={balance}
          goal={
            estimated
              ? selected === undefined
                ? null
                : { calories: selected.calories, starting: false }
              : startingLineOf(latestGoal, balance)
          }
        />
        {estimated ? (
          <PaceGoalCard
            proposals={proposals}
            pace={pace}
            onPace={setPace}
            saving={saving.waiting}
            onSet={(proposal) =>
              saveGoal({
                calories: proposal.calories,
                proteinPerKilogram: proposal.proteinPerKilogram,
                referenceWeight: proposal.referenceWeight,
                pace: proposal.pace,
              })
            }
          />
        ) : (
          <StartingGoalCard
            goal={startingFigures}
            onChange={() => {
              haptics.selection();
              setFailure(undefined);
              setSheetOpen(true);
            }}
          />
        )}
        {failure === undefined || sheetOpen ? undefined : (
          <Typography variant="body" className="text-ink-on-haze" testID="food-expenditure-failure">
            {m.expenditure_failed({ reason: failure })}
          </Typography>
        )}
      </View>
      <StartingGoalSheet
        open={sheetOpen}
        initial={{
          calories: latestGoal?.calories ?? startingGoal?.calories ?? FALLBACK_CALORIES,
          proteinPerKilogram:
            latestGoal?.proteinPerKilogram ??
            startingGoal?.proteinPerKilogram ??
            DEFAULT_PROTEIN_PER_KILOGRAM,
        }}
        referenceWeight={referenceWeight}
        suggestion={
          startingGoal === null
            ? null
            : { calories: startingGoal.calories, referenceWeight: startingGoal.referenceWeight }
        }
        saving={saving.waiting}
        failure={failure}
        onClose={() => setSheetOpen(false)}
        onSave={saveStartingGoal}
      />
    </View>
  );
};

const ExpenditureSkeleton = () => (
  <View
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={m.expenditure_loading()}
    testID="food-expenditure-skeleton"
  >
    <View className="items-center gap-4 pt-6 pb-5.5">
      <Skeleton tone="haze" height={12} width={140} radius={6} />
      <Skeleton tone="haze" height={46} width={210} radius={14} />
      <Skeleton tone="haze" height={12} width={260} radius={6} />
    </View>
    <View className="gap-3">
      <HeroCard className="gap-3.5">
        <SkeletonLine variant="body" width="40%" />
        <Skeleton height={120} width="100%" radius={12} />
        <SkeletonLine variant="caption" width="70%" />
      </HeroCard>
      <Card className="gap-3.5">
        <SkeletonLine variant="body" width="45%" />
        <Skeleton height={44} width="100%" radius={22} />
      </Card>
    </View>
  </View>
);

const ExpenditureUnavailable = ({
  reason,
  onRetry,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <View className="pt-6">
    <Card testID="food-expenditure-unavailable">
      <Typography variant="body">{m.expenditure_unavailable({ reason })}</Typography>
      <View className="flex-row">
        <QuietButton label={m.food_retry()} onPress={onRetry} testID="food-expenditure-retry" />
      </View>
    </Card>
  </View>
);

export type ExpenditureParams = { readonly day: Day; readonly editGoal?: boolean };

export const ExpenditureScreen = ({ route }: StaticScreenProps<ExpenditureParams>) => {
  const { day, editGoal = false } = route.params;
  const navigation = useNavigation();
  const [today] = useState(() => dayOf(localNow()));
  const balance = useAtomValue(energyBalanceAtom(day));
  const retry = useAtomRefresh(energyBalanceAtom(day));
  const ahead = useAtomValue(foodDayAtom(nextDay(today)));

  const content = AsyncResult.match(balance, {
    onInitial: () => <ExpenditureSkeleton />,
    onFailure: ({ cause }) => (
      <ExpenditureUnavailable reason={causeReasonOf(cause)} onRetry={retry} />
    ),
    onSuccess: ({ value }) =>
      AsyncResult.match(ahead, {
        onInitial: () => <ExpenditureSkeleton />,
        onFailure: () => (
          <ExpenditureContent
            balance={value}
            latestGoal={null}
            today={today}
            editGoal={editGoal}
            onSaved={navigation.goBack}
          />
        ),
        onSuccess: ({ value: foodDay }) => (
          <ExpenditureContent
            balance={value}
            latestGoal={foodDay.goal}
            today={today}
            editGoal={editGoal}
            onSaved={navigation.goBack}
          />
        ),
      }),
  });

  return (
    <FoodStackFrame
      title={m.expenditure_title()}
      onBack={navigation.goBack}
      testID="food-expenditure"
    >
      {content}
    </FoodStackFrame>
  );
};
