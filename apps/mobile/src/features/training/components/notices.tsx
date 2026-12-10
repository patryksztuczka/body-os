import { workoutDrafts } from "@body-os/client-runtime/training";
import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { useAtomValue } from "@effect/atom-react";
import { Equal, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { SessionUpload } from "../api/session-uploads.ts";
import type { PendingSessionWrite } from "../api/training-sqlite.ts";
import { pendingSessionWrites } from "../api/training-storage.atoms.ts";
import { dayLabel, plural, weekdayLabel } from "../labels.ts";
import { doneSetCount } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { isRejection, uploadFailureReason } from "./training-failure.ts";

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

const lastErrorsOf = (writes: ReadonlyArray<PendingSessionWrite>) =>
  writes.flatMap(({ seq, session, lastError }) =>
    Option.toArray(Option.map(lastError, (error) => ({ seq, day: session.day, error }))),
  );

const PendingNotice = ({ writes }: { readonly writes: ReadonlyArray<PendingSessionWrite> }) => {
  const failures = lastErrorsOf(writes);
  const rejected = failures.filter(({ error }) => isRejection(error));
  const unsent = failures.find(({ error }) => !isRejection(error));

  return (
    <Glass radius={20} className="gap-2 px-4 py-3">
      <View className="flex-row items-start gap-3">
        <Icon
          name={rejected.length === writes.length ? "alert" : "wifiOff"}
          color={palette.inkOnHaze}
          size={20}
        />
        <View className="flex-1 gap-0.5">
          <Typography variant="label" className="text-ink-on-haze" testID="training-pending">
            {plural(writes.length, {
              one: m.training_pending_one,
              few: m.training_pending_few,
              many: m.training_pending_many,
            })}
          </Typography>
          {rejected.length === writes.length ? undefined : (
            <Typography
              variant="caption"
              className="text-ink-on-haze opacity-90"
              testID="training-pending-reason"
            >
              {unsent === undefined
                ? m.training_pending_waiting()
                : m.training_pending_error({ reason: uploadFailureReason(unsent.error) })}
            </Typography>
          )}
          {rejected.map(({ seq, day, error }) => (
            <Typography
              key={seq}
              variant="caption"
              numeric
              className="text-ink-on-haze"
              testID={`training-pending-rejected-${seq}`}
            >
              {m.training_pending_rejected({
                day: dayLabel(day),
                reason: uploadFailureReason(error),
              })}
            </Typography>
          ))}
        </View>
      </View>
    </Glass>
  );
};

export const UploadNotices = ({ saved }: { readonly saved: SessionUpload | undefined }) => {
  const pending = useAtomValue(pendingSessionWrites);
  const writes = Option.getOrUndefined(AsyncResult.value(pending)) ?? [];
  const isSaved = saved === undefined ? () => false : isWriteOf(saved);
  const savedWrite = writes.find(isSaved);
  const savedFailed = savedWrite !== undefined && Option.isSome(savedWrite.lastError);
  const others = writes.filter((write) => savedFailed || !isSaved(write));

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
      {others.length === 0 ? undefined : <PendingNotice writes={others} />}
    </>
  );
};
