import type { Sex } from '../player'
import type { CatalogIndex } from './catalog'
import { computeExtraMuscleUpdates, WEEKLY_TARGETS } from './ledger'
import {
  AGE_LABELS,
  buildStructuredRecommendation,
  classifyEquipmentImpact,
  sortLeastToMostImpactful,
} from './prescription'
import type {
  AgeGroup,
  CatalogExercise,
  CoachCommand,
  CoachQuery,
  CoachRecommendation,
  CoachResponse,
  EquipmentKind,
  ImpactTier,
  MuscleLedgerEntry,
  TrainingGoal,
  TrainingLevel,
} from './types'

const DISCLAIMER =
  'Educational biomechanics & training guidance only, not medical advice. Stop and consult a qualified clinician if acute or radiating pain persists.'

const TIER_EQUIPMENT: Record<ImpactTier, EquipmentKind[]> = {
  least: ['bodyweight', 'band', 'suspension'],
  moderate: ['machine', 'cable', 'smith', 'dumbbell'],
  most: ['barbell', 'dumbbell', 'kettlebell'],
}

function cleanText(value: unknown, fallback: string, maxLen = 280): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed.slice(0, maxLen) : fallback
}

function detectGoal(query: CoachQuery): TrainingGoal {
  if (query.goal) return query.goal
  const p = query.prompt
  if (/\b(mobility|stretch|flexib|tightness|warm-?up)\b/i.test(p)) return 'mobility'
  if (/\b(strength|heavy|max\s*weight|powerlift|1rm)\b/i.test(p)) return 'strength'
  if (/\b(condition|endurance|cardio|stamina|circuit)\b/i.test(p)) return 'conditioning'
  return 'hypertrophy'
}

function doseForGoal(
  goal: TrainingGoal,
  tier: ImpactTier,
  isMob: boolean,
  eq: EquipmentKind,
  muscleCount: number,
  isShort: boolean,
  baseSets: number,
  cfg: { reps: string; restSeconds: number },
  ageGroup: AgeGroup = 'adult',
): { sets: number; reps: string; restSeconds: number } {
  const ageRestBonus = ageGroup === 'senior' ? 30 : ageGroup === 'midlife' ? 15 : 0
  const maxSets = ageGroup === 'senior' || ageGroup === 'youth' ? 3 : 5
  if (isMob || goal === 'mobility') {
    return { sets: 2, reps: '30-45s hold / 8 slow', restSeconds: 45 }
  }
  if (goal === 'strength') {
    const isUnweighted = eq === 'bodyweight' || eq === 'band' || eq === 'suspension'
    const sets = Math.min(maxSets, tier === 'most' ? Math.max(3, baseSets) : Math.max(2, baseSets - 1))
    return {
      sets,
      reps: isUnweighted ? '6-10' : ageGroup === 'senior' || ageGroup === 'youth' ? '6-8' : muscleCount >= 3 || tier === 'most' ? '4-6' : '6-8',
      restSeconds: (isShort ? 90 : isUnweighted ? 90 : tier === 'most' ? 150 : 120) + ageRestBonus,
    }
  }
  if (goal === 'conditioning') {
    return {
      sets: Math.min(maxSets, Math.max(2, baseSets - 1)),
      reps: '15-20',
      restSeconds: 45 + Math.round(ageRestBonus / 2),
    }
  }
  return {
    sets: Math.min(maxSets, tier === 'least' ? Math.max(2, baseSets - 1) : baseSets),
    reps: tier === 'least' ? '12-20' : ageGroup === 'senior' || ageGroup === 'youth' ? '10-15' : muscleCount <= 3 ? '10-15' : cfg.reps,
    restSeconds: (tier === 'least' ? 60 : isShort ? 65 : cfg.restSeconds) + ageRestBonus,
  }
}

function inferPainExclusions(prompt: string): {
  excludeMuscles: string[]
  omitTargetMuscles: string[]
  excludeSets: string[]
  fallbackTarget?: string
  painSummary: string
} {
  const excludeMuscles: string[] = []
  const omitTargetMuscles: string[] = []
  const excludeSets: string[] = []
  let fallbackTarget: string | undefined
  const notes: string[] = []

  if (/\b(lower\s*back|lumbar|spine|back\s*(hurt|pain|ache))\b/i.test(prompt)) {
    excludeMuscles.push('Lower Back')
    omitTargetMuscles.push('Lower Back')
    excludeSets.push('d_hinge', 'a_squat')
    fallbackTarget ??= 'Quads'
    notes.push('lower-back stress excluded')
  }
  if (/\b(shoulder|rotator|imping)\b/i.test(prompt)) {
    omitTargetMuscles.push('Front Delts', 'Side Delts', 'Rear Delts')
    excludeSets.push('h_press')
    fallbackTarget ??= /\b(bench|chest|pec|push)\b/i.test(prompt) ? 'Chest' : 'Upper Back'
    notes.push('overhead/unstable shoulder torque reduced')
  }
  if (/\bknee/i.test(prompt)) {
    excludeMuscles.push('Quads')
    omitTargetMuscles.push('Quads', 'Hamstrings')
    excludeSets.push('a_squat', 'b_lunge')
    fallbackTarget ??= 'Glutes'
    notes.push('high-flexion knee load reduced')
  }
  if (/\b(wrist|elbow)\b/i.test(prompt)) {
    omitTargetMuscles.push('Forearms', 'Biceps', 'Triceps')
    notes.push('guided machine/cable joint path')
  }
  return {
    excludeMuscles,
    omitTargetMuscles,
    excludeSets,
    fallbackTarget,
    painSummary: notes.join('; ') || 'stabilized joint-friendly paths',
  }
}

function pickBestMistake(ex: CatalogExercise, primaryMuscle: string): string | undefined {
  const lower = primaryMuscle.toLowerCase()
  const regionMap: [RegExp, string][] = [
    [/quad|hamstring/, 'knees'],
    [/glute|adductor|abductor|hip flexor/, 'hips'],
    [/front delt|side delt|rear delt/, 'shoulders'],
    [/bicep|tricep|forearm/, 'elbows'],
    [/lower back|lat|upper back|trap/, 'back'],
    [/chest/, 'chest'],
    [/calf|tibialis/, 'feet'],
    [/neck/, 'neck'],
  ]
  const wantedRegion = regionMap.find(([re]) => re.test(lower))?.[1]
  if (wantedRegion) {
    const match = ex.mistakes.find((m) => m.region === wantedRegion && m.id !== 'tempo')
    if (match) return match.id
  }
  return ex.mistakes.find((m) => m.id !== 'tempo')?.id ?? ex.mistakes[0]?.id
}

function buildImpactWindow(level: TrainingLevel, sets: number, isMob: boolean) {
  if (isMob) {
    return {
      neuralAndForm: 'Immediate to 2 weeks (improved end-range comfort & posture)',
      visibleHypertrophy: 'Mobility & postural endurance improve over 3-6 weeks (low structural hypertrophy)',
      note: 'Controlled tempo without ballistic bouncing; pair with progressive loading when strength is the goal.',
    }
  }
  const neural =
    level === 'beginner'
      ? '1-3 weeks (rapid coordination & form stability)'
      : '2-4 weeks (neural efficiency & bar/load control)'
  const hypertrophy =
    sets >= 10
      ? '6-10 weeks for visible hypertrophy (with progressive overload, adequate protein, and sleep)'
      : '8-12 weeks at maintenance-to-moderate volume (or step up toward 10+ sets/week for faster growth)'
  return {
    neuralAndForm: neural,
    visibleHypertrophy: hypertrophy,
    note: 'Use slower 0.5x mistake views in Week 1-2 to lock in joint paths before pushing load.',
  }
}

function formatWaysOrdered(recs: readonly CoachRecommendation[]): string[] {
  return recs.map(
    (r) =>
      `${r.impactRank}. [${r.impactTier.toUpperCase()}] ${r.exerciseName} (${r.sets}×${r.reps} @ ${r.weightKg})`,
  )
}

/** Ensures external LLM outputs only cite real catalog IDs, valid muscles, and valid mistake IDs. */
export function sanitizeCoachResponse(
  raw: CoachResponse,
  index: CatalogIndex,
  fallbackSex: Sex,
  level: TrainingLevel = 'intermediate',
  baseUrl?: string,
): CoachResponse {
  const validRecommendations: CoachRecommendation[] = []
  for (const rec of raw.recommendations ?? []) {
    if (typeof rec?.exerciseId !== 'string') continue
    const entry = index.byId(rec.exerciseId)
    if (!entry) continue
    const cmd = rec.playerCommand ?? { exerciseId: entry.id, sex: fallbackSex }
    const sex: Sex = cmd.sex === 'female' ? 'female' : 'male'
    const selectMuscleName = entry.muscles.some((m) => m.name === cmd.selectMuscleName)
      ? cmd.selectMuscleName
      : entry.muscles[0]?.name
    const mistake = entry.mistakes.find((m) => m.id === cmd.compareMistakeId)
    const clampedSets = Math.min(8, Math.max(1, Math.round(Number(rec.sets) || 3)))
    const eq = index.inferEquipment(entry)
    const tier = rec.impactTier ?? classifyEquipmentImpact(eq, entry)
    const built = buildStructuredRecommendation({
      ex: entry,
      eq,
      tier,
      primaryMuscle: selectMuscleName ?? cleanText(rec.primaryMuscle, 'Chest', 40),
      sets: clampedSets,
      reps: cleanText(rec.reps, '8-12', 32),
      restSeconds: Math.min(300, Math.max(20, Math.round(Number(rec.restSeconds) || 90))),
      rationale: cleanText(rec.rationale, `Grounded exercise for ${selectMuscleName ?? 'target muscle'}.`),
      sex,
      level,
      preferMistakeId: mistake?.id,
      baseUrl,
      recommendedAgeGroups: index.recommendedAgeGroups(entry),
    })
    const validCmd: CoachCommand = {
      ...built.playerCommand,
      compareMistakeId: mistake?.id,
      showWrong: Boolean(cmd.showWrong),
      speed: cmd.speed && cmd.speed > 0 && cmd.speed <= 2 ? cmd.speed : 1,
    }
    const cleanSteps = Array.isArray(rec.correctProcess)
      ? rec.correctProcess.map((s) => cleanText(s, '', 240)).filter(Boolean).slice(0, 6)
      : []
    validRecommendations.push({
      ...built,
      way: cleanText(rec.way, built.way, 120),
      limitation: cleanText(rec.limitation, built.limitation, 240),
      correctProcess: cleanSteps.length ? cleanSteps : built.correctProcess,
      weightKg: cleanText(rec.weightKg, built.weightKg, 80),
      expectedDuration: cleanText(rec.expectedDuration, built.expectedDuration, 120),
      visibleImpactAfter: cleanText(rec.visibleImpactAfter, built.visibleImpactAfter, 200),
      painPrecaution: cleanText(rec.painPrecaution, built.painPrecaution, 260),
      playerCommand: validCmd,
    })
  }
  const ordered = sortLeastToMostImpactful(validRecommendations)
  return {
    summary: cleanText(raw.summary, 'Catalog-grounded exercise recommendations.', 240),
    waysOrdered: formatWaysOrdered(ordered),
    impactWindow: raw.impactWindow ?? buildImpactWindow(level, 10, false),
    muscleLedgerDelta: Array.isArray(raw.muscleLedgerDelta) ? raw.muscleLedgerDelta : [],
    recommendations: ordered,
    disclaimer: DISCLAIMER,
  }
}

function exerciseStem(id: string): string {
  return id
    .replace(/\b(single-arm|single-leg|one-arm|seated|standing|bar|rope|neutral-grip|overhand|underhand|close-grip|wide-grip|45-degree|horizontal)\b-?/g, '')
    .replace(/--+/g, '-')
    .replace(/^-|-$/g, '')
}

function promptKeywords(prompt: string): string[] {
  const kw: string[] = []
  if (/\b(upper\s*chest|incline)\b/i.test(prompt)) kw.push('incline')
  if (/\b(lower\s*chest|decline)\b/i.test(prompt)) kw.push('decline', 'dip')
  if (/\boverhead\b/i.test(prompt)) kw.push('overhead', 'military')
  return kw
}

/** Hybrid deterministic S&C + catalog-grounded Agentic Coach engine. */
export class CoachEngine {
  constructor(
    readonly index: CatalogIndex,
    readonly remoteEndpoint?: string,
  ) {}

  async ask(query: CoachQuery, ledger: readonly MuscleLedgerEntry[]): Promise<CoachResponse> {
    if (this.remoteEndpoint) {
      try {
        const res = await fetch(this.remoteEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, ledger }),
        })
        if (res.ok) {
          const data = (await res.json()) as CoachResponse
          return sanitizeCoachResponse(data, this.index, query.sex, query.level ?? 'intermediate', query.baseUrl)
        }
      } catch {
        // Fall through cleanly to local deterministic S&C coach engine.
      }
    }
    return this.planLocally(query, ledger)
  }

  private pickForTier(
    muscle: string,
    tier: ImpactTier,
    pickedIds: Set<string>,
    goal: TrainingGoal,
    isShort: boolean,
    preferKeywords: string[] = [],
    ageGroup: AgeGroup = 'adult',
  ) {
    const excludeMobility = goal !== 'mobility'
    const equip =
      goal === 'mobility'
        ? undefined
        : goal === 'strength' && tier === 'least'
          ? (['machine', 'cable', 'smith', 'dumbbell'] as EquipmentKind[])
          : TIER_EQUIPMENT[tier]
    const candidates = this.index.findExercises({
      muscle,
      minShare: 1,
      excludeMobility,
      onlyMobility: goal === 'mobility',
      equipment: equip,
      preferCompound: isShort || tier === 'most',
      preferStrength: goal === 'strength',
      preferIsolation: tier === 'least' && goal !== 'strength',
      preferKeywords,
      ageGroup,
      limit: 12,
    })
    return candidates.find((c) => !pickedIds.has(c.id))
  }

  planLocally(query: CoachQuery, ledger: readonly MuscleLedgerEntry[]): CoachResponse {
    const level = query.level ?? 'intermediate'
    const ageGroup: AgeGroup = query.ageGroup ?? 'adult'
    const goal = detectGoal(query)
    const cfg = WEEKLY_TARGETS[level]
    const prompt = query.prompt.trim()
    const kw = promptKeywords(prompt)
    const isShort = /\b(20|25|30)\s*min|quick|short|time\b/i.test(prompt)
    const wantsExtra = /\b(extra|update|lagging|behind|more\s*volume|grow\s*more|add\s*sets?)\b/i.test(prompt)
    const wantsJointSafe = /\b(hurt|pain|ache|injur|pinch|joint|spine|lower\s*back\s*pain|machine\s*alt)/i.test(prompt)
    const wantsFatLoss =
      /\b(fat\s*loss|burn\s*(fat|stomach|belly)|lose\s*(weight|fat|belly|stomach)|belly\s*fat|stomach\s*fat|slim|weight\s*loss|cardio\s*and\s*abs)\b/i.test(
        prompt,
      )

    const groups = query.clickedMuscle ? [[query.clickedMuscle]] : this.index.resolveMuscleGroups(prompt)
    let targets = query.clickedMuscle ? [query.clickedMuscle] : this.index.resolveMuscles(prompt)
    if (wantsJointSafe) {
      const pain = inferPainExclusions(prompt)
      const cleaned = targets.filter((m) => !pain.omitTargetMuscles.includes(m))
      const focus = cleaned[0] ?? pain.fallbackTarget ?? 'Quads'
      const candidatePools = [focus, ...(focus === 'Upper Back' ? ['Lats', 'Rear Delts'] : [])]
      const picked: CatalogExercise[] = []
      const usedIds = new Set<string>()
      const usedStems = new Set<string>()
      for (const m of candidatePools) {
        const pool = this.index.findExercises({
          muscle: m,
          minShare: 1,
          excludeMobility: true,
          equipment: ['machine', 'cable', 'smith'],
          excludeMuscles: pain.excludeMuscles,
          excludeSets: pain.excludeSets,
          ageGroup,
          limit: 12,
        })
        for (const item of pool) {
          const stem = exerciseStem(item.id)
          if (usedIds.has(item.id) || usedStems.has(stem)) continue
          usedIds.add(item.id)
          usedStems.add(stem)
          picked.push(item)
          break
        }
      }
      if (picked.length < 3) {
        const extraPool = this.index.findExercises({
          muscle: focus,
          minShare: 0.7,
          excludeMobility: true,
          equipment: ['machine', 'cable', 'smith', 'band'],
          excludeMuscles: pain.excludeMuscles,
          excludeSets: pain.excludeSets,
          ageGroup,
          limit: 12,
        })
        for (const item of extraPool) {
          if (picked.length >= 3) break
          if (usedIds.has(item.id)) continue
          usedIds.add(item.id)
          picked.push(item)
        }
      }
      const rawRecs = picked.slice(0, 3).map((m) => {
        const eq = this.index.inferEquipment(m)
        const actualTier = classifyEquipmentImpact(eq, m)
        const primaryM = m.muscles.find((x) => candidatePools.includes(x.name))?.name ?? focus
        const dose = doseForGoal(goal, actualTier, this.index.isMobility(m), eq, m.muscles.length, isShort, 3, cfg, ageGroup)
        return buildStructuredRecommendation({
          ex: m,
          eq,
          tier: actualTier,
          primaryMuscle: primaryM,
          sets: dose.sets,
          reps: dose.reps,
          restSeconds: dose.restSeconds,
          rationale: `Guided ${eq} option for ${primaryM} (${pain.painSummary}).`,
          sex: query.sex,
          level,
          preferMistakeId: pickBestMistake(m, primaryM),
          baseUrl: query.baseUrl,
          isMobility: this.index.isMobility(m),
          ageGroup,
          recommendedAgeGroups: this.index.recommendedAgeGroups(m),
        })
      })
      const recs = sortLeastToMostImpactful(rawRecs)
      return {
        summary: `Ways ordered least to most impactful for joint-safe ${focus} training (${pain.painSummary}).`,
        waysOrdered: formatWaysOrdered(recs),
        impactWindow: buildImpactWindow(level, 10, false),
        muscleLedgerDelta: [],
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    if (!targets.length && query.currentExerciseId) {
      const cur = this.index.byId(query.currentExerciseId)
      if (cur?.muscles[0]) targets = [cur.muscles[0].name]
    }
    if (!targets.length) targets = ['Chest', 'Side Delts']

    if (wantsFatLoss) {
      const incline = this.index.byId('incline-treadmill-walk') ?? this.index.findExercises({ sets: ['r_cardio'], limit: 1 })[0]
      const run =
        ageGroup === 'senior'
          ? (this.index.byId('steady-state-rowing-machine') ?? this.index.byId('cycling-intervals') ?? incline)
          : (this.index.byId('treadmill-run') ??
              this.index.byId('steady-state-rowing-machine') ??
              this.index.findExercises({ sets: ['r_cardio'], limit: 2 })[1])
      const coreMachine =
        this.index.byId('machine-crunch') ??
        this.index.byId('kneeling-cable-crunch') ??
        this.index.findExercises({ muscle: 'Core', minShare: 1, equipment: ['machine', 'cable'], ageGroup, limit: 1 })[0]
      const rawRecs: CoachRecommendation[] = []
      if (incline) {
        rawRecs.push(
          buildStructuredRecommendation({
            ex: incline,
            eq: this.index.inferEquipment(incline),
            tier: 'least',
            primaryMuscle: incline.muscles[0]?.name ?? 'Calves',
            sets: 1,
            reps: ageGroup === 'senior' ? '15-25 min' : '20-30 min',
            restSeconds: 60,
            rationale: 'Low-impact steady cardio increases daily calorie expenditure safely with minimal joint fatigue.',
            sex: query.sex,
            level,
            baseUrl: query.baseUrl,
            ageGroup,
            recommendedAgeGroups: this.index.recommendedAgeGroups(incline),
          }),
        )
      }
      if (run && run.id !== incline?.id) {
        rawRecs.push(
          buildStructuredRecommendation({
            ex: run,
            eq: this.index.inferEquipment(run),
            tier: 'moderate',
            primaryMuscle: run.muscles[0]?.name ?? 'Quads',
            sets: 1,
            reps: ageGroup === 'senior' ? '12-20 min' : '15-25 min',
            restSeconds: 60,
            rationale:
              ageGroup === 'senior'
                ? 'Joint-friendly rhythmic conditioning boosts overall calorie burn without running impact.'
                : 'Higher-output treadmill/erg conditioning accelerates overall calorie burn (supports waist fat loss with diet).',
            sex: query.sex,
            level,
            baseUrl: query.baseUrl,
            ageGroup,
            recommendedAgeGroups: this.index.recommendedAgeGroups(run),
          }),
        )
      }
      if (coreMachine) {
        rawRecs.push(
          buildStructuredRecommendation({
            ex: coreMachine,
            eq: this.index.inferEquipment(coreMachine),
            tier: 'most',
            primaryMuscle: 'Core',
            sets: ageGroup === 'senior' || ageGroup === 'youth' ? 3 : 4,
            reps: '12-15',
            restSeconds: ageGroup === 'senior' ? 75 : 60,
            rationale: 'Direct progressive ab resistance builds Core thickness and definition (spot fat loss from cardio alone does not build abs).',
            sex: query.sex,
            level,
            baseUrl: query.baseUrl,
            ageGroup,
            recommendedAgeGroups: this.index.recommendedAgeGroups(coreMachine),
          }),
        )
      }
      const recs = sortLeastToMostImpactful(rawRecs)
      return {
        summary:
          'Fat-loss + stomach plan: cardio drives whole-body calorie burn while Core machine resistance strengthens abs (spot fat reduction is not possible).',
        waysOrdered: formatWaysOrdered(recs),
        impactWindow: {
          neuralAndForm: '1-2 weeks (cardio rhythm & core bracing)',
          visibleHypertrophy: '4-10 weeks for waist fat reduction & abdominal definition (requires calorie deficit + consistent cardio/Core work)',
          note: 'Use Treadmill / Rowing for overall energy burn and Machine Crunch / Cable Crunch for loaded Core hypertrophy.',
        },
        muscleLedgerDelta: [],
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    if (wantsExtra) {
      const extra = computeExtraMuscleUpdates(ledger, this.index, targets, query.sex, level, query.baseUrl, ageGroup)
      const recs = extra.recommendations
      const summary = extra.deloadTriggered
        ? `High fatigue detected on ${targets.join(', ')}. Deloaded weekly set targets by ~40% before adding extra work.`
        : `Ways ordered least to most impactful for extra ${targets.join(' & ')} volume (${recs.length} updates, respecting compound share credit).`
      return {
        summary,
        waysOrdered: formatWaysOrdered(recs),
        impactWindow: buildImpactWindow(level, cfg.target + 2, false),
        muscleLedgerDelta: extra.deltas,
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    const perExerciseSets = isShort ? 3 : level === 'beginner' ? 3 : 4
    const pickedIds = new Set<string>()
    const rawRecs: CoachRecommendation[] = []

    if (targets.length === 1) {
      const muscle = targets[0]
      for (const wantedTier of ['least', 'moderate', 'most'] as const) {
        const pick =
          this.pickForTier(muscle, wantedTier, pickedIds, goal, isShort, kw, ageGroup) ??
          this.index
            .findExercises({ muscle, minShare: 1, excludeMobility: goal !== 'mobility', preferKeywords: kw, ageGroup, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 1, excludeMobility: goal !== 'mobility', preferKeywords: kw, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 1, ageGroup, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 1, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 0.4, limit: 12 })
            .find((c) => !pickedIds.has(c.id))
        if (!pick) continue
        pickedIds.add(pick.id)
        const eq = this.index.inferEquipment(pick)
        const mob = this.index.isMobility(pick)
        const actualTier = mob ? 'least' : classifyEquipmentImpact(eq, pick)
        const dose = doseForGoal(goal, actualTier, mob, eq, pick.muscles.length, isShort, perExerciseSets, cfg, ageGroup)
        const share = pick.muscles.find((m) => m.name === muscle)?.share ?? 1
        rawRecs.push(
          buildStructuredRecommendation({
            ex: pick,
            eq,
            tier: actualTier,
            primaryMuscle: muscle,
            sets: dose.sets,
            reps: dose.reps,
            restSeconds: dose.restSeconds,
            rationale: `${muscle} (share ${share})${pick.muscles.length > 1 ? ` + ${pick.muscles[1].name} (${pick.muscles[1].share})` : ''}.`,
            sex: query.sex,
            level,
            preferMistakeId: pickBestMistake(pick, muscle),
            baseUrl: query.baseUrl,
            isMobility: mob,
            ageGroup,
            recommendedAgeGroups: this.index.recommendedAgeGroups(pick),
          }),
        )
      }
    } else {
      const multiSlots: string[] = []
      const srcGroups = groups.length >= 2 ? groups : targets.map((m) => [m])
      for (let round = 0; multiSlots.length < 3 && round < 3; round++) {
        for (const g of srcGroups) {
          if (multiSlots.length >= 3) break
          const m = g[round % g.length]
          if (m && (!multiSlots.includes(m) || srcGroups.length === 2)) multiSlots.push(m)
        }
      }
      const chosenMuscles = multiSlots.length ? multiSlots : targets.slice(0, 3)
      const tierSlots: ImpactTier[] = ['least', 'moderate', 'most']
      for (const [i, muscle] of chosenMuscles.entries()) {
        const wantedTier = tierSlots[i % tierSlots.length]
        const pick =
          this.pickForTier(muscle, wantedTier, pickedIds, goal, isShort, kw, ageGroup) ??
          this.index
            .findExercises({ muscle, minShare: 1, excludeMobility: goal !== 'mobility', preferKeywords: kw, ageGroup, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 1, excludeMobility: goal !== 'mobility', preferKeywords: kw, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 1, limit: 12 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 0.4, limit: 12 })
            .find((c) => !pickedIds.has(c.id))
        if (!pick) continue
        pickedIds.add(pick.id)
        const eq = this.index.inferEquipment(pick)
        const mob = this.index.isMobility(pick)
        const actualTier = mob ? 'least' : classifyEquipmentImpact(eq, pick)
        const dose = doseForGoal(goal, actualTier, mob, eq, pick.muscles.length, isShort, perExerciseSets, cfg, ageGroup)
        rawRecs.push(
          buildStructuredRecommendation({
            ex: pick,
            eq,
            tier: actualTier,
            primaryMuscle: muscle,
            sets: dose.sets,
            reps: dose.reps,
            restSeconds: dose.restSeconds,
            rationale: `Primary ${muscle} mover (share 1.0)${pick.muscles.length > 1 ? ` with ${pick.muscles[1].name} synergy (${pick.muscles[1].share})` : ''}.`,
            sex: query.sex,
            level,
            preferMistakeId: pickBestMistake(pick, muscle),
            baseUrl: query.baseUrl,
            isMobility: mob,
            ageGroup,
            recommendedAgeGroups: this.index.recommendedAgeGroups(pick),
          }),
        )
      }
      targets = [...new Set(chosenMuscles)]
    }

    const recs = sortLeastToMostImpactful(rawRecs)
    const allMobility = recs.length > 0 && recs.every((r) => this.index.isMobility(this.index.byId(r.exerciseId)!))
    const totalSetsPerFocus = Math.max(
      perExerciseSets * 2,
      Math.min(cfg.target, perExerciseSets * (isShort ? 2 : 3)),
    )
    const summary = isShort
      ? `25-minute ${goal} plan ordered least to most impactful for ${targets.slice(0, 3).join(' & ')} (${AGE_LABELS[ageGroup]}, ${recs.length} lifts).`
      : allMobility
        ? `Mobility & control drills ordered for ${targets.slice(0, 3).join(' & ')} (${AGE_LABELS[ageGroup]}).`
        : `Ways ordered least to most impactful for ${targets.slice(0, 3).join(' & ')} (${AGE_LABELS[ageGroup]}, ${goal}, ${level}).`

    return {
      summary,
      waysOrdered: formatWaysOrdered(recs),
      impactWindow: buildImpactWindow(level, totalSetsPerFocus, allMobility),
      muscleLedgerDelta: [],
      recommendations: recs,
      disclaimer: DISCLAIMER,
    }
  }
}
