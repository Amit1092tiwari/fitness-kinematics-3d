import type { Sex } from '../player'
import type { CatalogIndex } from './catalog'
import { computeExtraMuscleUpdates, WEEKLY_TARGETS } from './ledger'
import {
  buildStructuredRecommendation,
  classifyEquipmentImpact,
  sortLeastToMostImpactful,
} from './prescription'
import type {
  CoachCommand,
  CoachQuery,
  CoachRecommendation,
  CoachResponse,
  EquipmentKind,
  ImpactTier,
  MuscleLedgerEntry,
  TrainingLevel,
} from './types'

const DISCLAIMER =
  'Educational biomechanics & training guidance only, not medical advice. Stop and consult a qualified clinician if acute or radiating pain persists.'

const TIER_EQUIPMENT: Record<ImpactTier, EquipmentKind[]> = {
  least: ['bodyweight', 'band', 'suspension'],
  moderate: ['machine', 'cable', 'smith', 'dumbbell'],
  most: ['barbell', 'dumbbell', 'kettlebell'],
}

function buildImpactWindow(level: TrainingLevel, sets: number) {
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
    const entry = index.byId(rec.exerciseId)
    if (!entry) continue
    const cmd = rec.playerCommand ?? { exerciseId: entry.id, sex: fallbackSex }
    const sex: Sex = cmd.sex === 'female' ? 'female' : 'male'
    const selectMuscleName = entry.muscles.some((m) => m.name === cmd.selectMuscleName)
      ? cmd.selectMuscleName
      : entry.muscles[0]?.name
    const mistake = entry.mistakes.find((m) => m.id === cmd.compareMistakeId)
    const clampedSets = Math.min(8, Math.max(1, Math.round(rec.sets || 3)))
    const eq = index.inferEquipment(entry)
    const tier = rec.impactTier ?? classifyEquipmentImpact(eq)
    const built = buildStructuredRecommendation({
      ex: entry,
      eq,
      tier,
      primaryMuscle: selectMuscleName ?? rec.primaryMuscle ?? 'Chest',
      sets: clampedSets,
      reps: rec.reps || '8-12',
      restSeconds: rec.restSeconds || 90,
      rationale: rec.rationale || `Grounded exercise for ${selectMuscleName ?? 'target muscle'}.`,
      sex,
      level,
      preferMistakeId: mistake?.id,
      baseUrl,
    })
    const validCmd: CoachCommand = {
      ...built.playerCommand,
      compareMistakeId: mistake?.id,
      showWrong: Boolean(cmd.showWrong),
      speed: cmd.speed && cmd.speed > 0 && cmd.speed <= 2 ? cmd.speed : 1,
    }
    validRecommendations.push({
      ...built,
      way: rec.way || built.way,
      limitation: rec.limitation || built.limitation,
      correctProcess: rec.correctProcess?.length ? rec.correctProcess : built.correctProcess,
      weightKg: rec.weightKg || built.weightKg,
      expectedDuration: rec.expectedDuration || built.expectedDuration,
      visibleImpactAfter: rec.visibleImpactAfter || built.visibleImpactAfter,
      painPrecaution: rec.painPrecaution || built.painPrecaution,
      playerCommand: validCmd,
    })
  }
  const ordered = sortLeastToMostImpactful(validRecommendations)
  return {
    ...raw,
    waysOrdered: raw.waysOrdered?.length ? raw.waysOrdered : formatWaysOrdered(ordered),
    recommendations: ordered,
    disclaimer: raw.disclaimer || DISCLAIMER,
  }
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
          body: JSON.stringify({
            query,
            ledger,
            availableExerciseIds: this.index.all.map((e) => e.id),
          }),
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
    preferCompound: boolean,
    setsOverride?: string[],
    excludeMuscles?: string[],
  ) {
    const candidates = this.index.findExercises({
      muscle,
      minShare: 1,
      sets: setsOverride,
      excludeMuscles,
      equipment: setsOverride ? undefined : TIER_EQUIPMENT[tier],
      preferCompound: preferCompound || tier === 'most',
      preferIsolation: tier === 'least',
      limit: 8,
    })
    return candidates.find((c) => !pickedIds.has(c.id))
  }

  planLocally(query: CoachQuery, ledger: readonly MuscleLedgerEntry[]): CoachResponse {
    const level = query.level ?? 'intermediate'
    const cfg = WEEKLY_TARGETS[level]
    const prompt = query.prompt.trim()
    const isShort = /\b(20|25|30)\s*min|quick|short|time\b/i.test(prompt)
    const wantsExtra = /\b(extra|update|lagging|behind|more\s*volume|grow\s*more|add\s*sets?)\b/i.test(prompt)
    const wantsJointSafe = /\b(hurt|pain|ache|sore|joint|spine|lower\s*back\s*pain|machine\s*alt)\b/i.test(prompt)

    let targets = query.clickedMuscle ? [query.clickedMuscle] : this.index.resolveMuscles(prompt)
    if (!targets.length && query.currentExerciseId) {
      const cur = this.index.byId(query.currentExerciseId)
      if (cur?.muscles[0]) targets = [cur.muscles[0].name]
    }
    if (!targets.length) targets = ['Chest', 'Side Delts']

    if (wantsExtra) {
      const extra = computeExtraMuscleUpdates(ledger, this.index, targets, query.sex, level, query.baseUrl)
      const recs = extra.recommendations
      const summary = extra.deloadTriggered
        ? `High fatigue detected on ${targets.join(', ')}. Deloaded weekly set targets by ~40% before adding extra work.`
        : `Ways ordered least to most impactful for extra ${targets.join(' & ')} volume (${recs.length} updates, respecting compound share credit).`
      return {
        summary,
        waysOrdered: formatWaysOrdered(recs),
        impactWindow: buildImpactWindow(level, cfg.target + 2),
        muscleLedgerDelta: extra.deltas,
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    if (wantsJointSafe) {
      const focus = targets.find((m) => m !== 'Lower Back') ?? 'Quads'
      const machines = this.index.findExercises({
        muscle: focus,
        minShare: 1,
        sets: ['s_machines', 'c_legs', 'k_rows'],
        excludeMuscles: ['Lower Back'],
        limit: 3,
      })
      const tierNames: ImpactTier[] = ['least', 'moderate', 'most']
      const rawRecs = machines.map((m, i) => {
        const eq = this.index.inferEquipment(m)
        const tier = tierNames[Math.min(i, 2)]
        return buildStructuredRecommendation({
          ex: m,
          eq,
          tier,
          primaryMuscle: focus,
          sets: i === 0 ? 3 : 4,
          reps: i === 0 ? '12-15' : '10-12',
          restSeconds: i === 0 ? 75 : 90,
          rationale: `Back/joint-supported ${m.name} preserves ${focus} stimulus while removing lumbar shear.`,
          sex: query.sex,
          level,
          preferMistakeId: 'knees',
          baseUrl: query.baseUrl,
        })
      })
      const recs = sortLeastToMostImpactful(rawRecs)
      return {
        summary: `Ways ordered from least to most impactful for joint-safe ${focus} training (lower-back stress excluded).`,
        waysOrdered: formatWaysOrdered(recs),
        impactWindow: buildImpactWindow(level, 10),
        muscleLedgerDelta: [],
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    const perExerciseSets = isShort ? 3 : level === 'beginner' ? 3 : 4
    const pickedIds = new Set<string>()
    const rawRecs: CoachRecommendation[] = []

    if (targets.length === 1) {
      const muscle = targets[0]
      for (const tier of ['least', 'moderate', 'most'] as const) {
        const pick =
          this.pickForTier(muscle, tier, pickedIds, false) ??
          this.index
            .findExercises({ muscle, minShare: 1, limit: 8 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 0.4, limit: 8 })
            .find((c) => !pickedIds.has(c.id))
        if (!pick) continue
        pickedIds.add(pick.id)
        const eq = this.index.inferEquipment(pick)
        rawRecs.push(
          buildStructuredRecommendation({
            ex: pick,
            eq,
            tier,
            primaryMuscle: muscle,
            sets: tier === 'least' ? Math.max(2, perExerciseSets - 1) : perExerciseSets,
            reps: tier === 'least' ? '12-20' : pick.muscles.length <= 3 ? '10-15' : cfg.reps,
            restSeconds: tier === 'least' ? 60 : isShort ? 65 : cfg.restSeconds,
            rationale: `${muscle} (share 1.0)${pick.muscles.length > 1 ? ` + ${pick.muscles[1].name} (${pick.muscles[1].share})` : ''}.`,
            sex: query.sex,
            level,
            baseUrl: query.baseUrl,
          }),
        )
      }
    } else {
      const tierSlots: ImpactTier[] = isShort ? ['least', 'moderate', 'most'] : ['moderate', 'least', 'most']
      for (const [i, muscle] of targets.slice(0, 3).entries()) {
        const wantedTier = tierSlots[i % tierSlots.length]
        const pick =
          this.pickForTier(muscle, wantedTier, pickedIds, isShort) ??
          this.index
            .findExercises({ muscle, minShare: 1, limit: 8 })
            .find((c) => !pickedIds.has(c.id)) ??
          this.index
            .findExercises({ muscle, minShare: 0.4, limit: 8 })
            .find((c) => !pickedIds.has(c.id))
        if (!pick) continue
        pickedIds.add(pick.id)
        const eq = this.index.inferEquipment(pick)
        const tier = classifyEquipmentImpact(eq)
        rawRecs.push(
          buildStructuredRecommendation({
            ex: pick,
            eq,
            tier,
            primaryMuscle: muscle,
            sets: tier === 'least' ? Math.max(2, perExerciseSets - 1) : perExerciseSets,
            reps: pick.muscles.length <= 3 ? '12-15' : cfg.reps,
            restSeconds: isShort ? 65 : tier === 'least' ? 60 : cfg.restSeconds,
            rationale: `Primary ${muscle} mover (share 1.0)${pick.muscles.length > 1 ? ` with ${pick.muscles[1].name} synergy (${pick.muscles[1].share})` : ''}.`,
            sex: query.sex,
            level,
            baseUrl: query.baseUrl,
          }),
        )
      }
    }

    const recs = sortLeastToMostImpactful(rawRecs)
    const totalSetsPerFocus = Math.max(
      perExerciseSets * 2,
      Math.min(cfg.target, perExerciseSets * (isShort ? 2 : 3)),
    )
    const summary = isShort
      ? `25-minute plan ordered least to most impactful for ${targets.slice(0, 3).join(' & ')} (${recs.length} lifts, 60-65s rest).`
      : `Ways ordered least to most impactful for ${targets.slice(0, 3).join(' & ')} (${level}, ~${cfg.target} sets/week goal).`

    return {
      summary,
      waysOrdered: formatWaysOrdered(recs),
      impactWindow: buildImpactWindow(level, totalSetsPerFocus),
      muscleLedgerDelta: [],
      recommendations: recs,
      disclaimer: DISCLAIMER,
    }
  }
}
