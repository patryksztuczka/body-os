import { DateTime } from "effect";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { adHocSession } from "../session-draft.ts";
import type { SessionDraft } from "../session-draft.ts";

export const AdHocStart = ({ onStart }: { readonly onStart: (draft: SessionDraft) => void }) => (
  <QuietButton
    label={m.training_ad_hoc_start()}
    surface="card"
    onPress={() => onStart(adHocSession(DateTime.nowUnsafe()))}
    testID="training-ad-hoc-start"
  />
);
