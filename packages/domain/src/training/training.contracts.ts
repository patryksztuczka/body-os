import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import {
  Exercise,
  ExerciseFilter,
  ExerciseId,
  ExerciseMappingUpdate,
  NewExercise,
} from "./exercise.ts";
import {
  NewPlannedWorkout,
  PlannedWorkout,
  PlannedWorkoutId,
  PlannedWorkoutRange,
  PlannedWorkoutUpdate,
  RecurrenceScope,
} from "./planned-workout.ts";
import {
  DraftConfirmation,
  NewStrengthSession,
  StrengthSession,
  StrengthSessionId,
  StrengthSessionUpdate,
  WorkoutDraftUpdate,
} from "./strength-session.ts";
import { TrainingSyncPreferences, TrainingSyncSettings } from "./sync-settings.ts";
import { NewTemplate, Template, TemplateId } from "./template.ts";
import { PreviousPerformance, TrainingLoad, WorkoutConfirmation } from "./training-load.ts";
import {
  ExerciseAlreadyMappedError,
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  ExerciseWatchAliasNotFoundError,
  PlannedWorkoutNotFoundError,
  StrengthSessionNotFoundError,
  TemplateNotFoundError,
  WorkoutDraftNotFoundError,
  WorkoutSyncAuthError,
  WorkoutSyncUnavailableError,
  WorkoutSyncValidationError,
} from "./training.errors.ts";
import { ExerciseWatchAlias, ExerciseWatchAliasId, NewExerciseWatchAlias } from "./watch-alias.ts";
import { WatchPullDays, WatchPullSummary, WatchPushSummary } from "./watch-sync.ts";

const PlannedWorkouts = Schema.Struct({ plannedWorkouts: Schema.Array(PlannedWorkout) });

const WorkoutSyncFailure = Schema.Union([
  WorkoutSyncUnavailableError,
  WorkoutSyncAuthError,
  WorkoutSyncValidationError,
]);

export const ListExercises = defineContract("listExercises", {
  title: "List exercises",
  description:
    "Find Exercises in the Exercise Catalog of the signed-in User: the built-in ones (builtIn: true) and the ones the User created. The catalog has over 1800 Exercises, so an AI assistant should always pass query or popularOnly: true instead of fetching all of it. query matches Exercises that have every one of its words in the Polish name, the English name or the Garmin category, ignoring case and Polish diacritics, so 'wyciskanie hantli' and 'dumbbell press' both work. muscleGroup keeps the ones whose primary Muscle Group it is, equipment the ones done with it, popularOnly the common gym staples and favouritesOnly the ones the User marked. limit (1 to 2000) cuts the list. With any of these, favourites come first, then popular ones, then the rest by name; with none, the whole catalog comes by name. Each Exercise has an id, a Polish name, an englishName, a primary Muscle Group, secondary Muscle Groups, equipment, the Garmin category and exercise name the watch knows it by, popular (a common gym staple) and favourite (marked by the User). Call this first to find the exerciseId to put in a Template or a Strength Session.",
  input: ExerciseFilter,
  output: Schema.Struct({ exercises: Schema.Array(Exercise) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/exercises" },
});

export const CreateExercise = defineContract("createExercise", {
  title: "Create an exercise",
  description:
    "Add an Exercise to the signed-in User's Exercise Catalog. Give a name (1 to 160 characters), the primary Muscle Group it trains, optionally secondary Muscle Groups (each Working Set counts half a set toward them in the Weekly Volume) and equipment. Muscle Groups: chest, back, shoulders, biceps, triceps, forearms, core, quadriceps, hamstrings, glutes, calves. englishName, garminCategory and garminExerciseName are optional; the last two tell the watch which of its own exercises this is, and garminExerciseName needs garminCategory. Fails with ExerciseNameTakenError when the catalog already has an Exercise of that name, ignoring case.",
  input: NewExercise,
  output: Exercise,
  failure: ExerciseNameTakenError,
  http: { method: "POST", path: "/exercises", status: 201 },
});

export const ListTemplates = defineContract("listTemplates", {
  title: "List templates",
  description:
    "List the signed-in User's Templates by name. A Template is a saved plan for a Strength Session: its Exercises in order, each with target Sets, a target rep range, an optional target RIR, rest, Warm-up Sets and a target Load.",
  input: Schema.Struct({}),
  output: Schema.Struct({ templates: Schema.Array(Template) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/templates" },
});

export const CreateTemplate = defineContract("createTemplate", {
  title: "Create a template",
  description:
    "Save a new Template for the signed-in User: a name (1 to 100 characters) and at least one Exercise, in the order they are done, each with targetSets (1 to 20), targetRepsMin and targetRepsMax (1 to 100) and targetRir (0 to 10 in half steps, or null). Optionally give restSeconds (10 to 600, or null), warmUpSets (0 to 10, default 0), targetLoadKg (0 to 1000, or null) and loadMode: progression (the default) raises the Load from the previous Strength Session, fixed always uses targetLoadKg. Take exerciseId from listExercises. Fails with ExerciseNotFoundError when an exerciseId is not in the User's Exercise Catalog.",
  input: NewTemplate,
  output: Template,
  failure: ExerciseNotFoundError,
  http: { method: "POST", path: "/templates", status: 201 },
});

export const UpdateTemplate = defineContract("updateTemplate", {
  title: "Update a template",
  description:
    "Replace the name and the Exercises of a Template with the ones given, in the same form createTemplate takes. Strength Sessions already logged from it do not change. Fails with TemplateNotFoundError when the User has no Template with that id, and ExerciseNotFoundError when an exerciseId is not in the User's Exercise Catalog.",
  input: Schema.Struct({ id: TemplateId, ...NewTemplate.fields }),
  output: Template,
  failure: Schema.Union([TemplateNotFoundError, ExerciseNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/templates/:id" },
});

export const RemoveTemplate = defineContract("removeTemplate", {
  title: "Remove a template",
  description:
    "Delete a Template for good. Strength Sessions logged from it stay and no longer point to it. Fails with TemplateNotFoundError when the User has no Template with that id.",
  input: Schema.Struct({ id: TemplateId }),
  output: Schema.Void,
  failure: TemplateNotFoundError,
  annotations: { destructive: true },
  http: { method: "DELETE", path: "/templates/:id" },
});

export const GetPreviousPerformance = defineContract("getPreviousPerformance", {
  title: "Get an exercise's previous performance",
  description:
    "Return the Sets of an Exercise from the latest confirmed Strength Session that has it, with the top e1RM of its Working Sets, to show as a hint while logging. previousPerformance is null when the User has never logged the Exercise. Fails with ExerciseNotFoundError when the exerciseId is not in the User's Exercise Catalog.",
  input: Schema.Struct({ exerciseId: ExerciseId }),
  output: Schema.Struct({ previousPerformance: Schema.NullOr(PreviousPerformance) }),
  failure: ExerciseNotFoundError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/exercises/:exerciseId/previous-performance" },
});

export const GetTemplatePreviousPerformance = defineContract("getTemplatePreviousPerformance", {
  title: "Get a template's previous performance",
  description:
    "Return the previous performance of every Exercise in a Template, in the Template's order: the Sets from the latest Strength Session that has the Exercise and their top e1RM. An Exercise the User has never logged is left out. Fails with TemplateNotFoundError when the User has no Template with that id.",
  input: Schema.Struct({ id: TemplateId }),
  output: Schema.Struct({ previousPerformances: Schema.Array(PreviousPerformance) }),
  failure: TemplateNotFoundError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/templates/:id/previous-performance" },
});

export const LogStrengthSession = defineContract("logStrengthSession", {
  title: "Log a strength session",
  description:
    "Save one Strength Session the signed-in User did: the Day (YYYY-MM-DD), optional startedAt and endedAt (ISO 8601), the optional templateId or plannedWorkoutId it was started from, an optional note, an optional perceivedExertion (1 to 10 for the whole Strength Session), and the Exercises in the order they were done, each with its Sets in order. A Set is load in kilograms (0 to 1000), reps (1 to 100), optional rir (reps in reserve, 0 to 10 in half steps) and kind: working (the default) or warmUp. Warm-up Sets count toward nothing. Set source to mcp when an AI assistant logs it. A plannedWorkoutId marks that Planned Workout completed. Fails with ExerciseNotFoundError, TemplateNotFoundError or PlannedWorkoutNotFoundError when an id is not the User's.",
  input: NewStrengthSession,
  output: StrengthSession,
  failure: Schema.Union([
    ExerciseNotFoundError,
    TemplateNotFoundError,
    PlannedWorkoutNotFoundError,
  ]),
  http: { method: "POST", path: "/strength-sessions", status: 201 },
});

export const GetTrainingLoad = defineContract("getTrainingLoad", {
  title: "Get the training load",
  description:
    "Return the signed-in User's training for the week (Monday to Sunday) that holds the given Day, today in UTC when left out: the Weekly Volume (Working Sets per Muscle Group, half a set for each secondary Muscle Group), the latest 10 Strength Sessions up to the week's end, and the e1RM progression of every Exercise over the 12 weeks up to the week's end, one point per Strength Session. e1RM is the Epley estimate on reps plus RIR. Workout Drafts count toward none of it until confirmed.",
  input: Schema.Struct({ day: Schema.optional(Day) }),
  output: TrainingLoad,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/load" },
});

export const UpdateExerciseMapping = defineContract("updateExerciseMapping", {
  title: "Map an exercise to the watch",
  description:
    "Set which Garmin exercise an Exercise is, by garminCategory and garminExerciseName (for example SQUAT and BARBELL_BACK_SQUAT), so it can be sent to the watch and recognised when it comes back. Null clears them; garminExerciseName needs garminCategory. Works only on an Exercise the User created; later Planned Workouts with it are sent to the watch again. Fails with ExerciseNotFoundError when the id is not in the User's Exercise Catalog, and ExerciseAlreadyMappedError for any built-in Exercise, mapped or not: create an own Exercise with the mapping instead.",
  input: ExerciseMappingUpdate,
  output: Exercise,
  failure: Schema.Union([ExerciseNotFoundError, ExerciseAlreadyMappedError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/exercises/:id/garmin-mapping" },
});

export const SetExerciseFavourite = defineContract("setExerciseFavourite", {
  title: "Mark an exercise as a favourite",
  description:
    "Mark an Exercise as one of the signed-in User's favourites (favourite: true) or take the mark off (false), and return the Exercise. Fails with ExerciseNotFoundError when the id is not in the User's Exercise Catalog.",
  input: Schema.Struct({ id: ExerciseId, favourite: Schema.Boolean }),
  output: Exercise,
  failure: ExerciseNotFoundError,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/exercises/:id/favourite" },
});

export const ListExerciseWatchAliases = defineContract("listExerciseWatchAliases", {
  title: "List exercise aliases",
  description:
    "List the signed-in User's Exercise Aliases: which Exercise each Garmin category and exercise name the watch reports stands for. A null garminExerciseName is the watch naming only the category.",
  input: Schema.Struct({}),
  output: Schema.Struct({ aliases: Schema.Array(ExerciseWatchAlias) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/watch-aliases" },
});

export const SetExerciseWatchAlias = defineContract("setExerciseWatchAlias", {
  title: "Set an exercise alias",
  description:
    "Remember that a Garmin category and exercise name reported by the watch stands for an Exercise, replacing what the User set for the same pair before. Workout Drafts created from then on use it; existing ones do not change. Fails with ExerciseNotFoundError when the exerciseId is not in the User's Exercise Catalog.",
  input: NewExerciseWatchAlias,
  output: ExerciseWatchAlias,
  failure: ExerciseNotFoundError,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/watch-aliases" },
});

export const RemoveExerciseWatchAlias = defineContract("removeExerciseWatchAlias", {
  title: "Remove an exercise alias",
  description:
    "Forget an Exercise Alias. Fails with ExerciseWatchAliasNotFoundError when the User has no Exercise Alias with that id.",
  input: Schema.Struct({ id: ExerciseWatchAliasId }),
  output: Schema.Void,
  failure: ExerciseWatchAliasNotFoundError,
  annotations: { destructive: true },
  http: { method: "DELETE", path: "/watch-aliases/:id" },
});

export const ListPlannedWorkouts = defineContract("listPlannedWorkouts", {
  title: "List planned workouts",
  description:
    "List the signed-in User's Planned Workouts from one Day to another (YYYY-MM-DD, both included), by Day. Each Exercise carries its targets and suggestedLoadKg, the Load to use next by double progression from the previous Strength Session, or null when nothing says. syncStatus tells whether the watch has the workout: pending (not sent yet), synced, dirty (changed since it was sent), failed (see syncError) or not_synced (automatic sending is off).",
  input: PlannedWorkoutRange,
  output: PlannedWorkouts,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/planned-workouts" },
});

export const CreatePlannedWorkout = defineContract("createPlannedWorkout", {
  title: "Plan a workout",
  description:
    "Put a Planned Workout in the calendar on a Day. Give a templateId to copy a Template's name and Exercises, or a title (1 to 100 characters) and exercises in the form createTemplate takes; a title or exercises given with a templateId win over the Template's. repeat plans it again every week (weekly) or every second week (biweekly) up to and including the until Day, at most 366 days ahead. Returns every Planned Workout created. Later changes to the Template do not change it. Fails with TemplateNotFoundError or ExerciseNotFoundError when an id is not the User's.",
  input: NewPlannedWorkout,
  output: PlannedWorkouts,
  failure: Schema.Union([TemplateNotFoundError, ExerciseNotFoundError]),
  http: { method: "POST", path: "/planned-workouts", status: 201 },
});

export const UpdatePlannedWorkout = defineContract("updatePlannedWorkout", {
  title: "Update a planned workout",
  description:
    "Replace the title, Exercises and note of a Planned Workout; a note left out is cleared. scope single (the default) changes only this one; following also changes the later ones of the same repeat that are still planned. status (planned, completed or skipped) changes only this one; a completed or skipped one is taken off the watch. Returns every Planned Workout changed. Fails with PlannedWorkoutNotFoundError when the User has no Planned Workout with that id, and ExerciseNotFoundError when an exerciseId is not in the User's Exercise Catalog.",
  input: Schema.Struct({ id: PlannedWorkoutId, ...PlannedWorkoutUpdate.fields }),
  output: PlannedWorkouts,
  failure: Schema.Union([PlannedWorkoutNotFoundError, ExerciseNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/planned-workouts/:id" },
});

export const ReschedulePlannedWorkout = defineContract("reschedulePlannedWorkout", {
  title: "Reschedule a planned workout",
  description:
    "Move a Planned Workout to another Day. scope single (the default) moves only this one; following also moves the later ones of the same repeat that are still planned by the same number of days. Returns every Planned Workout moved. Fails with PlannedWorkoutNotFoundError when the User has no Planned Workout with that id.",
  input: Schema.Struct({
    id: PlannedWorkoutId,
    day: Day,
    scope: Schema.optional(RecurrenceScope),
  }),
  output: PlannedWorkouts,
  failure: PlannedWorkoutNotFoundError,
  http: { method: "POST", path: "/planned-workouts/:id/reschedule" },
});

export const RemovePlannedWorkout = defineContract("removePlannedWorkout", {
  title: "Remove a planned workout",
  description:
    "Delete a Planned Workout for good. scope single (the default) deletes only this one; following also deletes the later ones of the same repeat that are still planned. Strength Sessions done from it stay. Fails with PlannedWorkoutNotFoundError when the User has no Planned Workout with that id.",
  input: Schema.Struct({ id: PlannedWorkoutId, scope: Schema.optional(RecurrenceScope) }),
  output: Schema.Void,
  failure: PlannedWorkoutNotFoundError,
  annotations: { destructive: true },
  http: { method: "DELETE", path: "/planned-workouts/:id" },
});

export const ApplyRecoveryAdjustment = defineContract("applyRecoveryAdjustment", {
  title: "Ease a planned workout for recovery",
  description:
    "Cut the Working Sets of every Exercise in a Planned Workout by about 25 to 30 percent, at least one set kept, with the Loads unchanged, for a Day the User is poorly recovered. Doing it again changes nothing more. Fails with PlannedWorkoutNotFoundError when the User has no Planned Workout with that id.",
  input: Schema.Struct({ id: PlannedWorkoutId }),
  output: PlannedWorkout,
  failure: PlannedWorkoutNotFoundError,
  annotations: { idempotent: true },
  http: { method: "POST", path: "/planned-workouts/:id/recovery-adjustment" },
});

export const GetStrengthSession = defineContract("getStrengthSession", {
  title: "Get a strength session",
  description:
    "Return one Strength Session of the signed-in User with its Sets, a Workout Draft (status draft) included. Fails with StrengthSessionNotFoundError when the User has no Strength Session with that id.",
  input: Schema.Struct({ id: StrengthSessionId }),
  output: StrengthSession,
  failure: StrengthSessionNotFoundError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/strength-sessions/:id" },
});

export const UpdateStrengthSession = defineContract("updateStrengthSession", {
  title: "Update a strength session",
  description:
    "Replace the Day, times, note, perceivedExertion and Exercises with their Sets of a Strength Session, in the form logStrengthSession takes; an optional field left out is cleared. A Workout Draft stays a draft. Fails with StrengthSessionNotFoundError when the User has no Strength Session with that id, and ExerciseNotFoundError when an exerciseId is not in the User's Exercise Catalog.",
  input: StrengthSessionUpdate,
  output: StrengthSession,
  failure: Schema.Union([StrengthSessionNotFoundError, ExerciseNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/strength-sessions/:id" },
});

export const RemoveStrengthSession = defineContract("removeStrengthSession", {
  title: "Remove a strength session",
  description:
    "Delete a Strength Session with its Sets for good, or dismiss a Workout Draft: the same watch Activity never becomes a draft again. The Planned Workout a Strength Session completed is planned again. Fails with StrengthSessionNotFoundError when the User has no Strength Session with that id.",
  input: Schema.Struct({ id: StrengthSessionId }),
  output: Schema.Void,
  failure: StrengthSessionNotFoundError,
  annotations: { destructive: true },
  http: { method: "DELETE", path: "/strength-sessions/:id" },
});

export const ListWorkoutDrafts = defineContract("listWorkoutDrafts", {
  title: "List workout drafts",
  description:
    "List the signed-in User's Workout Drafts, newest first: Strength Sessions read from the watch that count toward nothing until confirmed. draftReview.detectedExercises holds what the watch recorded, in order, with the Exercise each was matched to (exerciseId null when none was). draftReview.issues lists what to check: UnmatchedExercise, MissingLoad (the Load is 0 until corrected), MissingReps (the reps are 1 until corrected) and SkippedPlannedExercise.",
  input: Schema.Struct({}),
  output: Schema.Struct({ drafts: Schema.Array(StrengthSession) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/workout-drafts" },
});

export const UpdateWorkoutDraft = defineContract("updateWorkoutDraft", {
  title: "Save progress on a workout draft",
  description:
    "Save partial edits to a Workout Draft without confirming it: its draftReview (detectedExercises and remaining issues), optional perceivedExertion and optional note. Leaving perceivedExertion or note out keeps what the draft already has; null clears it. The draft stays unconfirmed and counts toward nothing. Fails with WorkoutDraftNotFoundError when the User has no Workout Draft with that id, and ExerciseNotFoundError when an exerciseId in draftReview is not in the User's Exercise Catalog.",
  input: Schema.Struct({ id: StrengthSessionId, ...WorkoutDraftUpdate.fields }),
  output: StrengthSession,
  failure: Schema.Union([WorkoutDraftNotFoundError, ExerciseNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/workout-drafts/:id" },
});

export const ConfirmWorkoutDraft = defineContract("confirmWorkoutDraft", {
  title: "Confirm a workout draft",
  description:
    "Turn a Workout Draft into a confirmed Strength Session with the Exercises and Sets given, which replace the draft's. perceivedExertion left out keeps the watch's rating, null clears it. rememberAliases saves Exercise Aliases, so the watch's exercise is recognised next time. The linked Planned Workout becomes completed. Returns the Strength Session, each Exercise's e1RM against the Strength Session before it with the Load to use next, and how many later Planned Workouts on the watch now have outdated Loads. Fails with WorkoutDraftNotFoundError when the User has no Workout Draft with that id, and ExerciseNotFoundError when an exerciseId is not in the User's Exercise Catalog.",
  input: Schema.Struct({ id: StrengthSessionId, ...DraftConfirmation.fields }),
  output: WorkoutConfirmation,
  failure: Schema.Union([WorkoutDraftNotFoundError, ExerciseNotFoundError]),
  http: { method: "POST", path: "/workout-drafts/:id/confirm" },
});

export const GetTrainingSyncSettings = defineContract("getTrainingSyncSettings", {
  title: "Get the watch sync settings",
  description:
    "Return how the signed-in User's Planned Workouts go to the watch: autoPushEnabled, whether a change to the plan is sent right away and the plan again every 2 hours, and horizonDays, how many days ahead are sent. updatedAt is null while the User has the defaults.",
  input: Schema.Struct({}),
  output: TrainingSyncSettings,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/sync-settings" },
});

export const UpdateTrainingSyncSettings = defineContract("updateTrainingSyncSettings", {
  title: "Update the watch sync settings",
  description:
    "Set whether Planned Workouts go to the watch on their own (autoPushEnabled) and how many days ahead are sent (horizonDays, 1 to 28).",
  input: TrainingSyncPreferences,
  output: TrainingSyncSettings,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/sync-settings" },
});

export const SyncTrainingFromWatch = defineContract("syncTrainingFromWatch", {
  title: "Read strength workouts from the watch",
  description:
    "Sync the watch, then create a Workout Draft for every strength Activity Training has not read yet, over the given number of days (1 to 31, default 7) ending with the given Day, today in UTC when left out. A draft is compared with the Planned Workout the watch followed, or with the only one planned for that Day. skippedActivities counts the ones the watch recorded no Sets for. An Activity whose draft the User dismissed is not read again. A Sync of the watch does this on its own for the Days it covers. Safe to repeat. Fails with WorkoutSyncUnavailableError when Garmin cannot be reached or is not configured, WorkoutSyncAuthError when the User has to connect Garmin again, and WorkoutSyncValidationError when Garmin refuses the request.",
  input: Schema.Struct({ day: Schema.optional(Day), days: Schema.optional(WatchPullDays) }),
  output: WatchPullSummary,
  failure: WorkoutSyncFailure,
  annotations: { idempotent: true, openWorld: true },
  http: { method: "POST", path: "/sync/pull" },
});

export const PushWorkoutsToWatch = defineContract("pushWorkoutsToWatch", {
  title: "Send planned workouts to the watch",
  description:
    "Send the Planned Workouts the watch does not have or has outdated to the User's Garmin calendar, from the given Day (today in UTC when left out) over the horizonDays of the sync settings. Completed and skipped ones, and ones planned after that window, are taken off it. While another push for the User is running, nothing is sent and the summary is empty. A workout Garmin refuses gets syncStatus failed and a syncError, and the others still go: every Exercise needs a Garmin category and exercise name, and a workout fits 50 steps on the watch. Fails with WorkoutSyncUnavailableError when Garmin cannot be reached or is not configured, WorkoutSyncAuthError when the User has to connect Garmin again, and WorkoutSyncValidationError when Garmin refuses to list its calendar.",
  input: Schema.Struct({ day: Schema.optional(Day) }),
  output: WatchPushSummary,
  failure: WorkoutSyncFailure,
  annotations: { idempotent: true, openWorld: true },
  http: { method: "POST", path: "/sync/push" },
});

export const TrainingContracts = [
  ListExercises,
  CreateExercise,
  ListTemplates,
  CreateTemplate,
  UpdateTemplate,
  RemoveTemplate,
  GetPreviousPerformance,
  GetTemplatePreviousPerformance,
  LogStrengthSession,
  GetTrainingLoad,
  UpdateExerciseMapping,
  SetExerciseFavourite,
  ListExerciseWatchAliases,
  SetExerciseWatchAlias,
  RemoveExerciseWatchAlias,
  ListPlannedWorkouts,
  CreatePlannedWorkout,
  UpdatePlannedWorkout,
  ReschedulePlannedWorkout,
  RemovePlannedWorkout,
  ApplyRecoveryAdjustment,
  GetStrengthSession,
  UpdateStrengthSession,
  RemoveStrengthSession,
  ListWorkoutDrafts,
  UpdateWorkoutDraft,
  ConfirmWorkoutDraft,
  GetTrainingSyncSettings,
  UpdateTrainingSyncSettings,
  SyncTrainingFromWatch,
  PushWorkoutsToWatch,
] as const;

export class TrainingHttpApi extends toHttpApiGroup("training", TrainingContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/training")
  .annotateMerge(OpenApi.annotations({ title: "Training" })) {}

export const TrainingToolkit = toToolkit(TrainingContracts);
