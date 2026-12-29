import type { Sex } from '../player'
import type { CatalogIndex } from './catalog'
import { computeExtraMuscleUpdates, WEEKLY_TARGETS } from './ledger'
import type {
  CatalogExercise,
  CoachCommand,
  CoachQuery,
  CoachRecommendation,
  CoachResponse,
  MuscleLedgerEntry,
  TrainingLevel,
} from './types'

const DISCLAIMER =
  'Educational biomechanics & training guidance only, not medical advice. Stop and consult a qualified clinician if acute or radiating pain persists.'

function buildImpactWindow(level: TrainingLevel, sets: number) {
  const neural = level === 'beginner' ? '1-3 weeks (rapid coordination & form stability)' : '2-4 weeks (neural efficiency & bar/load control)'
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

function makeRec(
  ex: CatalogExercise,
  muscle: string,
  sets: number,
  reps: string,
  restSeconds: number,
  rationale: string,
  sex: Sex,
  preferMistakeId?: string,
): CoachRecommendation {
  const mistake =
    (preferMistakeId ? ex.mistakes.find((m) => m.id === preferMistakeId) : undefined) ?? ex.mistakes[0]
  return {
    exerciseId: ex.id,
    exerciseName: ex.name,
    primaryMuscle: muscle,
    sets,
    reps,
    restSeconds,
    rationale,
    playerCommand: {
      exerciseId: ex.id,
      sex,
      selectMuscleName: muscle,
      compareMistakeId: mistake?.id,
      showWrong: false,
      speed: 1,
    },
  }
}

/** Ensures external LLM outputs only cite real catalog IDs, valid muscles, and valid mistake IDs. */
export function sanitizeCoachResponse(
  raw: CoachResponse,
  index: CatalogIndex,
  fallbackSex: Sex,
): CoachResponse {
  const validRecommendations: CoachRecommendation[] = []
  for (const rec of raw.recommendations ?? []) {
    const entry = index.byId(rec.exerciseId)
    if (!entry) continue
    const cmd = rec.playerCommand ?? { exerciseId: entry.id, sex: fallbackSex }
    const selectMuscleName = entry.muscles.some((m) => m.name === cmd.selectMuscleName)
      ? cmd.selectMuscleName
      : entry.muscles[0]?.name
    const mistake = entry.mistakes.find((m) => m.id === cmd.compareMistakeId)
    const clampedSets = Math.min(8, Math.max(1, Math.round(rec.sets || 3)))
    const validCmd: CoachCommand = {
      exerciseId: entry.id,
      sex: cmd.sex === 'female' ? 'female' : 'male',
      selectMuscleName,
      compareMistakeId: mistake?.id,
      showWrong: Boolean(cmd.showWrong),
      speed: cmd.speed && cmd.speed > 0 && cmd.speed <= 2 ? cmd.speed : 1,
    }
    validRecommendations.push({
      ...rec,
      exerciseId: entry.id,
      exerciseName: entry.name,
      primaryMuscle: selectMuscleName ?? rec.primaryMuscle,
      sets: clampedSets,
      playerCommand: validCmd,
    })
  }
  return {
    ...raw,
    recommendations: validRecommendations,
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
          return sanitizeCoachResponse(data, this.index, query.sex)
        }
      } catch {
        // Fall through cleanly to local deterministic S&C coach engine.
      }
    }
    return this.planLocally(query, ledger)
  }

  planLocally(query: CoachQuery, ledger: readonly MuscleLedgerEntry[]): CoachResponse {
    const level = query.level ?? 'intermediate'
    const cfg = WEEKLY_TARGETS[level]
    const prompt = query.prompt.trim()
    const isShort = /\b(20|25|30)\s*min|quick|short|time\b/i.test(prompt)
    const wantsExtra = /\b(extra|update|lagging|behind|more\s*volume|grow\s*more|add\s*sets?)\b/i.test(prompt)
    const wantsJointSafe = /\b(hurt|pain|ache|sore|joint|spine|lower\s*back\s*pain|machine\s*alt)\b/i.test(prompt)

    let targets = this.index.resolveMuscles(prompt)
    if (!targets.length && query.clickedMuscle) targets = [query.clickedMuscle]
    if (!targets.length && query.currentExerciseId) {
      const cur = this.index.byId(query.currentExerciseId)
      if (cur?.muscles[0]) targets = [cur.muscles[0].name]
    }
    if (!targets.length) targets = ['Chest', 'Side Delts']

    // Extra muscle updation workflow
    if (wantsExtra) {
      const extra = computeExtraMuscleUpdates(ledger, this.index, targets, query.sex, level)
      const recs = extra.recommendations
      const summary = extra.deloadTriggered
        ? `High fatigue detected on ${targets.join(', ')}. Deloaded weekly set targets by ~40% before adding extra work.`
        : `Updated your Muscle Ledger with extra isolation volume for ${targets.join(' & ')} (${recs.length} targeted add-ons, respecting compound share credit).`
      return {
        summary,
        impactWindow: buildImpactWindow(level, cfg.target + 2),
        muscleLedgerDelta: extra.deltas,
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    // Joint-friendly machine substitution workflow
    if (wantsJointSafe) {
      const focus = targets.find((m) => m !== 'Lower Back') ?? 'Quads'
      const machines = this.index.findExercises({
        muscle: focus,
        minShare: 1,
        sets: ['s_machines', 'c_legs', 'k_rows'],
        excludeMuscles: ['Lower Back'],
        limit: 2,
      })
      const recs = machines.map((m) =>
        makeRec(
          m,
          focus,
          isShort ? 3 : 4,
          '10-12',
          90,
          `Back/joint-supported ${m.name} maximizes ${focus} stimulus while minimizing spinal shear.`,
          query.sex,
          'knees',
        ),
      )
      return {
        summary: `Swapped to machine-stabilized ${focus} patterns (${recs.map((r) => r.exerciseName).join(', ')}) to reduce lower-back/joint fatigue.`,
        impactWindow: buildImpactWindow(level, 10),
        muscleLedgerDelta: [],
        recommendations: recs,
        disclaimer: DISCLAIMER,
      }
    }

    // Standard muscle/duration/time-constrained prescription
    const perExerciseSets = isShort ? 3 : level === 'beginner' ? 3 : 4
    const maxMuscles = isShort ? 3 : 4
    const pickedIds = new Set<string>()
    const recommendations: CoachRecommendation[] = []

    for (const muscle of targets.slice(0, maxMuscles)) {
      const candidates = this.index.findExercises({
        muscle,
        minShare: 1,
        preferCompound: isShort || muscle === 'Chest' || muscle === 'Lats' || muscle === 'Quads',
        preferIsolation: !isShort && (muscle === 'Side Delts' || muscle === 'Rear Delts' || muscle === 'Biceps'),
        limit: 6,
      })
      const pick = candidates.find((c) => !pickedIds.has(c.id))
      if (!pick) continue
      pickedIds.add(pick.id)
      const isIso = pick.muscles.length <= 3
      recommendations.push(
        makeRec(
          pick,
          muscle,
          perExerciseSets,
          isIso ? '12-15' : cfg.reps,
          isShort ? 65 : cfg.restSeconds,
          `Primary ${muscle} mover (share 1.0)${pick.muscles.length > 1 ? ` with ${pick.muscles[1].name} synergy (${pick.muscles[1].share})` : ''}.`,
          query.sex,
        ),
      )
    }

    const totalSetsPerFocus = Math.max(
      perExerciseSets * 2,
      Math.min(cfg.target, perExerciseSets * (isShort ? 2 : 3)),
    )
    const summary = isShort
      ? `25-minute time-efficient plan targeting ${targets.slice(0, maxMuscles).join(' & ')}: ${recommendations.length} high-overlap lifts, ${perExerciseSets} sets each with 65s rest.`
      : `Targeted ${targets.slice(0, maxMuscles).join(' & ')} plan (${level}): aim for ~${cfg.target} effective sets/week (${perExerciseSets} sets/exercise). Expect form & neural gains in weeks 1-3 and visible hypertrophy in weeks 6-12.`

    return {
      summary,
      impactWindow: buildImpactWindow(level, totalSetsPerFocus),
      muscleLedgerDelta: [],
      recommendations,
      disclaimer: DISCLAIMER,
    }
  }
}
