import { previousPerformance, templatePreviousPerformance } from "@body-os/client-runtime/training";
import type { TemplateId } from "@body-os/domain/training/template";
import type { PreviousPerformance } from "@body-os/domain/training/training-load";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { dayLabel, performedText, repsText } from "../labels.ts";
import { suggestionFor } from "../session-draft.ts";
import type { ExerciseDraft, SetChange, SetDraft } from "../session-draft.ts";
import { ConfirmQuestion } from "./confirm-action.tsx";
import { IconButton } from "./controls.tsx";
import { SetColumns, SetTileRow } from "./set-tile-row.tsx";

type Previous = AsyncResult.AsyncResult<Option.Option<PreviousPerformance>, unknown>;

type ExerciseHandlers = {
  readonly onConfirm: (set: SetDraft, previous: Option.Option<PreviousPerformance>) => void;
  readonly onChange: (key: number, change: SetChange) => void;
  readonly onRemoveSet: (key: number) => void;
  readonly onAddSet: () => void;
  readonly onMove: (offset: -1 | 1) => void;
  readonly onRemove: () => void;
};

type ExerciseProps = {
  readonly exercise: ExerciseDraft;
  readonly index: number;
  readonly last: boolean;
  readonly refusedKey: Option.Option<number>;
  readonly disabled: boolean;
  readonly handlers: ExerciseHandlers;
};

const previousText = (previous: PreviousPerformance) =>
  m.training_previous({
    day: dayLabel(previous.day),
    sets: previous.sets.map(performedText).join(", "),
  });

const targetText = ({
  targetRepsMin,
  targetRepsMax,
  targetRir,
  restSeconds,
}: ExerciseDraft): string =>
  [
    ...Option.toArray(
      Option.map(Option.all({ targetRepsMin, targetRepsMax }), (target) =>
        m.training_exercise_hint_reps({ reps: repsText(target) }),
      ),
    ),
    ...Option.toArray(
      Option.map(targetRir, (rir) => m.training_exercise_hint_rir({ rir: decimalText(rir) })),
    ),
    ...Option.toArray(
      Option.map(restSeconds, (seconds) => m.training_exercise_hint_rest({ seconds })),
    ),
  ].join(" · ");

const PreviousLine = ({
  previous,
  onRetry,
  testID,
}: {
  readonly previous: Previous;
  readonly onRetry: () => void;
  readonly testID: string;
}) => {
  const loaded = AsyncResult.value(previous);

  if (Option.isSome(loaded)) {
    return (
      <Typography variant="caption" numeric testID={testID}>
        {Option.match(loaded.value, { onNone: m.training_previous_none, onSome: previousText })}
      </Typography>
    );
  }

  if (!AsyncResult.isFailure(previous) || previous.waiting) {
    return (
      <Typography variant="caption" testID={testID}>
        {m.training_previous_loading()}
      </Typography>
    );
  }

  return (
    <View className="flex-row items-center gap-2">
      <Typography variant="caption" testID={testID}>
        {m.training_previous_unavailable()}
      </Typography>
      <Pressable
        className="min-h-11 justify-center active:opacity-70"
        onPress={onRetry}
        hitSlop={4}
        accessibilityRole="button"
        testID={`${testID}-retry`}
      >
        <Text className="font-sans-medium text-[13px] leading-[17px] text-tint-primary">
          {m.training_retry()}
        </Text>
      </Pressable>
    </View>
  );
};

const ExerciseCard = ({
  exercise,
  index,
  last,
  refusedKey,
  disabled,
  handlers,
  previous,
  onRetry,
}: ExerciseProps & { readonly previous: Previous; readonly onRetry: () => void }) => {
  const [removing, setRemoving] = useState(false);
  const known = Option.flatten(AsyncResult.value(previous));
  const target = targetText(exercise);
  const testID = `training-exercise-${index + 1}`;
  const { name, sets } = exercise;

  return (
    <Card testID={testID}>
      <View className="gap-0.5">
        <View className="flex-row items-start">
          <Typography
            variant="title"
            className="flex-1 pt-2.5 text-[19px] leading-6"
            testID={`${testID}-name`}
          >
            {name}
          </Typography>
          <View className="-mr-3 flex-row">
            <IconButton
              icon="up"
              onPress={() => handlers.onMove(-1)}
              disabled={disabled || index === 0}
              accessibilityLabel={m.training_plan_up({ name })}
              tone="plain"
              testID={`${testID}-up`}
            />
            <IconButton
              icon="down"
              onPress={() => handlers.onMove(1)}
              disabled={disabled || last}
              accessibilityLabel={m.training_plan_down({ name })}
              tone="plain"
              testID={`${testID}-down`}
            />
            <IconButton
              icon="trash"
              onPress={() => setRemoving(true)}
              disabled={disabled}
              accessibilityLabel={m.training_exercise_remove_label({ name })}
              tone="plain"
              testID={`${testID}-remove`}
            />
          </View>
        </View>
        {target === "" ? undefined : (
          <Typography variant="caption" numeric testID={`${testID}-target`}>
            {target}
          </Typography>
        )}
        <PreviousLine previous={previous} onRetry={onRetry} testID={`${testID}-previous`} />
      </View>
      {removing ? (
        <ConfirmQuestion
          question={m.training_exercise_remove_question({ name })}
          confirmLabel={m.training_remove_yes()}
          busy={disabled}
          onConfirm={handlers.onRemove}
          onCancel={() => setRemoving(false)}
          testID={`${testID}-remove`}
        />
      ) : undefined}
      <SetColumns />
      {sets.map((set, setIndex) => (
        <SetTileRow
          key={set.key}
          sets={sets}
          index={setIndex}
          set={set}
          exerciseName={name}
          suggestion={suggestionFor(known, exercise, set)}
          targetRir={exercise.targetRir}
          confirmation={{
            done: set.done,
            refused: Option.contains(refusedKey, set.key),
            onPress: () => handlers.onConfirm(set, known),
          }}
          onChange={(change) => handlers.onChange(set.key, change)}
          onRemove={() => handlers.onRemoveSet(set.key)}
          disabled={disabled}
          testID={`training-set-${index + 1}-${setIndex + 1}`}
        />
      ))}
      <View className="flex-row">
        <QuietButton
          label={m.training_set_add()}
          onPress={handlers.onAddSet}
          disabled={disabled}
          testID={`${testID}-add-set`}
        />
      </View>
    </Card>
  );
};

const FromTemplate = ({
  templateId,
  ...props
}: ExerciseProps & { readonly templateId: TemplateId }) => {
  const performances = templatePreviousPerformance(templateId);
  const retry = useAtomRefresh(performances);

  const previous: Previous = AsyncResult.map(useAtomValue(performances), (all) =>
    Option.fromNullishOr(
      all.find((performance) => performance.exerciseId === props.exercise.exerciseId),
    ),
  );

  return <ExerciseCard {...props} previous={previous} onRetry={retry} />;
};

const FromExercise = (props: ExerciseProps) => {
  const performance = previousPerformance(props.exercise.exerciseId);
  const retry = useAtomRefresh(performance);

  return <ExerciseCard {...props} previous={useAtomValue(performance)} onRetry={retry} />;
};

export const ActiveExerciseCard = ({
  templateId,
  ...props
}: ExerciseProps & { readonly templateId: Option.Option<TemplateId> }) =>
  Option.match(props.exercise.fromTemplate ? templateId : Option.none(), {
    onNone: () => <FromExercise {...props} />,
    onSome: (id) => <FromTemplate {...props} templateId={id} />,
  });
