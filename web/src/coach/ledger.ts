import type { Sex } from '../player'
import { CANONICAL_MUSCLES, type CatalogIndex } from './catalog'
import {
  buildStructuredRecommendation,
  classifyEquipmentImpact,
  sortLeastToMostImpactful,
} from './prescription'
import type {
  AgeGroup,
  CatalogExercise,
  CoachRecommendation,
  MuscleLedgerDelta,
  MuscleLedgerEntry,
  TrainingLevel,
} from './types'

export const WEEKLY_TARGETS: Record<
  TrainingLevel,
  { target: number; min: number; maxSession: number; reps: string; restSeconds: number }
> = {
  beginner: { target: 8, min: 6, maxSession: 5, reps: '8-12', restSeconds: 90 },
  intermediate: { target: 12, min: 8, maxSession: 7, reps: '8-15', restSeconds: 90 },
  advanced: { target: 16, min: 10, maxSession: 8, reps: '6-15', restSeconds: 120 },
}

export function effectiveShare(share: number): number {
  if (share >= 1) return 1
  if (share >= 0.4) return Math.round(share * 10) / 10
  return 0
}

export function createLedger(level: TrainingLevel = 'intermediate'): MuscleLedgerEntry[] {
  const { target } = WEEKLY_TARGETS[level]
  return CANONICAL_MUSCLES.map((muscle) => ({
    muscle,
    weeklyTarget: target,
    effectiveSets: 0,
    soreness: 1,
    lastRpe: 8,
    extraSetsAdded: 0,
  }))
}

export function logCompletedSets(
  ledger: readonly MuscleLedgerEntry[],
  exercise: CatalogExercise,
  sets: number,
  rpe = 8,
  soreness: 1 | 2 | 3 = 1,
): { ledger: MuscleLedgerEntry[]; deltas: MuscleLedgerDelta[] } {
  const deltas: MuscleLedgerDelta[] = []
  const byMuscle = new Map(exercise.muscles.map((m) => [m.name, effectiveShare(m.share)]))

  const next = ledger.map((entry) => {
    const mult = byMuscle.get(entry.muscle) ?? 0
    if (!mult) return entry
    const gain = Math.round(sets * mult * 10) / 10
    const updated = Math.round((entry.effectiveSets + gain) * 10) / 10
    deltas.push({
      muscle: entry.muscle,
      previousWeeklySets: entry.effectiveSets,
      updatedWeeklySets: updated,
      reason:
        mult === 1
          ? `+${gain} primary sets from ${exercise.name}`
          : `+${gain} fractional sets (${mult}x share) from ${exercise.name}`,
    })
    return {
      ...entry,
      effectiveSets: updated,
      lastRpe: rpe,
      soreness,
    }
  })

  return { ledger: next, deltas }
}

export function computeExtraMuscleUpdates(
  ledger: readonly MuscleLedgerEntry[],
  index: CatalogIndex,
  focusMuscles: readonly string[],
  sex: Sex,
  level: TrainingLevel = 'intermediate',
  baseUrl?: string,
  ageGroup: AgeGroup = 'adult',
): {
  ledger: MuscleLedgerEntry[]
  deltas: MuscleLedgerDelta[]
  recommendations: CoachRecommendation[]
  deloadTriggered: boolean
} {
  const cfg = WEEKLY_TARGETS[level]
  const want = new Set(focusMuscles)
  const candidates = ledger.filter((e) => (want.size ? want.has(e.muscle) : e.effectiveSets < e.weeklyTarget))
  const deloadTriggered = candidates.some((e) => e.lastRpe >= 9.5 && e.soreness >= 3)

  const deltas: MuscleLedgerDelta[] = []
  const recommendations: CoachRecommendation[] = []
  const updates = new Map<string, { extra: number; rpe: number }>()

  for (const entry of candidates) {
    if (deloadTriggered) {
      const cut = Math.max(4, Math.round(entry.weeklyTarget * 0.6))
      updates.set(entry.muscle, { extra: -entry.extraSetsAdded, rpe: 7 })
      deltas.push({
        muscle: entry.muscle,
        previousWeeklySets: entry.weeklyTarget,
        updatedWeeklySets: cut,
        reason: 'High soreness + RPE >= 9.5 detected; deload target reduced ~40%',
      })
      continue
    }

    if (entry.soreness >= 3) continue
    const bonus = entry.effectiveSets + 2 <= cfg.target + 4 ? 2 : 1
    const matches = index.findExercises({
      muscle: entry.muscle,
      minShare: 1,
      excludeMobility: true,
      preferIsolation: true,
      ageGroup,
      limit: 3,
    })
    const pick =
      matches[0] ??
      index.findExercises({ muscle: entry.muscle, minShare: 1, preferIsolation: true, limit: 1 })[0]
    if (!pick) continue

    updates.set(entry.muscle, { extra: bonus, rpe: entry.lastRpe })
    deltas.push({
      muscle: entry.muscle,
      previousWeeklySets: entry.weeklyTarget,
      updatedWeeklySets: entry.weeklyTarget + bonus,
      reason: `Added +${bonus} extra isolation sets for ${entry.muscle} via ${pick.name}`,
    })
    const eq = index.inferEquipment(pick)
    const isMob = index.isMobility(pick)
    recommendations.push(
      buildStructuredRecommendation({
        ex: pick,
        eq,
        tier: classifyEquipmentImpact(eq, pick),
        primaryMuscle: entry.muscle,
        sets: bonus + 1,
        reps: isMob ? '30-45s hold / 8 slow' : '12-15',
        restSeconds: ageGroup === 'senior' ? 90 : 75,
        rationale: `Low systemic fatigue isolation targeting ${entry.muscle} (share 1.0) for extra volume without overtaxing recovery.`,
        sex,
        level,
        baseUrl,
        isMobility: isMob,
        ageGroup,
        recommendedAgeGroups: index.recommendedAgeGroups(pick),
      }),
    )
  }

  const nextLedger = ledger.map((entry) => {
    const u = updates.get(entry.muscle)
    if (!u) return entry
    if (deloadTriggered) {
      return { ...entry, weeklyTarget: Math.max(4, Math.round(entry.weeklyTarget * 0.6)), extraSetsAdded: 0 }
    }
    return {
      ...entry,
      weeklyTarget: entry.weeklyTarget + u.extra,
      extraSetsAdded: entry.extraSetsAdded + u.extra,
    }
  })

  return {
    ledger: nextLedger,
    deltas,
    recommendations: sortLeastToMostImpactful(recommendations),
    deloadTriggered,
  }
}
