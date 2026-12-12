import type { ReactNode } from "react";

import { m } from "../../../paraglide/messages.js";
import { Sheet } from "../../../shared/ui/sheet-modal.tsx";

type TrainingSheetProps = {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly testID: string;
};

export const TrainingSheet = ({ title, onClose, children, footer, testID }: TrainingSheetProps) => (
  <Sheet
    title={title}
    closeLabel={m.training_close()}
    onClose={onClose}
    closeTestID={`${testID}-close`}
    footer={footer}
    testID={testID}
  >
    {children}
  </Sheet>
);
