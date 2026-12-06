import { cleanup } from "@testing-library/react";
import { afterEach } from "vite-plus/test";

class ResizeObserverWithoutLayout {
  observe() {}
  unobserve() {}
  disconnect() {}
}

Object.assign(globalThis, { ResizeObserver: ResizeObserverWithoutLayout });

afterEach(cleanup);
