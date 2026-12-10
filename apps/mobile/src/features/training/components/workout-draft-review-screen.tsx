import { exercises, workoutDrafts } from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import type {
  DetectedExercise,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import type { StaticScreenProps } from "@react-navigation/native";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel } from "../calendar.ts";
import { exerciseNameOf, sessionTitle, setText } from "../labels.ts";
import { DetailLayout } from "./detail-layout.tsx";
import { Loaded } from "./loaded.tsx";
import { PlannedWorkoutSkeleton } from "./training-skeleton.tsx";

const TEST_ID = "training-draft-review";

const noExercises: ReadonlyArray<Exercise> = [];

const detectedName = (
  { exerciseId, garminCategory, garminExerciseName }: DetectedExercise,
  catalog: ReadonlyArray<Exercise>,
): string => {
  const exercise = catalog.find(({ id }) => id === exerciseId);

  return exercise?.name ?? garminExerciseName ?? garminCategory ?? exerciseNameOf(Option.none());
};

const DraftReview = ({ draft }: { readonly draft: StrengthSession }) => {
  const catalog = AsyncResult.getOrElse(useAtomValue(exercises), () => noExercises);
  const detected = draft.draftReview?.detectedExercises ?? [];
  const issues = draft.draftReview?.issues ?? [];

  const nameAt = (position: number) => {
    const found = detected.find((exercise) => exercise.position === position);

    return found === undefined ? exerciseNameOf(Option.none()) : detectedName(found, catalog);
  };

  const issueText = DraftIssue.match({
    UnmatchedExercise: ({ position }) =>
      m.training_draft_issue_unmatched({ name: nameAt(position) }),
    MissingLoad: ({ position, setNumber }) =>
      m.training_draft_issue_load({ name: nameAt(position), set: setNumber }),
    MissingReps: ({ position, setNumber }) =>
      m.training_draft_issue_reps({ name: nameAt(position), set: setNumber }),
    SkippedPlannedExercise: ({ exerciseId }) =>
      m.training_draft_issue_skipped({
        name: exerciseNameOf(Option.fromUndefinedOr(catalog.find(({ id }) => id === exerciseId))),
      }),
  });

  return (
    <>
      <HeroCard className="gap-2">
        <Typography variant="caption" numeric>
          {longDayLabel(draft.day)}
        </Typography>
        <Typography variant="title">{sessionTitle(draft, [])}</Typography>
        <Typography variant="caption">{m.training_draft_confirm_hint()}</Typography>
      </HeroCard>
      {issues.length === 0 ? undefined : (
        <Card testID={`${TEST_ID}-issues`}>
          <Typography variant="title">{m.training_draft_issues_title()}</Typography>
          {issues.map((issue, index) => (
            <Typography
              key={issueText(issue)}
              variant="body"
              testID={`${TEST_ID}-issue-${index + 1}`}
            >
              {issueText(issue)}
            </Typography>
          ))}
        </Card>
      )}
      <Card testID={`${TEST_ID}-exercises`}>
        <Typography variant="title">{m.training_draft_exercises()}</Typography>
        {detected.map((exercise) => (
          <View
            key={exercise.position}
            className="gap-0.5 border-t border-surface-divider pt-2.5"
            testID={`${TEST_ID}-exercise-${exercise.position}`}
          >
            <Typography variant="label">{detectedName(exercise, catalog)}</Typography>
            <Typography variant="caption" numeric>
              {exercise.sets.map(setText).join(", ")}
            </Typography>
          </View>
        ))}
      </Card>
    </>
  );
};

type WorkoutDraftReviewScreenProps = StaticScreenProps<{ readonly draftId: StrengthSessionId }>;

export const WorkoutDraftReviewScreen = ({ route }: WorkoutDraftReviewScreenProps) => {
  const drafts = useAtomValue(workoutDrafts);
  const retry = useAtomRefresh(workoutDrafts);

  return (
    <DetailLayout testID={TEST_ID}>
      <Typography
        variant="title"
        accessibilityRole="header"
        className="text-[28px] leading-[34px] text-ink-on-haze"
      >
        {m.training_draft_title()}
      </Typography>
      <Loaded result={drafts} onRetry={retry} placeholder={<PlannedWorkoutSkeleton />}>
        {(list) => {
          const draft = list.find(({ id }) => id === route.params.draftId);

          return draft === undefined ? (
            <Card testID={`${TEST_ID}-missing`}>
              <Typography variant="body">{m.training_draft_missing()}</Typography>
            </Card>
          ) : (
            <DraftReview draft={draft} />
          );
        }}
      </Loaded>
    </DetailLayout>
  );
};
