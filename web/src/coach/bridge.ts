import type { ExercisePlayer } from '../player'
import type { CatalogIndex } from './catalog'
import type { CoachCommand } from './types'

/** Executes a catalog-verified AI coaching command against the live 3D `ExercisePlayer`. */
export async function applyCoachCommand(
  player: ExercisePlayer,
  index: CatalogIndex,
  cmd: CoachCommand,
) {
  const entry = index.byId(cmd.exerciseId)
  if (!entry) throw new Error(`Unknown exercise "${cmd.exerciseId}"`)

  const loaded = await player.load(
    entry.id,
    cmd.sex,
    entry.muscles.map((m) => m.share),
  )
  if (!loaded) return { loaded: false as const, entry, mistake: null }

  const muscleIdx = cmd.selectMuscleName
    ? entry.muscles.findIndex((m) => m.name === cmd.selectMuscleName)
    : -1
  player.select(muscleIdx >= 0 ? muscleIdx + 1 : 0)

  const mistake = cmd.compareMistakeId
    ? (entry.mistakes.find((m) => m.id === cmd.compareMistakeId) ?? null)
    : null
  player.speed = cmd.speed ?? (mistake ? 0.5 : 1)
  if (mistake) {
    player.compare({ id: mistake.id, region: mistake.region }, cmd.showWrong ?? true)
  } else {
    player.compare(null)
  }

  return { loaded: true as const, entry, mistake }
}
