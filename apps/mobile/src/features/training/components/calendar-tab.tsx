import { plannedWorkouts, weekTrainingLoad, workoutDrafts } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { PlannedWorkout, PlannedWorkoutId } from "@body-os/domain/training/planned-workout";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { Template } from "@body-os/domain/training/template";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { dayMarksOf, longDayLabel, monthRangeOf, weekStartOf } from "../calendar.ts";
import { adHocSession, sessionFromPlannedWorkout } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { CalendarCard } from "./calendar-card.tsx";
import { DayActionsSheet } from "./day-actions-sheet.tsx";
import { Loaded } from "./loaded.tsx";
import { PlannedWorkoutCard } from "./planned-workout-card.tsx";
import { RecentSessionsCard } from "./recent-sessions-card.tsx";
import type { OpenSession } from "./recent-sessions-card.tsx";
import { PlannedWorkoutSkeleton, WeeklyVolumeSkeleton } from "./training-skeleton.tsx";
import { useLastLoaded } from "./use-last-loaded.ts";
import { WeeklyVolumeCard } from "./weekly-volume-card.tsx";

const noWorkouts: ReadonlyArray<PlannedWorkout> = [];

const noSessions: ReadonlyArray<StrengthSession> = [];

type CalendarTabProps = {
  readonly today: Day;
  readonly selectedDay: Day;
  readonly onSelectDay: (day: Day) => void;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly templates: ReadonlyArray<Template>;
  readonly onStart: (draft: SessionDraft) => void;
  readonly onPlan: (day: Day) => void;
  readonly onOpenSession?: OpenSession | undefined;
};

export const CalendarTab = ({
  today,
  selectedDay,
  onSelectDay,
  catalog,
  templates,
  onStart,
  onPlan,
  onOpenSession,
}: CalendarTabProps) => {
  const { from, to } = monthRangeOf(selectedDay);
  const range = plannedWorkouts(`${from}:${to}`);
  const planned = useAtomValue(range);
  const retryPlanned = useAtomRefresh(range);
  const monthLoad = useLastLoaded(useAtomValue(weekTrainingLoad(weekStartOf(to)))).value;
  const weekLoadAtom = weekTrainingLoad(weekStartOf(selectedDay));
  const weekLoad = useAtomValue(weekLoadAtom);
  const retryLoad = useAtomRefresh(weekLoadAtom);
  const drafts = AsyncResult.getOrElse(useAtomValue(workoutDrafts), () => noSessions);
  const known = useLastLoaded(planned).value ?? noWorkouts;
  const [acting, setActing] = useState<PlannedWorkoutId | undefined>(undefined);

  return (
    <View className="gap-4" testID="training-calendar-tab">
      <CalendarCard
        today={today}
        selected={selectedDay}
        marks={dayMarksOf({ planned: known, load: monthLoad, drafts })}
        onSelect={onSelectDay}
      />
      <Loaded
        key={from}
        result={planned}
        onRetry={retryPlanned}
        placeholder={<PlannedWorkoutSkeleton />}
      >
        {(workouts) => {
          const ofDay = workouts.filter(({ day }) => day === selectedDay);

          return (
            <>
              {ofDay.map((workout) => (
                <PlannedWorkoutCard
                  key={workout.id}
                  workout={workout}
                  today={today}
                  catalog={catalog}
                  recentSessions={monthLoad?.recentSessions ?? noSessions}
                  onStart={() =>
                    onStart(sessionFromPlannedWorkout(workout, catalog, DateTime.nowUnsafe()))
                  }
                  onOptions={() => setActing(workout.id)}
                />
              ))}
              <Card testID={ofDay.length === 0 ? "training-day-empty" : "training-day-more"}>
                {ofDay.length === 0 ? (
                  <View className="gap-0.5">
                    <Typography variant="title">{m.training_day_empty_title()}</Typography>
                    <Typography variant="caption" numeric>
                      {longDayLabel(selectedDay)}
                    </Typography>
                  </View>
                ) : undefined}
                <View className="gap-2">
                  {ofDay.length === 0 ? (
                    <PrimaryButton
                      label={m.training_day_plan()}
                      onPress={() => onPlan(selectedDay)}
                      testID="training-day-plan"
                    />
                  ) : (
                    <QuietButton
                      label={m.training_day_plan_another()}
                      onPress={() => onPlan(selectedDay)}
                      testID="training-day-plan"
                    />
                  )}
                  <QuietButton
                    label={m.training_ad_hoc_start()}
                    onPress={() => onStart(adHocSession(DateTime.nowUnsafe()))}
                    testID="training-ad-hoc-start"
                  />
                </View>
              </Card>
            </>
          );
        }}
      </Loaded>
      <Loaded result={weekLoad} onRetry={retryLoad} placeholder={<WeeklyVolumeSkeleton />}>
        {(load) => (
          <>
            <WeeklyVolumeCard load={load} />
            <RecentSessionsCard
              sessions={load.recentSessions}
              templates={templates}
              onOpenSession={onOpenSession}
            />
          </>
        )}
      </Loaded>
      <DayActionsSheet
        workout={known.find(({ id }) => id === acting)}
        today={today}
        catalog={catalog}
        onMoved={(day) => {
          setActing(undefined);
          onSelectDay(day);
        }}
        onClose={() => setActing(undefined)}
      />
    </View>
  );
};
