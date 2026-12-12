import { dailyCockpit } from "@body-os/client-runtime/diagnostics";
import { applyRecoveryAdjustment, plannedWorkouts } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { PlannedWorkoutId } from "@body-os/domain/training/planned-workout";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { RecoverySignal, recoverySignalOf } from "../recovery.ts";
import { failureReason } from "./training-failure.ts";

type DepressedTone = "watch" | "alert";

const dotClassName: Record<DepressedTone, string> = {
  watch: "bg-status-watch",
  alert: "bg-status-alert",
};

const Banner = ({
  tone,
  title,
  lines,
  children,
}: {
  readonly tone: DepressedTone;
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
  readonly children?: ReactNode;
}) => (
  <Glass radius={20} className="px-4 py-3">
    <View className="flex-row items-start gap-3" testID={`training-recovery-${tone}`}>
      <View className={cn("mt-1.5 size-2.5 rounded-full", dotClassName[tone])} />
      <View className="flex-1 gap-0.5">
        <Typography variant="label" className="text-ink-on-haze" testID="training-recovery-title">
          {title}
        </Typography>
        {lines.map((line) => (
          <Typography key={line} variant="caption" className="text-ink-on-haze opacity-90">
            {line}
          </Typography>
        ))}
        {children}
      </View>
    </View>
  </Glass>
);

const QuietSignal = ({
  dotClass,
  testID,
  children,
}: {
  readonly dotClass: string;
  readonly testID: string;
  readonly children: ReactNode;
}) => (
  <View className="-mt-2 flex-row items-start gap-2" testID={testID}>
    <View className={cn("mt-1.5 size-2 rounded-full", dotClass)} />
    <Typography variant="caption" className="flex-1 text-ink-on-haze opacity-90" numberOfLines={2}>
      {children}
    </Typography>
  </View>
);

const BannerPlaceholder = () => (
  <View
    className="-mt-2 flex-row items-center gap-2"
    accessible
    accessibilityLabel={m.training_loading()}
    testID="training-recovery-loading"
  >
    <Skeleton height={8} width={8} radius={999} tone="haze" />
    <Skeleton height={17} width="65%" tone="haze" />
  </View>
);

const PlanAdjustment = ({ today }: { readonly today: Day }) => {
  const haptics = useHaptics();
  const planned = useAtomValue(plannedWorkouts(`${today}:${today}`));
  const [adjusting, adjust] = useAtom(applyRecoveryAdjustment, { mode: "promiseExit" });
  const [outcome, setOutcome] = useState<string | undefined>(undefined);

  const workout = Option.getOrUndefined(AsyncResult.value(planned))?.find(
    ({ status, adjustedForRecovery }) => status === "planned" && !adjustedForRecovery,
  );

  if (workout === undefined && outcome === undefined) return undefined;

  const apply = async (id: PlannedWorkoutId) => {
    setOutcome(undefined);

    const exit = await adjust(id);

    if (Exit.isSuccess(exit)) {
      haptics.success();
      setOutcome(m.training_recovery_adjusted());

      return;
    }

    haptics.failure();
    setOutcome(m.training_save_failed({ reason: failureReason(exit.cause) }));
  };

  return (
    <View className="min-h-11 items-start justify-center gap-2 pt-2">
      {workout === undefined ? undefined : (
        <QuietButton
          label={adjusting.waiting ? m.training_recovery_adjusting() : m.training_recovery_adjust()}
          onPress={() => void apply(workout.id)}
          disabled={adjusting.waiting}
          testID="training-recovery-adjust"
        />
      )}
      {outcome === undefined ? undefined : (
        <Typography
          variant="caption"
          className="text-ink-on-haze"
          accessibilityLiveRegion="polite"
          testID="training-recovery-outcome"
        >
          {outcome}
        </Typography>
      )}
    </View>
  );
};

type RecoveryBannerProps = { readonly today: Day; readonly adjustable: boolean };

export const RecoveryBanner = ({ today, adjustable }: RecoveryBannerProps) => {
  const result = useAtomValue(dailyCockpit(today));

  if (AsyncResult.isInitial(result)) return <BannerPlaceholder />;

  return Option.match(AsyncResult.value(result), {
    onNone: () => undefined,
    onSome: (cockpit) =>
      RecoverySignal.$match(recoverySignalOf(cockpit), {
        NoTelemetry: () => (
          <QuietSignal dotClass="bg-ink-on-haze opacity-60" testID="training-recovery-quiet">
            {m.training_recovery_no_telemetry()}
          </QuietSignal>
        ),
        Normal: ({ headline, verdict }) => (
          <QuietSignal dotClass="bg-status-ok" testID="training-recovery-ok">
            <Text className="font-sans-medium text-ink-on-haze" testID="training-recovery-title">
              {headline}
            </Text>
            {` · ${verdict}`}
          </QuietSignal>
        ),
        Depressed: ({ severity, headline, recommendation }) => (
          <Banner
            tone={severity}
            title={headline}
            lines={[m.training_recovery_depressed_advice(), ...Option.toArray(recommendation)]}
          >
            {adjustable ? <PlanAdjustment today={today} /> : undefined}
          </Banner>
        ),
      }),
  });
};
