import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";

export const useMeasuredWidth = () => {
  const [width, setWidth] = useState(0);

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  return [width, onLayout] as const;
};
