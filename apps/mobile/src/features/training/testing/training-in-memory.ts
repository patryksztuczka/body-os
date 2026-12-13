import type {
  ExerciseMappingChange,
  PlannedWorkoutChange,
  PlannedWorkoutMove,
  PlannedWorkoutRemoval,
  StrengthSessionChange,
  TemplateUpdate,
  TrainingClientApi,
  WatchPull,
  WatchPush,
  WorkoutDraftChange,
  WorkoutDraftConfirmation,
} from "@body-os/client-runtime/training";
import { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type { Severity } from "@body-os/domain/diagnostics/diagnostics";
import { DiagnosticRuleId, Finding } from "@body-os/domain/diagnostics/diagnostics";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { Activity, ActivityId, ExternalActivityId } from "@body-os/domain/telemetry/telemetry";
import {
  EnglishExerciseName,
  Exercise,
  ExerciseId,
  ExerciseName,
  GarminCategory,
  GarminExerciseName,
} from "@body-os/domain/training/exercise";
import type { NewExercise } from "@body-os/domain/training/exercise";
import {
  PlannedWorkout,
  PlannedWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import type {
  NewPlannedWorkout,
  PlannedWorkoutExercise,
} from "@body-os/domain/training/planned-workout";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type {
  NewSessionExercise,
  NewStrengthSession,
} from "@body-os/domain/training/strength-session";
import {
  DEFAULT_SYNC_PREFERENCES,
  TrainingSyncSettings,
} from "@body-os/domain/training/sync-settings";
import type { TrainingSyncPreferences } from "@body-os/domain/training/sync-settings";
import { Template, TemplateId } from "@body-os/domain/training/template";
import type { NewTemplate } from "@body-os/domain/training/template";
import { TrainingLoad, WorkoutConfirmation } from "@body-os/domain/training/training-load";
import type {
  MuscleGroupVolume,
  PreviousPerformance,
} from "@body-os/domain/training/training-load";
import {
  PlannedWorkoutNotFoundError,
  StrengthSessionNotFoundError,
  WorkoutDraftNotFoundError,
} from "@body-os/domain/training/training.errors";
import type {
  ExerciseWatchAlias,
  ExerciseWatchAliasId,
} from "@body-os/domain/training/watch-alias";
import { WatchPullSummary, WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { DateTime, Effect, Option } from "effect";

export const today = Day.make("2026-12-06");

const at = DateTime.makeUnsafe("2026-12-06T08:00:00.000Z");

const exercise = (
  id: string,
  name: string,
  primaryMuscleGroup: Exercise["primaryMuscleGroup"],
  changes: Partial<Exercise> = {},
) =>
  new Exercise({
    id: ExerciseId.make(id),
    name: ExerciseName.make(name),
    primaryMuscleGroup,
    secondaryMuscleGroups: [],
    equipment: "barbell",
    builtIn: true,
    englishName: null,
    garminCategory: null,
    garminExerciseName: null,
    popular: false,
    favourite: false,
    lastUsedAt: null,
    ...changes,
  });

export const squat = exercise(
  "00000000-0000-4000-8000-000000000001",
  "Przysiad ze sztangą",
  "quadriceps",
);

export const bench = exercise(
  "00000000-0000-4000-8000-000000000002",
  "Wyciskanie sztangi na ławce płaskiej",
  "chest",
);

export const row = exercise("00000000-0000-4000-8000-000000000003", "Wiosłowanie sztangą", "back");

export const catalog = [bench, squat, row];

export const garminBench = exercise(
  "00000000-0000-4000-8000-000000000004",
  "Wyciskanie hantli na ławce",
  "chest",
  {
    englishName: EnglishExerciseName.make("Dumbbell Bench Press"),
    equipment: "dumbbell",
    garminCategory: GarminCategory.make("BENCH_PRESS"),
    garminExerciseName: GarminExerciseName.make("DUMBBELL_BENCH_PRESS"),
  },
);

export const pullUp = exercise(
  "00000000-0000-4000-8000-000000000006",
  "Podciąganie na drążku",
  "back",
  { equipment: "bodyweight" },
);

export const customPress = exercise(
  "00000000-0000-4000-8000-000000000005",
  "Wyciskanie na maszynie Hammer",
  "chest",
  { equipment: "machine", builtIn: false },
);

export const templateOf = (id: string, input: NewTemplate) =>
  new Template({ id: TemplateId.make(id), ...input, createdAt: at, updatedAt: at });

export const plannedWorkoutOf = (
  id: string,
  {
    title,
    templateId = null,
    exercises,
    ...changes
  }: {
    readonly title: string;
    readonly exercises: ReadonlyArray<PlannedWorkoutExercise>;
  } & Partial<Omit<PlannedWorkout, "title" | "exercises">>,
) =>
  new PlannedWorkout({
    id: PlannedWorkoutId.make(id),
    day: today,
    title: WorkoutTitle.make(title),
    templateId,
    recurrenceGroupId: null,
    recurrencePattern: null,
    recurrenceUntil: null,
    status: "planned",
    adjustedForRecovery: false,
    note: null,
    exercises,
    garminWorkoutId: null,
    garminScheduleId: null,
    syncStatus: "pending",
    syncError: null,
    lastSyncedAt: null,
    createdAt: at,
    updatedAt: at,
    ...changes,
  });

export const strengthSessionOf = (
  id: string,
  session: Pick<StrengthSession, "day" | "exercises"> & Partial<StrengthSession>,
) =>
  new StrengthSession({
    id: StrengthSessionId.make(id),
    startedAt: null,
    endedAt: null,
    templateId: null,
    note: null,
    status: "confirmed",
    source: "manual",
    titleSnapshot: null,
    telemetryActivityId: null,
    plannedWorkoutId: null,
    perceivedExertion: null,
    draftReview: null,
    loggedAt: at,
    ...session,
  });

export const activityOf = (
  id: string,
  activity: Pick<Activity, "day"> & Partial<Omit<Activity, "id">>,
) =>
  new Activity({
    id: ActivityId.make(id),
    userId: UserId.make("00000000-0000-4000-8000-000000000001"),
    provider: "garmin",
    externalActivityId: ExternalActivityId.make(`garmin-${id}`),
    activityType: "running",
    name: null,
    startedAt: DateTime.makeUnsafe(`${activity.day}T16:30:00.000Z`),
    endedAt: null,
    durationSeconds: null,
    distanceMeters: null,
    averageHeartRate: null,
    maxHeartRate: null,
    trainingLoad: null,
    aerobicTrainingEffect: null,
    anaerobicTrainingEffect: null,
    calories: null,
    hrZone1Seconds: null,
    hrZone2Seconds: null,
    hrZone3Seconds: null,
    hrZone4Seconds: null,
    hrZone5Seconds: null,
    elevationGainMeters: null,
    averagePowerWatts: null,
    rawFitObjectKey: null,
    syncedAt: at,
    ...activity,
  });

export const cockpit = ({
  severity = "ok",
  hasTelemetry = true,
  headline = "Organizm w normie",
  recommendation = null,
}: {
  readonly severity?: Severity;
  readonly hasTelemetry?: boolean;
  readonly headline?: string;
  readonly recommendation?: string | null;
} = {}) =>
  new DailyCockpit({
    day: today,
    overallSeverity: severity,
    headline,
    verdict: "Sygnały są blisko Twojej normy.",
    facts: [],
    pillars: [],
    pillarsNotAssessed: [],
    findings:
      severity === "ok"
        ? []
        : [
            new Finding({
              ruleId: DiagnosticRuleId.make("recovery_nocturnal_blockage"),
              pillar: "well_being",
              severity,
              title: headline,
              verdict: "Noc nie dała regeneracji.",
              recommendation,
              relatedTags: [],
              evidence: [],
            }),
          ],
    checkIn: { logged: false, checkIn: null },
    experiments: [],
    evidence: [],
    insufficientSignals: [],
    dayStrip: [
      {
        day: today,
        completeness: hasTelemetry ? 1 : 0,
        hasTelemetry,
        hasCheckIn: false,
        severity: null,
      },
    ],
    computedAt: at,
  });

const volumeOf = (sessions: ReadonlyArray<StrengthSession>): ReadonlyArray<MuscleGroupVolume> => {
  const counts = new Map<MuscleGroupVolume["muscleGroup"], number>();

  for (const session of sessions) {
    for (const logged of session.exercises) {
      const group = catalog.find(
        (candidate) => candidate.id === logged.exerciseId,
      )?.primaryMuscleGroup;

      const working = logged.sets.filter((set) => set.kind === "working").length;

      if (group !== undefined) counts.set(group, (counts.get(group) ?? 0) + working);
    }
  }

  return [...counts].map(([muscleGroup, workingSets]) => ({ muscleGroup, workingSets }));
};

type Recorded = {
  readonly logged: Array<NewStrengthSession>;
  readonly edited: Array<StrengthSessionChange>;
  readonly removedSessions: Array<StrengthSessionId>;
  readonly savedDrafts: Array<WorkoutDraftChange>;
  readonly confirmed: Array<WorkoutDraftConfirmation>;
  readonly created: Array<NewTemplate>;
  readonly updated: Array<TemplateUpdate>;
  readonly createdExercises: Array<NewExercise>;
  readonly mapped: Array<ExerciseMappingChange>;
  readonly removedAliases: Array<ExerciseWatchAliasId>;
  readonly planned: Array<NewPlannedWorkout>;
  readonly changed: Array<PlannedWorkoutChange>;
  readonly moved: Array<PlannedWorkoutMove>;
  readonly removed: Array<PlannedWorkoutRemoval>;
  readonly adjusted: Array<PlannedWorkoutId>;
  readonly pushed: Array<WatchPush>;
  readonly pulled: Array<WatchPull>;
  readonly preferences: Array<TrainingSyncPreferences>;
  readonly loadDays: Array<Day>;
};

type Stored = {
  readonly exercises?: ReadonlyArray<Exercise>;
  readonly templates?: ReadonlyArray<Template>;
  readonly previous?: ReadonlyArray<PreviousPerformance>;
  readonly plannedWorkouts?: ReadonlyArray<PlannedWorkout>;
  readonly sessions?: ReadonlyArray<StrengthSession>;
  readonly olderSessions?: ReadonlyArray<StrengthSession>;
  readonly progression?: TrainingLoad["e1rmProgression"];
  readonly drafts?: ReadonlyArray<StrengthSession>;
  readonly onWatch?: ReadonlyArray<StrengthSession>;
  readonly aliases?: ReadonlyArray<ExerciseWatchAlias>;
  readonly progress?: WorkoutConfirmation["progress"];
  readonly stalePlannedWorkouts?: number;
};

const loggedExercisesOf = (exercises: ReadonlyArray<NewSessionExercise>) =>
  exercises.map(({ exerciseId, sets }) => ({
    exerciseId,
    sets: sets.map(({ kind = "working", load, reps, rir = null }) => ({ kind, load, reps, rir })),
  }));

export const trainingInMemory = ({
  exercises: initialExercises = catalog,
  templates: initialTemplates = [],
  previous = [],
  plannedWorkouts: initialWorkouts = [],
  sessions: initialSessions = [],
  olderSessions = [],
  progression = [],
  drafts: initialDrafts = [],
  onWatch = [],
  aliases: initialAliases = [],
  progress = [],
  stalePlannedWorkouts = 0,
}: Stored = {}) => {
  let storedExercises = initialExercises;
  let storedTemplates = initialTemplates;
  let workouts = initialWorkouts;
  let sessions = initialSessions;
  let drafts = initialDrafts;
  let aliases = initialAliases;
  let settings: TrainingSyncPreferences = DEFAULT_SYNC_PREFERENCES;

  const recorded: Recorded = {
    logged: [],
    edited: [],
    removedSessions: [],
    savedDrafts: [],
    confirmed: [],
    created: [],
    updated: [],
    createdExercises: [],
    mapped: [],
    removedAliases: [],
    planned: [],
    changed: [],
    moved: [],
    removed: [],
    adjusted: [],
    pushed: [],
    pulled: [],
    preferences: [],
    loadDays: [],
  };

  const changeExercise = (id: ExerciseId, change: Partial<Exercise>) =>
    Effect.suspend(() => {
      storedExercises = storedExercises.map((known) =>
        known.id === id ? new Exercise(Object.assign({}, known, change)) : known,
      );

      const changed = storedExercises.find((known) => known.id === id);

      return changed === undefined
        ? Effect.die(`No exercise ${id} in the test catalog`)
        : Effect.succeed(changed);
    });

  const changeWorkout = (id: PlannedWorkoutId, change: Partial<PlannedWorkout>) => {
    workouts = workouts.map((workout) =>
      workout.id === id ? new PlannedWorkout(Object.assign({}, workout, change)) : workout,
    );

    return workouts.filter((workout) => workout.id === id);
  };

  const training: Partial<TrainingClientApi> = {
    listExercises: (filter) =>
      Effect.sync(() =>
        storedExercises.filter(
          ({ name, englishName, primaryMuscleGroup, equipment }) =>
            `${name} ${englishName ?? ""}`
              .toLowerCase()
              .includes((filter?.query ?? "").toLowerCase()) &&
            (filter?.muscleGroup ?? primaryMuscleGroup) === primaryMuscleGroup &&
            (filter?.equipment ?? equipment) === equipment,
        ),
      ),
    createExercise: (input) =>
      Effect.sync(() => {
        recorded.createdExercises.push(input);

        const created = exercise(
          `00000000-0000-4000-8000-00000000010${recorded.createdExercises.length}`,
          input.name,
          input.primaryMuscleGroup,
          {
            builtIn: false,
            secondaryMuscleGroups: input.secondaryMuscleGroups ?? [],
            equipment: input.equipment ?? null,
            garminCategory: input.garminCategory ?? null,
            garminExerciseName: input.garminExerciseName ?? null,
          },
        );

        storedExercises = [...storedExercises, created];

        return created;
      }),
    updateExerciseMapping: (change) => {
      recorded.mapped.push(change);

      return changeExercise(change.id, {
        garminCategory: change.garminCategory,
        garminExerciseName: change.garminExerciseName,
      });
    },
    setExerciseFavourite: ({ id, favourite }) => changeExercise(id, { favourite }),
    listWatchAliases: Effect.sync(() => aliases),
    removeWatchAlias: (id) =>
      Effect.sync(() => {
        recorded.removedAliases.push(id);
        aliases = aliases.filter((alias) => alias.id !== id);
      }),
    listTemplates: Effect.sync(() => storedTemplates),
    createTemplate: (input) =>
      Effect.sync(() => {
        recorded.created.push(input);

        const saved = templateOf(
          `00000000-0000-4000-9000-00000000000${recorded.created.length}`,
          input,
        );

        storedTemplates = [...storedTemplates, saved];

        return saved;
      }),
    updateTemplate: (input) =>
      Effect.sync(() => {
        recorded.updated.push(input);
        const saved = templateOf(input.id, { name: input.name, exercises: input.exercises });

        storedTemplates = storedTemplates.map((template) =>
          template.id === input.id ? saved : template,
        );

        return saved;
      }),
    removeTemplate: (id) =>
      Effect.sync(() => {
        storedTemplates = storedTemplates.filter((template) => template.id !== id);
      }),
    listPlannedWorkouts: (from, to) =>
      Effect.sync(() => workouts.filter(({ day }) => day >= from && day <= to)),
    createPlannedWorkout: (input) =>
      Effect.sync(() => {
        recorded.planned.push(input);

        const saved = plannedWorkoutOf(
          `00000000-0000-4000-b000-00000000010${recorded.planned.length}`,
          {
            day: input.day,
            title: input.title ?? "",
            templateId: input.templateId ?? null,
            exercises: (input.exercises ?? []).map((target) => ({
              ...target,
              suggestedLoadKg: null,
            })),
          },
        );

        workouts = [...workouts, saved];

        return [saved];
      }),
    updatePlannedWorkout: (input) =>
      Effect.sync(() => {
        recorded.changed.push(input);

        return changeWorkout(input.id, {
          title: input.title,
          exercises: input.exercises.map((target) => ({ ...target, suggestedLoadKg: null })),
          status: input.status ?? "planned",
        });
      }),
    reschedulePlannedWorkout: (input) =>
      Effect.sync(() => {
        recorded.moved.push(input);

        return changeWorkout(input.id, { day: input.day });
      }),
    removePlannedWorkout: (input) =>
      Effect.sync(() => {
        recorded.removed.push(input);
        workouts = workouts.filter(({ id }) => id !== input.id);
      }),
    applyRecoveryAdjustment: (id) =>
      Effect.suspend(() => {
        recorded.adjusted.push(id);
        const [changed] = changeWorkout(id, { adjustedForRecovery: true });

        return changed === undefined
          ? Effect.fail(new PlannedWorkoutNotFoundError({ id }))
          : Effect.succeed(changed);
      }),
    getPreviousPerformance: (exerciseId) =>
      Effect.succeed(
        Option.fromNullishOr(previous.find((entry) => entry.exerciseId === exerciseId)),
      ),
    getTemplatePreviousPerformance: () => Effect.succeed(previous),
    logStrengthSession: (input) =>
      Effect.sync(() => {
        recorded.logged.push(input);

        const saved = strengthSessionOf(
          `00000000-0000-4000-a000-00000000000${recorded.logged.length}`,
          {
            day: input.day,
            exercises: loggedExercisesOf(input.exercises),
            perceivedExertion: input.perceivedExertion ?? null,
            startedAt: input.startedAt ?? null,
            endedAt: input.endedAt ?? null,
            templateId: input.templateId ?? null,
            source: input.source ?? "manual",
            plannedWorkoutId: input.plannedWorkoutId ?? null,
          },
        );

        sessions = [saved, ...sessions];

        return saved;
      }),
    getStrengthSession: (id) =>
      Effect.suspend(() => {
        const found = [...sessions, ...olderSessions].find((session) => session.id === id);

        return found === undefined
          ? Effect.fail(new StrengthSessionNotFoundError({ id }))
          : Effect.succeed(found);
      }),
    updateStrengthSession: (change) =>
      Effect.suspend(() => {
        recorded.edited.push(change);

        const before = sessions.find(({ id }) => id === change.id);

        if (before === undefined) {
          return Effect.fail(new StrengthSessionNotFoundError({ id: change.id }));
        }

        const saved = new StrengthSession(
          Object.assign({}, before, {
            note: change.note ?? null,
            perceivedExertion: change.perceivedExertion ?? null,
            exercises: loggedExercisesOf(change.exercises),
          }),
        );

        sessions = sessions.map((session) => (session.id === saved.id ? saved : session));

        return Effect.succeed(saved);
      }),
    removeStrengthSession: (id) =>
      Effect.sync(() => {
        recorded.removedSessions.push(id);
        sessions = sessions.filter((session) => session.id !== id);
        drafts = drafts.filter((draft) => draft.id !== id);
      }),
    updateWorkoutDraft: (change) =>
      Effect.suspend(() => {
        recorded.savedDrafts.push(change);

        const draft = drafts.find(({ id }) => id === change.id);

        if (draft === undefined) {
          return Effect.fail(new WorkoutDraftNotFoundError({ id: change.id }));
        }

        const saved = new StrengthSession(
          Object.assign({}, draft, {
            draftReview: change.draftReview,
            perceivedExertion:
              change.perceivedExertion === undefined
                ? draft.perceivedExertion
                : change.perceivedExertion,
            note: change.note === undefined ? draft.note : change.note,
            exercises: change.draftReview.detectedExercises.flatMap((entry) =>
              entry.exerciseId === null || entry.sets.length === 0
                ? []
                : [{ exerciseId: entry.exerciseId, sets: entry.sets }],
            ),
          }),
        );

        drafts = drafts.map((existing) => (existing.id === saved.id ? saved : existing));

        return Effect.succeed(saved);
      }),
    confirmWorkoutDraft: (confirmation) =>
      Effect.suspend(() => {
        recorded.confirmed.push(confirmation);

        const draft = drafts.find(({ id }) => id === confirmation.id);

        if (draft === undefined) {
          return Effect.fail(new WorkoutDraftNotFoundError({ id: confirmation.id }));
        }

        const saved = new StrengthSession(
          Object.assign({}, draft, {
            status: "confirmed" as const,
            draftReview: null,
            exercises: loggedExercisesOf(confirmation.exercises),
          }),
        );

        drafts = drafts.filter(({ id }) => id !== draft.id);
        sessions = [saved, ...sessions];

        return Effect.succeed(
          new WorkoutConfirmation({ strengthSession: saved, progress, stalePlannedWorkouts }),
        );
      }),
    listWorkoutDrafts: Effect.sync(() => drafts),
    getTrainingLoad: (day) =>
      Effect.sync(() => {
        recorded.loadDays.push(...Option.toArray(day));

        return new TrainingLoad({
          weekStart: Day.make("2026-11-30"),
          weekEnd: Day.make("2026-12-06"),
          weeklyVolume: volumeOf(sessions),
          recentSessions: sessions,
          e1rmProgression: progression,
        });
      }),
    getSyncSettings: Effect.sync(() => new TrainingSyncSettings({ ...settings, updatedAt: null })),
    updateSyncSettings: (preferences) =>
      Effect.sync(() => {
        recorded.preferences.push(preferences);
        settings = preferences;

        return new TrainingSyncSettings({ ...settings, updatedAt: at });
      }),
    syncTrainingFromWatch: (pull) =>
      Effect.sync(() => {
        recorded.pulled.push(pull);
        drafts = [...drafts, ...onWatch];

        return new WatchPullSummary({
          from: pull.day ?? today,
          to: pull.day ?? today,
          drafts: onWatch,
          skippedActivities: 0,
        });
      }),
    pushWorkoutsToWatch: (push) =>
      Effect.sync(() => {
        recorded.pushed.push(push);

        const unsent = workouts.filter(
          ({ status, syncStatus }) => status === "planned" && syncStatus !== "synced",
        );

        return new WatchPushSummary({
          from: push.day ?? today,
          to: push.day ?? today,
          pushed: unsent.length,
          failed: 0,
          plannedWorkouts: unsent.flatMap(({ id }) =>
            changeWorkout(id, { syncStatus: "synced", syncError: null }),
          ),
        });
      }),
  };

  return { training, ...recorded };
};
