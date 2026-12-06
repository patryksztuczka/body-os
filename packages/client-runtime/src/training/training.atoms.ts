import type { Day } from "@body-os/domain/telemetry/day";
import type { ExerciseId, NewExercise } from "@body-os/domain/training/exercise";
import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import type { NewTemplate, TemplateId } from "@body-os/domain/training/template";
import { Option } from "effect";
import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { TrainingClient } from "./training-client.ts";
import type { TemplateUpdate } from "./training-client.ts";

const exerciseKeys = ["training-exercises"];

const templateKeys = ["training-templates"];

const loadKeys = ["training-load"];

const previousPerformanceKeys = ["training-previous-performance"];

export const exercises = clientRuntime
  .atom(TrainingClient.use((client) => client.listExercises))
  .pipe(Atom.withReactivity(exerciseKeys));

export const templates = clientRuntime
  .atom(TrainingClient.use((client) => client.listTemplates))
  .pipe(Atom.withReactivity(templateKeys));

export const trainingLoad = clientRuntime
  .atom(TrainingClient.use((client) => client.getTrainingLoad(Option.none())))
  .pipe(Atom.withReactivity(loadKeys));

export const weekTrainingLoad = Atom.family((day: Day) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getTrainingLoad(Option.some(day))))
    .pipe(Atom.withReactivity(loadKeys)),
);

export const previousPerformance = Atom.family((exerciseId: ExerciseId) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getPreviousPerformance(exerciseId)))
    .pipe(Atom.withReactivity(previousPerformanceKeys)),
);

export const templatePreviousPerformance = Atom.family((id: TemplateId) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getTemplatePreviousPerformance(id)))
    .pipe(Atom.withReactivity(previousPerformanceKeys)),
);

export const dailyCockpit = clientRuntime
  .atom(TrainingClient.use((client) => client.getDailyCockpit))
  .pipe(Atom.withReactivity(loadKeys));

export const createExercise = clientRuntime.fn(
  (exercise: NewExercise) => TrainingClient.use((client) => client.createExercise(exercise)),
  { reactivityKeys: exerciseKeys },
);

export const createTemplate = clientRuntime.fn(
  (template: NewTemplate) => TrainingClient.use((client) => client.createTemplate(template)),
  { reactivityKeys: templateKeys },
);

export const updateTemplate = clientRuntime.fn(
  (template: TemplateUpdate) => TrainingClient.use((client) => client.updateTemplate(template)),
  { reactivityKeys: [...templateKeys, ...previousPerformanceKeys] },
);

export const removeTemplate = clientRuntime.fn(
  (id: TemplateId) => TrainingClient.use((client) => client.removeTemplate(id)),
  { reactivityKeys: templateKeys },
);

export const logStrengthSession = clientRuntime.fn(
  (session: NewStrengthSession) =>
    TrainingClient.use((client) => client.logStrengthSession(session)),
  { reactivityKeys: [...loadKeys, ...previousPerformanceKeys] },
);
