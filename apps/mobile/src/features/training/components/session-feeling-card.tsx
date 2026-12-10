import {
  MAX_PERCEIVED_EXERTION,
  SESSION_NOTE_MAX_LENGTH,
} from "@body-os/domain/training/strength-session";
import type { PerceivedExertion } from "@body-os/domain/training/strength-session";
import { Array as Arr } from "effect";
import type { Option } from "effect";
import { TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { RatingGrid } from "./rating-grid.tsx";

const EXERTIONS = Arr.range(1, MAX_PERCEIVED_EXERTION);

const COLUMNS = 5;

type SessionFeelingCardProps = {
  readonly perceivedExertion: Option.Option<PerceivedExertion>;
  readonly note: string;
  readonly onPerceivedExertion: (perceivedExertion: Option.Option<PerceivedExertion>) => void;
  readonly onNote: (note: string) => void;
  readonly disabled: boolean;
  readonly testID: string;
};

export const SessionFeelingCard = ({
  perceivedExertion,
  note,
  onPerceivedExertion,
  onNote,
  disabled,
  testID,
}: SessionFeelingCardProps) => (
  <Card>
    <View className="gap-0.5">
      <Typography variant="label">{m.training_rpe()}</Typography>
      <Typography variant="caption">{m.training_rpe_hint()}</Typography>
    </View>
    <RatingGrid
      ratings={EXERTIONS}
      columns={COLUMNS}
      picked={perceivedExertion}
      onPick={onPerceivedExertion}
      title={m.training_rpe()}
      labelOf={(rpe) => m.training_rpe_label({ rpe })}
      disabled={disabled}
      testID={`${testID}-rpe`}
    />
    <Typography variant="label">{m.training_session_note()}</Typography>
    <TextInput
      className="min-h-20 rounded-[14px] bg-surface-quiet px-4 py-3 font-sans text-[15px] text-ink-primary"
      placeholderTextColorClassName="accent-ink-secondary"
      value={note}
      onChangeText={onNote}
      editable={!disabled}
      placeholder={m.training_session_note_placeholder()}
      accessibilityLabel={m.training_session_note()}
      maxLength={SESSION_NOTE_MAX_LENGTH}
      multiline
      textAlignVertical="top"
      testID={`${testID}-note`}
    />
  </Card>
);
