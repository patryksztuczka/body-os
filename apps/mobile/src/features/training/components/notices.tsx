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
import { plural, weekdayLabel } from "../labels.ts";
import { uploadFailureReason } from "./training-failure.ts";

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

const PendingNotice = ({ writes }: { readonly writes: ReadonlyArray<PendingSessionWrite> }) => {
  const lastError = Option.firstSomeOf(writes.map((write) => write.lastError));

  return (
    <Glass radius={20} className="px-4 py-3">
      <View className="flex-row items-start gap-3">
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
