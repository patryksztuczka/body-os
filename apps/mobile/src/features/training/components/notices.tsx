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
import { sortDraftsNewestFirst } from "../calendar.ts";
import { dayLabel, draftIssuesLabel, plural, weekdayLabel } from "../labels.ts";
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

const SHOWN_DRAFT_DATES = 3;

const inboxSubtitleOf = (sorted: ReadonlyArray<StrengthSession>) => {
  const [first] = sorted;

  if (first === undefined) return "";

  if (sorted.length === 1) {
    const issues = first.draftReview?.issues.length ?? 0;

    return m.training_drafts_inbox_single({
      day: weekdayLabel(first.day),
      status: issues === 0 ? m.training_drafts_inbox_ready() : draftIssuesLabel(issues),
    });
  }

  const shown = sorted
    .slice(0, SHOWN_DRAFT_DATES)
    .map(({ day }) => dayLabel(day))
    .join(", ");

  const rest = sorted.length - SHOWN_DRAFT_DATES;

  return m.training_drafts_inbox_many_dates({
    dates: rest > 0 ? `${shown} +${rest}` : shown,
  });
};

export const DraftsNotice = ({
  onOpenDraft,
}: {
  readonly onOpenDraft: (id: StrengthSessionId) => void;
}) => {
  const drafts = Option.getOrUndefined(AsyncResult.value(useAtomValue(workoutDrafts))) ?? [];
  const sorted = sortDraftsNewestFirst(drafts);
  const [first] = sorted;

  if (first === undefined) return undefined;

  const title = plural(sorted.length, {
    one: m.training_drafts_inbox_one,
    few: m.training_drafts_inbox_few,
    many: m.training_drafts_inbox_many,
  });

  const subtitle = inboxSubtitleOf(sorted);

  return (
    <Pressable
      className="active:opacity-75"
      onPress={() => onOpenDraft(first.id)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
      testID="training-drafts-inbox"
    >
      <Glass radius={20} className="min-h-14 flex-row items-center gap-3 px-3.5 py-2.5">
        <View
          className="size-9 items-center justify-center rounded-[14px]"
          style={{
            backgroundColor: "rgba(245, 158, 11, 0.28)",
            borderWidth: 1,
            borderColor: "rgba(253, 230, 138, 0.55)",
          }}
        >
          <Icon name="wristwatch" color="#fef08a" size={18} />
        </View>
        <View className="flex-1 gap-0.5">
          <Typography
            variant="label"
            numeric
            className="text-ink-on-haze"
            testID="training-drafts-inbox-title"
          >
            {title}
          </Typography>
          <Typography
            variant="caption"
            numeric
            className="text-ink-on-haze opacity-90"
            numberOfLines={1}
            testID="training-drafts-inbox-subtitle"
          >
            {subtitle}
          </Typography>
        </View>
        <Icon name="forward" color={palette.inkOnHaze} size={14} />
      </Glass>
    </Pressable>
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
