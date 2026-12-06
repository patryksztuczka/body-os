import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import { Exercise, ExerciseId, NewExercise } from "./exercise.ts";
import { NewStrengthSession, StrengthSession } from "./strength-session.ts";
import { NewTemplate, Template, TemplateId } from "./template.ts";
import { PreviousPerformance, TrainingLoad } from "./training-load.ts";
import {
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  TemplateNotFoundError,
} from "./training.errors.ts";

export const ListExercises = defineContract("listExercises", {
  title: "List exercises",
  description:
    "List the Exercise Catalog of the signed-in User: the built-in Exercises (builtIn: true) and the ones the User created, by name. Each Exercise has an id, a name, a primary Muscle Group, secondary Muscle Groups and equipment. Call this first to find the exerciseId to put in a Template or a Strength Session.",
  input: Schema.Struct({}),
  output: Schema.Struct({ exercises: Schema.Array(Exercise) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/exercises" },
});

export const CreateExercise = defineContract("createExercise", {
  title: "Create an exercise",
  description:
    "Add an Exercise to the signed-in User's Exercise Catalog. Give a name (1 to 100 characters), the primary Muscle Group it trains, optionally secondary Muscle Groups (each Working Set counts half a set toward them in the Weekly Volume) and equipment. Muscle Groups: chest, back, shoulders, biceps, triceps, forearms, core, quadriceps, hamstrings, glutes, calves. Fails with ExerciseNameTakenError when the catalog already has an Exercise of that name, ignoring case.",
  input: NewExercise,
  output: Exercise,
  failure: ExerciseNameTakenError,
  http: { method: "POST", path: "/exercises", status: 201 },
});

export const ListTemplates = defineContract("listTemplates", {
  title: "List templates",
  description:
    "List the signed-in User's Templates by name. A Template is a saved plan for a Strength Session: its Exercises in order, each with target Sets, a target rep range and an optional target RIR.",
  input: Schema.Struct({}),
  output: Schema.Struct({ templates: Schema.Array(Template) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/templates" },
});

export const CreateTemplate = defineContract("createTemplate", {
  title: "Create a template",
  description:
    "Save a new Template for the signed-in User: a name (1 to 100 characters) and at least one Exercise, in the order they are done, each with targetSets (1 to 20), targetRepsMin and targetRepsMax (1 to 100) and targetRir (0 to 10 in half steps, or null). Take exerciseId from listExercises. Fails with ExerciseNotFoundError when an exerciseId is not in the User's Exercise Catalog.",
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
    "Return the Sets of an Exercise from the latest Strength Session that has it, with the top e1RM of its Working Sets, to show as a hint while logging. previousPerformance is null when the User has never logged the Exercise. Fails with ExerciseNotFoundError when the exerciseId is not in the User's Exercise Catalog.",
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
    "Save one Strength Session the signed-in User did: the Day (YYYY-MM-DD), optional startedAt and endedAt (ISO 8601), the optional templateId it was started from, an optional note, and the Exercises in the order they were done, each with its Sets in order. A Set is load in kilograms (0 to 1000), reps (1 to 100), optional rir (reps in reserve, 0 to 10 in half steps) and kind: working (the default) or warmUp. Warm-up Sets count toward nothing. Fails with ExerciseNotFoundError or TemplateNotFoundError when an id is not the User's.",
  input: NewStrengthSession,
  output: StrengthSession,
  failure: Schema.Union([ExerciseNotFoundError, TemplateNotFoundError]),
  http: { method: "POST", path: "/strength-sessions", status: 201 },
});

export const GetTrainingLoad = defineContract("getTrainingLoad", {
  title: "Get the training load",
  description:
    "Return the signed-in User's training for the week (Monday to Sunday) that holds the given Day, today in UTC when left out: the Weekly Volume (Working Sets per Muscle Group, half a set for each secondary Muscle Group), the latest 10 Strength Sessions up to the week's end, and the e1RM progression of every Exercise over the 12 weeks up to the week's end, one point per Strength Session. e1RM is the Epley estimate on reps plus RIR.",
  input: Schema.Struct({ day: Schema.optional(Day) }),
  output: TrainingLoad,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/load" },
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
] as const;

export class TrainingHttpApi extends toHttpApiGroup("training", TrainingContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/training")
  .annotateMerge(OpenApi.annotations({ title: "Training" })) {}

export const TrainingToolkit = toToolkit(TrainingContracts);
