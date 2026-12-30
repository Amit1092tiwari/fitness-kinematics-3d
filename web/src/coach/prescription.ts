import type { Sex } from '../player'
import type {
  AgeGroup,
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

const AGE_SCALE: Record<AgeGroup, number> = {
  youth: 0.75,
  adult: 1.0,
  midlife: 0.85,
  senior: 0.65,
}

export const AGE_LABELS: Record<AgeGroup, string> = {
  youth: 'Youth (13–17)',
  adult: 'Adult (18–49)',
  midlife: 'Midlife (50–64)',
  senior: 'Senior (65+)',
}

export function formatAgeGroups(groups: readonly AgeGroup[]): string {
  return groups.map((g) => AGE_LABELS[g]).join(' · ')
}

export function describeAgeGuidance(ageGroup: AgeGroup, eq: EquipmentKind, isMobility = false): string {
  if (isMobility) {
    return `${AGE_LABELS[ageGroup]}: Ease gently into end range without bouncing and breathe steadily.`
  }
  if (ageGroup === 'youth') {
    return 'Youth (13–17): Prioritize clean posture at 0.5× speed and submaximal reps; avoid 1RM testing during growth.'
  }
  if (ageGroup === 'midlife') {
    return 'Midlife (50–64): Include a 5-min joint warm-up, control a 2–3s lowering phase, and use smooth non-ballistic reps.'
  }
  if (ageGroup === 'senior') {
    return eq === 'machine' || eq === 'cable' || eq === 'band'
      ? 'Senior (65+): Guided stability focus—breathe smoothly (avoid breath-holding), start light, and clear new loads with a clinician.'
      : 'Senior (65+): Maintain solid balance support, steady breathing (no Valsalva), and controlled range of motion.'
  }
  return 'Adult (18–49): Standard progressive overload (add 1–2 reps or 2.5 kg once top of rep range feels clean).'
}

export function classifyEquipmentImpact(eq: EquipmentKind, ex?: CatalogExercise): ImpactTier {
  if (ex && (ex.isMobility || ex.set === 'q_mobility')) return 'least'
  if (ex && (eq === 'bodyweight' || eq === 'suspension')) {
    if (/\b(pull-up|chin-up|dip|dips|nordic|pistol|sissy-squat|dragon-flag|muscle-up|inverted-row)\b/.test(ex.id)) {
      return 'moderate'
    }
  }
  if (ex && eq === 'machine' && /\b(leg-press|hack-squat|pendulum-squat|belt-squat|v-squat)\b/.test(ex.id)) {
    return 'most'
  }
  if (eq === 'bodyweight' || eq === 'band' || eq === 'suspension') return 'least'
  if (eq === 'machine' || eq === 'cable' || eq === 'smith') return 'moderate'
  return 'most'
}

export function wayTitle(
  tier: ImpactTier,
  eq: EquipmentKind,
  primaryMuscle: string,
  isMobility = false,
  isCardio = false,
): string {
  const eqLabel = eq === 'bodyweight' ? 'Bodyweight' : eq[0].toUpperCase() + eq.slice(1)
  if (isCardio) return `Cardio Conditioning (${eqLabel}) — systemic calorie burn & stamina`
  if (isMobility) return `Mobility & Control (${eqLabel}) — ${primaryMuscle} range & stability`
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
  isMobility = false,
  ex?: CatalogExercise,
  ageGroup: AgeGroup = 'adult',
): string {
  if (ex?.set === 'r_cardio') return '0 kg (cardio pace / incline / resistance)'
  const sexScale = sex === 'female' ? 0.65 : 1.0
  const lvl = LEVEL_SCALE[level]
  const ageScale = AGE_SCALE[ageGroup]
  const id = ex?.id ?? ''
  const uniScale = /\b(single-arm|single-leg|one-arm|one-leg|b-stance|split-squat|bulgarian|lunge|step-up)\b/.test(id)
    ? 0.55
    : 1.0
  const factor = sexScale * lvl * ageScale * uniScale * (tier === 'least' ? 0.75 : tier === 'most' ? 1.1 : 1.0)
  const round2 = (n: number) => Math.max(2, Math.round(n / 2) * 2)

  if (/^plate-/i.test(id)) {
    const lo = round2(10 * sexScale * lvl * ageScale * 0.6)
    const hi = Math.max(lo + 5, round2(15 * sexScale * lvl * ageScale))
    return `${lo}-${hi} kg weight plate`
  }
  if (eq === 'bodyweight' && /\bweighted\b/i.test(id)) {
    const lo = round2(8 * sexScale * lvl * ageScale)
    const hi = Math.max(lo + 4, round2(18 * sexScale * lvl * ageScale))
    return `+${lo}-${hi} kg added belt / plate`
  }
  if (isMobility || eq === 'bodyweight' || eq === 'suspension' || eq === 'band') {
    return isMobility ? '0 kg (mobility / isometric hold)' : '0 kg (bodyweight / light band tension)'
  }

  const heavyLower = /\b(squat|deadlift|rack-pull|good-morning|leg-press|hack-squat|hip-thrust|pendulum-squat|belt-squat)\b/.test(id)
  const lightCable =
    eq === 'cable' && /\b(lateral-raise|external-rotation|face-pull|rear-delt|reverse-fly|tricep-kickback)\b/.test(id)

  if (eq === 'dumbbell') {
    const base = SMALL_MUSCLES.has(primaryMuscle) ? 6 : LOWER_LARGE.has(primaryMuscle) ? 14 : 12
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
    const base = SMALL_MUSCLES.has(primaryMuscle) ? 20 : heavyLower ? 60 : LOWER_LARGE.has(primaryMuscle) ? 50 : 40
    const lo = round2(Math.max(10, base * factor * 0.8))
    const hi = Math.max(lo + 5, round2(base * factor * 1.25))
    return `${lo}-${hi} kg total (bar + plates)`
  }
  const base = lightCable ? 7 : SMALL_MUSCLES.has(primaryMuscle) ? 15 : heavyLower ? 70 : LOWER_LARGE.has(primaryMuscle) ? 50 : 32
  const lo = round2(base * factor * 0.8)
  const hi = Math.max(lo + 2, round2(base * factor * 1.25))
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

const MUSCLE_TO_REGION: [RegExp, string][] = [
  [/quad|hamstring/, 'knees'],
  [/front delt|side delt|rear delt/, 'shoulders'],
  [/bicep|tricep|forearm/, 'elbows'],
  [/glute|adductor|abductor|hip flexor/, 'hips'],
  [/lower back|lat|upper back|trap/, 'back'],
  [/chest/, 'chest'],
  [/calf|tibialis/, 'feet'],
  [/neck/, 'neck'],
]

export function describePainPrecaution(ex: CatalogExercise, primaryMuscle = ''): string {
  const mappedRegion = MUSCLE_TO_REGION.find(([re]) => re.test(primaryMuscle.toLowerCase()))?.[1]
  const matchingMistake = mappedRegion ? ex.mistakes.find((m) => m.region === mappedRegion) : undefined
  const region = matchingMistake?.region ?? mappedRegion ?? ex.mistakes[0]?.region
  const specific =
    (region && REGION_PRECAUTIONS[region]) ??
    'Reduce weight 20-30%, keep within pain-free range of motion, and verify form at 0.5x in the 3D player.'
  return `${specific} Not medical advice—stop immediately and consult a clinician if sharp or persistent pain continues.`
}

export function describeDurationAndVisibility(
  tier: ImpactTier,
  sets: number,
  restSeconds: number,
  level: TrainingLevel,
  isMobility = false,
  isCardio = false,
): { expectedDuration: string; visibleImpactAfter: string } {
  if (isCardio) {
    return {
      expectedDuration: '15-30 min/session (3-5×/wk alongside calorie deficit & resistance work)',
      visibleImpactAfter: 'Cardiovascular stamina rises in 2-3 weeks; overall waist/fat reduction shows over 4-10 weeks with nutrition consistency.',
    }
  }
  if (isMobility) {
    return {
      expectedDuration: '~3-4 min/session across 2-4 weeks (consistent mobility/control work)',
      visibleImpactAfter: 'Smoother range & postural comfort in 1-2 weeks; stiffness drops over 3-6 weeks (pair with loaded lifts for muscle growth).',
    }
  }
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

const SET_SETUP_CUES: Record<string, string> = {
  a_squat: 'Set feet shoulder-width with weight over mid-foot, brace your trunk, and stack ribs over pelvis before bending knees.',
  b_lunge: 'Take a controlled split stance, keep front heel grounded, and hold torso steady over your center of mass.',
  c_legs: 'Align your knee/hip axis with the pad or machine pivot and keep hips planted against the seat throughout.',
  d_hinge: 'Soften knees slightly, pack lats down, and maintain a neutral spine before hinging the hips straight back.',
  e_glutes: 'Keep pelvis neutral without overarching the lower back; drive motion strictly through the target hip joint.',
  f_bench: 'Plant feet flat, retract and depress shoulder blades onto the bench, and stack wrists directly over forearms.',
  g_push: 'Keep hands shoulder-width, brace glutes and core into one straight plank line, and lock shoulders down away from ears.',
  h_press: 'Brace core and glutes tight with neutral ribs and stacked wrists before pressing overhead or forward.',
  i_raise: 'Set shoulder blades down slightly and keep a soft elbow bend without rocking the torso.',
  j_arms: 'Pin upper arms steadily at your sides or on the pad so only the elbow joint initiates the rep.',
  k_rows: 'Brace torso and depress shoulders first, then pull elbows smoothly back toward hips rather than shrugging.',
  l_pulls: 'Sit tall with chest open and shoulders pulled away from ears before driving elbows down.',
  m_core: 'Rib-to-pelvis brace first (neutral spine without lumbar arching) so the trunk flexors/stabilizers lead.',
  n_power: 'Start with a flat back and explosive hip-knee triple extension before catching cleanly under control.',
  p_straps: 'Lean into tight straps with a rigid plank torso—keep tension continuous with zero slack at top or bottom.',
  q_mobility: 'Move smoothly to a gentle stretch without bouncing and breathe slowly through the end range.',
  r_cardio: 'Maintain tall posture, relaxed shoulders, and rhythmic cadence without hunching on handles.',
  s_machines: 'Adjust posture tightly against back/thigh pads and keep movement aligned with the fixed cam/rail path.',
}

export function describeCorrectProcess(
  ex: CatalogExercise,
  eq: EquipmentKind,
  primaryMuscle: string,
  isMobility = false,
): string[] {
  const isCardio = ex.set === 'r_cardio'
  const eqSetup =
    isCardio
      ? 'Start at a comfortable conversational warm-up pace before ramping intensity.'
      : eq === 'bodyweight' || eq === 'band' || eq === 'suspension'
        ? `Set stable footing/anchor tension using ${eq} control.`
        : `Hold ${eq} grips evenly with neutral, stacked wrists.`
  let patternCue = SET_SETUP_CUES[ex.set] ?? 'Set neutral posture and engage core stability before starting the rep.'
  if (/\b(external|internal)-rotation\b/i.test(ex.id)) {
    patternCue = 'Pin upper arm softly to your side at ~90° elbow flexion and rotate strictly through the shoulder joint.'
  } else if (/\b(tibialis|calf|soleus)\b/i.test(ex.id)) {
    patternCue = 'Stabilize torso and knees cleanly so ankle plantar/dorsiflexion travels through full range.'
  } else if (/\b(hanging|parallel-bar|dip-bar|captains-chair|pallof|wood-chopper|torso-rotation)\b/i.test(ex.id)) {
    patternCue = 'Set shoulder girdle down cleanly and brace ribs over pelvis before initiating controlled trunk motion.'
  } else if (ex.set === 'f_bench' && (eq === 'band' || eq === 'cable') && !ex.id.includes('bench')) {
    patternCue = 'Stand in a staggered athletic stance with ribs down and soft elbows before sweeping through full arc.'
  }
  const step1 = `Setup: ${patternCue} ${eqSetup}`
  const step2 = isCardio
    ? 'Warm-Up & Cadence: Build into steady rhythmic pace over 3-5 minutes with soft knee/ankle landing.'
    : isMobility
      ? 'Controlled Entry: Ease smoothly into the stretch/isometric angle over 2 seconds without forcing the joint.'
      : `Controlled Phase: Lower or initiate smoothly over 2-3 seconds while feeling tension build across ${primaryMuscle}.`
  const step3 = isCardio
    ? 'Working Zone: Hold sustainable Zone 2–3 effort or structured intervals for 15-30 minutes while keeping breathing steady.'
    : isMobility
      ? 'Hold & Breathe: Maintain relaxed diaphragmatic breathing through the end range without bouncing or jerking.'
      : 'Drive & Peak: Execute the working phase smoothly (1-2s) to full pain-free range without momentum or torso swing.'
  const cues = ex.mistakes
    .filter((m) => m.id !== 'tempo')
    .slice(0, 2)
    .map((m) => m.label)
  const step4 = cues.length
    ? `Form Check (3D 0.5x): Avoid "${cues.join('" and "')}"; reset posture cleanly between reps.`
    : `Form Check (3D 0.5x): Keep controlled tempo and stop short of fatigue-induced form breakdown.`
  return [step1, step2, step3, step4]
}

export function resolveExerciseUrl(hashLink: string, baseUrl?: string): string {
  const base = baseUrl ?? (typeof location !== 'undefined' && location.href ? location.href : '')
  if (!base) return hashLink
  try {
    return new URL(hashLink, base).href
  } catch {
    return hashLink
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
  baseUrl?: string
  isMobility?: boolean
  ageGroup?: AgeGroup
  recommendedAgeGroups?: AgeGroup[]
}): CoachRecommendation {
  const { ex, eq, tier, primaryMuscle, sets, reps, restSeconds, rationale, sex, level, preferMistakeId, baseUrl } = args
  const ageGroup: AgeGroup = args.ageGroup ?? 'adult'
  const isMob = Boolean(args.isMobility ?? ex.isMobility ?? ex.set === 'q_mobility')
  const isCardio = ex.set === 'r_cardio'
  const mistake = (preferMistakeId ? ex.mistakes.find((m) => m.id === preferMistakeId) : undefined) ?? ex.mistakes[0]
  const timing = describeDurationAndVisibility(tier, sets, restSeconds, level, isMob, isCardio)
  const exerciseLink = `#${ex.id}/${sex}`
  return {
    impactRank: TIER_ORDER[tier],
    impactTier: tier,
    way: wayTitle(tier, eq, primaryMuscle, isMob, isCardio),
    exerciseId: ex.id,
    exerciseName: ex.name,
    exerciseLink,
    exerciseUrl: resolveExerciseUrl(exerciseLink, baseUrl),
    primaryMuscle,
    limitation: isCardio
      ? 'Drives whole-body calorie burn and stamina rather than spot fat reduction; pair with nutrition & direct core strength.'
      : isMob
        ? 'Mobility/isometric hold improves range and posture rather than maximal mechanical-tension hypertrophy.'
        : describeLimitation(eq, tier),
    correctProcess: describeCorrectProcess(ex, eq, primaryMuscle, isMob),
    sets,
    reps,
    weightKg: estimateWeightKg(eq, primaryMuscle, level, sex, tier, isMob, ex, ageGroup),
    restSeconds,
    expectedDuration: timing.expectedDuration,
    visibleImpactAfter: timing.visibleImpactAfter,
    painPrecaution: describePainPrecaution(ex, primaryMuscle),
    recommendedAgeGroups: args.recommendedAgeGroups ?? ex.recommendedAgeGroups ?? ['youth', 'adult', 'midlife', 'senior'],
    ageGuidance: describeAgeGuidance(ageGroup, eq, isMob),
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
