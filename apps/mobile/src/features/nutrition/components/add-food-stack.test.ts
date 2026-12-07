import { describe, expect, it } from "vite-plus/test";

import { AddFoodStack } from "./add-food-stack.tsx";

describe("AddFoodStack", () => {
  it("shows a light status bar over the dark barcode and label scanners", () => {
    const { FoodScanner, FoodLabelScanner } = AddFoodStack.config.screens;

    expect([FoodScanner.options, FoodLabelScanner.options]).toEqual([
      expect.objectContaining({ presentation: "fullScreenModal", statusBarStyle: "light" }),
      expect.objectContaining({ presentation: "fullScreenModal", statusBarStyle: "light" }),
    ]);
  });
});
