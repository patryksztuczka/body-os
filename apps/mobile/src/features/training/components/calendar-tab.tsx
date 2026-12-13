import { activities } from "@body-os/client-runtime/telemetry";
import { plannedWorkouts, weekTrainingLoad, workoutDrafts } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Activity } from "@body-os/domain/telemetry/telemetry";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { PlannedWorkout, PlannedWorkoutId } from "@body-os/domain/training/planned-workout";
import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type { Template } from "@body-os/domain/training/template";
import type { TrainingLoad } from "@body-os/domain/training/training-load";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { activitiesOfDay, nonStrengthActivities } from "../activities.ts";
import { dayMarksOf, monthRangeOf, sortDraftsNewestFirst, weekStartOf } from "../calendar.ts";
import { adHocSession, sessionFromPlannedWorkout, sessionFromTemplate } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { AdHocStart } from "./ad-hoc-start.tsx";
import { CalendarCard } from "./calendar-card.tsx";
import { DayActionsSheet } from "./day-actions-sheet.tsx";
import {
  DayDraftCard,
  DaySessionCard,
  EmptyDayCard,
  StartWorkoutSheet,
  WeekEmptyNotice,
} from "./day-cards.tsx";
import { DayMovementCard } from "./day-movement-card.tsx";
import { Loaded } from "./loaded.tsx";
import { DraftsNotice } from "./notices.tsx";
import { PlannedWorkoutCard } from "./planned-workout-card.tsx";
import { RecentSessionsCard } from "./recent-sessions-card.tsx";
import type { OpenSession } from "./recent-sessions-card.tsx";
import { PlannedWorkoutSkeleton, WeeklyVolumeSkeleton } from "./training-skeleton.tsx";
import { useLastLoaded } from "./use-last-loaded.ts";
import { WeeklyVolumeCard } from "./weekly-volume-card.tsx";

const noWorkouts: ReadonlyArray<PlannedWorkout> = [];

const noSessions: ReadonlyArray<StrengthSession> = [];

const noActivities: ReadonlyArray<Activity> = [];

const sessionsForDay = (
  weekLoad: TrainingLoad | undefined,
  monthLoad: TrainingLoad | undefined,
  selectedDay: Day,
  plannedOfDay: ReadonlyArray<PlannedWorkout>,
): ReadonlyArray<StrengthSession> => {
  const plannedIds = new Set(plannedOfDay.map(({ id }) => id));
  const seen = new Set<StrengthSessionId>();
  const result: Array<StrengthSession> = [];

  for (const session of [
    ...(weekLoad?.recentSessions ?? noSessions),
    ...(monthLoad?.recentSessions ?? noSessions),
  ]) {
    if (session.status !== "confirmed" || session.day !== selectedDay) continue;

    if (seen.has(session.id)) continue;

    if (session.plannedWorkoutId !== null && plannedIds.has(session.plannedWorkoutId)) continue;

    seen.add(session.id);
    result.push(session);
  }

  return result;
};

type CalendarTabProps = {
  readonly today: Day;
  readonly selectedDay: Day;
  readonly onSelectDay: (day: Day) => void;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly templates: ReadonlyArray<Template>;
  readonly onStart: (draft: SessionDraft) => void;
  readonly onPlan: (day: Day) => void;
  readonly onOpenSession: OpenSession;
  readonly onOpenDraft: (draftId: StrengthSessionId) => void;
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
  onOpenDraft,
}: CalendarTabProps) => {
  const { from, to } = monthRangeOf(selectedDay);
  const range = plannedWorkouts(`${from}:${to}`);
  const planned = useAtomValue(range);
  const retryPlanned = useAtomRefresh(range);
  const monthLoad = useLastLoaded(useAtomValue(weekTrainingLoad(weekStartOf(to)))).value;
  const weekLoadAtom = weekTrainingLoad(weekStartOf(selectedDay));
  const weekLoad = useAtomValue(weekLoadAtom);
  const knownWeekLoad = useLastLoaded(weekLoad).value;
  const retryLoad = useAtomRefresh(weekLoadAtom);
  const drafts = AsyncResult.getOrElse(useAtomValue(workoutDrafts), () => noSessions);
  const sortedDrafts = sortDraftsNewestFirst(drafts);

  const monthActivities = nonStrengthActivities(
    AsyncResult.getOrElse(useAtomValue(activities({ from, to })), () => noActivities),
  );

  const activitiesOfSelectedDay = activitiesOfDay(monthActivities, selectedDay);
  const known = useLastLoaded(planned).value ?? noWorkouts;
  const currentPlanned = Option.getOrUndefined(AsyncResult.value(planned));
  const [acting, setActing] = useState<PlannedWorkoutId | undefined>(undefined);
  const [starting, setStarting] = useState(false);

  const plannedUnavailable =
    AsyncResult.isFailure(planned) && !planned.waiting && Option.isNone(AsyncResult.value(planned));

  const draftsOfDay = sortedDrafts.filter(({ day }) => day === selectedDay);

  const currentPlannedOfDay =
    currentPlanned === undefined
      ? noWorkouts
      : currentPlanned.filter(({ day }) => day === selectedDay);

  const currentSessionsOfDay =
    currentPlanned === undefined
      ? noSessions
      : sessionsForDay(knownWeekLoad, monthLoad, selectedDay, currentPlannedOfDay);

  const hasDayContent =
    currentPlanned !== undefined &&
    (currentPlannedOfDay.length > 0 || draftsOfDay.length > 0 || currentSessionsOfDay.length > 0);

  const startAdHoc = () => onStart(adHocSession(DateTime.nowUnsafe()));

  return (
    <View className="gap-4" testID="training-calendar-tab">
      <DraftsNotice onOpenDraft={onOpenDraft} />
      <CalendarCard
        today={today}
        selected={selectedDay}
        marks={dayMarksOf({
          planned: known,
          load: monthLoad ?? knownWeekLoad,
          drafts,
          activities: monthActivities,
        })}
        onSelect={onSelectDay}
        planAction={
          hasDayContent
            ? {
                label:
                  currentPlannedOfDay.length > 0
                    ? m.training_day_plan_another()
                    : m.training_day_plan(),
                onPress: () => onPlan(selectedDay),
              }
            : undefined
        }
      />
      <Loaded
        key={from}
        result={planned}
        onRetry={retryPlanned}
        placeholder={<PlannedWorkoutSkeleton />}
      >
        {(workouts) => {
          const plannedOfDay = workouts.filter(({ day }) => day === selectedDay);
          const sessionsOfDay = sessionsForDay(knownWeekLoad, monthLoad, selectedDay, plannedOfDay);

          const isDayEmpty =
            plannedOfDay.length === 0 && draftsOfDay.length === 0 && sessionsOfDay.length === 0;

          if (isDayEmpty) {
            return (
              <EmptyDayCard
                day={selectedDay}
                today={today}
                hasTemplates={templates.length > 0}
                onStart={() => (templates.length > 0 ? setStarting(true) : startAdHoc())}
                onPlan={() => onPlan(selectedDay)}
              />
            );
          }

          return (
            <>
              {plannedOfDay.map((workout) => (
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
              {draftsOfDay.map((draft) => (
                <DayDraftCard key={draft.id} draft={draft} onOpen={() => onOpenDraft(draft.id)} />
              ))}
              {sessionsOfDay.map((session) => (
                <DaySessionCard
                  key={session.id}
                  session={session}
                  templates={templates}
                  onOpen={() => onOpenSession(session.id)}
                />
              ))}
            </>
          );
        }}
      </Loaded>
      {activitiesOfSelectedDay.length === 0 ? undefined : (
        <DayMovementCard key={selectedDay} activities={activitiesOfSelectedDay} />
      )}
      {plannedUnavailable ? <AdHocStart onStart={onStart} /> : undefined}
      <Loaded result={weekLoad} onRetry={retryLoad} placeholder={<WeeklyVolumeSkeleton />}>
        {(load) => {
          const hasVolume = load.weeklyVolume.some((entry) => entry.workingSets > 0);
          const hasRecent = load.recentSessions.length > 0;

          return (
            <>
              {hasVolume ? (
                <WeeklyVolumeCard load={load} />
              ) : (
                <WeekEmptyNotice drafts={sortedDrafts} onOpenDraft={onOpenDraft} />
              )}
              {hasRecent ? (
                <RecentSessionsCard
                  sessions={load.recentSessions}
                  templates={templates}
                  onOpenSession={onOpenSession}
                />
              ) : undefined}
            </>
          );
        }}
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
      <StartWorkoutSheet
        open={starting}
        templates={templates}
        onStartTemplate={(template) =>
          onStart(sessionFromTemplate(template, catalog, DateTime.nowUnsafe()))
        }
        onStartAdHoc={startAdHoc}
        onClose={() => setStarting(false)}
      />
    </View>
  );
};
