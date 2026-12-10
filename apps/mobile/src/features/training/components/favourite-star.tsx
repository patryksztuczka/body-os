import { setExerciseFavourite } from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import { useAtomSet } from "@effect/atom-react";
import { Exit } from "effect";
import { useState } from "react";
import { Pressable } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { failureReason } from "./training-failure.ts";

type Toggled = { readonly from: boolean; readonly to: boolean };

type FavouriteStarProps = {
  readonly exercise: Exercise;
  readonly onHaze?: boolean;
  readonly onFailure?: (reason: string) => void;
  readonly testID: string;
};

export const FavouriteStar = ({
  exercise,
  onHaze = false,
  onFailure,
  testID,
}: FavouriteStarProps) => {
  const haptics = useHaptics();
  const save = useAtomSet(setExerciseFavourite(exercise.id), { mode: "promiseExit" });
  const [toggled, setToggled] = useState<Toggled | undefined>(undefined);

  const favourite =
    toggled !== undefined && toggled.from === exercise.favourite ? toggled.to : exercise.favourite;

  const toggle = async () => {
    haptics.selection();
    setToggled({ from: exercise.favourite, to: !favourite });

    const exit = await save(!favourite);

    if (Exit.isSuccess(exit)) return;

    haptics.failure();
    setToggled(undefined);
    onFailure?.(m.training_save_failed({ reason: failureReason(exit.cause) }));
  };

  const color = onHaze ? palette.inkOnHaze : palette.inkTertiary;

  const star = (
    <Icon
      name="star"
      color={favourite && !onHaze ? palette.tintPrimary : color}
      size={20}
      filled={favourite}
    />
  );

  return (
    <Pressable
      className="size-11 items-center justify-center active:opacity-70"
      onPress={() => void toggle()}
      accessibilityRole="switch"
      aria-checked={favourite}
      accessibilityLabel={m.training_exercise_favourite({ name: exercise.name })}
      testID={testID}
    >
      {onHaze ? (
        <Glass radius={22} className="size-11 items-center justify-center">
          {star}
        </Glass>
      ) : (
        star
      )}
    </Pressable>
  );
};
