import { exercises, templates } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { Template } from "@body-os/domain/training/template";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { activeSession } from "../api/active-session.atoms.ts";
import type { SessionUpload } from "../api/session-uploads.ts";
import { sessionFromTemplate } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { ActiveSession } from "./active-session.tsx";
import { CalendarTab } from "./calendar-tab.tsx";
import { ExercisesTab } from "./exercises-tab.tsx";
import { GarminSyncSheet } from "./garmin-sync-sheet.tsx";
import { Loaded } from "./loaded.tsx";
import { DraftsNotice, UploadNotices } from "./notices.tsx";
import { PlanWorkoutSheet } from "./plan-workout-sheet.tsx";
import type { OpenSession } from "./recent-sessions-card.tsx";
import { RecoveryBanner } from "./recovery-banner.tsx";
import { TemplatesTab } from "./templates-tab.tsx";
import { TemplatesSkeleton, TrainingSkeleton } from "./training-skeleton.tsx";

type TrainingTab = "calendar" | "templates" | "exercises";

type Planning = {
  readonly open: boolean;
  readonly day: Day;
  readonly template: Option.Option<Template>;
};

const noTemplates: ReadonlyArray<Template> = [];

type TrainingHomeProps = {
  readonly today: Day;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onStart: (draft: SessionDraft) => void;
  readonly onOpenSession: OpenSession | undefined;
};

const TrainingHome = ({ today, catalog, onStart, onOpenSession }: TrainingHomeProps) => {
  const haptics = useHaptics();
  const navigation = useNavigation();
  const [tab, setTab] = useState<TrainingTab>("calendar");
  const [selectedDay, setSelectedDay] = useState(today);

  const [planning, setPlanning] = useState<Planning>({
    open: false,
    day: today,
    template: Option.none(),
  });

  const templateList = useAtomValue(templates);
  const retryTemplates = useAtomRefresh(templates);
  const known = Option.getOrElse(AsyncResult.value(templateList), () => noTemplates);

  const plan = (day: Day, template: Option.Option<Template>) =>
    setPlanning({ open: true, day: day < today ? today : day, template });

  return (
    <View className="gap-4">
      <GlassSegmentedControl
        segments={[
          { key: "calendar", label: m.training_tab_calendar() },
          { key: "templates", label: m.training_tab_templates() },
          { key: "exercises", label: m.training_tab_exercises() },
        ]}
        selected={tab}
        onSelect={(next) => {
          haptics.selection();
          setTab(next);
        }}
        testID="training-tabs"
      />
      {tab === "calendar" ? (
        <CalendarTab
          today={today}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          catalog={catalog}
          templates={known}
          onStart={onStart}
          onPlan={(day) => plan(day, Option.none())}
          onOpenSession={onOpenSession}
        />
      ) : undefined}
      {tab === "templates" ? (
        <Loaded result={templateList} onRetry={retryTemplates} placeholder={<TemplatesSkeleton />}>
          {(list) => (
            <TemplatesTab
              templates={list}
              catalog={catalog}
              onStart={(template) =>
                onStart(sessionFromTemplate(template, catalog, DateTime.nowUnsafe()))
              }
              onPlan={(template) => plan(selectedDay, Option.some(template))}
            />
          )}
        </Loaded>
      ) : undefined}
      {tab === "exercises" ? (
        <ExercisesTab
          onOpenExercise={({ id }) => navigation.navigate("ExerciseDetail", { exerciseId: id })}
        />
      ) : undefined}
      <PlanWorkoutSheet
        open={planning.open}
        day={planning.day}
        today={today}
        template={planning.template}
        templates={known}
        catalog={catalog}
        onPlanned={(day) => {
          setPlanning({ ...planning, open: false });
          setSelectedDay(day);
          setTab("calendar");
        }}
        onClose={() => setPlanning({ ...planning, open: false })}
      />
    </View>
  );
};

const WatchButton = ({ onPress }: { readonly onPress: () => void }) => (
  <Pressable
    className="active:opacity-70"
    onPress={onPress}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityLabel={m.training_sync_open()}
    testID="training-sync-open"
  >
    <Glass radius={999} className="h-11 flex-row items-center gap-2 px-4">
      <Icon name="wristwatch" color={palette.inkOnHaze} size={18} />
      <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">
        {m.training_watch()}
      </Text>
    </Glass>
  </Pressable>
);

type TrainingScreenProps = { readonly onOpenSession?: OpenSession };

export const TrainingScreen = ({ onOpenSession }: TrainingScreenProps) => {
  const navigation = useNavigation();
  const [draft, setDraft] = useAtom(activeSession);
  const [saved, setSaved] = useState<SessionUpload | undefined>(undefined);
  const [syncing, setSyncing] = useState(false);
  const today = dayOf(localNow());
  const catalog = useAtomValue(exercises);
  const retryCatalog = useAtomRefresh(exercises);
  const resting = Option.isNone(draft);

  return (
    <View className="gap-4" testID="training-screen">
      <View className="flex-row items-center justify-between gap-3 pr-14">
        <Typography variant="display" accessibilityRole="header" className="shrink">
          {m.tab_training()}
        </Typography>
        <View className="-mt-2">
          <WatchButton onPress={() => setSyncing(true)} />
        </View>
      </View>
      <RecoveryBanner today={today} adjustable={resting} />
      {resting ? (
        <>
          <DraftsNotice
            onOpenDraft={(draftId) => navigation.navigate("WorkoutDraftReview", { draftId })}
          />
          <UploadNotices saved={saved} />
        </>
      ) : undefined}
      <Loaded result={catalog} onRetry={retryCatalog} placeholder={<TrainingSkeleton />}>
        {(list) =>
          Option.match(draft, {
            onNone: () => (
              <TrainingHome
                today={today}
                catalog={list}
                onStart={(started) => {
                  setSaved(undefined);
                  setDraft(Option.some(started));
                }}
                onOpenSession={onOpenSession}
              />
            ),
            onSome: (session) => (
              <ActiveSession
                draft={session}
                onChange={(next) => setDraft(Option.some(next))}
                onDiscard={() => setDraft(Option.none())}
                onSaved={(upload) => {
                  setSaved(upload);
                  setDraft(Option.none());
                }}
              />
            ),
          })
        }
      </Loaded>
      <GarminSyncSheet open={syncing} today={today} onClose={() => setSyncing(false)} />
    </View>
  );
};
