import { workoutDrafts } from "@body-os/client-runtime/training";
import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Equal, Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { SessionUpload } from "../api/session-uploads.ts";
import type { PendingSessionWrite } from "../api/training-sqlite.ts";
import {
  pendingSessionWrites,
  refreshSavedPlan,
  removePendingSession,
  showsSavedPlan,
} from "../api/training-storage.atoms.ts";
import { dayLabel, plural, weekdayLabel } from "../labels.ts";
import { doneSetCount } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { askToConfirm } from "./ask-to-confirm.ts";
import { failureReason, isRejection, uploadFailureReason } from "./training-failure.ts";

export const ActiveWorkoutBanner = ({
  draft,
  onResume,
}: {
  readonly draft: SessionDraft;
  readonly onResume: () => void;
}) => {
  const running = plural(doneSetCount(draft), {
    one: m.training_active_running_one,
    few: m.training_active_running_few,
    many: m.training_active_running_many,
  });

  return (
    <Pressable
      className="active:opacity-70"
      onPress={onResume}
      accessibilityRole="button"
      accessibilityLabel={`${running}, ${m.training_active_resume()}`}
      testID="training-resume"
    >
      <Glass radius={20} tone="ink" className="min-h-14 flex-row items-center gap-3 px-4 py-2.5">
        <Icon name="training" color={palette.inkOnHaze} size={22} />
        <View className="flex-1 gap-0.5">
          <Typography
            variant="label"
            numeric
            className="text-ink-on-haze"
            testID="training-resume-title"
          >
            {running}
          </Typography>
          <Typography
            variant="caption"
            className="text-ink-on-haze opacity-90"
            numberOfLines={1}
            testID="training-resume-workout"
          >
            {Option.getOrElse(draft.title, m.training_session_ad_hoc)}
          </Typography>
        </View>
        <Typography variant="label" className="text-ink-on-haze">
          {m.training_active_resume()}
        </Typography>
        <Icon name="forward" color={palette.inkOnHaze} size={14} />
      </Glass>
    </Pressable>
  );
};

const draftText = ({ draftReview }: StrengthSession) => {
  const issues = draftReview?.issues.length ?? 0;

  return issues === 0
    ? m.training_draft_ready()
    : plural(issues, {
        one: m.training_draft_issues_one,
        few: m.training_draft_issues_few,
        many: m.training_draft_issues_many,
      });
};

export const DraftsNotice = ({
  onOpenDraft,
}: {
  readonly onOpenDraft: (id: StrengthSessionId) => void;
}) => {
  const drafts = Option.getOrUndefined(AsyncResult.value(useAtomValue(workoutDrafts))) ?? [];

  if (drafts.length === 0) return undefined;

  return (
    <Glass radius={20} className="px-4 py-1.5">
      {drafts.map((draft) => (
        <Pressable
          key={draft.id}
          className="min-h-12 flex-row items-center gap-3 active:opacity-70"
          onPress={() => onOpenDraft(draft.id)}
          accessibilityRole="button"
          accessibilityLabel={`${draftText(draft)}, ${weekdayLabel(draft.day)}`}
          testID={`training-draft-${draft.id}`}
        >
          <Icon name="wristwatch" color={palette.inkOnHaze} size={20} />
          <View className="flex-1">
            <Typography
              variant="label"
              className="text-ink-on-haze"
              testID={`training-draft-${draft.id}-title`}
            >
              {draftText(draft)}
            </Typography>
            <Typography variant="caption" numeric className="text-ink-on-haze opacity-90">
              {weekdayLabel(draft.day)}
            </Typography>
          </View>
          <Icon name="forward" color={palette.inkOnHaze} size={14} />
        </Pressable>
      ))}
    </Glass>
  );
};

const isWriteOf = (upload: SessionUpload) =>
  SessionUpload.$match(upload, {
    Logged: () => () => false,
    Queued:
      ({ session }) =>
      (write: PendingSessionWrite) =>
        Equal.equals(write.session.startedAt, session.startedAt),
  });

const isRejected = ({ lastError }: PendingSessionWrite) => Option.exists(lastError, isRejection);

const WaitingNotice = ({ writes }: { readonly writes: ReadonlyArray<PendingSessionWrite> }) => {
  const lastError = Option.firstSomeOf(writes.map((write) => write.lastError));

  return (
    <Glass radius={20} className="flex-row items-start gap-3 px-4 py-3">
      <Icon name="wifiOff" color={palette.inkOnHaze} size={20} />
      <View className="flex-1 gap-0.5">
        <Typography variant="label" className="text-ink-on-haze" testID="training-pending">
          {plural(writes.length, {
            one: m.training_pending_one,
            few: m.training_pending_few,
            many: m.training_pending_many,
          })}
        </Typography>
        <Typography
          variant="caption"
          className="text-ink-on-haze opacity-90"
          testID="training-pending-reason"
        >
          {Option.match(lastError, {
            onNone: m.training_pending_waiting,
            onSome: (error) => m.training_pending_error({ reason: uploadFailureReason(error) }),
          })}
        </Typography>
      </View>
    </Glass>
  );
};

const HazeLink = ({
  label,
  onPress,
  disabled,
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly testID: string;
}) => (
  <Pressable
    className="min-h-11 justify-center self-start active:opacity-70 disabled:opacity-50"
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Typography variant="label" className="text-ink-on-haze underline">
      {label}
    </Typography>
  </Pressable>
);

const RejectedNotice = ({
  write: { seq, session, lastError },
}: {
  readonly write: PendingSessionWrite;
}) => {
  const haptics = useHaptics();
  const [removing, remove] = useAtom(removePendingSession, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const testID = `training-pending-rejected-${seq}`;
  const day = dayLabel(session.day);

  const removeFromPhone = async () => {
    setFailure(undefined);

    const exit = await remove(seq);

    if (Exit.isSuccess(exit)) {
      haptics.success();

      return;
    }

    haptics.failure();
    setFailure(m.training_save_failed({ reason: failureReason(exit.cause) }));
  };

  return (
    <Glass radius={20} className="flex-row items-start gap-3 px-4 pt-3 pb-1">
      <Icon name="alert" color={palette.inkOnHaze} size={20} />
      <View className="flex-1 gap-0.5">
        <Typography variant="label" className="text-ink-on-haze" testID={testID}>
          {m.training_pending_rejected_title()}
        </Typography>
        <Typography
          variant="caption"
          numeric
          className="text-ink-on-haze opacity-90"
          testID={`${testID}-reason`}
        >
          {failure ??
            m.training_pending_rejected({
              day,
              reason: uploadFailureReason(Option.getOrElse(lastError, () => "")),
            })}
        </Typography>
        <HazeLink
          label={m.training_pending_remove()}
          onPress={() =>
            askToConfirm({
              title: m.training_pending_remove_title(),
              body: m.training_pending_remove_body({ day }),
              confirmLabel: m.training_pending_remove(),
              cancelLabel: m.training_cancel(),
              onConfirm: () => void removeFromPhone(),
            })
          }
          disabled={removing.waiting}
          testID={`${testID}-remove`}
        />
      </View>
    </Glass>
  );
};

export const SavedPlanNote = () => {
  const shown = AsyncResult.getOrElse(useAtomValue(showsSavedPlan), () => false);
  const refresh = useAtomSet(refreshSavedPlan);

  if (!shown) return undefined;

  return (
    <View className="flex-row items-center gap-3">
      <Typography
        variant="caption"
        className="flex-1 text-ink-on-haze opacity-90"
        testID="training-saved-plan"
      >
        {m.training_saved_plan()}
      </Typography>
      <HazeLink
        label={m.training_saved_plan_refresh()}
        onPress={() => refresh()}
        disabled={false}
        testID="training-saved-plan-refresh"
      />
    </View>
  );
};

export const UploadNotices = ({ saved }: { readonly saved: SessionUpload | undefined }) => {
  const pending = useAtomValue(pendingSessionWrites);
  const writes = Option.getOrUndefined(AsyncResult.value(pending)) ?? [];
  const isSaved = saved === undefined ? () => false : isWriteOf(saved);
  const savedWrite = writes.find(isSaved);
  const savedFailed = savedWrite !== undefined && Option.isSome(savedWrite.lastError);
  const others = writes.filter((write) => savedFailed || !isSaved(write));

  const waiting = others.filter((write) => !isRejected(write));

  const isUploaded =
    saved !== undefined &&
    SessionUpload.$match(saved, {
      Logged: () => true,
      Queued: () => AsyncResult.isSuccess(pending) && !pending.waiting && savedWrite === undefined,
    });

  return (
    <>
      {saved === undefined || savedFailed ? undefined : (
        <Glass radius={20} className="px-4 py-3">
          <Typography variant="label" className="text-ink-on-haze" testID="training-saved">
            {isUploaded ? m.training_session_saved() : m.training_session_queued()}
          </Typography>
        </Glass>
      )}
      {waiting.length === 0 ? undefined : <WaitingNotice writes={waiting} />}
      {others.filter(isRejected).map((write) => (
        <RejectedNotice key={write.seq} write={write} />
      ))}
    </>
  );
};
