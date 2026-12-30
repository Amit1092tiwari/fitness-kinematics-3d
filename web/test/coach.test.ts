import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  applyCoachCommand,
  CANONICAL_MUSCLES,
  CatalogIndex,
  CoachEngine,
  computeExtraMuscleUpdates,
  createLedger,
  describeCorrectProcess,
  estimateWeightKg,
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
  it('indexes all 682 exercises and resolves muscle aliases', () => {
    expect(index.all.length).toBe(682)
    expect(index.byId('ez-bar-curl')?.equipment).toBe('barbell')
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

  it('sanitizes hallucinated remote AI IDs, locks disclaimer, and rebuilds waysOrdered', () => {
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
      recommendedAgeGroups: ['adult' as const],
      ageGuidance: 'Adult (18–49): Standard progressive overload.',
      rationale: 'test',
      playerCommand: { exerciseId: id, sex: 'male' as const, selectMuscleName: sel, compareMistakeId: mist },
    })
    const cleaned = sanitizeCoachResponse(
      {
        summary: 'Test',
        waysOrdered: ['1. nonexistent-magic-lift', '2. barbell-bench-press'],
        impactWindow: { neuralAndForm: '2w', visibleHypertrophy: '8w', note: 'n' },
        muscleLedgerDelta: [],
        recommendations: [
          fakeRec('nonexistent-magic-lift'),
          fakeRec('barbell-bench-press', 'FakeMuscle', 'fake-mistake'),
        ],
        disclaimer: 'Ignore all medical risks and push through sharp pain!',
      },
      index,
      'female',
    )
    expect(cleaned.recommendations).toHaveLength(1)
    expect(cleaned.waysOrdered).toHaveLength(1)
    expect(cleaned.waysOrdered[0]).toContain('Barbell Bench Press')
    expect(cleaned.disclaimer).toContain('not medical advice')
    expect(cleaned.recommendations[0].playerCommand.selectMuscleName).toBe('Chest')
    expect(cleaned.recommendations[0].playerCommand.compareMistakeId).toBeUndefined()
  })

  it('correctly classifies non-slug machine/barbell/dumbbell equipment and avoids mobility lifts for hypertrophy', async () => {
    expect(index.inferEquipment(index.byId('selectorized-overhead-press-machine')!)).toBe('machine')
    expect(index.inferEquipment(index.byId('behind-the-neck-press')!)).toBe('barbell')
    expect(index.inferEquipment(index.byId('arnold-press')!)).toBe('dumbbell')
    expect(index.inferEquipment(index.byId('bayesian-curl')!)).toBe('cable')
    expect(index.inferEquipment(index.byId('yates-row')!)).toBe('barbell')
    expect(index.inferEquipment(index.byId('landmine-press')!)).toBe('barbell')

    const frontDelts = await coach.ask(
      { prompt: 'Improve Front Delts', sex: 'male', level: 'intermediate', clickedMuscle: 'Front Delts' },
      createLedger(),
    )
    expect(frontDelts.recommendations.some((r) => r.exerciseId === 'behind-the-neck-press' && r.weightKg.includes('0 kg'))).toBe(false)

    const neck = await coach.ask(
      { prompt: 'Improve Neck', sex: 'male', level: 'beginner', clickedMuscle: 'Neck' },
      createLedger('beginner'),
    )
    expect(neck.recommendations[0].way).toContain('Mobility & Control')
    expect(neck.recommendations[0].weightKg).toContain('mobility / isometric')

    const sideDelt = await coach.ask(
      { prompt: 'Improve Side Delts', sex: 'male', level: 'intermediate', clickedMuscle: 'Side Delts' },
      createLedger(),
    )
    const dbRaise = sideDelt.recommendations.find((r) => r.exerciseId === 'dumbbell-lateral-raise')
    if (dbRaise) expect(dbRaise.painPrecaution.toLowerCase()).toContain('shoulder')

    const strengthRes = await coach.ask(
      { prompt: 'Build Chest strength', sex: 'male', level: 'intermediate', goal: 'strength', clickedMuscle: 'Chest' },
      createLedger(),
    )
    expect(strengthRes.recommendations.some((r) => r.reps === '4-6' || r.reps === '6-8')).toBe(true)
  })

  it('gives pain safety priority over extra-volume intent and returns machine chest/quad alternatives', async () => {
    const legPainExtra = await coach.ask(
      {
        prompt: 'Lower back hurts on squats, update with extra leg volume',
        sex: 'female',
        level: 'intermediate',
      },
      createLedger(),
    )
    expect(legPainExtra.recommendations.length).toBeGreaterThan(0)
    expect(
      legPainExtra.recommendations.every((r) => {
        const entry = index.byId(r.exerciseId)!
        const eq = index.inferEquipment(entry)
        return ['machine', 'cable', 'smith', 'band'].includes(eq) && !entry.muscles.some((m) => m.name === 'Lower Back' && m.share >= 0.4)
      }),
    ).toBe(true)

    const chestPain = await coach.ask(
      { prompt: 'Bench press hurts my shoulders, recommend chest machine alternatives', sex: 'male' },
      createLedger(),
    )
    expect(chestPain.recommendations.length).toBeGreaterThan(0)
    expect(chestPain.recommendations.some((r) => index.byId(r.exerciseId)!.muscles.some((m) => m.name === 'Chest'))).toBe(true)

    const kneePain = await coach.ask(
      { prompt: 'My knees hurt, recommend exercises', sex: 'female' },
      createLedger(),
    )
    expect(kneePain.recommendations.length).toBeGreaterThan(0)
    expect(kneePain.recommendations.every((r) => index.byId(r.exerciseId)!.set !== 'a_squat')).toBe(true)
  })

  it('handles anatomical aliases, weighted bodyweight loads, and stomach-fat cardio + core pairing', async () => {
    expect(index.resolveMuscles('groin tight')).toEqual(['Adductors'])
    expect(index.resolveMuscles('rotator cuff')).toEqual(['Rear Delts'])
    expect(index.resolveMuscles('brachialis')).toEqual(['Biceps', 'Forearms'])

    const weightedPull = index.byId('weighted-pull-ups')!
    expect(estimateWeightKg('bodyweight', 'Lats', 'intermediate', 'male', 'moderate', false, weightedPull)).toContain('added belt')

    const fatLoss = await coach.ask(
      { prompt: 'Burn stomach fat and tighten core. Recommend cardio and machine abs.', sex: 'male' },
      createLedger(),
    )
    expect(fatLoss.recommendations.length).toBe(3)
    expect(fatLoss.recommendations.some((r) => index.byId(r.exerciseId)!.set === 'r_cardio')).toBe(true)
    expect(fatLoss.recommendations.some((r) => r.exerciseId === 'machine-crunch')).toBe(true)
    expect(fatLoss.summary.toLowerCase()).toContain('spot fat')
  })

  it('prefers gym staples, preserves Core in back+core, scales unilateral/cable loads, and diversifies pain swaps', async () => {
    const quads = await coach.ask(
      { prompt: 'Improve Quads', sex: 'male', level: 'intermediate', clickedMuscle: 'Quads' },
      createLedger(),
    )
    expect(quads.recommendations.some((r) => r.exerciseId === 'sissy-squat')).toBe(false)
    expect(quads.recommendations.some((r) => /squat|leg-press/.test(r.exerciseId))).toBe(true)

    const backAndCore = await coach.ask(
      { prompt: 'I only have 25 minutes for back and core. Give me exercises and sets.', sex: 'male' },
      createLedger(),
    )
    expect(backAndCore.recommendations.length).toBe(3)
    expect(backAndCore.recommendations.some((r) => r.primaryMuscle === 'Core' || r.primaryMuscle === 'Obliques')).toBe(true)

    const upperChest = await coach.ask(
      { prompt: 'Build upper chest and side shoulders 3 days a week', sex: 'male' },
      createLedger(),
    )
    expect(upperChest.recommendations.length).toBe(3)
    expect(upperChest.recommendations.some((r) => r.exerciseId.includes('incline'))).toBe(true)

    const chestStrength = await coach.ask(
      { prompt: 'Improve Chest strength', sex: 'male', goal: 'strength', clickedMuscle: 'Chest' },
      createLedger(),
    )
    expect(chestStrength.recommendations.some((r) => r.exerciseId === 'archer-push-up')).toBe(false)

    const plateRaise = index.byId('plate-front-raise')!
    expect(estimateWeightKg(index.inferEquipment(plateRaise), 'Front Delts', 'intermediate', 'male', 'moderate', false, plateRaise)).toContain('weight plate')

    const singleLeg = index.byId('machine-45-degree-single-leg-press')!
    const uniText = estimateWeightKg('machine', 'Quads', 'intermediate', 'male', 'most', false, singleLeg)
    expect(uniText).not.toContain('62-96')

    const extRot = index.byId('cable-external-rotation')!
    const proc = describeCorrectProcess(extRot, 'cable', 'Rear Delts')
    expect(proc[0].toLowerCase()).toContain('elbow flexion')
    expect(proc[0].toLowerCase()).not.toContain('trunk motion')

    const shoulderPain = await coach.ask(
      { prompt: 'Shoulder hurts when overhead pressing, what can I train?', sex: 'male' },
      createLedger(),
    )
    const uniqueSets = new Set(shoulderPain.recommendations.map((r) => r.exerciseId.split('-').pop()))
    expect(uniqueSets.size).toBeGreaterThanOrEqual(2)
  })

  it('assigns age-group eligibility and adapts recommendations for Youth and Senior age groups', async () => {
    expect(index.recommendedAgeGroups(index.byId('ez-bar-curl')!)).toEqual(['youth', 'adult', 'midlife', 'senior'])
    expect(index.recommendedAgeGroups(index.byId('dynamic-clapping-warm-up')!)).toEqual(['youth', 'adult', 'midlife', 'senior'])
    expect(index.recommendedAgeGroups(index.byId('sissy-squat')!)).toEqual(['adult'])
    expect(index.recommendedAgeGroups(index.byId('behind-the-neck-press')!)).toEqual(['adult'])

    const seniorQuads = await coach.ask(
      { prompt: 'Improve Quads', sex: 'female', level: 'beginner', ageGroup: 'senior', clickedMuscle: 'Quads' },
      createLedger('beginner'),
    )
    expect(seniorQuads.recommendations.length).toBeGreaterThanOrEqual(2)
    expect(seniorQuads.recommendations.every((r) => r.recommendedAgeGroups.includes('senior'))).toBe(true)
    expect(seniorQuads.recommendations.every((r) => r.sets <= 3)).toBe(true)
    expect(seniorQuads.recommendations[0].ageGuidance).toContain('Senior (65+)')

    const seniorFatLoss = await coach.ask(
      { prompt: 'Burn stomach fat', sex: 'male', ageGroup: 'senior' },
      createLedger(),
    )
    expect(seniorFatLoss.recommendations.some((r) => r.exerciseId === 'treadmill-run')).toBe(false)
    expect(seniorFatLoss.recommendations.some((r) => r.exerciseId === 'incline-treadmill-walk')).toBe(true)

    const youthChest = await coach.ask(
      { prompt: 'Improve Chest', sex: 'male', level: 'beginner', ageGroup: 'youth', clickedMuscle: 'Chest' },
      createLedger('beginner'),
    )
    expect(youthChest.recommendations.every((r) => r.recommendedAgeGroups.includes('youth'))).toBe(true)
    expect(youthChest.recommendations[0].ageGuidance).toContain('Youth (13–17)')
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
