export {
  SIGNAL_METADATA,
  computeBaselineStats,
  computeBaselinesForDay,
  computeDeviation,
  computeEwma,
  computeSleepMidpointMinutes,
  extractCoreSignalValue,
} from "./baseline.ts";

export type { BaselineRecord, BaselineStats, EwmaOptions, TimedValue } from "./baseline.ts";

export {
  dayOfWeekUtc,
  daysBetween,
  enumeratePeriod,
  isFreeDayNight,
  shiftDay,
  utcDayFromDateTime,
  validatePeriod,
} from "./day-math.ts";

export type { DayPeriod } from "./day-math.ts";

export { DiagnosticsStorageError } from "./diagnostics.errors.ts";

export type { DiagnosticsServiceError } from "./diagnostics.errors.ts";

export { DiagnosticsService } from "./diagnostics.service.ts";

export type { DiagnosticsServiceApi, RecomputedDay } from "./diagnostics.service.ts";

export { DiagnosticsStore } from "./diagnostics.store.ts";

export type { DiagnosticsStoreApi } from "./diagnostics.store.ts";

export {
  evaluateCircadianDriftRule,
  evaluateDailyDiagnostics,
  evaluateHealthEarlyInfectionRule,
  evaluateNocturnalRecoveryBlockageRule,
  evaluateNonTrainingStressRule,
  evaluateSleepDebtRule,
} from "./rules.ts";

export type {
  DailyAssessmentRecord,
  EvaluateDailyDiagnosticsInput,
  EvaluatedDailyDiagnostics,
} from "./rules.ts";
