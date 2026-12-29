export { applyCoachCommand } from './bridge'
export { CANONICAL_MUSCLES, CatalogIndex, type ExerciseFilter } from './catalog'
export { CoachEngine, sanitizeCoachResponse } from './engine'
export {
  computeExtraMuscleUpdates,
  createLedger,
  effectiveShare,
  logCompletedSets,
  WEEKLY_TARGETS,
} from './ledger'
export {
  buildStructuredRecommendation,
  classifyEquipmentImpact,
  describeCorrectProcess,
  describeDurationAndVisibility,
  describeLimitation,
  describePainPrecaution,
  estimateWeightKg,
  resolveExerciseUrl,
  sortLeastToMostImpactful,
  wayTitle,
} from './prescription'
export type {
  CatalogExercise,
  CatalogMuscle,
  CoachCommand,
  CoachQuery,
  CoachRecommendation,
  CoachResponse,
  EquipmentKind,
  ImpactTier,
  MovementPattern,
  MuscleLedgerDelta,
  MuscleLedgerEntry,
  TrainingGoal,
  TrainingLevel,
} from './types'
