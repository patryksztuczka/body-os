import { exercises, templates, workoutDrafts } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { Template } from "@body-os/domain/training/template";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { useScrollTabToTop } from "../../../shared/ui/tab-scroll.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { activeSession, finishedSession } from "../api/active-session.atoms.ts";
import { sessionFromTemplate } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";
import { AdHocStart } from "./ad-hoc-start.tsx";
import { CalendarTab } from "./calendar-tab.tsx";
import { ExercisesTab } from "./exercises-tab.tsx";
import { GarminSyncSheet } from "./garmin-sync-sheet.tsx";
import { Loaded } from "./loaded.tsx";
import { ActiveWorkoutBanner, SavedPlanNote, UploadNotices } from "./notices.tsx";
import { PlanWorkoutSheet } from "./plan-workout-sheet.tsx";
import { RecoveryBanner } from "./recovery-banner.tsx";
import { TemplatesTab } from "./templates-tab.tsx";
import { TemplatesSkeleton, TrainingSkeleton } from "./training-skeleton.tsx";

type TrainingTab = "calendar" | "library";

type Planning = {
  readonly open: boolean;
  readonly day: Day;
  readonly template: Option.Option<Template>;
};

const noTemplates: ReadonlyArray<Template> = [];

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
  draftBadge: { backgroundColor: "#f59e0b" },
});

type TrainingHomeProps = {
  readonly today: Day;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onStart: (draft: SessionDraft) => void;
};

const TrainingHome = ({ today, catalog, onStart }: TrainingHomeProps) => {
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
          { key: "library", label: m.training_tab_library() },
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
          onOpenSession={(sessionId) => navigation.navigate("StrengthSessionDetail", { sessionId })}
          onOpenDraft={(draftId) => navigation.navigate("WorkoutDraftReview", { draftId })}
        />
      ) : undefined}
      {tab === "library" ? (
        <View className="gap-4" testID="training-library">
          <Loaded
            result={templateList}
            onRetry={retryTemplates}
            placeholder={<TemplatesSkeleton />}
          >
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
          <ExercisesTab
            onOpenExercise={({ id }) => navigation.navigate("ExerciseDetail", { exerciseId: id })}
          />
        </View>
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

const WatchButton = ({ onPress }: { readonly onPress: () => void }) => {
  const count = Option.getOrUndefined(AsyncResult.value(useAtomValue(workoutDrafts)))?.length ?? 0;

  return (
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
        {count > 0 ? (
          <View
            className="h-5 min-w-5 items-center justify-center rounded-full px-1.5"
            style={styles.draftBadge}
          >
            <Text
              className="font-sans-semibold text-[11px] leading-4 text-ink-primary"
              style={styles.numeric}
              testID="training-sync-draft-count"
            >
              {count}
            </Text>
          </View>
        ) : undefined}
      </Glass>
    </Pressable>
  );
};

export const TrainingScreen = () => {
  const navigation = useNavigation();
  const haptics = useHaptics();
  const scrollToTop = useScrollTabToTop();
  const [active, setActive] = useAtom(activeSession);
  const [finished, setFinished] = useAtom(finishedSession);
  const [syncing, setSyncing] = useState(false);
  const today = dayOf(localNow());
  const catalog = useAtomValue(exercises);
  const retryCatalog = useAtomRefresh(exercises);

  const start = (draft: SessionDraft) => {
    scrollToTop();

    if (Option.isSome(active)) {
      haptics.failure();
      navigation.navigate("ActiveWorkout", { startRefused: true });

      return;
    }

    setFinished(Option.none());
    setActive(Option.some(draft));
    navigation.navigate("ActiveWorkout");
  };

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
      <RecoveryBanner today={today} adjustable={Option.isNone(active)} />
      {Option.match(active, {
        onNone: () => undefined,
        onSome: (draft) => (
          <ActiveWorkoutBanner
            draft={draft}
            onResume={() => navigation.navigate("ActiveWorkout")}
          />
        ),
      })}
      <UploadNotices saved={Option.getOrUndefined(finished)} />
      <SavedPlanNote />
      <Loaded result={catalog} onRetry={retryCatalog} placeholder={<TrainingSkeleton />}>
        {(list) => <TrainingHome today={today} catalog={list} onStart={start} />}
      </Loaded>
      {Option.isNone(AsyncResult.value(catalog)) ? <AdHocStart onStart={start} /> : undefined}
      <GarminSyncSheet open={syncing} today={today} onClose={() => setSyncing(false)} />
    </View>
  );
};
