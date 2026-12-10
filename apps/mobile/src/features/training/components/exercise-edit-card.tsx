import type { Exercise } from "@body-os/domain/training/exercise";
import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, Switch, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { setsSummary, watchNameText } from "../labels.ts";
import {
  addEditedSet,
  changeEditedSet,
  exerciseIssueCount,
  rememberWatchName,
  removeEditedExercise,
  removeEditedSet,
} from "../session-edit.ts";
import type { EditChange, EditedExercise } from "../session-edit.ts";
import { ConfirmQuestion } from "./confirm-action.tsx";
import { SetColumns, SetTileRow } from "./set-tile-row.tsx";

type WatchMatchProps = {
  readonly exercise: EditedExercise;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onPick: () => void;
  readonly onChange: (change: EditChange) => void;
  readonly testID: string;
};

export const WatchMatch = ({ exercise, catalog, onPick, onChange, testID }: WatchMatchProps) => {
  const { key, watchName, rematched, remember } = exercise;
  const unmatched = Option.isNone(exercise.exercise);

  return (
    <View className="gap-3">
      <Typography variant="caption" testID={`${testID}-watch-name`}>
        {Option.match(watchName, {
          onNone: m.training_draft_watch_nameless,
          onSome: (name) => m.training_draft_watch_name({ name: watchNameText(name, catalog) }),
        })}
      </Typography>
      {unmatched ? (
        <PrimaryButton label={m.training_draft_pick()} onPress={onPick} testID={`${testID}-pick`} />
      ) : (
        <View className="flex-row">
          <QuietButton
            label={m.training_draft_repick()}
            onPress={onPick}
            testID={`${testID}-pick`}
          />
        </View>
      )}
      {Option.isSome(watchName) && (unmatched || rematched) ? (
        <View className="min-h-11 flex-row items-center gap-3">
          <View className="flex-1 gap-0.5">
            <Typography variant="label">{m.training_draft_remember()}</Typography>
            <Typography variant="caption">{m.training_draft_remember_hint()}</Typography>
          </View>
          <Switch
            value={remember}
            onValueChange={(next) => onChange(rememberWatchName(key, next))}
            trackColor={{ true: palette.tintPrimary }}
            accessibilityRole="switch"
            accessibilityLabel={m.training_draft_remember()}
            testID={`${testID}-remember`}
          />
        </View>
      ) : undefined}
    </View>
  );
};

type ExerciseEditCardProps = {
  readonly exercise: EditedExercise;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onChange: (change: EditChange) => void;
  readonly children?: ReactNode;
  readonly testID: string;
};

export const ExerciseEditCard = ({
  exercise,
  open,
  onToggle,
  onChange,
  children,
  testID,
}: ExerciseEditCardProps) => {
  const haptics = useHaptics();
  const [removing, setRemoving] = useState(false);
  const { key, sets } = exercise;
  const incomplete = exerciseIssueCount(exercise) > 0;

  const name = Option.match(exercise.exercise, {
    onNone: m.training_draft_unmatched,
    onSome: (matched) => matched.name,
  });

  return (
    <Card testID={testID}>
      <Pressable
        className="-my-1 min-h-12 flex-row items-center gap-3 active:opacity-70"
        onPress={() => {
          haptics.selection();
          onToggle();
        }}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={m.training_edit_exercise_toggle({ name })}
        testID={`${testID}-toggle`}
      >
        {incomplete ? <Icon name="watch" color={palette.statusWatch} size={20} /> : undefined}
        <View className="flex-1 gap-0.5">
          <Typography variant="label" testID={`${testID}-name`}>
            {name}
          </Typography>
          <Typography
            variant="caption"
            numeric
            className={cn(incomplete ? "text-status-watch" : undefined)}
            testID={`${testID}-summary`}
          >
            {setsSummary(sets)}
          </Typography>
        </View>
        <Icon name={open ? "up" : "down"} color={palette.inkTertiary} size={16} />
      </Pressable>
      {open ? (
        <>
          {children}
          <SetColumns />
          {sets.map((set, index) => (
            <SetTileRow
              key={set.key}
              sets={sets}
              index={index}
              set={set}
              exerciseName={name}
              onChange={(change) => onChange(changeEditedSet(key, set.key, change))}
              onRemove={() => onChange(removeEditedSet(key, set.key))}
              testID={`${testID}-set-${index + 1}`}
            />
          ))}
          {removing ? (
            <ConfirmQuestion
              question={m.training_exercise_remove_question({ name })}
              confirmLabel={m.training_remove_yes()}
              onConfirm={() => {
                haptics.selection();
                onChange(removeEditedExercise(key));
              }}
              onCancel={() => setRemoving(false)}
              testID={`${testID}-remove`}
            />
          ) : (
            <View className="flex-row flex-wrap gap-2">
              <QuietButton
                label={m.training_set_add()}
                onPress={() => onChange(addEditedSet(key))}
                testID={`${testID}-add-set`}
              />
              <QuietButton
                label={m.training_exercise_remove()}
                onPress={() => setRemoving(true)}
                testID={`${testID}-remove`}
              />
            </View>
          )}
        </>
      ) : undefined}
    </Card>
  );
};
