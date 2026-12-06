import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { Typography } from "./typography.tsx";

describe("Typography", () => {
  it("sets a numeric value in tabular figures so digits line up", () => {
    render(
      <Typography variant="label" numeric testID="weight">
        82,4 kg
      </Typography>,
    );

    expect(getComputedStyle(screen.getByTestId("weight")).fontVariant).toContain("tabular-nums");
  });

  it("keeps proportional figures in prose", () => {
    render(
      <Typography variant="body" testID="prose">
        Śpij dłużej, żeby łatwiej regenerować się po źle przespanej nocy.
      </Typography>,
    );

    expect(getComputedStyle(screen.getByTestId("prose")).fontVariant).not.toContain("tabular-nums");
  });
});
