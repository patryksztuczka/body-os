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
  resolvePeriod,
  shiftDay,
  utcDayFromDateTime,
  validatePeriod,
} from "./day-math.ts";

export type { DayPeriod, RequestedPeriod } from "./day-math.ts";

export { DiagnosticsStorageError } from "./diagnostics.errors.ts";

export type { DiagnosticsServiceError } from "./diagnostics.errors.ts";

export { DiagnosticsService } from "./diagnostics.service.ts";

export type { CockpitDay, DiagnosticsServiceApi, RecomputedDay } from "./diagnostics.service.ts";

export { DiagnosticsStore } from "./diagnostics.store.ts";

export { computeExperimentReport, validateExperimentPeriod } from "./experiment-report.ts";

export type { ExperimentReportInput } from "./experiment-report.ts";

export {
  assembleEnergyBalance,
  energyBalanceWindow,
  energyExpenditure,
  goalProposal,
  roundExpenditure,
  startingGoal,
} from "./energy-balance.ts";

export type { EnergyBalanceInput } from "./energy-balance.ts";

export { EnergyBalanceService } from "./energy-balance.service.ts";

export type { EnergyBalanceRequest, EnergyBalanceServiceApi } from "./energy-balance.service.ts";

export { foodDayGuidance, proteinRichFoods } from "./food-day-guidance.ts";

export type { FoodDayGuidanceInput } from "./food-day-guidance.ts";

export { FoodDayGuidanceService } from "./food-day-guidance.service.ts";

export type {
  FoodDayGuidanceRequest,
  FoodDayGuidanceServiceApi,
} from "./food-day-guidance.service.ts";

export { AdherenceService } from "./adherence.service.ts";

export type { AdherenceError, AdherenceServiceApi } from "./adherence.service.ts";

export { ExperimentStore } from "./experiment.store.ts";

export type { AdherenceRecord, ExperimentRecord, ExperimentStoreApi } from "./experiment.store.ts";

export { ExperimentsService } from "./experiments.service.ts";

export type { ExperimentsServiceApi } from "./experiments.service.ts";

export type { DiagnosticsStoreApi } from "./diagnostics.store.ts";

export {
  evaluateBodyCompositionNeatCompensationRule,
  evaluateBodyCompositionTrendRule,
  evaluateTrainingRecoveryDropRule,
  evaluateTrainingStrengthPlateauRule,
} from "./cross-cutting-rules.ts";

export type { DiagnosticsBodyInput, DiagnosticsTrainingInput } from "./cross-cutting-rules.ts";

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

export { computeTagCorrelations } from "./tag-correlations.ts";

export type { TagCorrelationInput } from "./tag-correlations.ts";
