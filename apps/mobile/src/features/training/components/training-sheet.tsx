import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";

const MIN_BOTTOM = 20;

type SheetModalProps = {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
};

export const SheetModal = ({ open, onClose, children }: SheetModalProps) => (
  <Modal
    visible={open}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={onClose}
  >
    {open ? children : undefined}
  </Modal>
);

type TrainingSheetProps = {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly testID: string;
};

export const TrainingSheet = ({ title, onClose, children, footer, testID }: TrainingSheetProps) => {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, MIN_BOTTOM);

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface-quiet" behavior="padding">
      <View className="px-5 pt-2.5 pb-3">
        <SheetHeader
          title={title}
          closeLabel={m.training_close()}
          onClose={onClose}
          closeTestID={`${testID}-close`}
        />
      </View>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-1"
        contentContainerStyle={{ paddingBottom: footer === undefined ? bottom : MIN_BOTTOM }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID={testID}
      >
        {children}
      </ScrollView>
      {footer === undefined ? undefined : (
        <View
          className="gap-2 border-t border-surface-divider px-5 pt-3"
          style={{ paddingBottom: bottom }}
        >
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  );
};
