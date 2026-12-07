import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Keyboard, LayoutAnimation, View } from "react-native";
import type { KeyboardEvent } from "react-native";

type SheetKeyboardAvoidingViewProps = {
  readonly className: string;
  readonly children: ReactNode;
};

const animate = (event: KeyboardEvent) =>
  LayoutAnimation.configureNext(
    LayoutAnimation.create(Math.max(event.duration, 10), LayoutAnimation.Types.keyboard),
  );

export const SheetKeyboardAvoidingView = ({
  className,
  children,
}: SheetKeyboardAvoidingViewProps) => {
  const [bottom, setBottom] = useState(0);

  useEffect(() => {
    const showing = Keyboard.addListener("keyboardWillShow", (event) => {
      animate(event);
      setBottom(event.endCoordinates.height);
    });

    const hiding = Keyboard.addListener("keyboardWillHide", (event) => {
      animate(event);
      setBottom(0);
    });

    return () => {
      showing.remove();
      hiding.remove();
    };
  }, []);

  return (
    <View className={className} style={{ paddingBottom: bottom, pointerEvents: "box-none" }}>
      {children}
    </View>
  );
};
