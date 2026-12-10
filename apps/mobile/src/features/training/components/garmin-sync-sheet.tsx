import {
  plannedWorkouts,
  pushWorkoutsToWatch,
  syncSettings,
  syncTrainingFromWatch,
  updateSyncSettings,
} from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import type {
  TrainingSyncPreferences,
  TrainingSyncSettings,
} from "@body-os/domain/training/sync-settings";
import type { WatchPullSummary, WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Exit } from "effect";
import type { Cause } from "effect";
import { useState } from "react";
import { Switch, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { shiftDay } from "../calendar.ts";
import { plural, weekdayLabel } from "../labels.ts";
import { workoutBadges } from "../planned-workouts.ts";
import { Badge, Chip, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { Loaded } from "./loaded.tsx";
import { failureReason, watchRefusalReason } from "./training-failure.ts";
import type { TrainingFailure } from "./training-failure.ts";
import { SheetModal, TrainingSheet } from "./training-sheet.tsx";

const TEST_ID = "training-sync";

const HORIZONS = [7, 14, 21, 28] as const;

const pushStatus = ({ pushed, failed }: WatchPushSummary): Status => {
  const sent = plural(pushed, {
    one: m.training_sync_pushed_one,
    few: m.training_sync_pushed_few,
    many: m.training_sync_pushed_many,
  });

  if (failed > 0) {
    return { tone: "alert", text: m.training_sync_pushed_partly({ sent, failed }) };
  }

  return { tone: "ok", text: pushed === 0 ? m.training_sync_pushed_none() : sent };
};

const pullStatus = ({ drafts }: WatchPullSummary): Status => ({
  tone: "ok",
  text:
    drafts.length === 0
      ? m.training_sync_pulled_none()
      : plural(drafts.length, {
          one: m.training_sync_pulled_one,
          few: m.training_sync_pulled_few,
          many: m.training_sync_pulled_many,
        }),
});

const syncFailure = (cause: Cause.Cause<TrainingFailure>): Status => ({
  tone: "alert",
  text: m.training_sync_error({ reason: failureReason(cause) }),
});

const PreferencesCard = ({
  preferences,
  onChange,
  status,
}: {
  readonly preferences: TrainingSyncPreferences;
  readonly onChange: (preferences: TrainingSyncPreferences) => void;
  readonly status: Status | undefined;
}) => (
  <Card testID={`${TEST_ID}-preferences`}>
    <View className="min-h-11 flex-row items-center gap-3">
      <View className="flex-1 gap-0.5">
        <Typography variant="label">{m.training_sync_auto()}</Typography>
        <Typography variant="caption">{m.training_sync_auto_hint()}</Typography>
      </View>
      <Switch
        value={preferences.autoPushEnabled}
        onValueChange={(autoPushEnabled) =>
          onChange({ autoPushEnabled, horizonDays: preferences.horizonDays })
        }
        trackColor={{ true: palette.tintPrimary }}
        accessibilityRole="switch"
        accessibilityLabel={m.training_sync_auto()}
        testID={`${TEST_ID}-auto`}
      />
    </View>
    <Typography variant="label">{m.training_sync_horizon()}</Typography>
    <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
      {HORIZONS.map((horizonDays) => (
        <Chip
          key={horizonDays}
          label={m.training_sync_days({ days: horizonDays })}
          picked={preferences.horizonDays === horizonDays}
          onPress={() => onChange({ autoPushEnabled: preferences.autoPushEnabled, horizonDays })}
          testID={`${TEST_ID}-horizon-${horizonDays}`}
        />
      ))}
    </View>
    <StatusLine status={status} testID={`${TEST_ID}-preferences-notice`} />
  </Card>
);

const UpcomingRow = ({ workout }: { readonly workout: PlannedWorkout }) => (
  <View
    className="gap-1 border-t border-surface-divider py-2.5"
    testID={`${TEST_ID}-workout-${workout.id}`}
  >
    <View className="flex-row items-center gap-2">
      <View className="flex-1 gap-0.5">
        <Typography variant="label">{workout.title}</Typography>
        <Typography variant="caption" numeric>
          {weekdayLabel(workout.day)}
        </Typography>
      </View>
      {workoutBadges(workout)
        .slice(0, 1)
        .map(({ tone, label }) => (
          <Badge
            key={label}
            tone={tone}
            label={label}
            testID={`${TEST_ID}-workout-${workout.id}-status`}
          />
        ))}
    </View>
    {workout.syncError === null ? undefined : (
      <Typography
        variant="caption"
        className="text-status-alert"
        testID={`${TEST_ID}-workout-${workout.id}-error`}
      >
        {watchRefusalReason(workout.syncError)}
      </Typography>
    )}
  </View>
);

const UpcomingSkeleton = () => (
  <Card testID={`${TEST_ID}-upcoming-skeleton`}>
    <Skeleton height={26} width="60%" />
    <Skeleton height={37} width="100%" />
    <Skeleton height={37} width="100%" />
  </Card>
);

const Upcoming = ({
  today,
  horizonDays,
}: {
  readonly today: Day;
  readonly horizonDays: number;
}) => {
  const range = plannedWorkouts(`${today}:${shiftDay(today, horizonDays - 1)}`);
  const result = useAtomValue(range);
  const retry = useAtomRefresh(range);

  return (
    <Loaded result={result} onRetry={retry} placeholder={<UpcomingSkeleton />}>
      {(workouts) => {
        const upcoming = workouts.filter(({ status }) => status === "planned");

        return (
          <Card className="gap-2" testID={`${TEST_ID}-upcoming`}>
            <Typography variant="title">{m.training_sync_upcoming()}</Typography>
            {upcoming.length === 0 ? (
              <Typography variant="caption" testID={`${TEST_ID}-upcoming-empty`}>
                {m.training_sync_upcoming_empty()}
              </Typography>
            ) : undefined}
            {upcoming.map((workout) => (
              <UpcomingRow key={workout.id} workout={workout} />
            ))}
          </Card>
        );
      }}
    </Loaded>
  );
};

const SyncSettings = ({
  settings,
  today,
}: {
  readonly settings: TrainingSyncSettings;
  readonly today: Day;
}) => {
  const haptics = useHaptics();
  const [saving, save] = useAtom(updateSyncSettings, { mode: "promiseExit" });
  const [chosen, setChosen] = useState<TrainingSyncPreferences | undefined>(undefined);
  const [status, setStatus] = useState<Status | undefined>(undefined);
  const preferences = chosen ?? settings;

  const change = async (next: TrainingSyncPreferences) => {
    if (saving.waiting) return;

    setStatus(undefined);
    setChosen(next);

    const exit = await save(next);

    if (Exit.isSuccess(exit)) {
      haptics.success();
      setStatus({ tone: "ok", text: m.training_sync_preferences_saved() });

      return;
    }

    haptics.failure();
    setChosen(undefined);
    setStatus({
      tone: "alert",
      text: m.training_save_failed({ reason: failureReason(exit.cause) }),
    });
  };

  return (
    <>
      <PreferencesCard
        preferences={preferences}
        onChange={(next) => void change(next)}
        status={status}
      />
      <Upcoming today={today} horizonDays={preferences.horizonDays} />
    </>
  );
};

const SyncSkeleton = () => (
  <View
    className="gap-4"
    accessible
    accessibilityLabel={m.training_loading()}
    testID={`${TEST_ID}-skeleton`}
  >
    <Card>
      <Skeleton height={44} width="100%" />
      <Skeleton height={20} width="45%" />
      <Skeleton height={44} width="100%" radius={999} />
      <View className="h-[17px]" />
    </Card>
    <UpcomingSkeleton />
  </View>
);

type GarminSyncProps = { readonly today: Day; readonly onClose: () => void };

const GarminSync = ({ today, onClose }: GarminSyncProps) => {
  const haptics = useHaptics();
  const settings = useAtomValue(syncSettings);
  const retry = useAtomRefresh(syncSettings);
  const [pushing, push] = useAtom(pushWorkoutsToWatch, { mode: "promiseExit" });
  const [pulling, pull] = useAtom(syncTrainingFromWatch, { mode: "promiseExit" });
  const [status, setStatus] = useState<Status | undefined>(undefined);
  const busy = pushing.waiting || pulling.waiting;

  const report = (next: Status) => {
    if (next.tone === "ok") haptics.success();
    else haptics.failure();

    setStatus(next);
  };

  const send = async () => {
    setStatus(undefined);
    report(
      Exit.match(await push({ day: today }), {
        onFailure: syncFailure,
        onSuccess: pushStatus,
      }),
    );
  };

  const fetch = async () => {
    setStatus(undefined);
    report(
      Exit.match(await pull({ day: today }), {
        onFailure: syncFailure,
        onSuccess: pullStatus,
      }),
    );
  };

  return (
    <TrainingSheet
      title={m.training_sync_title()}
      onClose={onClose}
      footer={
        <>
          <StatusLine status={status} testID={`${TEST_ID}-notice`} />
          <PrimaryButton
            label={pushing.waiting ? m.training_sync_pushing() : m.training_sync_push()}
            onPress={() => void send()}
            disabled={busy}
            testID={`${TEST_ID}-push`}
          />
          <QuietButton
            label={pulling.waiting ? m.training_sync_pulling() : m.training_sync_pull()}
            surface="card"
            onPress={() => void fetch()}
            disabled={busy}
            testID={`${TEST_ID}-pull`}
          />
        </>
      }
      testID={`${TEST_ID}-sheet`}
    >
      <Loaded result={settings} onRetry={retry} placeholder={<SyncSkeleton />}>
        {(loaded) => <SyncSettings settings={loaded} today={today} />}
      </Loaded>
    </TrainingSheet>
  );
};

export const GarminSyncSheet = ({
  open,
  ...sync
}: GarminSyncProps & { readonly open: boolean }) => (
  <SheetModal open={open} onClose={sync.onClose}>
    <GarminSync {...sync} />
  </SheetModal>
);
