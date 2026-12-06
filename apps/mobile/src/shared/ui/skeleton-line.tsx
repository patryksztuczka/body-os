import type { DimensionValue } from "react-native";

import { Skeleton } from "./skeleton.tsx";

const lines = {
  title: { height: 18, className: "my-1" },
  prompt: { height: 16, className: "my-1" },
  body: { height: 14, className: "my-[3px]" },
  caption: { height: 11, className: "my-[3px]" },
  small: { height: 10, className: "my-[3px]" },
} as const;

const BUTTON_HEIGHT = 44;

const TILE_SIZE = 48;

const TILE_RADIUS = 14;

export const SkeletonLine = ({
  variant,
  width,
}: {
  readonly variant: keyof typeof lines;
  readonly width: DimensionValue;
}) => (
  <Skeleton
    height={lines[variant].height}
    width={width}
    radius={lines[variant].height / 2}
    className={lines[variant].className}
  />
);

export const SkeletonButton = ({ width }: { readonly width: number }) => (
  <Skeleton height={BUTTON_HEIGHT} width={width} radius={BUTTON_HEIGHT / 2} />
);

export const SkeletonTile = () => (
  <Skeleton height={TILE_SIZE} width={TILE_SIZE} radius={TILE_RADIUS} />
);
