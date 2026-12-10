import { createContext, useContext } from "react";

const ScrollToTopContext = createContext<() => void>(() => undefined);

export const ScrollToTopProvider = ScrollToTopContext.Provider;

export const useScrollTabToTop = () => useContext(ScrollToTopContext);
