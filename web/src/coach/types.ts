import type { Mistake, Sex } from '../player'

export type TrainingLevel = 'beginner' | 'intermediate' | 'advanced'
export type AgeGroup = 'youth' | 'adult' | 'midlife' | 'senior'
export type TrainingGoal = 'hypertrophy' | 'strength' | 'mobility' | 'conditioning'
export type ImpactTier = 'least' | 'moderate' | 'most'

export type EquipmentKind =
  | 'barbell'
  | 'dumbbell'
  | 'kettlebell'
  | 'cable'
  | 'band'
  | 'suspension'
  | 'machine'
  | 'smith'
  | 'bodyweight'

export type MovementPattern =
  | 'squat'
  | 'lunge'
  | 'hinge'
  | 'push-horizontal'
  | 'push-vertical'
  | 'pull-horizontal'
  | 'pull-vertical'
  | 'isolation'
  | 'core'
  | 'power'
  | 'suspension'
  | 'mobility'
  | 'cardio'

export interface CatalogMuscle {
  name: string
  share: number
}

export interface CatalogExercise {
  id: string
  name: string
  fps: number
  frames: number
  set: string
  equipment?: EquipmentKind
  movementPattern?: MovementPattern
  isMobility?: boolean
  recommendedAgeGroups?: AgeGroup[]
  muscles: CatalogMuscle[]
  mistakes: (Mistake & { label: string })[]
}

export interface CoachCommand {
  exerciseId: string
  sex: Sex
  selectMuscleName?: string
  compareMistakeId?: string
  showWrong?: boolean
  speed?: number
}

export interface CoachRecommendation {
  impactRank: number
  impactTier: ImpactTier
  way: string
  exerciseId: string
  exerciseName: string
  exerciseLink: string
  exerciseUrl: string
  primaryMuscle: string
  limitation: string
  correctProcess: string[]
  sets: number
  reps: string
  weightKg: string
  restSeconds: number
  expectedDuration: string
  visibleImpactAfter: string
  painPrecaution: string
  recommendedAgeGroups: AgeGroup[]
  ageGuidance: string
  rationale: string
  playerCommand: CoachCommand
}

export interface MuscleLedgerEntry {
  muscle: string
  weeklyTarget: number
  effectiveSets: number
  soreness: 1 | 2 | 3
  lastRpe: number
  extraSetsAdded: number
}

export interface MuscleLedgerDelta {
  muscle: string
  previousWeeklySets: number
  updatedWeeklySets: number
  reason: string
}

export interface CoachResponse {
  summary: string
  waysOrdered: string[]
  impactWindow: {
    neuralAndForm: string
    visibleHypertrophy: string
    note: string
  }
  muscleLedgerDelta: MuscleLedgerDelta[]
  recommendations: CoachRecommendation[]
  disclaimer: string
}

export interface CoachQuery {
  prompt: string
  sex: Sex
  level?: TrainingLevel
  ageGroup?: AgeGroup
  goal?: TrainingGoal
  clickedMuscle?: string
  currentExerciseId?: string
  baseUrl?: string
}
