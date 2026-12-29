import type { Mistake, Sex } from '../player'

export type TrainingLevel = 'beginner' | 'intermediate' | 'advanced'
export type TrainingGoal = 'hypertrophy' | 'strength' | 'mobility' | 'conditioning'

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
  exerciseId: string
  exerciseName: string
  primaryMuscle: string
  sets: number
  reps: string
  restSeconds: number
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
  goal?: TrainingGoal
  clickedMuscle?: string
  currentExerciseId?: string
}
