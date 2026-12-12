import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetHeader } from "./sheet-header.tsx";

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
    allowSwipeDismissal
    onRequestClose={onClose}
  >
    {open ? children : undefined}
  </Modal>
);

type SheetProps = {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly closeTestID: string;
  readonly testID: string;
  readonly eyebrow?: ReactNode;
  readonly subtitle?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
};

export const Sheet = ({
  title,
  closeLabel,
  onClose,
  closeTestID,
  testID,
  eyebrow,
  subtitle,
  footer,
  children,
}: SheetProps) => {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, MIN_BOTTOM);

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface-quiet" behavior="padding">
      <View className="px-5 pt-2.5 pb-3">
        <SheetHeader
          title={title}
          closeLabel={closeLabel}
          onClose={onClose}
          closeTestID={closeTestID}
          eyebrow={eyebrow}
          subtitle={subtitle}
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
