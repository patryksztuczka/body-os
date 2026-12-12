import { BlurView } from "expo-blur";
import { Children, isValidElement } from "react";
import { describe, expect, it } from "vite-plus/test";

import { Glass } from "./glass.tsx";

describe("Glass", () => {
  it("frames light glass with a border and subtle blur", () => {
    const element = Glass({ radius: 20, children: null });

    const blur = Children.toArray(element.props.children).find(
      (child) => isValidElement(child) && child.type === BlurView,
    );

    expect(element.props.className).toContain("border");
    expect(element.props.className).toContain("border-surface-glass-border");
    expect(isValidElement(blur) ? blur.props : undefined).toMatchObject({
      intensity: 28,
      tint: "light",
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
  });
});
