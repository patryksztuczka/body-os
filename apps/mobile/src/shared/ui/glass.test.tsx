import { BlurView } from "expo-blur";
import { Children, isValidElement } from "react";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { describe, expect, it } from "vite-plus/test";

import { Glass } from "./glass.tsx";

const findRim = (children: ReactNode) =>
  Children.toArray(children).find(
    (child) =>
      isValidElement<{ readonly pointerEvents?: string; readonly style?: unknown }>(child) &&
      child.type === View &&
      child.props.pointerEvents === "none",
  );

describe("Glass", () => {
  it("frames light glass with an inner hairline rim and subtle blur", () => {
    const element = Glass({ radius: 20, children: null });

    const blur = Children.toArray(element.props.children).find(
      (child) => isValidElement(child) && child.type === BlurView,
    );

    const rim = findRim(element.props.children);

    expect(element.props.className).not.toMatch(/\bborder\b/);
    expect(isValidElement(blur) ? blur.props : undefined).toMatchObject({
      intensity: 28,
      tint: "light",
    });
    expect(isValidElement(rim) ? rim.props : undefined).toMatchObject({
      pointerEvents: "none",
      style: [
        StyleSheet.absoluteFill,
        { borderRadius: 20, boxShadow: "inset 0 0 0 0.5px rgba(255, 255, 255, 0.36)" },
      ],
    });
  });

  it("renders dark ink glass borderless with deeper blur", () => {
    const element = Glass({ radius: 32, tone: "ink", children: null });

    const blur = Children.toArray(element.props.children).find(
      (child) => isValidElement(child) && child.type === BlurView,
    );

    expect(element.props.className).not.toMatch(/\bborder\b/);
    expect(isValidElement(blur) ? blur.props : undefined).toMatchObject({
      intensity: 48,
      tint: "dark",
    });
    expect(findRim(element.props.children)).toBeUndefined();
  });
});
