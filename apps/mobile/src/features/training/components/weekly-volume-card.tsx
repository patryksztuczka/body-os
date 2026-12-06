import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { Template } from "@body-os/domain/training/template";
import type { MuscleGroupVolume, TrainingLoad } from "@body-os/domain/training/training-load";
import { Array as Arr, Order } from "effect";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { dayLabel, muscleGroupLabel, weekdayLabel, workingSetsText } from "../labels.ts";

const RECENT_SESSIONS = 5;

const byWorkingSetsDescending = Order.flip(
  Order.mapInput(Order.Number, (entry: MuscleGroupVolume) => entry.workingSets),
);

const MIN_SCALE_SETS = 10;

const workingSetsOf = (session: StrengthSession) =>
  session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter((set) => set.kind === "working").length,
    0,
  );

const sessionTitle = (session: StrengthSession, templates: ReadonlyArray<Template>) =>
  templates.find((template) => template.id === session.templateId)?.name ??
  m.training_session_ad_hoc();

export const WeeklyVolumeCard = ({
  load,
  templates,
}: {
  readonly load: TrainingLoad;
  readonly templates: ReadonlyArray<Template>;
}) => {
  const volume = Arr.sort(
    load.weeklyVolume.filter((entry) => entry.workingSets > 0),
    byWorkingSetsDescending,
  );

  const scale = Math.max(MIN_SCALE_SETS, ...volume.map((entry) => entry.workingSets));

  return (
    <>
      <Card testID="training-volume">
        <View className="gap-0.5">
          <Typography variant="title">{m.training_volume_title()}</Typography>
          <Typography variant="caption" numeric testID="training-volume-week">
            {m.training_volume_week({ from: dayLabel(load.weekStart), to: dayLabel(load.weekEnd) })}
          </Typography>
        </View>
        {volume.length === 0 ? (
          <Typography variant="caption" testID="training-volume-empty">
            {m.training_volume_empty()}
          </Typography>
        ) : (
          volume.map((entry) => (
            <View
              key={entry.muscleGroup}
              className="gap-1"
              testID={`training-volume-${entry.muscleGroup}`}
            >
              <View className="flex-row items-baseline justify-between">
                <Typography variant="body">{muscleGroupLabel(entry.muscleGroup)}</Typography>
                <Typography
                  variant="label"
                  numeric
                  testID={`training-volume-${entry.muscleGroup}-sets`}
                >
                  {workingSetsText(entry.workingSets)}
                </Typography>
              </View>
              <View className="h-1.5 overflow-hidden rounded-full bg-surface-quiet">
                <View
                  className="h-full rounded-full bg-tint-primary"
                  style={{ width: `${Math.min(100, (entry.workingSets / scale) * 100)}%` }}
                />
              </View>
            </View>
          ))
        )}
      </Card>
      <Card testID="training-recent">
        <Typography variant="title">{m.training_recent_title()}</Typography>
        {load.recentSessions.length === 0 ? (
          <Typography variant="caption">{m.training_recent_empty()}</Typography>
        ) : (
          load.recentSessions.slice(0, RECENT_SESSIONS).map((session) => (
            <View
              key={session.id}
              className="flex-row items-center gap-3 border-t border-surface-divider pt-3"
              testID={`training-recent-${session.id}`}
            >
              <View className="flex-1 gap-0.5">
                <Typography variant="label">{sessionTitle(session, templates)}</Typography>
                <Typography variant="caption" numeric>
                  {m.training_recent_summary({
                    exercises: session.exercises.length,
                    sets: workingSetsOf(session),
                  })}
                </Typography>
              </View>
              <Typography variant="caption" numeric>
                {weekdayLabel(session.day)}
              </Typography>
            </View>
          ))
        )}
      </Card>
    </>
  );
};
