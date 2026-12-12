import {
  exercises,
  removeStrengthSession,
  strengthSession,
  templates,
  updateStrengthSession,
} from "@body-os/client-runtime/training";
import { estimateE1rm } from "@body-os/domain/training/e1rm";
import type { Exercise } from "@body-os/domain/training/exercise";
import type {
  SessionExercise,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import type { Template } from "@body-os/domain/training/template";
import { useAtom, useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { DateTime, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useEffectEvent, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText, formatDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { finishedSession } from "../api/active-session.atoms.ts";
import { longDayLabel } from "../calendar.ts";
import { bestSetOf } from "../exercise-history.ts";
import { durationText, exerciseNameOf, sessionTitle } from "../labels.ts";
import { sessionNoteOf } from "../session-draft.ts";
import { addEditedExercise, editOfSession, reassignEditedSet } from "../session-edit.ts";
import { askToDiscardChanges } from "./ask-to-confirm.ts";
import { ConfirmAction } from "./confirm-action.tsx";
import { Badge } from "./controls.tsx";
import { DetailLayout } from "./detail-layout.tsx";
import { ExerciseEditCard } from "./exercise-edit-card.tsx";
import { ExercisePickerSheet } from "./exercise-picker-sheet.tsx";
import { Loaded } from "./loaded.tsx";
import { SessionFeelingCard } from "./session-feeling-card.tsx";
import { failureReason } from "./training-failure.ts";
import { PlannedWorkoutSkeleton } from "./training-skeleton.tsx";
import { useSessionEdit } from "./use-session-edit.ts";
import { useUnsavedGuard } from "./use-unsaved-guard.ts";

const TEST_ID = "training-session-detail";

const noTemplates: ReadonlyArray<Template> = [];

const sourceLabels: Record<StrengthSession["source"], () => string> = {
  garmin: m.training_source_watch,
  manual: m.training_source_phone,
  mcp: m.training_source_ai,
};

const HazeNotice = ({ text }: { readonly text: string | undefined }) =>
  text === undefined ? undefined : (
    <Typography
      variant="body"
      className="text-ink-on-haze"
      accessibilityLiveRegion="polite"
      testID={`${TEST_ID}-notice`}
    >
      {text}
    </Typography>
  );

const SessionCard = ({
  session,
  title,
}: {
  readonly session: StrengthSession;
  readonly title: string;
}) => {
  const { day, startedAt, endedAt, source, perceivedExertion, note } = session;

  return (
    <HeroCard className="gap-2">
      <View className="gap-1">
        <Typography variant="caption" numeric testID={`${TEST_ID}-when`}>
          {startedAt === null || endedAt === null
            ? longDayLabel(day)
            : `${longDayLabel(day)} · ${durationText(DateTime.distance(startedAt, endedAt))}`}
        </Typography>
        <Typography variant="title" accessibilityRole="header" testID={`${TEST_ID}-title`}>
          {title}
        </Typography>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        <Badge tone="quiet" label={sourceLabels[source]()} testID={`${TEST_ID}-source`} />
        {perceivedExertion === null ? undefined : (
          <Badge
            tone="tint"
            label={m.training_rpe_of_ten({ rpe: perceivedExertion })}
            testID={`${TEST_ID}-exertion`}
          />
        )}
      </View>
      {note === null ? undefined : (
        <Typography variant="body" testID={`${TEST_ID}-note-text`}>
          {note}
        </Typography>
      )}
    </HeroCard>
  );
};

const LoggedExerciseCard = ({
  logged: { sets },
  name,
  onOpen,
  testID,
}: {
  readonly logged: SessionExercise;
  readonly name: string;
  readonly onOpen: () => void;
  readonly testID: string;
}) => {
  const best = Option.filter(Option.map(bestSetOf(sets), estimateE1rm), (e1rm) => e1rm > 0);

  return (
    <Card className="gap-1" testID={testID}>
      <Pressable
        className="-my-1 min-h-12 flex-row items-center gap-3 active:opacity-70"
        onPress={onOpen}
        accessibilityRole="button"
        testID={`${testID}-open`}
      >
        <View className="flex-1 gap-0.5">
          <Typography variant="title" className="text-[19px] leading-6">
            {name}
          </Typography>
          {Option.match(best, {
            onNone: () => undefined,
            onSome: (e1rm) => (
              <Typography variant="caption" numeric testID={`${testID}-e1rm`}>
                {`${m.training_detail_e1rm()}: ${m.training_kg({ load: formatDecimal(e1rm, 1) })}`}
              </Typography>
            ),
          })}
        </View>
        <Icon name="forward" color={palette.inkTertiary} size={14} />
      </Pressable>
      {sets.map(({ kind, load, reps, rir }, index) => (
        <View
          key={`${testID}-${index}`}
          className="min-h-9 flex-row items-center gap-3 border-t border-surface-divider py-1.5"
          testID={`${testID}-set-${index + 1}`}
        >
          <View className="w-7 items-center">
            {kind === "warmUp" ? (
              <Badge tone="quiet" label={m.training_set_warm_up_tile()} />
            ) : (
              <Typography variant="caption" numeric>
                {sets.slice(0, index + 1).filter((set) => set.kind === "working").length}
              </Typography>
            )}
          </View>
          <Typography variant="label" numeric className="flex-1">
            {`${m.training_kg({ load: decimalText(load) })} × ${reps}`}
          </Typography>
          {rir === null ? undefined : (
            <Typography variant="caption" numeric>
              {m.training_set_rir({ rir: decimalText(rir) })}
            </Typography>
          )}
        </View>
      ))}
    </Card>
  );
};

const SessionView = ({
  session,
  title,
  catalog,
  saved,
}: {
  readonly session: StrengthSession;
  readonly title: string;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly saved: boolean;
}) => {
  const haptics = useHaptics();
  const navigation = useNavigation();
  const setFinished = useAtomSet(finishedSession);
  const [removing, remove] = useAtom(removeStrengthSession, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const confirmRemove = async () => {
    setFailure(undefined);

    const exit = await remove(session.id);

    if (Exit.isFailure(exit)) {
      haptics.failure();
      setFailure(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    setFinished(Option.none());

    if (navigation.isFocused()) navigation.goBack();
  };

  return (
    <>
      <HazeNotice text={saved ? m.training_session_edit_saved() : undefined} />
      <SessionCard session={session} title={title} />
      {session.exercises.map((logged, index) => (
        <LoggedExerciseCard
          key={`${logged.exerciseId}-${index}`}
          logged={logged}
          name={exerciseNameOf(
            Option.fromUndefinedOr(catalog.find(({ id }) => id === logged.exerciseId)),
          )}
          onOpen={() => navigation.navigate("ExerciseDetail", { exerciseId: logged.exerciseId })}
          testID={`${TEST_ID}-exercise-${index + 1}`}
        />
      ))}
      <HazeNotice text={failure} />
      <ConfirmAction
        label={m.training_session_delete()}
        question={m.training_session_delete_question()}
        confirmLabel={m.training_remove_yes()}
        busy={removing.waiting}
        onConfirm={() => void confirmRemove()}
        testID={`${TEST_ID}-delete`}
      />
    </>
  );
};

type EditorPicking =
  | { readonly kind: "add" }
  | { readonly kind: "set"; readonly exerciseKey: number; readonly setKey: number };

const SessionEditor = ({
  session,
  title,
  catalog,
  onChanged,
  onSaved,
}: {
  readonly session: StrengthSession;
  readonly title: string;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onChanged: (changed: boolean) => void;
  readonly onSaved: (session: StrengthSession) => void;
}) => {
  const haptics = useHaptics();
  const [saving, save] = useAtom(updateStrengthSession, { mode: "promiseExit" });

  const { edit, isChanged, opened, toggle, open, complete, change } = useSessionEdit(() =>
    editOfSession(session, catalog),
  );

  const reportChanged = useEffectEvent(onChanged);

  useEffect(() => reportChanged(isChanged), [isChanged]);

  const [picking, setPicking] = useState<EditorPicking | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>(undefined);

  const refuse = (text: string) => {
    haptics.failure();
    setNotice(text);
  };

  const submit = async () => {
    const completed = complete();

    if (Option.isNone(completed)) {
      refuse(
        edit.exercises.length === 0
          ? m.training_session_edit_empty()
          : m.training_session_edit_incomplete(),
      );

      return;
    }

    setNotice(undefined);

    const exit = await save({
      id: session.id,
      day: session.day,
      startedAt: session.startedAt ?? undefined,
      endedAt: session.endedAt ?? undefined,
      note: Option.getOrUndefined(sessionNoteOf(edit.note)),
      perceivedExertion: Option.getOrUndefined(edit.perceivedExertion),
      exercises: completed.value,
    });

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onSaved(exit.value);
  };

  return (
    <View className="gap-4" testID={`${TEST_ID}-editor`}>
      <View className="gap-0.5">
        <Typography variant="title" accessibilityRole="header" className="text-ink-on-haze">
          {title}
        </Typography>
        <Typography variant="caption" numeric className="text-ink-on-haze opacity-90">
          {longDayLabel(session.day)}
        </Typography>
      </View>
      {edit.exercises.map((exercise, index) => (
        <ExerciseEditCard
          key={exercise.key}
          exercise={exercise}
          open={opened.has(exercise.key)}
          onToggle={() => toggle(exercise.key)}
          onChange={change}
          onReassignSet={(setKey) => setPicking({ kind: "set", exerciseKey: exercise.key, setKey })}
          testID={`${TEST_ID}-exercise-${index + 1}`}
        />
      ))}
      <QuietButton
        label={m.training_exercise_add()}
        onPress={() => setPicking({ kind: "add" })}
        testID={`${TEST_ID}-add-exercise`}
      />
      <SessionFeelingCard
        perceivedExertion={edit.perceivedExertion}
        note={edit.note}
        onPerceivedExertion={(perceivedExertion) =>
          change((current) => ({ ...current, perceivedExertion }))
        }
        onNote={(note) => change((current) => ({ ...current, note }))}
        disabled={saving.waiting}
        testID={TEST_ID}
      />
      <HazeNotice text={notice} />
      <PrimaryButton
        label={saving.waiting ? m.training_session_saving() : m.training_session_edit_save()}
        onPress={() => void submit()}
        disabled={saving.waiting}
        testID={`${TEST_ID}-save`}
      />
      <ExercisePickerSheet
        open={picking !== undefined}
        title={
          picking?.kind === "set" ? m.training_picker_title_reassign() : m.training_picker_title()
        }
        multiple={false}
        onPick={([exercise]) => {
          if (picking !== undefined && exercise !== undefined) {
            if (picking.kind === "add") {
              const last = edit.exercises.at(-1);

              open([
                last !== undefined && Option.exists(last.exercise, ({ id }) => id === exercise.id)
                  ? last.key
                  : edit.nextKey,
              ]);
              change(addEditedExercise(exercise));
            } else {
              change(reassignEditedSet(picking.exerciseKey, picking.setKey, exercise));
            }
          }

          setPicking(undefined);
        }}
        onClose={() => setPicking(undefined)}
      />
    </View>
  );
};

const HeaderButton = ({
  label,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}) => (
  <Pressable
    className="active:opacity-70"
    onPress={onPress}
    hitSlop={4}
    accessibilityRole="button"
    testID={testID}
  >
    <Glass radius={999} className="h-11 items-center justify-center px-4">
      <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">{label}</Text>
    </Glass>
  </Pressable>
);

type StrengthSessionDetailScreenProps = StaticScreenProps<{
  readonly sessionId: StrengthSessionId;
}>;

export const StrengthSessionDetailScreen = ({ route }: StrengthSessionDetailScreenProps) => {
  const sessionAtom = strengthSession(route.params.sessionId);
  const loaded = useAtomValue(sessionAtom);
  const retry = useAtomRefresh(sessionAtom);
  const catalog = useAtomValue(exercises);
  const retryCatalog = useAtomRefresh(exercises);
  const known = AsyncResult.getOrElse(useAtomValue(templates), () => noTemplates);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<StrengthSession | undefined>(undefined);
  const [changed, setChanged] = useState(false);
  const isLoaded = Option.isSome(AsyncResult.value(loaded));

  useUnsavedGuard(changed);

  const stopEditing = () => {
    setEditing(false);
    setChanged(false);
  };

  const toggleEditing = () => {
    if (changed) askToDiscardChanges(stopEditing);
    else setEditing(!editing);
  };

  return (
    <DetailLayout
      action={
        isLoaded ? (
          <HeaderButton
            label={editing ? m.training_cancel() : m.training_session_edit()}
            onPress={toggleEditing}
            testID={editing ? `${TEST_ID}-cancel` : `${TEST_ID}-edit`}
          />
        ) : undefined
      }
      testID={TEST_ID}
    >
      <Loaded result={catalog} onRetry={retryCatalog} placeholder={<PlannedWorkoutSkeleton />}>
        {(list) => (
          <Loaded result={loaded} onRetry={retry} placeholder={<PlannedWorkoutSkeleton />}>
            {(current) => {
              const session = saved ?? current;
              const title = sessionTitle(session, known);

              return editing ? (
                <SessionEditor
                  session={session}
                  title={title}
                  catalog={list}
                  onChanged={setChanged}
                  onSaved={(updated) => {
                    setSaved(updated);
                    stopEditing();
                  }}
                />
              ) : (
                <SessionView
                  session={session}
                  title={title}
                  catalog={list}
                  saved={saved !== undefined}
                />
              );
            }}
          </Loaded>
        )}
      </Loaded>
    </DetailLayout>
  );
};
