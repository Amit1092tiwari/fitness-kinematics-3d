import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  applyCoachCommand,
  CANONICAL_MUSCLES,
  CatalogIndex,
  CoachEngine,
  computeExtraMuscleUpdates,
  createLedger,
  logCompletedSets,
  sanitizeCoachResponse,
  type CatalogExercise,
} from '../src/coach'
import type { ExercisePlayer } from '../src/player'

const catalog: CatalogExercise[] = JSON.parse(
  readFileSync(new URL('../../data/catalog.json', import.meta.url), 'utf8'),
)
const index = new CatalogIndex(catalog)

describe('CatalogIndex & MuscleLedger', () => {
  it('indexes all 680 exercises and resolves muscle aliases', () => {
    expect(index.all.length).toBe(680)
    expect(CANONICAL_MUSCLES.length).toBe(22)
    expect(index.resolveMuscles('upper chest and side shoulders')).toEqual(['Chest', 'Side Delts'])
    const chest = index.findExercises({ muscle: 'Chest', minShare: 1, limit: 5 })
    expect(chest.length).toBe(5)
    expect(chest.every((e) => e.muscles.some((m) => m.name === 'Chest' && m.share === 1))).toBe(true)
  })

  it('credits primary and fractional secondary sets in MuscleLedger', () => {
    const bench = index.byId('barbell-bench-press')!
    const start = createLedger('intermediate')
    const { ledger, deltas } = logCompletedSets(start, bench, 4, 8, 1)
    expect(deltas.find((d) => d.muscle === 'Chest')?.updatedWeeklySets).toBe(4)
    expect(deltas.find((d) => d.muscle === 'Front Delts')?.updatedWeeklySets).toBe(2.4)
    expect(deltas.find((d) => d.muscle === 'Triceps')?.updatedWeeklySets).toBe(2.4)
    expect(ledger.find((e) => e.muscle === 'Quads')?.effectiveSets).toBe(0)
  })

  it('suggests extra isolation sets for lagging muscles and deloads under high fatigue', () => {
    const start = createLedger('intermediate')
    const extra = computeExtraMuscleUpdates(start, index, ['Biceps', 'Rear Delts'], 'male', 'intermediate')
    expect(extra.deloadTriggered).toBe(false)
    expect(extra.recommendations.length).toBe(2)
    expect(extra.ledger.find((e) => e.muscle === 'Biceps')?.extraSetsAdded).toBe(2)

    const fatigued = start.map((e) =>
      e.muscle === 'Biceps' ? { ...e, lastRpe: 9.5, soreness: 3 as const } : e,
    )
    const deload = computeExtraMuscleUpdates(fatigued, index, ['Biceps'], 'male', 'intermediate')
    expect(deload.deloadTriggered).toBe(true)
    expect(deload.recommendations).toEqual([])
    expect(deload.ledger.find((e) => e.muscle === 'Biceps')?.weeklyTarget).toBe(7)
  })
})

describe('CoachEngine & ExercisePlayer Bridge', () => {
  const coach = new CoachEngine(index)

  it.each([
    'Recommend Chest exercises with sets, kg weight, and impact duration',
    'Build upper chest and side shoulders 3 days a week, how many sets and when will I see impact?',
    'My biceps and rear delts feel fresh after 4 weeks. Update with extra sets.',
    'Squats hurt my lower back. Recommend machine quad alternatives.',
    'I only have 25 minutes for back and core. Give me exercises and sets.',
  ])('orders ways least-to-most with structured limits, kg weight, and precautions for: %s', async (prompt) => {
    const res = await coach.ask({ prompt, sex: 'female', level: 'intermediate' }, createLedger())
    expect(res.recommendations.length).toBeGreaterThan(0)
    expect(res.waysOrdered.length).toBe(res.recommendations.length)
    const order = { least: 1, moderate: 2, most: 3 }
    let prevTier = 0
    for (const [i, rec] of res.recommendations.entries()) {
      expect(rec.impactRank).toBe(i + 1)
      expect(order[rec.impactTier]).toBeGreaterThanOrEqual(prevTier)
      prevTier = order[rec.impactTier]
      const entry = index.byId(rec.exerciseId)
      expect(entry).toBeDefined()
      expect(rec.exerciseLink).toBe(`#${rec.exerciseId}/female`)
      expect(rec.limitation.length).toBeGreaterThan(10)
      expect(rec.correctProcess.length).toBeGreaterThanOrEqual(3)
      expect(rec.weightKg).toContain('kg')
      expect(rec.expectedDuration).toContain('weeks')
      expect(rec.visibleImpactAfter).toContain('weeks')
      expect(rec.painPrecaution.length).toBeGreaterThan(15)
      if (rec.playerCommand.compareMistakeId) {
        expect(entry!.mistakes.some((m) => m.id === rec.playerCommand.compareMistakeId)).toBe(true)
      }
    }
  })

  it('produces least, moderate, and most tiers and full URLs across all 22 body parts', async () => {
    const base = 'https://amit1092tiwari.github.io/fitness-kinematics-3d/'
    for (const part of CANONICAL_MUSCLES) {
      const res = await coach.ask(
        { prompt: `Improve ${part}`, sex: 'male', level: 'beginner', clickedMuscle: part, baseUrl: base },
        createLedger('beginner'),
      )
      expect(res.recommendations.length).toBeGreaterThanOrEqual(2)
      expect(res.recommendations[0].exerciseUrl).toBe(`${base}#${res.recommendations[0].exerciseId}/male`)
      expect(res.recommendations.some((r) => r.primaryMuscle === part)).toBe(true)
    }
  })

  it('sanitizes hallucinated remote AI IDs before reaching the player', () => {
    const fakeRec = (id: string, sel?: string, mist?: string) => ({
      impactRank: 1,
      impactTier: 'most' as const,
      way: 'Custom',
      exerciseId: id,
      exerciseName: id,
      exerciseLink: `#${id}/male`,
      exerciseUrl: `#${id}/male`,
      primaryMuscle: 'Chest',
      limitation: 'Limit',
      correctProcess: ['Step 1', 'Step 2', 'Step 3'],
      sets: 3,
      reps: '10',
      weightKg: '30 kg',
      restSeconds: 90,
      expectedDuration: '8 min / 6 weeks',
      visibleImpactAfter: '6-10 weeks',
      painPrecaution: 'Stop if sharp pain',
      rationale: 'test',
      playerCommand: { exerciseId: id, sex: 'male' as const, selectMuscleName: sel, compareMistakeId: mist },
    })
    const cleaned = sanitizeCoachResponse(
      {
        summary: 'Test',
        waysOrdered: [],
        impactWindow: { neuralAndForm: '2w', visibleHypertrophy: '8w', note: 'n' },
        muscleLedgerDelta: [],
        recommendations: [
          fakeRec('nonexistent-magic-lift'),
          fakeRec('barbell-bench-press', 'FakeMuscle', 'fake-mistake'),
        ],
        disclaimer: '',
      },
      index,
      'female',
    )
    expect(cleaned.recommendations).toHaveLength(1)
    expect(cleaned.recommendations[0].playerCommand.selectMuscleName).toBe('Chest')
    expect(cleaned.recommendations[0].playerCommand.compareMistakeId).toBeUndefined()
  })

  it('drives ExercisePlayer load, select, compare, and speed via applyCoachCommand', async () => {
    const load = vi.fn().mockResolvedValue(true)
    const select = vi.fn()
    const compare = vi.fn()
    const fakePlayer = { load, select, compare, speed: 1 } as unknown as ExercisePlayer

    const result = await applyCoachCommand(fakePlayer, index, {
      exerciseId: 'barbell-bench-press',
      sex: 'female',
      selectMuscleName: 'Front Delts',
      compareMistakeId: 'flare',
      showWrong: true,
      speed: 0.5,
    })

    expect(result.loaded).toBe(true)
    expect(load).toHaveBeenCalledWith('barbell-bench-press', 'female', [1, 0.6, 0.6])
    expect(select).toHaveBeenCalledWith(2)
    expect(compare).toHaveBeenCalledWith({ id: 'flare', region: 'elbows' }, true)
    expect(fakePlayer.speed).toBe(0.5)
  })
})
