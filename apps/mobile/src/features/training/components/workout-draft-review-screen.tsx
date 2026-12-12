import {
  confirmWorkoutDraft,
  exercises,
  removeStrengthSession,
  updateWorkoutDraft,
  workoutDrafts,
} from "@body-os/client-runtime/training";
import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type { WorkoutConfirmation } from "@body-os/domain/training/training-load";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel, sortDraftsNewestFirst } from "../calendar.ts";
import { draftIssuesLabel, exerciseNameOf, sessionTitle, weekdayLabel } from "../labels.ts";
import { sessionNoteOf } from "../session-draft.ts";
import {
  addEditedExercise,
  draftReviewOf,
  editOfDraft,
  exerciseIssueCount,
  matchEditedExercise,
  reassignEditedSet,
  skippedExercisesOf,
} from "../session-edit.ts";
import type { EditedExercise } from "../session-edit.ts";
import { askToDiscardChanges } from "./ask-to-confirm.ts";
import { ConfirmAction } from "./confirm-action.tsx";
import { ConfirmationSummary } from "./confirmation-summary.tsx";
import { Badge } from "./controls.tsx";
import { DetailLayout } from "./detail-layout.tsx";
import { ExerciseEditCard, WatchMatch } from "./exercise-edit-card.tsx";
import { ExercisePickerSheet } from "./exercise-picker-sheet.tsx";
import { Loaded } from "./loaded.tsx";
import { SessionFeelingCard } from "./session-feeling-card.tsx";
import { failureReason } from "./training-failure.ts";
import { PlannedWorkoutSkeleton } from "./training-skeleton.tsx";
import { useSessionEdit } from "./use-session-edit.ts";
import { useUnsavedGuard } from "./use-unsaved-guard.ts";

const TEST_ID = "training-draft-review";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
  queue: { gap: 8 },
});

const SectionTitle = ({ children }: { readonly children: string }) => (
  <Typography variant="title" accessibilityRole="header" className="pt-1 text-ink-on-haze">
    {children}
  </Typography>
);

const DraftQueue = ({
  drafts,
  activeId,
  onSelect,
}: {
  readonly drafts: ReadonlyArray<StrengthSession>;
  readonly activeId: StrengthSessionId;
  readonly onSelect: (draft: StrengthSession) => void;
}) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={styles.queue}
    accessibilityRole="tablist"
    accessibilityLabel={m.training_draft_queue_label()}
    testID="training-draft-queue"
  >
    {drafts.map((item) => {
      const active = item.id === activeId;
      const label = weekdayLabel(item.day);

      return (
        <Pressable
          key={item.id}
          className="min-h-11 justify-center active:opacity-80"
          onPress={() => onSelect(item)}
          accessibilityRole="tab"
          accessibilityLabel={label}
          aria-selected={active}
          testID={`training-draft-queue-${item.id}`}
        >
          {active ? (
            <View className="h-9 items-center justify-center rounded-full bg-surface-card px-3.5">
              <Text
                className="font-sans-medium text-[13px] leading-4 text-ink-primary"
                style={styles.numeric}
              >
                {label}
              </Text>
            </View>
          ) : (
            <Glass radius={999} className="h-9 items-center justify-center px-3.5">
              <Text
                className="font-sans-medium text-[13px] leading-4 text-ink-on-haze"
                style={styles.numeric}
              >
                {label}
              </Text>
            </Glass>
          )}
        </Pressable>
      );
    })}
  </ScrollView>
);

const SummaryCard = ({
  draft,
  issues,
}: {
  readonly draft: StrengthSession;
  readonly issues: number;
}) => {
  const title = sessionTitle(draft, []);

  return (
    <HeroCard className="gap-1.5">
      <Typography variant="caption" numeric>
        {longDayLabel(draft.day)}
      </Typography>
      <Typography variant="title" testID={`${TEST_ID}-title`}>
        {draft.plannedWorkoutId === null ? title : m.training_draft_planned({ title })}
      </Typography>
      <View className="flex-row flex-wrap gap-1.5">
        <Badge tone="quiet" label={m.training_draft_from_watch()} testID={`${TEST_ID}-source`} />
        {issues === 0 ? undefined : (
          <Badge tone="watch" label={draftIssuesLabel(issues)} testID={`${TEST_ID}-issues`} />
        )}
      </View>
      {issues === 0 ? (
        <Typography variant="caption" testID={`${TEST_ID}-ready`}>
          {m.training_draft_ready_hint()}
        </Typography>
      ) : undefined}
    </HeroCard>
  );
};

const SkippedCard = ({
  name,
  onAdd,
  onIgnore,
  testID,
}: {
  readonly name: string;
  readonly onAdd: (() => void) | undefined;
  readonly onIgnore: () => void;
  readonly testID: string;
}) => (
  <Card testID={testID}>
    <View className="gap-0.5">
      <Typography variant="label">{name}</Typography>
      <Typography variant="caption">{m.training_draft_skipped()}</Typography>
    </View>
    <View className="flex-row gap-2">
      {onAdd === undefined ? undefined : (
        <QuietButton
          label={m.training_draft_add_skipped()}
          onPress={onAdd}
          testID={`${testID}-add`}
        />
      )}
      <QuietButton
        label={m.training_draft_ignore_skipped()}
        onPress={onIgnore}
        testID={`${testID}-ignore`}
      />
    </View>
  </Card>
);

type DraftReviewProps = {
  readonly draft: StrengthSession;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onConfirmed: (confirmation: WorkoutConfirmation) => void;
  readonly onDiscarded: (leave: () => void) => void;
  readonly onUnsavedChange: (unsaved: boolean) => void;
};

type DraftPicking =
  | { readonly kind: "exercise"; readonly key: number }
  | { readonly kind: "set"; readonly exerciseKey: number; readonly setKey: number };

const DraftReview = ({
  draft,
  catalog,
  onConfirmed,
  onDiscarded,
  onUnsavedChange,
}: DraftReviewProps) => {
  const haptics = useHaptics();
  const [confirming, confirm] = useAtom(confirmWorkoutDraft, { mode: "promiseExit" });
  const [savingDraft, saveDraft] = useAtom(updateWorkoutDraft, { mode: "promiseExit" });
  const [discarding, discard] = useAtom(removeStrengthSession, { mode: "promiseExit" });

  const { edit, isChanged, opened, toggle, open, complete, change } = useSessionEdit(() =>
    editOfDraft(draft, catalog),
  );

  const [skippedAtFirst] = useState(() => skippedExercisesOf(draft));
  const [skipped, setSkipped] = useState(skippedAtFirst);
  const unsaved = isChanged || skipped.length < skippedAtFirst.length;
  const { leave } = useUnsavedGuard(unsaved);
  const [picking, setPicking] = useState<DraftPicking | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const busy = confirming.waiting || savingDraft.waiting || discarding.waiting;

  useEffect(() => {
    onUnsavedChange(unsaved);
  }, [onUnsavedChange, unsaved]);

  const issues = edit.exercises.reduce(
    (count, exercise) => count + exerciseIssueCount(exercise),
    skipped.length,
  );

  const refuse = (text: string) => {
    haptics.failure();
    setNotice(text);
  };

  const settleSkipped = (exerciseId: ExerciseId) => {
    haptics.selection();
    setSkipped((current) => current.filter((id) => id !== exerciseId));
  };

  const submit = async () => {
    const completed = complete();

    if (Option.isNone(completed)) {
      refuse(
        edit.exercises.length === 0 ? m.training_draft_empty() : m.training_draft_incomplete(),
      );

      return;
    }

    setNotice(undefined);

    const exit = await confirm({
      id: draft.id,
      exercises: completed.value,
      perceivedExertion: Option.getOrNull(edit.perceivedExertion),
      note: Option.getOrUndefined(sessionNoteOf(edit.note)),
    });

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onConfirmed(exit.value);
  };

  const saveForLater = async () => {
    setNotice(undefined);

    const exit = await saveDraft({
      id: draft.id,
      draftReview: draftReviewOf(edit, skipped),
      perceivedExertion: Option.getOrNull(edit.perceivedExertion),
      note: Option.getOrNull(sessionNoteOf(edit.note)),
    });

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    leave();
  };

  const dismiss = async () => {
    setNotice(undefined);

    const exit = await discard(draft.id);

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onDiscarded(leave);
  };

  const cardOf = (exercise: EditedExercise) => {
    const testID = `${TEST_ID}-exercise-${edit.exercises.indexOf(exercise) + 1}`;

    return (
      <ExerciseEditCard
        key={exercise.key}
        exercise={exercise}
        open={opened.has(exercise.key)}
        onToggle={() => toggle(exercise.key)}
        onChange={change}
        onReassignSet={(setKey) => setPicking({ kind: "set", exerciseKey: exercise.key, setKey })}
        testID={testID}
      >
        {exercise.detected ? (
          <WatchMatch
            exercise={exercise}
            catalog={catalog}
            onPick={() => setPicking({ kind: "exercise", key: exercise.key })}
            testID={testID}
          />
        ) : undefined}
      </ExerciseEditCard>
    );
  };

  const flagged = edit.exercises.filter((exercise) => exercise.flagged);
  const matched = edit.exercises.filter((exercise) => !exercise.flagged);

  return (
    <>
      <SummaryCard draft={draft} issues={issues} />
      {flagged.length + skipped.length === 0 ? undefined : (
        <View className="gap-3" testID={`${TEST_ID}-attention`}>
          <SectionTitle>{m.training_draft_issues_title()}</SectionTitle>
          {flagged.map(cardOf)}
          {skipped.map((exerciseId) => {
            const exercise = catalog.find(({ id }) => id === exerciseId);

            return (
              <SkippedCard
                key={exerciseId}
                name={exerciseNameOf(Option.fromUndefinedOr(exercise))}
                onAdd={
                  exercise === undefined
                    ? undefined
                    : () => {
                        const last = edit.exercises.at(-1);

                        open([
                          last !== undefined &&
                          Option.exists(last.exercise, ({ id }) => id === exercise.id)
                            ? last.key
                            : edit.nextKey,
                        ]);
                        change(addEditedExercise(exercise));
                        settleSkipped(exerciseId);
                      }
                }
                onIgnore={() => settleSkipped(exerciseId)}
                testID={`${TEST_ID}-skipped-${exerciseId}`}
              />
            );
          })}
        </View>
      )}
      {matched.length === 0 ? undefined : (
        <View className="gap-3" testID={`${TEST_ID}-matched`}>
          <SectionTitle>{m.training_plan_exercises()}</SectionTitle>
          {matched.map(cardOf)}
        </View>
      )}
      <SessionFeelingCard
        perceivedExertion={edit.perceivedExertion}
        note={edit.note}
        onPerceivedExertion={(perceivedExertion) =>
          change((current) => ({ ...current, perceivedExertion }))
        }
        onNote={(note) => change((current) => ({ ...current, note }))}
        disabled={busy}
        testID={TEST_ID}
      />
      {notice === undefined ? undefined : (
        <Typography
          variant="body"
          className="text-ink-on-haze"
          accessibilityLiveRegion="polite"
          testID={`${TEST_ID}-notice`}
        >
          {notice}
        </Typography>
      )}
      <PrimaryButton
        label={confirming.waiting ? m.training_draft_confirming() : m.training_draft_confirm()}
        onPress={() => void submit()}
        disabled={busy}
        testID={`${TEST_ID}-confirm`}
      />
      <QuietButton
        label={savingDraft.waiting ? m.training_draft_saving() : m.training_draft_save()}
        surface="card"
        onPress={() => void saveForLater()}
        disabled={busy}
        testID={`${TEST_ID}-save-draft`}
      />
      <ConfirmAction
        label={m.training_draft_discard()}
        question={m.training_draft_discard_question()}
        confirmLabel={m.training_session_discard_confirm()}
        busy={busy}
        onConfirm={() => void dismiss()}
        testID={`${TEST_ID}-discard`}
      />
      <ExercisePickerSheet
        open={picking !== undefined}
        title={
          picking?.kind === "set"
            ? m.training_picker_title_reassign()
            : m.training_picker_title_pick()
        }
        multiple={false}
        onPick={([exercise]) => {
          if (picking !== undefined && exercise !== undefined) {
            change(
              picking.kind === "exercise"
                ? matchEditedExercise(picking.key, exercise)
                : reassignEditedSet(picking.exerciseKey, picking.setKey, exercise),
            );
          }

          setPicking(undefined);
        }}
        onClose={() => setPicking(undefined)}
      />
    </>
  );
};

type WorkoutDraftReviewScreenProps = StaticScreenProps<{ readonly draftId: StrengthSessionId }>;

export const WorkoutDraftReviewScreen = ({ route }: WorkoutDraftReviewScreenProps) => {
  const navigation = useNavigation();
  const haptics = useHaptics();
  const catalog = useAtomValue(exercises);
  const retryCatalog = useAtomRefresh(exercises);
  const drafts = useAtomValue(workoutDrafts);
  const retryDrafts = useAtomRefresh(workoutDrafts);
  const [activeId, setActiveId] = useState<StrengthSessionId>(route.params.draftId);
  const [opened, setOpened] = useState<StrengthSession | undefined>(undefined);
  const [confirmation, setConfirmation] = useState<WorkoutConfirmation | undefined>(undefined);
  const [hasUnsaved, setHasUnsaved] = useState(false);

  const sortedDrafts = sortDraftsNewestFirst(
    Option.getOrUndefined(AsyncResult.value(drafts)) ?? [],
  );

  const listed = sortedDrafts.find(({ id }) => id === activeId);

  if (opened?.id !== activeId && listed !== undefined) setOpened(listed);

  const openDraft = (next: StrengthSession) => {
    setConfirmation(undefined);
    setHasUnsaved(false);
    setActiveId(next.id);
    setOpened(next);
  };

  const switchTo = (next: StrengthSession) => {
    if (next.id === activeId) return;

    haptics.selection();

    if (hasUnsaved) {
      askToDiscardChanges(() => openDraft(next));

      return;
    }

    openDraft(next);
  };

  const remaining =
    confirmation === undefined
      ? []
      : sortedDrafts.filter(({ id }) => id !== confirmation.strengthSession.id);

  const [nextDraft] = remaining;

  return (
    <DetailLayout testID={TEST_ID}>
      <Typography
        variant="title"
        accessibilityRole="header"
        className="text-[28px] leading-[34px] text-ink-on-haze"
      >
        {confirmation === undefined ? m.training_draft_title() : m.training_confirmation_title()}
      </Typography>
      {confirmation === undefined && sortedDrafts.length > 1 ? (
        <DraftQueue drafts={sortedDrafts} activeId={activeId} onSelect={switchTo} />
      ) : undefined}
      <Loaded result={catalog} onRetry={retryCatalog} placeholder={<PlannedWorkoutSkeleton />}>
        {(known) =>
          confirmation === undefined ? (
            <Loaded result={drafts} onRetry={retryDrafts} placeholder={<PlannedWorkoutSkeleton />}>
              {() => {
                if (opened !== undefined) {
                  return (
                    <DraftReview
                      key={opened.id}
                      draft={opened}
                      catalog={known}
                      onConfirmed={(result) => {
                        setHasUnsaved(false);
                        setConfirmation(result);
                      }}
                      onDiscarded={(leave) => {
                        const next = sortedDrafts.find(({ id }) => id !== opened.id);

                        if (next !== undefined) openDraft(next);
                        else leave();
                      }}
                      onUnsavedChange={setHasUnsaved}
                    />
                  );
                }

                if (drafts.waiting) return <PlannedWorkoutSkeleton />;

                return (
                  <Card testID={`${TEST_ID}-missing`}>
                    <Typography variant="body">{m.training_draft_missing()}</Typography>
                  </Card>
                );
              }}
            </Loaded>
          ) : (
            <ConfirmationSummary
              confirmation={confirmation}
              catalog={known}
              remainingDrafts={remaining.length}
              onNextDraft={nextDraft === undefined ? undefined : () => openDraft(nextDraft)}
              onDone={() => navigation.goBack()}
            />
          )
        }
      </Loaded>
    </DetailLayout>
  );
};
