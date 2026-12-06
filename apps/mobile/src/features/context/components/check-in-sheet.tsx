import { logCheckIn, tags } from "@body-os/client-runtime/context";
import { BUILT_IN_TAGS, Energy, NOTE_MAX_LENGTH, Soreness } from "@body-os/domain/context/check-in";
import type { CheckIn, Tag } from "@body-os/domain/context/check-in";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, ScrollView, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  customTagFrom,
  draftOf,
  hasRoomForTag,
  newCheckInFrom,
  tagsOffered,
  toggleTag,
} from "../check-in-draft.ts";
import type { CheckInDraft } from "../check-in-draft.ts";
import { failureReason } from "./check-in-failure.ts";
import { RatingScale } from "./rating-scale.tsx";
import { TagPill } from "./tag-pill.tsx";

const inputClassName =
  "rounded-[14px] bg-surface-quiet px-4 py-3 font-sans text-[15px] leading-5 text-ink-primary";

const toggled = <A,>(current: Option.Option<A>, picked: A): Option.Option<A> =>
  Option.contains(current, picked) ? Option.none() : Option.some(picked);

const CustomTag = ({
  draft,
  onAdd,
}: {
  readonly draft: CheckInDraft;
  readonly onAdd: (tag: Tag) => void;
}) => {
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);

  const add = () => {
    if (text.trim() === "") return;

    const tag = customTagFrom(text);

    if (Option.isNone(tag)) {
      setInvalid(true);

      return;
    }

    onAdd(tag.value);
    setText("");
    setInvalid(false);
  };

  return (
    <View className="gap-1">
      <View className="flex-row items-center gap-2">
        <TextInput
          className={`flex-1 ${inputClassName}`}
          placeholderTextColorClassName="accent-ink-secondary"
          value={text}
          onChangeText={(next) => {
            setText(next);
            setInvalid(false);
          }}
          placeholder={m.check_in_custom_tag()}
          accessibilityLabel={m.check_in_custom_tag()}
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={add}
          editable={hasRoomForTag(draft)}
          testID="check-in-custom-tag"
        />
        <QuietButton
          label={m.check_in_custom_tag_add()}
          onPress={add}
          disabled={!hasRoomForTag(draft)}
          testID="check-in-custom-tag-add"
        />
      </View>
      {invalid ? (
        <Typography variant="caption" className="text-status-alert">
          {m.check_in_custom_tag_invalid()}
        </Typography>
      ) : undefined}
      {hasRoomForTag(draft) ? undefined : (
        <Typography variant="caption">{m.check_in_tags_full()}</Typography>
      )}
    </View>
  );
};

const CheckInForm = ({
  day,
  dayLabel,
  saved,
  onClose,
}: {
  readonly day: Day;
  readonly dayLabel: string;
  readonly saved: Option.Option<CheckIn>;
  readonly onClose: () => void;
}) => {
  const [draft, setDraft] = useState(() => draftOf(saved));
  const known = AsyncResult.getOrElse(useAtomValue(tags), () => BUILT_IN_TAGS);
  const [saving, save] = useAtom(logCheckIn, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const haptics = useHaptics();

  const pickTag = (tag: Tag) => {
    haptics.selection();
    setDraft((current) => toggleTag(current, tag));
  };

  const submit = async () => {
    setFailure(undefined);

    const exit = await save({ day, checkIn: newCheckInFrom(draft) });

    if (Exit.isSuccess(exit)) {
      haptics.success();
      onClose();

      return;
    }

    haptics.failure();
    setFailure(failureReason(AsyncResult.fromExit(exit)));
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface-quiet" behavior="padding">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 p-5 pb-12"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID="check-in-sheet"
      >
        <View className="flex-row items-start gap-4">
          <View className="flex-1 gap-1">
            <Typography variant="caption" testID="check-in-day">
              {dayLabel}
            </Typography>
            <Typography variant="title" accessibilityRole="header">
              {m.check_in_title()}
            </Typography>
          </View>
          <QuietButton label={m.check_in_close()} onPress={onClose} testID="check-in-close" />
        </View>
        <Card>
          <View className="gap-0.5">
            <Typography variant="label">{m.check_in_tags()}</Typography>
            <Typography variant="caption">{m.check_in_tags_hint()}</Typography>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {tagsOffered(known, draft).map((tag) => (
              <TagPill key={tag} tag={tag} picked={draft.tags.includes(tag)} onToggle={pickTag} />
            ))}
          </View>
          <CustomTag draft={draft} onAdd={pickTag} />
        </Card>
        <Card>
          <RatingScale
            title={m.check_in_energy()}
            hint={m.check_in_energy_hint()}
            selected={Option.getOrUndefined(draft.energy)}
            onSelect={(rating) => {
              haptics.selection();
              setDraft((current) => ({
                ...current,
                energy: toggled(current.energy, Energy.make(rating)),
              }));
            }}
            testID="check-in-energy"
          />
        </Card>
        <Card>
          <RatingScale
            title={m.check_in_soreness()}
            hint={m.check_in_soreness_hint()}
            selected={Option.getOrUndefined(draft.soreness)}
            onSelect={(rating) => {
              haptics.selection();
              setDraft((current) => ({
                ...current,
                soreness: toggled(current.soreness, Soreness.make(rating)),
              }));
            }}
            testID="check-in-soreness"
          />
        </Card>
        <Card>
          <View className="flex-row items-baseline justify-between">
            <Typography variant="label">{m.check_in_note()}</Typography>
            <Typography variant="caption" numeric testID="check-in-note-count">
              {m.check_in_note_count({ count: draft.note.length })}
            </Typography>
          </View>
          <TextInput
            className={`min-h-20 ${inputClassName}`}
            placeholderTextColorClassName="accent-ink-secondary"
            value={draft.note}
            onChangeText={(note) => setDraft((current) => ({ ...current, note }))}
            placeholder={m.check_in_note_placeholder()}
            accessibilityLabel={m.check_in_note()}
            maxLength={NOTE_MAX_LENGTH}
            multiline
            textAlignVertical="top"
            testID="check-in-note"
          />
        </Card>
        {failure === undefined ? undefined : (
          <Typography variant="body" className="text-status-alert" testID="check-in-failure">
            {m.check_in_failed({ reason: failure })}
          </Typography>
        )}
        <PrimaryButton
          label={saving.waiting ? m.check_in_saving() : m.check_in_save()}
          onPress={() => void submit()}
          disabled={saving.waiting}
          testID="check-in-save"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

type CheckInSheetProps = {
  readonly day: Day;
  readonly dayLabel: string;
  readonly saved: Option.Option<CheckIn>;
  readonly open: boolean;
  readonly onClose: () => void;
};

export const CheckInSheet = ({ day, dayLabel, saved, open, onClose }: CheckInSheetProps) => (
  <Modal
    visible={open}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={onClose}
  >
    {open ? (
      <CheckInForm day={day} dayLabel={dayLabel} saved={saved} onClose={onClose} />
    ) : undefined}
  </Modal>
);
