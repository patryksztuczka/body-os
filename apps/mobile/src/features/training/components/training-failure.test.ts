import { describe, expect, it } from "vite-plus/test";

import { isRejection } from "./training-failure.ts";

describe("isRejection", () => {
  it.each([
    ["ExerciseNotFoundError", true],
    ["TrainingProtocolError", true],
    ["UnauthorizedError", false],
    ["connection refused", false],
  ])("reads %s as %s", (lastError, rejected) => {
    expect(isRejection(lastError)).toBe(rejected);
  });
});
