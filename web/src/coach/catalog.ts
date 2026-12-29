import type { CatalogExercise, EquipmentKind } from './types'

export const CANONICAL_MUSCLES = [
  'Quads',
  'Glutes',
  'Hamstrings',
  'Adductors',
  'Abductors',
  'Calves',
  'Tibialis',
  'Hip Flexors',
  'Chest',
  'Front Delts',
  'Side Delts',
  'Rear Delts',
  'Triceps',
  'Biceps',
  'Forearms',
  'Lats',
  'Upper Back',
  'Traps',
  'Lower Back',
  'Core',
  'Obliques',
  'Neck',
] as const

const MUSCLE_ALIASES: [RegExp, string[]][] = [
  [/\b(upper\s*chest|chest|pecs?|pectorals?)\b/i, ['Chest']],
  [/\b(side\s*(delts?|shoulders?)|lateral\s*(delts?|shoulders?))\b/i, ['Side Delts']],
  [/\b(rear\s*(delts?|shoulders?)|posterior\s*delts?)\b/i, ['Rear Delts']],
  [/\b(front\s*(delts?|shoulders?)|anterior\s*delts?)\b/i, ['Front Delts']],
  [/\b(shoulders?|delts?)\b/i, ['Side Delts', 'Front Delts', 'Rear Delts']],
  [/\b(lats?|latissimus)\b/i, ['Lats']],
  [/\b(upper\s*back|mid\s*back|rhomboids?|rows?)\b/i, ['Upper Back', 'Lats']],
  [/\b(lower\s*back|erectors?|lumbar)\b/i, ['Lower Back']],
  [/\bback\b/i, ['Lats', 'Upper Back', 'Rear Delts']],
  [/\btraps?\b/i, ['Traps']],
  [/\bbiceps?\b/i, ['Biceps']],
  [/\btriceps?\b/i, ['Triceps']],
  [/\bforearms?|grip\b/i, ['Forearms']],
  [/\barms?\b/i, ['Biceps', 'Triceps']],
  [/\bquads?|quadriceps?|thighs?\b/i, ['Quads']],
  [/\bhamstrings?|hams?\b/i, ['Hamstrings']],
  [/\bhip\s*flexors?\b/i, ['Hip Flexors']],
  [/\bglutes?|butt|hips?\b/i, ['Glutes']],
  [/\badductors?|inner\s*thighs?\b/i, ['Adductors']],
  [/\babductors?|outer\s*hips?\b/i, ['Abductors']],
  [/\btibialis|shins?\b/i, ['Tibialis']],
  [/\bcalves?|calf|soleus|gastroc\b/i, ['Calves']],
  [/\blegs?|lower\s*body\b/i, ['Quads', 'Hamstrings', 'Glutes']],
  [/\b(abs?|core|abdominals?|stomach)\b/i, ['Core', 'Obliques']],
  [/\bobliques?\b/i, ['Obliques']],
  [/\bneck\b/i, ['Neck']],
]

export interface ExerciseFilter {
  muscle?: string
  minShare?: number
  sets?: string[]
  excludeSets?: string[]
  equipment?: EquipmentKind[]
  excludeMuscles?: string[]
  preferCompound?: boolean
  preferIsolation?: boolean
  limit?: number
}

/** Deterministic query index over `data/catalog.json` so AI recommendations never invent IDs. */
export class CatalogIndex {
  private readonly byIdMap = new Map<string, CatalogExercise>()

  constructor(readonly all: readonly CatalogExercise[]) {
    for (const ex of all) this.byIdMap.set(ex.id, ex)
  }

  byId(id: string) {
    return this.byIdMap.get(id)
  }

  inferEquipment(ex: CatalogExercise): EquipmentKind {
    const id = ex.id
    if (id.includes('smith-machine')) return 'smith'
    if (ex.set === 's_machines' || id.startsWith('machine-') || id.startsWith('lever-') || id.startsWith('hammer-strength-')) {
      return 'machine'
    }
    if (ex.set === 'p_straps' || id.startsWith('suspension-') || id.includes('trx')) return 'suspension'
    if (id.includes('cable')) return 'cable'
    if (id.includes('band')) return 'band'
    if (id.includes('kettlebell')) return 'kettlebell'
    if (id.includes('dumbbell')) return 'dumbbell'
    if (id.includes('barbell') || id.includes('ez-bar') || id.includes('trap-bar')) return 'barbell'
    return 'bodyweight'
  }

  findExercises(filter: ExerciseFilter): CatalogExercise[] {
    const minShare = filter.minShare ?? 0.7
    const limit = filter.limit ?? 8
    const equipSet = filter.equipment ? new Set(filter.equipment) : null
    const setFilter = filter.sets ? new Set(filter.sets) : null
    const excludeSet = filter.excludeSets ? new Set(filter.excludeSets) : null
    const excludeMuscles = new Set(filter.excludeMuscles ?? [])

    const scored: { ex: CatalogExercise; share: number; score: number }[] = []
    for (const ex of this.all) {
      if (setFilter && !setFilter.has(ex.set)) continue
      if (excludeSet && excludeSet.has(ex.set)) continue
      if (equipSet && !equipSet.has(this.inferEquipment(ex))) continue
      if (excludeMuscles.size && ex.muscles.some((m) => excludeMuscles.has(m.name) && m.share >= 0.4)) continue

      let share = 1
      if (filter.muscle) {
        const hit = ex.muscles.find((m) => m.name === filter.muscle)
        if (!hit || hit.share < minShare) continue
        share = hit.share
      }
      const eq = this.inferEquipment(ex)
      const count = ex.muscles.length
      let score = share * 10 + (ex.mistakes.length > 0 ? 1 : 0)
      if (filter.preferCompound) score += Math.min(4, count) * 0.6
      if (filter.preferIsolation) score += Math.max(0, 6 - count) * 0.8
      if (eq === 'barbell' || eq === 'dumbbell' || eq === 'cable' || eq === 'machine') score += 0.5
      if (ex.set === 'q_mobility' || ex.set === 'r_cardio') score -= 3
      scored.push({ ex, share, score })
    }

    scored.sort((a, b) => b.score - a.score || a.ex.id.localeCompare(b.ex.id))
    return scored.slice(0, limit).map((s) => s.ex)
  }

  resolveMuscles(prompt: string): string[] {
    const out: string[] = []
    const seen = new Set<string>()
    let remaining = prompt
    for (const [pattern, muscles] of MUSCLE_ALIASES) {
      if (!pattern.test(remaining)) continue
      remaining = remaining.replace(new RegExp(pattern.source, 'gi'), ' ')
      for (const m of muscles) {
        if (!seen.has(m)) {
          seen.add(m)
          out.push(m)
        }
      }
    }
    return out
  }
}
