import type { Sex } from '../player'
import type {
  CatalogExercise,
  CoachRecommendation,
  EquipmentKind,
  ImpactTier,
  TrainingLevel,
} from './types'

const TIER_ORDER: Record<ImpactTier, number> = { least: 1, moderate: 2, most: 3 }
const SMALL_MUSCLES = new Set(['Side Delts', 'Rear Delts', 'Front Delts', 'Biceps', 'Triceps', 'Forearms', 'Neck', 'Calves', 'Tibialis'])
const LOWER_LARGE = new Set(['Quads', 'Hamstrings', 'Glutes'])

const LEVEL_SCALE: Record<TrainingLevel, number> = {
  beginner: 0.65,
  intermediate: 1.0,
  advanced: 1.35,
}

export function classifyEquipmentImpact(eq: EquipmentKind): ImpactTier {
  if (eq === 'bodyweight' || eq === 'band' || eq === 'suspension') return 'least'
  if (eq === 'machine' || eq === 'cable' || eq === 'smith') return 'moderate'
  return 'most'
}

export function wayTitle(tier: ImpactTier, eq: EquipmentKind, primaryMuscle: string): string {
  const eqLabel = eq === 'bodyweight' ? 'Bodyweight' : eq[0].toUpperCase() + eq.slice(1)
  if (tier === 'least') return `Least impactful (${eqLabel}) — ${primaryMuscle} entry & form control`
  if (tier === 'moderate') return `Moderate impact (${eqLabel}) — stabilized ${primaryMuscle} tension`
  return `Most impactful (${eqLabel}) — peak ${primaryMuscle} mechanical overload`
}

export function estimateWeightKg(
  eq: EquipmentKind,
  primaryMuscle: string,
  level: TrainingLevel,
  sex: Sex,
  tier: ImpactTier,
): string {
  const sexScale = sex === 'female' ? 0.65 : 1.0
  const lvl = LEVEL_SCALE[level]
  const factor = sexScale * lvl * (tier === 'least' ? 0.75 : tier === 'most' ? 1.1 : 1.0)
  const round2 = (n: number) => Math.max(2, Math.round(n / 2) * 2)

  if (eq === 'bodyweight' || eq === 'suspension' || eq === 'band') {
    return '0 kg (bodyweight / light band tension)'
  }
  if (eq === 'dumbbell') {
    const base = SMALL_MUSCLES.has(primaryMuscle) ? 6 : LOWER_LARGE.has(primaryMuscle) ? 14 : 10
    const lo = round2(base * factor * 0.8)
    const hi = Math.max(lo + 2, round2(base * factor * 1.25))
    return `2 × ${lo}-${hi} kg (each hand)`
  }
  if (eq === 'kettlebell') {
    const base = SMALL_MUSCLES.has(primaryMuscle) ? 8 : 16
    const lo = round2(base * factor * 0.85)
    const hi = Math.max(lo + 4, round2(base * factor * 1.3))
    return `${lo}-${hi} kg kettlebell`
  }
  if (eq === 'barbell' || eq === 'smith') {
    const base = SMALL_MUSCLES.has(primaryMuscle) ? 18 : LOWER_LARGE.has(primaryMuscle) ? 50 : 35
    const lo = round2(Math.max(10, base * factor * 0.8))
    const hi = Math.max(lo + 5, round2(base * factor * 1.25))
    return `${lo}-${hi} kg total (bar + plates)`
  }
  const base = SMALL_MUSCLES.has(primaryMuscle) ? 15 : LOWER_LARGE.has(primaryMuscle) ? 55 : 30
  const lo = round2(base * factor * 0.8)
  const hi = Math.max(lo + 5, round2(base * factor * 1.25))
  return `${lo}-${hi} kg stack / plates`
}

export function describeLimitation(eq: EquipmentKind, tier: ImpactTier): string {
  if (eq === 'bodyweight' || eq === 'band' || eq === 'suspension') {
    return 'Load ceiling is fixed by bodyweight/band tension, so hypertrophy progression plateaus faster once reps exceed 20+.'
  }
  if (eq === 'machine' || eq === 'smith') {
    return 'Guided path limits stabilizer recruitment and may feel locked on fixed seat/cam geometry for shorter or taller frames.'
  }
  if (eq === 'cable') {
    return 'Requires strict posture control near end-range; peak load is capped by balance against the pulley stack.'
  }
  if (tier === 'most') {
    return 'Higher joint/spinal fatigue and steeper technique demand; breaking form drops target stimulus and raises injury risk.'
  }
  return 'Requires free-weight stabilization and balanced left-right control across the full range of motion.'
}

const REGION_PRECAUTIONS: Record<string, string> = {
  back: 'Stop if sharp/radiating lumbar pain occurs; reduce load 20-30%, brace core, or swap to chest/back-supported machines.',
  knees: 'Keep knees tracking over mid-foot; if anterior knee pain starts, shorten flexion depth, trim load 20%, or pause until pain-free.',
  shoulders: 'Keep scapula set and elbows 30-45° tucked; avoid pinching end-range overhead/behind-neck angles if shoulder pain appears.',
  elbows: 'Avoid snapping into full lockout or swinging weight; lower load 20%, slow eccentric tempo, or use neutral/rope grips.',
  wrists: 'Maintain neutral stacked wrists without excessive extension; reduce weight or use EZ/neutral-grip handles if discomfort arises.',
  hips: 'Limit hip flexion/extension to pain-free pelvic control without lumbar hyperextension; drop weight if pinching occurs.',
  neck: 'Keep cervical spine neutral aligned with torso; avoid craning forward under fatigue and stop if neck strain builds.',
  chest: 'Control bottom stretch without bouncing off the sternum; narrow grip/depth if anterior shoulder/pec tendon tightness stings.',
  feet: 'Distribute pressure across tripod foot without heel lift; reduce ankle dorsiflexion demand or load if plantar/Achilles tension spikes.',
}

export function describePainPrecaution(ex: CatalogExercise): string {
  const region = ex.mistakes[0]?.region
  const specific = (region && REGION_PRECAUTIONS[region]) ?? 'Reduce weight 20-30%, keep within pain-free range of motion, and verify form at 0.5x in the 3D player.'
  return `${specific} Not medical advice—stop immediately and consult a clinician if sharp or persistent pain continues.`
}

export function describeDurationAndVisibility(
  tier: ImpactTier,
  sets: number,
  restSeconds: number,
  level: TrainingLevel,
): { expectedDuration: string; visibleImpactAfter: string } {
  const perSetSec = 40 + restSeconds
  const minPerSession = Math.max(4, Math.round((sets * perSetSec) / 60))
  const blockWeeks = tier === 'least' ? '2-4 weeks starter phase (6-12+ weeks to see visual change alone)' : '6-10 weeks (consistent progression)'
  if (tier === 'least') {
    return {
      expectedDuration: `~${minPerSession} min/session across ${blockWeeks}`,
      visibleImpactAfter: 'Form control & pump in 1-2 weeks; modest visual size unless progressed to moderate/most impactful work (8-12+ weeks).',
    }
  }
  if (tier === 'moderate') {
    return {
      expectedDuration: `~${minPerSession} min/session across ${blockWeeks}`,
      visibleImpactAfter: `Noticeable strength/fullness in 3-5 weeks; visible ${level === 'beginner' ? '4-8' : '6-10'} weeks with steady overload & protein.`,
    }
  }
  return {
    expectedDuration: `~${minPerSession} min/session across ${blockWeeks}`,
    visibleImpactAfter: 'Strength jumps in 2-3 weeks; strongest visible hypertrophy & shape change in 6-10 weeks.',
  }
}

export function buildStructuredRecommendation(args: {
  ex: CatalogExercise
  eq: EquipmentKind
  tier: ImpactTier
  primaryMuscle: string
  sets: number
  reps: string
  restSeconds: number
  rationale: string
  sex: Sex
  level: TrainingLevel
  preferMistakeId?: string
}): CoachRecommendation {
  const { ex, eq, tier, primaryMuscle, sets, reps, restSeconds, rationale, sex, level, preferMistakeId } = args
  const mistake = (preferMistakeId ? ex.mistakes.find((m) => m.id === preferMistakeId) : undefined) ?? ex.mistakes[0]
  const timing = describeDurationAndVisibility(tier, sets, restSeconds, level)
  return {
    impactRank: TIER_ORDER[tier],
    impactTier: tier,
    way: wayTitle(tier, eq, primaryMuscle),
    exerciseId: ex.id,
    exerciseName: ex.name,
    exerciseLink: `#${ex.id}/${sex}`,
    primaryMuscle,
    limitation: describeLimitation(eq, tier),
    sets,
    reps,
    weightKg: estimateWeightKg(eq, primaryMuscle, level, sex, tier),
    restSeconds,
    expectedDuration: timing.expectedDuration,
    visibleImpactAfter: timing.visibleImpactAfter,
    painPrecaution: describePainPrecaution(ex),
    rationale,
    playerCommand: {
      exerciseId: ex.id,
      sex,
      selectMuscleName: primaryMuscle,
      compareMistakeId: mistake?.id,
      showWrong: false,
      speed: 1,
    },
  }
}

export function sortLeastToMostImpactful(recs: CoachRecommendation[]): CoachRecommendation[] {
  const sorted = [...recs].sort((a, b) => TIER_ORDER[a.impactTier] - TIER_ORDER[b.impactTier])
  return sorted.map((r, i) => ({ ...r, impactRank: i + 1 }))
}
