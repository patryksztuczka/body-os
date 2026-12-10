import type { TrainingClientApi } from "@body-os/client-runtime/training";
import { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type { Severity } from "@body-os/domain/diagnostics/diagnostics";
import { DiagnosticRuleId, Finding } from "@body-os/domain/diagnostics/diagnostics";
import { Day } from "@body-os/domain/telemetry/day";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import {
  PlannedWorkout,
  PlannedWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import type { PlannedWorkoutExercise } from "@body-os/domain/training/planned-workout";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import { Template, TemplateId } from "@body-os/domain/training/template";
import type { NewTemplate } from "@body-os/domain/training/template";
import { TrainingLoad } from "@body-os/domain/training/training-load";
import type {
  MuscleGroupVolume,
  PreviousPerformance,
} from "@body-os/domain/training/training-load";
import { DateTime, Effect, Option } from "effect";

export const today = Day.make("2026-12-06");

const at = DateTime.makeUnsafe("2026-12-06T08:00:00.000Z");

const exercise = (id: string, name: string, primaryMuscleGroup: Exercise["primaryMuscleGroup"]) =>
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

export const templateOf = (id: string, input: NewTemplate) =>
  new Template({ id: TemplateId.make(id), ...input, createdAt: at, updatedAt: at });

export const plannedWorkoutOf = (
  id: string,
  {
    title,
    templateId = null,
    exercises,
  }: {
    readonly title: string;
    readonly templateId?: TemplateId | null;
    readonly exercises: ReadonlyArray<PlannedWorkoutExercise>;
  },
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

export const trainingInMemory = ({
  templates: initialTemplates = [],
  previous = [],
}: {
  readonly templates?: ReadonlyArray<Template>;
  readonly previous?: ReadonlyArray<PreviousPerformance>;
} = {}) => {
  let storedTemplates = initialTemplates;
  let sessions: ReadonlyArray<StrengthSession> = [];
  const logged: Array<NewStrengthSession> = [];
  const created: Array<NewTemplate> = [];

  const training: Partial<TrainingClientApi> = {
    listExercises: () => Effect.succeed(catalog),
    listTemplates: Effect.sync(() => storedTemplates),
    createTemplate: (input) =>
      Effect.sync(() => {
        created.push(input);
        const saved = templateOf(`00000000-0000-4000-9000-00000000000${created.length}`, input);
        storedTemplates = [...storedTemplates, saved];

        return saved;
      }),
    removeTemplate: (id) =>
      Effect.sync(() => {
        storedTemplates = storedTemplates.filter((template) => template.id !== id);
      }),
    getPreviousPerformance: (exerciseId) =>
      Effect.succeed(
        Option.fromNullishOr(previous.find((entry) => entry.exerciseId === exerciseId)),
      ),
    getTemplatePreviousPerformance: () => Effect.succeed(previous),
    logStrengthSession: (input) =>
      Effect.sync(() => {
        logged.push(input);

        const saved = new StrengthSession({
          id: StrengthSessionId.make(`00000000-0000-4000-a000-00000000000${logged.length}`),
          day: input.day,
          startedAt: input.startedAt ?? null,
          endedAt: input.endedAt ?? null,
          templateId: input.templateId ?? null,
          note: null,
          exercises: input.exercises.map((entry) => ({
            exerciseId: entry.exerciseId,
            sets: entry.sets.map((set) => ({
              kind: set.kind ?? "working",
              load: set.load,
              reps: set.reps,
              rir: set.rir ?? null,
            })),
          })),
          status: "confirmed",
          source: input.source ?? "manual",
          titleSnapshot: null,
          telemetryActivityId: null,
          plannedWorkoutId: input.plannedWorkoutId ?? null,
          perceivedExertion: input.perceivedExertion ?? null,
          draftReview: null,
          loggedAt: at,
        });

        sessions = [saved, ...sessions];

        return saved;
      }),
    getTrainingLoad: () =>
      Effect.sync(
        () =>
          new TrainingLoad({
            weekStart: Day.make("2026-11-30"),
            weekEnd: Day.make("2026-12-06"),
            weeklyVolume: volumeOf(sessions),
            recentSessions: sessions,
            e1rmProgression: [],
          }),
      ),
  };

  return { training, logged, created };
};
