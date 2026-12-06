import { requireOptionalNativeModule } from "expo";

import { appleHealthLayerFrom } from "./apple-health.ts";
import type { AppleHealthNativeModule } from "./apple-health.ts";

export const AppleHealthNativeLayer = appleHealthLayerFrom(
  requireOptionalNativeModule<AppleHealthNativeModule>("AppleHealth"),
);
