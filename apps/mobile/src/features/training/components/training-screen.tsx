import { exercises, templates, weekTrainingLoad } from "@body-os/client-runtime/training";
import type { TrainingClientError } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { Template } from "@body-os/domain/training/template";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { DateTime, Equal, Match, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ReactNode } from "react";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { activeSession } from "../api/active-session.atoms.ts";
import { SessionUpload } from "../api/session-uploads.ts";
import { pendingSessionWrites } from "../api/training-storage.atoms.ts";
import { adHocSession, sessionFromTemplate } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { ActiveSession } from "./active-session.tsx";
import { RecoveryBanner } from "./recovery-banner.tsx";
import { TemplateSheet } from "./template-sheet.tsx";
import { TemplatesCard } from "./templates-card.tsx";
import { TemplatesSkeleton, TrainingSkeleton, WeeklyVolumeSkeleton } from "./training-skeleton.tsx";
import { WeeklyVolumeCard } from "./weekly-volume-card.tsx";

const TrainingUnavailable = ({
  reason,
  onRetry,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <Card testID="training-unavailable">
    <Typography variant="body">{m.training_unavailable({ reason })}</Typography>
    <View className="flex-row">
      <QuietButton label={m.training_retry()} onPress={onRetry} testID="training-retry" />
    </View>
  </Card>
);

const matchLoaded = <A,>(
  result: AsyncResult.AsyncResult<A, TrainingClientError>,
  onRetry: () => void,
  placeholder: ReactNode,
  onSuccess: (value: A) => ReactNode,
): ReactNode =>
  AsyncResult.matchWithError(result, {
    onInitial: () => placeholder,
    onError: Match.valueTags({
      UnauthorizedError: () => undefined,
      TrainingUnavailableError: ({ reason }) => (
        <TrainingUnavailable reason={reason} onRetry={onRetry} />
      ),
    }),
    onDefect: (defect) => <TrainingUnavailable reason={String(defect)} onRetry={onRetry} />,
    onSuccess: ({ value }) => onSuccess(value),
  });

const SavedNotice = ({ saved }: { readonly saved: SessionUpload }) => {
  const pending = useAtomValue(pendingSessionWrites);

  const isUploaded = SessionUpload.$match(saved, {
    Logged: () => true,
    Queued: ({ session }) =>
      AsyncResult.isSuccess(pending) &&
      !pending.waiting &&
      !pending.value.some((write) => Equal.equals(write.session.startedAt, session.startedAt)),
  });

  return (
    <Glass radius={20} className="px-4 py-3">
      <Typography variant="label" className="text-ink-on-haze" testID="training-saved">
        {isUploaded ? m.training_session_saved() : m.training_session_queued()}
      </Typography>
    </Glass>
  );
};

const TrainingHome = ({
  today,
  catalog,
  saved,
  onStart,
}: {
  readonly today: Day;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly saved: SessionUpload | undefined;
  readonly onStart: (draft: SessionDraft) => void;
}) => {
  const [creating, setCreating] = useState(false);
  const templateList = useAtomValue(templates);
  const retryTemplates = useAtomRefresh(templates);
  const load = useAtomValue(weekTrainingLoad(today));
  const retryLoad = useAtomRefresh(weekTrainingLoad(today));
  const known = AsyncResult.getOrElse(templateList, (): ReadonlyArray<Template> => []);

  return (
    <View className="gap-4">
      {saved === undefined ? undefined : <SavedNotice saved={saved} />}
      {matchLoaded(templateList, retryTemplates, <TemplatesSkeleton />, (list) => (
        <TemplatesCard
          templates={list}
          onStart={(template) =>
            onStart(sessionFromTemplate(template, catalog, DateTime.nowUnsafe()))
          }
          onStartAdHoc={() => onStart(adHocSession(DateTime.nowUnsafe()))}
          onNew={() => setCreating(true)}
        />
      ))}
      {matchLoaded(load, retryLoad, <WeeklyVolumeSkeleton />, (value) => (
        <WeeklyVolumeCard load={value} templates={known} />
      ))}
      <TemplateSheet catalog={catalog} open={creating} onClose={() => setCreating(false)} />
    </View>
  );
};

export const TrainingScreen = () => {
  const [draft, setDraft] = useAtom(activeSession);
  const [saved, setSaved] = useState<SessionUpload | undefined>(undefined);
  const today = dayOf(localNow());
  const catalog = useAtomValue(exercises);
  const retryCatalog = useAtomRefresh(exercises);

  return (
    <View className="gap-6" testID="training-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {m.tab_training()}
      </Typography>
      <RecoveryBanner today={today} />
      {matchLoaded(catalog, retryCatalog, <TrainingSkeleton />, (list) =>
        Option.match(draft, {
          onNone: () => (
            <TrainingHome
              today={today}
              catalog={list}
              saved={saved}
              onStart={(started) => {
                setSaved(undefined);
                setDraft(Option.some(started));
              }}
            />
          ),
          onSome: (session) => (
            <ActiveSession
              draft={session}
              catalog={list}
              onChange={(next) => setDraft(Option.some(next))}
              onDiscard={() => setDraft(Option.none())}
              onSaved={(upload) => {
                setSaved(upload);
                setDraft(Option.none());
              }}
            />
          ),
        }),
      )}
    </View>
  );
};
