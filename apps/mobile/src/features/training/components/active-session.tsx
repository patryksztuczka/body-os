import { previousPerformance, templatePreviousPerformance } from "@body-os/client-runtime/training";
import { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { TemplateId } from "@body-os/domain/training/template";
import type { PreviousPerformance } from "@body-os/domain/training/training-load";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { DateTime, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Modal, ScrollView, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { localNow } from "../../../shared/local-now.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import type { SessionUpload } from "../api/session-uploads.ts";
import { finishStrengthSession } from "../api/training-storage.atoms.ts";
import { dayLabel } from "../labels.ts";
import {
  addExercise,
  addSet,
  changeSet,
  confirmSet,
  doneSetCount,
  newStrengthSessionFrom,
  removeSet,
  suggestionFor,
} from "../session-draft.ts";
import type { ExerciseDraft, SessionDraft, SetChange, SetDraft } from "../session-draft.ts";
import { ExerciseCatalogList } from "./exercise-catalog-list.tsx";
import { SetTileRow } from "./set-tile-row.tsx";
import { failureReason } from "./training-failure.ts";

type Previous = AsyncResult.AsyncResult<Option.Option<PreviousPerformance>, unknown>;

type ExerciseHandlers = {
  readonly onConfirm: (set: SetDraft, previous: Option.Option<PreviousPerformance>) => void;
  readonly onChange: (key: number, change: SetChange) => void;
  readonly onRemove: (key: number) => void;
  readonly onAddSet: () => void;
};

const previousText = (previous: PreviousPerformance) =>
  m.training_previous({
    day: dayLabel(previous.day),
    sets: previous.sets.map((set) => `${decimalText(set.load)} × ${set.reps}`).join(", "),
  });

const ExerciseCard = ({
  exercise,
  index,
  previous,
  invalidKey,
  handlers,
}: {
  readonly exercise: ExerciseDraft;
  readonly index: number;
  readonly previous: Previous;
  readonly invalidKey: Option.Option<number>;
  readonly handlers: ExerciseHandlers;
}) => {
  const known = Option.flatten(AsyncResult.value(previous));
  const testID = `training-exercise-${index + 1}`;

  return (
    <Card testID={testID}>
      <View className="gap-0.5">
        <Typography variant="title" className="text-[19px] leading-6">
          {exercise.name}
        </Typography>
        <Typography variant="caption" numeric testID={`${testID}-previous`}>
          {AsyncResult.isSuccess(previous)
            ? Option.match(known, {
                onNone: () => m.training_previous_none(),
                onSome: previousText,
              })
            : m.training_previous_loading()}
        </Typography>
      </View>
      <View className="flex-row items-center gap-2">
        <Typography variant="caption" className="w-12 text-center">
          {m.training_column_set()}
        </Typography>
        <Typography variant="caption" className="flex-1 text-center">
          {m.training_column_load()}
        </Typography>
        <Typography variant="caption" className="w-4" />
        <Typography variant="caption" className="w-16 text-center">
          {m.training_column_reps()}
        </Typography>
        <Typography variant="caption" className="min-w-[68px] text-center">
          {m.training_column_rir()}
        </Typography>
      </View>
      {exercise.sets.map((set, setIndex) => (
        <SetTileRow
          key={set.key}
          set={set}
          number={setIndex + 1}
          exerciseName={exercise.name}
          suggestion={suggestionFor(known, exercise, set)}
          invalid={Option.contains(invalidKey, set.key)}
          onConfirm={() => handlers.onConfirm(set, known)}
          onChange={(change) => handlers.onChange(set.key, change)}
          onRemove={() => handlers.onRemove(set.key)}
          testID={`training-set-${index + 1}-${setIndex + 1}`}
        />
      ))}
      <View className="flex-row">
        <QuietButton
          label={m.training_set_add()}
          onPress={handlers.onAddSet}
          testID={`${testID}-add-set`}
        />
      </View>
    </Card>
  );
};

const FromTemplate = (props: {
  readonly templateId: TemplateId;
  readonly exercise: ExerciseDraft;
  readonly index: number;
  readonly invalidKey: Option.Option<number>;
  readonly handlers: ExerciseHandlers;
}) => {
  const result = useAtomValue(templatePreviousPerformance(props.templateId));

  const previous: Previous = AsyncResult.map(result, (performances) =>
    Option.fromNullishOr(
      performances.find((performance) => performance.exerciseId === props.exercise.exerciseId),
    ),
  );

  return <ExerciseCard {...props} previous={previous} />;
};

const FromExercise = (props: {
  readonly exercise: ExerciseDraft;
  readonly index: number;
  readonly invalidKey: Option.Option<number>;
  readonly handlers: ExerciseHandlers;
}) => {
  const previous: Previous = useAtomValue(previousPerformance(props.exercise.exerciseId));

  return <ExerciseCard {...props} previous={previous} />;
};

const ExercisePicker = ({
  catalog,
  open,
  onPick,
  onClose,
}: {
  readonly catalog: ReadonlyArray<Exercise>;
  readonly open: boolean;
  readonly onPick: (exercise: Exercise) => void;
  readonly onClose: () => void;
}) => (
  <Modal
    visible={open}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={onClose}
  >
    {open ? (
      <ScrollView
        className="flex-1 bg-surface-quiet"
        contentContainerClassName="gap-4 p-5 pb-12"
        testID="training-picker-sheet"
      >
        <SheetHeader
          title={m.training_picker_title()}
          closeLabel={m.training_close()}
          onClose={onClose}
          closeTestID="training-picker-close"
        />
        <ExerciseCatalogList
          catalog={catalog}
          picked={[]}
          onPick={onPick}
          testID="training-picker"
        />
      </ScrollView>
    ) : undefined}
  </Modal>
);

type ActiveSessionProps = {
  readonly draft: SessionDraft;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onChange: (draft: SessionDraft) => void;
  readonly onDiscard: () => void;
  readonly onSaved: (upload: SessionUpload) => void;
};

export const ActiveSession = ({
  draft,
  catalog,
  onChange,
  onDiscard,
  onSaved,
}: ActiveSessionProps) => {
  const [invalidKey, setInvalidKey] = useState<Option.Option<number>>(Option.none());
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [saving, save] = useAtom(finishStrengthSession, { mode: "promiseExit" });
  const haptics = useHaptics();

  const handlersFor = (exercise: ExerciseDraft, exerciseIndex: number): ExerciseHandlers => ({
    onConfirm: (set, previous) => {
      const confirmed = confirmSet(
        draft,
        exerciseIndex,
        set.key,
        suggestionFor(previous, exercise, set),
      );

      Option.match(confirmed, {
        onNone: () => {
          haptics.failure();
          setInvalidKey(Option.some(set.key));
        },
        onSome: (next) => {
          haptics.selection();
          setInvalidKey(Option.none());
          setNotice(undefined);
          onChange(next);
        },
      });
    },
    onChange: (key, change) => onChange(changeSet(draft, exerciseIndex, key, change)),
    onRemove: (key) => onChange(removeSet(draft, exerciseIndex, key)),
    onAddSet: () => onChange(addSet(draft, exerciseIndex)),
  });

  const finish = async () => {
    const now = localNow();

    const session = newStrengthSessionFrom(
      draft,
      Day.make(DateTime.formatIsoDate(now)),
      DateTime.toUtc(now),
    );

    if (Option.isNone(session)) {
      haptics.failure();
      setNotice(m.training_session_nothing_done());

      return;
    }

    setNotice(undefined);

    const exit = await save(session.value);

    if (Exit.isSuccess(exit)) {
      haptics.success();
      onSaved(exit.value);

      return;
    }

    haptics.failure();
    setNotice(m.training_save_failed({ reason: failureReason(exit.cause) }));
  };

  return (
    <View className="gap-4" testID="training-session">
      <HeroCard>
        <Typography variant="caption" numeric testID="training-session-progress">
          {m.training_session_in_progress({ count: doneSetCount(draft) })}
        </Typography>
        <Typography variant="title" testID="training-session-title">
          {Option.getOrElse(draft.title, () => m.training_session_ad_hoc())}
        </Typography>
      </HeroCard>
      {draft.exercises.length === 0 ? (
        <Card>
          <Typography variant="caption">{m.training_session_empty_exercises()}</Typography>
        </Card>
      ) : undefined}
      {draft.exercises.map((exercise, index) => {
        const props = {
          exercise,
          index,
          invalidKey,
          handlers: handlersFor(exercise, index),
        };

        return Option.match(exercise.fromTemplate ? draft.templateId : Option.none(), {
          onNone: () => <FromExercise key={`${exercise.exerciseId}-${index}`} {...props} />,
          onSome: (templateId) => (
            <FromTemplate
              key={`${exercise.exerciseId}-${index}`}
              templateId={templateId}
              {...props}
            />
          ),
        });
      })}
      <View className="flex-row">
        <QuietButton
          label={m.training_exercise_add()}
          onPress={() => setPicking(true)}
          testID="training-session-add-exercise"
        />
      </View>
      {notice === undefined ? undefined : (
        <Typography variant="body" className="text-ink-on-haze" testID="training-session-notice">
          {notice}
        </Typography>
      )}
      <PrimaryButton
        label={saving.waiting ? m.training_session_saving() : m.training_session_finish()}
        onPress={() => void finish()}
        disabled={saving.waiting}
        testID="training-session-finish"
      />
      <View className="flex-row justify-center">
        <QuietButton
          label={discarding ? m.training_session_discard_confirm() : m.training_session_discard()}
          onPress={() => (discarding ? onDiscard() : setDiscarding(true))}
          testID="training-session-discard"
        />
      </View>
      <ExercisePicker
        catalog={catalog}
        open={picking}
        onPick={(exercise) => {
          haptics.selection();
          onChange(addExercise(draft, exercise));
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </View>
  );
};
