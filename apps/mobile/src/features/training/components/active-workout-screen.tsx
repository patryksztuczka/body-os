import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import type { PreviousPerformance } from "@body-os/domain/training/training-load";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { DateTime, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { localDayOf } from "../../../shared/local-now.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { activeSession, finishedSession } from "../api/active-session.atoms.ts";
import { secondsSince } from "../api/session-clock.atoms.ts";
import type { SessionUpload } from "../api/session-uploads.ts";
import { finishStrengthSession } from "../api/training-storage.atoms.ts";
import { clockText, plural } from "../labels.ts";
import {
  addExercise,
  addSet,
  adjustRestTimer,
  changeSet,
  clearRestTimer,
  confirmFilledSets,
  confirmSet,
  doneSetCount,
  moveExercise,
  newStrengthSessionFrom,
  removeExercise,
  removeSet,
  restAfterSet,
  setPerceivedExertion,
  setSessionNote,
  suggestionFor,
  unconfirmedFilledSetCount,
} from "../session-draft.ts";
import type { ExerciseDraft, SessionDraft, SetDraft } from "../session-draft.ts";
import { ActiveExerciseCard } from "./active-exercise-card.tsx";
import { ConfirmAction } from "./confirm-action.tsx";
import { ExercisePickerSheet } from "./exercise-picker-sheet.tsx";
import { GlassBackButton } from "./glass-back-button.tsx";
import { RestTimerBanner } from "./rest-timer-banner.tsx";
import { SessionFeelingCard } from "./session-feeling-card.tsx";
import { failureReason } from "./training-failure.ts";
import type { TrainingFailure } from "./training-failure.ts";

const ElapsedTime = ({ startedAt }: { readonly startedAt: DateTime.Utc }) => {
  const seconds = useAtomValue(secondsSince(DateTime.toEpochMillis(startedAt)));

  const elapsed = clockText(
    Math.max(
      0,
      AsyncResult.getOrElse(seconds, () => 0),
    ),
  );

  return (
    <Typography
      variant="title"
      numeric
      className="text-ink-on-haze"
      accessibilityRole="timer"
      accessibilityLabel={m.training_active_elapsed()}
      accessibilityValue={{ text: elapsed }}
      testID="training-session-elapsed"
    >
      {elapsed}
    </Typography>
  );
};

type UnconfirmedPanelProps = {
  readonly unconfirmed: number;
  readonly confirmed: number;
  readonly busy: boolean;
  readonly onConfirmAll: () => void;
  readonly onSaveConfirmed: () => void;
  readonly onBack: () => void;
};

const UnconfirmedPanel = ({
  unconfirmed,
  confirmed,
  busy,
  onConfirmAll,
  onSaveConfirmed,
  onBack,
}: UnconfirmedPanelProps) => (
  <Card testID="training-session-unconfirmed">
    <View className="gap-0.5">
      <Typography variant="title" testID="training-session-unconfirmed-count">
        {plural(unconfirmed, {
          one: m.training_session_unconfirmed_one,
          few: m.training_session_unconfirmed_few,
          many: m.training_session_unconfirmed_many,
        })}
      </Typography>
      <Typography variant="caption">{m.training_session_unconfirmed_hint()}</Typography>
    </View>
    <View className="gap-2">
      <PrimaryButton
        label={m.training_session_confirm_all()}
        onPress={onConfirmAll}
        disabled={busy}
        testID="training-session-confirm-all"
      />
      {confirmed === 0 ? undefined : (
        <QuietButton
          label={m.training_session_save_confirmed({ count: confirmed })}
          onPress={onSaveConfirmed}
          disabled={busy}
          testID="training-session-save-confirmed"
        />
      )}
      <QuietButton
        label={m.training_back()}
        onPress={onBack}
        disabled={busy}
        testID="training-session-unconfirmed-back"
      />
    </View>
  </Card>
);

type Finish = (session: NewStrengthSession) => Promise<Exit.Exit<SessionUpload, TrainingFailure>>;

const SessionFooter = ({
  draft,
  saving,
  onSave,
  onChange,
  onEnd,
}: {
  readonly draft: SessionDraft;
  readonly saving: boolean;
  readonly onSave: Finish;
  readonly onChange: (change: (draft: SessionDraft) => SessionDraft) => void;
  readonly onEnd: () => void;
}) => {
  const haptics = useHaptics();
  const setFinished = useAtomSet(finishedSession);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const unconfirmed = unconfirmedFilledSetCount(draft);

  const refuse = (text: string) => {
    haptics.failure();
    setNotice(text);
  };

  const finish = async (finished: SessionDraft) => {
    const session = newStrengthSessionFrom(
      finished,
      localDayOf(finished.startedAt),
      DateTime.nowUnsafe(),
    );

    if (Option.isNone(session)) {
      refuse(m.training_session_nothing_done());

      return;
    }

    setNotice(undefined);

    const exit = await onSave(session.value);

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    setFinished(Option.some(exit.value));
    onEnd();
  };

  const confirmAll = () => {
    onChange(confirmFilledSets);
    void finish(confirmFilledSets(draft));
  };

  return (
    <>
      <SessionFeelingCard
        perceivedExertion={draft.perceivedExertion}
        note={draft.note}
        onPerceivedExertion={(exertion) =>
          onChange((current) => setPerceivedExertion(current, exertion))
        }
        onNote={(note) => onChange((current) => setSessionNote(current, note))}
        disabled={saving}
        testID="training-session"
      />
      {notice === undefined ? undefined : (
        <Typography
          variant="body"
          className="text-ink-on-haze"
          accessibilityLiveRegion="polite"
          testID="training-session-notice"
        >
          {notice}
        </Typography>
      )}
      {checking && unconfirmed > 0 ? (
        <UnconfirmedPanel
          unconfirmed={unconfirmed}
          confirmed={doneSetCount(draft)}
          busy={saving}
          onConfirmAll={confirmAll}
          onSaveConfirmed={() => void finish(draft)}
          onBack={() => setChecking(false)}
        />
      ) : (
        <PrimaryButton
          label={saving ? m.training_session_saving() : m.training_session_finish()}
          onPress={() => {
            if (unconfirmed === 0) {
              void finish(draft);

              return;
            }

            haptics.selection();
            setNotice(undefined);
            setChecking(true);
          }}
          disabled={saving}
          testID="training-session-finish"
        />
      )}
      <ConfirmAction
        label={m.training_session_discard()}
        question={m.training_session_discard_question()}
        confirmLabel={m.training_session_discard_confirm()}
        busy={saving}
        onConfirm={onEnd}
        testID="training-session-discard"
      />
    </>
  );
};

const ActiveExercises = ({
  draft,
  disabled,
  onChange,
}: {
  readonly draft: SessionDraft;
  readonly disabled: boolean;
  readonly onChange: (change: (draft: SessionDraft) => SessionDraft) => void;
}) => {
  const haptics = useHaptics();
  const [refusedKey, setRefusedKey] = useState<Option.Option<number>>(Option.none());

  const confirm = (
    exercise: ExerciseDraft,
    index: number,
    set: SetDraft,
    previous: Option.Option<PreviousPerformance>,
  ) => {
    const next = confirmSet(draft, index, set.key, suggestionFor(previous, exercise, set));

    if (Option.isNone(next)) {
      haptics.failure();
      setRefusedKey(Option.some(set.key));

      return;
    }

    haptics.selection();
    setRefusedKey(Option.none());
    onChange(() =>
      set.done
        ? next.value
        : restAfterSet(next.value, exercise, DateTime.toEpochMillis(DateTime.nowUnsafe())),
    );
  };

  return draft.exercises.map((exercise, index) => (
    <ActiveExerciseCard
      key={exercise.key}
      templateId={draft.templateId}
      exercise={exercise}
      index={index}
      last={index === draft.exercises.length - 1}
      refusedKey={refusedKey}
      disabled={disabled}
      handlers={{
        onConfirm: (set, previous) => confirm(exercise, index, set, previous),
        onChange: (key, change) => {
          if (Option.contains(refusedKey, key)) setRefusedKey(Option.none());

          onChange((current) => changeSet(current, index, key, change));
        },
        onRemoveSet: (key) => onChange((current) => removeSet(current, index, key)),
        onAddSet: () => onChange((current) => addSet(current, index)),
        onMove: (offset) => {
          haptics.selection();
          onChange((current) => moveExercise(current, index, index + offset));
        },
        onRemove: () => {
          haptics.selection();
          onChange((current) => removeExercise(current, index));
        },
      }}
    />
  ));
};

const ActiveWorkoutLayout = ({
  title,
  timer,
  banner,
  children,
}: {
  readonly title: string;
  readonly timer: ReactNode;
  readonly banner: ReactNode;
  readonly children: ReactNode;
}) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  return (
    <HazeBackground variant="dusk">
      <StatusBar barStyle="light-content" />
      <View className="gap-3 px-5 pb-3" style={{ paddingTop: insets.top + 4 }}>
        <View className="min-h-11 flex-row items-center gap-3">
          <GlassBackButton
            icon="down"
            accessibilityLabel={m.training_active_minimize()}
            onPress={() => navigation.goBack()}
            testID="training-session-minimize"
          />
          <Typography
            variant="title"
            accessibilityRole="header"
            className="flex-1 text-ink-on-haze"
            numberOfLines={1}
            testID="training-session-title"
          >
            {title}
          </Typography>
          {timer}
        </View>
        {banner}
      </View>
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-5 pt-1"
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          testID="training-session"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </HazeBackground>
  );
};

type ActiveWorkoutScreenProps = StaticScreenProps<{ readonly startRefused: boolean } | undefined>;

export const ActiveWorkoutScreen = ({ route }: ActiveWorkoutScreenProps) => {
  const navigation = useNavigation();
  const [active, setActive] = useAtom(activeSession);
  const [finishing, finish] = useAtom(finishStrengthSession, { mode: "promiseExit" });
  const [shown, setShown] = useState(active);
  const [picking, setPicking] = useState(false);

  if (Option.isSome(active) && active !== shown) setShown(active);

  const change = (update: (draft: SessionDraft) => SessionDraft) => setActive(Option.map(update));

  return Option.match(shown, {
    onNone: () => (
      <ActiveWorkoutLayout title={m.tab_training()} timer={undefined} banner={undefined}>
        <Card testID="training-session-missing">
          <Typography variant="body">{m.training_active_missing()}</Typography>
        </Card>
      </ActiveWorkoutLayout>
    ),
    onSome: (draft) => (
      <ActiveWorkoutLayout
        title={Option.getOrElse(draft.title, m.training_session_ad_hoc)}
        timer={<ElapsedTime startedAt={draft.startedAt} />}
        banner={Option.match(
          Option.flatMap(active, ({ restTimerEndsAt }) => restTimerEndsAt),
          {
            onNone: () => undefined,
            onSome: (endsAt) => (
              <RestTimerBanner
                endsAt={endsAt}
                onAdjust={(seconds) => change((current) => adjustRestTimer(current, seconds))}
                onClear={() => change(clearRestTimer)}
              />
            ),
          },
        )}
      >
        <View className="gap-4" pointerEvents={Option.isSome(active) ? "auto" : "none"}>
          {route.params?.startRefused === true ? (
            <Card testID="training-session-start-refused">
              <Typography variant="body">{m.training_active_blocked()}</Typography>
            </Card>
          ) : undefined}
          {draft.exercises.length === 0 ? (
            <Card>
              <Typography variant="caption">{m.training_session_empty_exercises()}</Typography>
            </Card>
          ) : undefined}
          <ActiveExercises draft={draft} disabled={finishing.waiting} onChange={change} />
          <QuietButton
            label={m.training_exercise_add()}
            onPress={() => setPicking(true)}
            disabled={finishing.waiting}
            testID="training-session-add-exercise"
          />
          <SessionFooter
            draft={draft}
            saving={finishing.waiting}
            onSave={finish}
            onChange={change}
            onEnd={() => {
              setActive(Option.none());

              if (navigation.isFocused()) navigation.goBack();
            }}
          />
        </View>
        <ExercisePickerSheet
          open={picking}
          multiple={false}
          onPick={(picked) => {
            change((current) => picked.reduce(addExercise, current));
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      </ActiveWorkoutLayout>
    ),
  });
};
