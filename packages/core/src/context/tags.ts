import { BUILT_IN_TAGS } from "@body-os/domain/context/check-in";
import type { Tag } from "@body-os/domain/context/check-in";

export const distinctTags = (tags: ReadonlyArray<Tag>): ReadonlyArray<Tag> => [...new Set(tags)];

export const tagDictionary = (loggedTags: ReadonlyArray<Tag>): ReadonlyArray<Tag> => {
  const builtIn: ReadonlySet<Tag> = new Set(BUILT_IN_TAGS);

  const custom = distinctTags(loggedTags)
    .filter((tag) => !builtIn.has(tag))
    .toSorted((a, b) => a.localeCompare(b, "pl"));

  return [...BUILT_IN_TAGS, ...custom];
};
