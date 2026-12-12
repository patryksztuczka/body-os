import type { Day } from "@body-os/domain/telemetry/day";
import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type { Template } from "@body-os/domain/training/template";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel } from "../calendar.ts";
import { draftIssuesLabel, plural, sessionTitle, workingSetsOf } from "../labels.ts";
import { Badge } from "./controls.tsx";

export const DayDraftCard = ({
  draft,
  onOpen,
}: {
  readonly draft: StrengthSession;
  readonly onOpen: () => void;
}) => {
  const detectedExercises = draft.draftReview?.detectedExercises ?? [];

  const detectedSetCount = detectedExercises.reduce(
    (sum, exercise) => sum + exercise.sets.length,
    0,
  );

  const issues = draft.draftReview?.issues.length ?? 0;

  return (
    <HeroCard className="gap-3" testID={`training-day-draft-${draft.id}`}>
      <View className="gap-1.5">
        <Typography variant="caption" numeric>
          {longDayLabel(draft.day)}
        </Typography>
        <Typography variant="title" testID={`training-day-draft-${draft.id}-title`}>
          {draft.titleSnapshot ?? m.training_draft_title()}
        </Typography>
        <View className="flex-row flex-wrap gap-1.5">
          <Badge tone="quiet" label={m.training_draft_from_watch()} />
          {issues > 0 ? (
            <Badge tone="watch" label={draftIssuesLabel(issues)} />
          ) : (
            <Badge tone="ok" label={m.training_draft_ready_short()} />
          )}
        </View>
        {detectedExercises.length > 0 ? (
          <Typography variant="caption" numeric>
            {m.training_template_summary({
              exercises: detectedExercises.length,
              sets: detectedSetCount,
            })}
          </Typography>
        ) : undefined}
      </View>
      <PrimaryButton
        label={m.training_day_draft_open()}
        onPress={onOpen}
        testID={`training-day-draft-${draft.id}-open`}
      />
    </HeroCard>
  );
};

export const DaySessionCard = ({
  session,
  templates,
  onOpen,
}: {
  readonly session: StrengthSession;
  readonly templates: ReadonlyArray<Template>;
  readonly onOpen: () => void;
}) => (
  <HeroCard className="gap-3" testID={`training-day-session-${session.id}`}>
    <View className="gap-1.5">
      <Typography variant="caption" numeric>
        {longDayLabel(session.day)}
      </Typography>
      <Typography variant="title" testID={`training-day-session-${session.id}-title`}>
        {sessionTitle(session, templates)}
      </Typography>
      <View className="flex-row flex-wrap gap-1.5">
        <Badge tone="ok" label={m.training_mark_confirmed()} />
        {session.perceivedExertion === null ? undefined : (
          <Badge tone="quiet" label={m.training_recent_rpe({ rpe: session.perceivedExertion })} />
        )}
      </View>
      <Typography variant="caption" numeric>
        {m.training_recent_summary({
          exercises: session.exercises.length,
          sets: workingSetsOf(session),
        })}
      </Typography>
    </View>
    <QuietButton
      label={m.training_day_session_open()}
      onPress={onOpen}
      testID={`training-day-session-${session.id}-open`}
    />
  </HeroCard>
);

export const EmptyDayCard = ({
  day,
  onStart,
  onPlan,
}: {
  readonly day: Day;
  readonly onStart: () => void;
  readonly onPlan: () => void;
}) => (
  <HeroCard className="gap-3" testID="training-day-empty">
    <View className="gap-1.5">
      <Typography variant="caption" numeric>
        {longDayLabel(day)}
      </Typography>
      <Typography variant="title">{m.training_day_empty_title()}</Typography>
      <Typography variant="caption">{m.training_day_empty_hint()}</Typography>
    </View>
    <View className="flex-row gap-2" testID="training-day-actions">
      <View className="flex-1">
        <PrimaryButton
          label={m.training_ad_hoc_start()}
          onPress={onStart}
          testID="training-ad-hoc-start"
        />
      </View>
      <QuietButton
        label={m.training_day_plan_short()}
        onPress={onPlan}
        testID="training-day-plan"
      />
    </View>
  </HeroCard>
);

const HazeActionPill = ({
  label,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}) => (
  <Pressable
    className="flex-1 active:opacity-75"
    onPress={onPress}
    accessibilityRole="button"
    testID={testID}
  >
    <Glass radius={999} className="min-h-11 items-center justify-center px-4 py-2.5">
      <Text className="font-sans-medium text-center text-[14px] leading-5 text-ink-on-haze">
        {label}
      </Text>
    </Glass>
  </Pressable>
);

export const DaySecondaryActions = ({
  hasPlan,
  onPlan,
  onStart,
}: {
  readonly hasPlan: boolean;
  readonly onPlan: () => void;
  readonly onStart: () => void;
}) => (
  <View className="flex-row gap-2" testID="training-day-actions">
    <HazeActionPill
      label={hasPlan ? m.training_day_plan_another() : m.training_day_plan()}
      onPress={onPlan}
      testID="training-day-plan"
    />
    <HazeActionPill
      label={m.training_ad_hoc_start()}
      onPress={onStart}
      testID="training-ad-hoc-start"
    />
  </View>
);

export const WeekEmptyNotice = ({
  drafts,
  onOpenDraft,
}: {
  readonly drafts: ReadonlyArray<StrengthSession>;
  readonly onOpenDraft: (draftId: StrengthSessionId) => void;
}) => {
  const [first] = drafts;

  if (first === undefined) {
    return (
      <View testID="training-volume">
        <Glass radius={20} className="px-4 py-3">
          <Typography
            variant="caption"
            className="text-ink-on-haze opacity-90"
            testID="training-volume-empty"
          >
            {m.training_volume_empty()}
          </Typography>
        </Glass>
      </View>
    );
  }

  return (
    <View testID="training-volume">
      <Pressable
        className="active:opacity-75"
        onPress={() => onOpenDraft(first.id)}
        accessibilityRole="button"
        testID="training-week-empty-drafts"
      >
        <Glass radius={20} className="min-h-12 flex-row items-center gap-2 px-4 py-3">
          <Typography
            variant="caption"
            numeric
            className="flex-1 text-ink-on-haze opacity-90"
            testID="training-volume-empty"
          >
            {plural(drafts.length, {
              one: m.training_volume_empty_drafts_one,
              few: m.training_volume_empty_drafts_few,
              many: m.training_volume_empty_drafts_many,
            })}
          </Typography>
          <Icon name="forward" color={palette.inkOnHaze} size={14} />
        </Glass>
      </Pressable>
    </View>
  );
};
