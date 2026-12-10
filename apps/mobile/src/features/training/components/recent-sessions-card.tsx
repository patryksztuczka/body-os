import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type { Template } from "@body-os/domain/training/template";
import { cn } from "@body-os/ui/lib/utils";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { sessionTitle, weekdayLabel } from "../labels.ts";
import { Badge } from "./controls.tsx";

const RECENT_SESSIONS = 5;

export type OpenSession = (id: StrengthSessionId) => void;

const workingSetsOf = (session: StrengthSession) =>
  session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter((set) => set.kind === "working").length,
    0,
  );

const SessionSummary = ({
  session,
  templates,
}: {
  readonly session: StrengthSession;
  readonly templates: ReadonlyArray<Template>;
}) => (
  <>
    <View className="flex-1 gap-0.5">
      <Typography variant="label">{sessionTitle(session, templates)}</Typography>
      <Typography variant="caption" numeric>
        {m.training_recent_summary({
          exercises: session.exercises.length,
          sets: workingSetsOf(session),
        })}
      </Typography>
    </View>
    <View className="items-end gap-1">
      <Typography variant="caption" numeric>
        {weekdayLabel(session.day)}
      </Typography>
      {session.perceivedExertion === null ? undefined : (
        <View>
          <Badge
            tone="quiet"
            label={m.training_recent_rpe({ rpe: session.perceivedExertion })}
            testID={`training-recent-${session.id}-rpe`}
          />
        </View>
      )}
    </View>
  </>
);

const rowClassName = "min-h-14 flex-row items-center gap-3 border-t border-surface-divider py-2";

type RecentSessionsCardProps = {
  readonly sessions: ReadonlyArray<StrengthSession>;
  readonly templates: ReadonlyArray<Template>;
  readonly onOpenSession?: OpenSession | undefined;
};

export const RecentSessionsCard = ({
  sessions,
  templates,
  onOpenSession,
}: RecentSessionsCardProps) => (
  <Card className="gap-2" testID="training-recent">
    <Typography variant="title">{m.training_recent_title()}</Typography>
    {sessions.length === 0 ? (
      <Typography variant="caption">{m.training_recent_empty()}</Typography>
    ) : undefined}
    {sessions.slice(0, RECENT_SESSIONS).map((session) =>
      onOpenSession === undefined ? (
        <View key={session.id} className={rowClassName} testID={`training-recent-${session.id}`}>
          <SessionSummary session={session} templates={templates} />
        </View>
      ) : (
        <Pressable
          key={session.id}
          className={cn(rowClassName, "active:opacity-70")}
          onPress={() => onOpenSession(session.id)}
          accessibilityRole="button"
          testID={`training-recent-${session.id}`}
        >
          <SessionSummary session={session} templates={templates} />
          <Icon name="forward" color={palette.inkTertiary} size={14} />
        </Pressable>
      ),
    )}
  </Card>
);
