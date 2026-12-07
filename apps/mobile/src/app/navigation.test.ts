import { describe, expect, it } from "vite-plus/test";

import { RootStack } from "./navigation.tsx";

describe("RootStack", () => {
  it("shows a light status bar over the dark haze of every screen", () => {
    expect(RootStack.config.screenOptions).toEqual(
      expect.objectContaining({ statusBarStyle: "light" }),
    );
  });
});
