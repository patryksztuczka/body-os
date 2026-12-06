import { createContext, useContext, useEffect } from "react";

import type { HazeVariant } from "./haze-background.tsx";

type HazeShift = (toward: HazeVariant | undefined) => void;

const HazeShiftContext = createContext<HazeShift>(() => undefined);

export const HazeShiftProvider = HazeShiftContext.Provider;

export const useHazeShift = (toward: HazeVariant | undefined) => {
  const shift = useContext(HazeShiftContext);

  useEffect(() => {
    shift(toward);

    return () => shift(undefined);
  }, [shift, toward]);
};
