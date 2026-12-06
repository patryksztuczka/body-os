import { CHECK_IN_TAGS_MAX, Note, Tag } from "@body-os/domain/context/check-in";
import type { CheckIn, Energy, NewCheckIn, Soreness } from "@body-os/domain/context/check-in";
import { Option, Schema } from "effect";

export type CheckInDraft = {
  readonly tags: ReadonlyArray<Tag>;
  readonly energy: Option.Option<Energy>;
  readonly soreness: Option.Option<Soreness>;
  readonly note: string;
};

export const draftOf = (saved: Option.Option<CheckIn>): CheckInDraft =>
  Option.match(saved, {
    onNone: () => ({ tags: [], energy: Option.none(), soreness: Option.none(), note: "" }),
    onSome: (checkIn) => ({
      tags: checkIn.tags,
      energy: Option.fromNullishOr(checkIn.energy),
      soreness: Option.fromNullishOr(checkIn.soreness),
      note: checkIn.note ?? "",
    }),
  });

export const hasRoomForTag = (draft: CheckInDraft) => draft.tags.length < CHECK_IN_TAGS_MAX;

export const toggleTag = (draft: CheckInDraft, tag: Tag): CheckInDraft => {
  if (draft.tags.includes(tag)) {
    return { ...draft, tags: draft.tags.filter((picked) => picked !== tag) };
  }

  return hasRoomForTag(draft) ? { ...draft, tags: [...draft.tags, tag] } : draft;
};

export const customTagFrom = (text: string): Option.Option<Tag> =>
  Schema.decodeOption(Tag)(text.trim().toLowerCase());

export const tagsOffered = (known: ReadonlyArray<Tag>, draft: CheckInDraft): ReadonlyArray<Tag> => [
  ...known,
  ...draft.tags.filter((tag) => !known.includes(tag)),
];

export const newCheckInFrom = (draft: CheckInDraft): NewCheckIn => {
  const note = Schema.decodeOption(Note)(draft.note.trim());

  return {
    tags: draft.tags,
    ...Option.match(draft.energy, { onNone: () => ({}), onSome: (energy) => ({ energy }) }),
    ...Option.match(draft.soreness, { onNone: () => ({}), onSome: (soreness) => ({ soreness }) }),
    ...Option.match(note, { onNone: () => ({}), onSome: (value) => ({ note: value }) }),
  };
};
