import {
  applyCoachCommand,
  CANONICAL_MUSCLES,
  CatalogIndex,
  CoachEngine,
  computeExtraMuscleUpdates,
  createLedger,
  formatAgeGroups,
  logCompletedSets,
  WEEKLY_TARGETS,
  type AgeGroup,
  type CatalogExercise,
  type CoachCommand,
  type CoachResponse,
  type MuscleLedgerEntry,
  type TrainingGoal,
  type TrainingLevel,
} from './coach'
import { ExercisePlayer, type Mistake, type Sex } from './player'

const LEDGER_KEY = 'fk3d:muscle-ledger'
const LEDGER_WEEK_KEY = 'fk3d:muscle-ledger-week'
const ENDPOINT_KEY = 'fk3d:coach-endpoint'
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const time = $<HTMLInputElement>('time')
const search = $<HTMLInputElement>('search')
const filter = $<HTMLSelectElement>('muscle')
const message = $('message')
const coachDrawer = $('coach')
const coachToggle = $<HTMLButtonElement>('coach-toggle')
const coachParts = $('coach-parts')
const coachPrompt = $<HTMLInputElement>('coach-prompt')
const coachAge = $<HTMLSelectElement>('coach-age')
const coachLevel = $<HTMLSelectElement>('coach-level')
const coachGoal = $<HTMLSelectElement>('coach-goal')
const coachRpe = $<HTMLSelectElement>('coach-rpe')
const coachSoreness = $<HTMLSelectElement>('coach-soreness')
const coachEndpoint = $<HTMLInputElement>('coach-endpoint')
const coachClicked = $<HTMLButtonElement>('coach-clicked')
const coachReply = $('coach-reply')
const coachLedgerList = $('coach-ledger')

let exercises: CatalogExercise[] = []
let shown: CatalogExercise[] = []
let current: CatalogExercise | undefined
let catalogIndex: CatalogIndex | null = null
let coach: CoachEngine | null = null
let sex: Sex = 'male'
let muscle = 0
let mistake: Mistake | null = null
let wrong = false
let pendingCommand: CoachCommand | null = null
let selectedPart = ''
let ledger: MuscleLedgerEntry[] = loadSavedLedger()

const player = new ExercisePlayer($<HTMLCanvasElement>('stage'), {
  data: import.meta.env.BASE_URL,
  onFrame(frame) {
    time.value = String(frame)
    time.style.setProperty('--at', `${(100 * frame) / Math.max(1, player.frames - 1)}%`)
    $('frame').textContent = `${frame + 1} / ${player.frames}`
  },
  onMuscle: (hit) => pickMuscle(hit === muscle ? 0 : hit),
})

function say(text: string) {
  message.textContent = text
  message.hidden = !text
}

function chip(text: string, onclick: () => void) {
  const button = document.createElement('button')
  button.textContent = text
  button.onclick = onclick
  return button
}

function pickMuscle(index: number) {
  muscle = index
  player.select(index)
  const name = index > 0 ? current?.muscles[index - 1]?.name : undefined
  if (name) {
    coachClicked.textContent = `Ask Coach about "${name}"`
    coachClicked.dataset.muscle = name
    coachClicked.hidden = false
  } else {
    coachClicked.hidden = true
    delete coachClicked.dataset.muscle
  }
  press()
}

/** Shows a mistake, or the good form at the same place. Without a mistake the whole body is shown. */
function show(next: Mistake | null, bad: boolean) {
  mistake = next
  wrong = Boolean(next) && bad
  player.compare(mistake, wrong)
  press()
}

function press() {
  ;[...$('muscles').children].forEach((b, i) => b.setAttribute('aria-pressed', String(muscle === i + 1)))
  ;[...$('mistakes').children].forEach((b, i) => {
    b.setAttribute('aria-pressed', String(mistake?.id === current!.mistakes[i].id))
    b.classList.toggle('good', !wrong)
  })
  for (const b of document.querySelectorAll<HTMLElement>('[data-form]')) {
    b.setAttribute('aria-pressed', String((b.dataset.form === 'wrong') === wrong))
  }
  for (const b of document.querySelectorAll<HTMLElement>('[data-sex]')) {
    b.setAttribute('aria-pressed', String(b.dataset.sex === sex))
  }
  $('play').textContent = player.playing ? 'Pause' : 'Play'
}

async function open() {
  const [id, body] = location.hash.slice(1).split('/')
  const next = exercises.find((e) => e.id === id) ?? exercises[0]
  const cmd = pendingCommand && pendingCommand.exerciseId === next.id ? pendingCommand : null
  pendingCommand = null
  sex = cmd?.sex ?? (body === 'female' ? 'female' : 'male')
  current = next
  muscle = 0
  mistake = null
  wrong = false
  $('forms').hidden = !next.mistakes.length
  document.title = `${next.name} · Fitness Kinematics 3D`
  $('name').textContent = next.name
  $('ages').textContent = catalogIndex
    ? `Recommended ages: ${formatAgeGroups(catalogIndex.recommendedAgeGroups(next))}`
    : ''
  $('muscles').replaceChildren(...next.muscles.map((m, i) => chip(m.name, () => pickMuscle(muscle === i + 1 ? 0 : i + 1))))
  $('mistakes').replaceChildren(...next.mistakes.map((m) => chip(m.label, () => (mistake?.id === m.id && wrong ? show(null, false) : show(m, true)))))
  time.max = String(next.frames - 1)
  mark()
  press()
  say('')
  try {
    if (cmd && catalogIndex) {
      const res = await applyCoachCommand(player, catalogIndex, cmd)
      if (!res.loaded) return
      const idx = cmd.selectMuscleName ? next.muscles.findIndex((m) => m.name === cmd.selectMuscleName) : -1
      muscle = idx >= 0 ? idx + 1 : 0
      mistake = res.mistake
      wrong = Boolean(res.mistake) && Boolean(cmd.showWrong)
      $<HTMLSelectElement>('speed').value = String(player.speed)
      press()
    } else {
      await player.load(next.id, sex, next.muscles.map((m) => m.share))
    }
  } catch (error) {
    if (current !== next || (error instanceof DOMException && error.name === 'AbortError')) return
    console.error(error)
    say('This exercise could not be loaded. Check your connection and try again.')
  }
}

function go(id: string) {
  location.hash = `${id}/${sex}`
}

function loadSavedLedger(): MuscleLedgerEntry[] {
  try {
    const started = Number(localStorage.getItem(LEDGER_WEEK_KEY) || 0)
    if (!started || Date.now() - started > WEEK_MS) {
      localStorage.setItem(LEDGER_WEEK_KEY, String(Date.now()))
      return createLedger('intermediate')
    }
    const raw = localStorage.getItem(LEDGER_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed) && parsed.length === CANONICAL_MUSCLES.length) {
        const byName = new Map(parsed.map((e) => [e?.muscle, e]))
        if (CANONICAL_MUSCLES.every((m) => typeof byName.get(m)?.effectiveSets === 'number')) {
          return CANONICAL_MUSCLES.map((m) => byName.get(m) as MuscleLedgerEntry)
        }
      }
    }
  } catch {
    // Ignore storage issues cleanly.
  }
  return createLedger('intermediate')
}

function saveLedger() {
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger))
    if (!localStorage.getItem(LEDGER_WEEK_KEY)) {
      localStorage.setItem(LEDGER_WEEK_KEY, String(Date.now()))
    }
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

function renderLedger() {
  const sorted = [...ledger].sort((a, b) => b.effectiveSets - a.effectiveSets || b.extraSetsAdded - a.extraSetsAdded)
  coachLedgerList.replaceChildren(
    ...sorted.map((entry) => {
      const li = document.createElement('li')
      const label = document.createElement('span')
      label.textContent = entry.muscle
      const right = document.createElement('span')
      const extra = entry.extraSetsAdded > 0 ? ` (+${entry.extraSetsAdded} extra)` : ''
      right.textContent = `${entry.effectiveSets} / ${entry.weeklyTarget} sets${extra}`
      if (entry.extraSetsAdded > 0) right.className = 'coach-extra-tag'
      li.append(label, right)
      return li
    }),
  )
}

function runCommand(cmd: CoachCommand) {
  const targetSex = cmd.sex ?? sex
  if (current?.id === cmd.exerciseId && sex === targetSex && catalogIndex) {
    void applyCoachCommand(player, catalogIndex, cmd).then((res) => {
      if (!res.loaded) return
      const idx = cmd.selectMuscleName ? current!.muscles.findIndex((m) => m.name === cmd.selectMuscleName) : -1
      muscle = idx >= 0 ? idx + 1 : 0
      mistake = res.mistake
      wrong = Boolean(res.mistake) && Boolean(cmd.showWrong)
      $<HTMLSelectElement>('speed').value = String(player.speed)
      press()
    })
    return
  }
  pendingCommand = { ...cmd, sex: targetSex }
  location.hash = `${cmd.exerciseId}/${targetSex}`
}

function coachRow(label: string, value: string, extraClass = '') {
  const p = document.createElement('p')
  p.className = `coach-impact${extraClass ? ` ${extraClass}` : ''}`
  const b = document.createElement('strong')
  b.textContent = `${label}: `
  p.append(b, value)
  return p
}

function renderCoachResponse(res: CoachResponse) {
  const card = document.createElement('div')
  card.className = 'coach-card'

  const summary = document.createElement('p')
  summary.textContent = res.summary
  card.append(summary)

  if (res.waysOrdered.length) {
    const waysTitle = document.createElement('p')
    waysTitle.className = 'coach-impact'
    const strong = document.createElement('strong')
    strong.textContent = 'Ways (Least to Most Impactful):'
    waysTitle.append(strong)
    const ol = document.createElement('ol')
    ol.className = 'coach-ways'
    for (const w of res.waysOrdered) {
      const li = document.createElement('li')
      li.textContent = w.replace(/^\d+\.\s*/, '')
      ol.append(li)
    }
    card.append(waysTitle, ol)
  }

  for (const delta of res.muscleLedgerDelta) {
    const line = document.createElement('p')
    line.className = 'coach-impact'
    line.textContent = `${delta.muscle}: ${delta.previousWeeklySets} -> ${delta.updatedWeeklySets} (${delta.reason})`
    card.append(line)
  }

  for (const rec of res.recommendations) {
    const box = document.createElement('div')
    box.className = 'coach-rec'

    const badge = document.createElement('span')
    badge.className = `coach-tier tier-${rec.impactTier}`
    badge.textContent = `#${rec.impactRank} · ${rec.impactTier.toUpperCase()} IMPACTFUL`

    const wayEl = document.createElement('strong')
    wayEl.textContent = rec.way

    const link = document.createElement('a')
    link.className = 'coach-link'
    link.href = rec.exerciseUrl
    link.textContent = `Exercise URL: ${rec.exerciseUrl}`
    link.onclick = (e) => {
      e.preventDefault()
      runCommand({ ...rec.playerCommand, sex, showWrong: false, speed: 1 })
    }

    const logStatus = document.createElement('p')
    logStatus.className = 'coach-impact'
    logStatus.hidden = true

    const actions = document.createElement('div')
    actions.className = 'coach-rec-actions'
    actions.append(chip('Show 3D', () => runCommand({ ...rec.playerCommand, sex, showWrong: false, speed: 1 })))
    if (rec.playerCommand.compareMistakeId) {
      actions.append(chip('Show Mistake', () => runCommand({ ...rec.playerCommand, sex, showWrong: true, speed: 0.5 })))
    }
    const copyBtn = chip('Copy URL', () => {
      void navigator.clipboard?.writeText(rec.exerciseUrl)
      copyBtn.textContent = 'Copied!'
      setTimeout(() => (copyBtn.textContent = 'Copy URL'), 1500)
    })
    actions.append(copyBtn)
    actions.append(
      chip(`+ Log ${rec.sets} Sets`, () => {
        const ex = catalogIndex?.byId(rec.exerciseId)
        if (!ex) return
        const rpe = Number(coachRpe.value) || 8
        const soreness = (Number(coachSoreness.value) || 1) as 1 | 2 | 3
        const out = logCompletedSets(ledger, ex, rec.sets, rpe, soreness)
        ledger = out.ledger
        saveLedger()
        renderLedger()
        logStatus.hidden = false
        logStatus.textContent = `Logged ${rec.sets} sets @ RPE ${rpe}: ${out.deltas.map((d) => `${d.muscle} -> ${d.updatedWeeklySets}`).join(', ')}`
      }),
    )

    const processTitle = coachRow('Correct Process', '')
    const processList = document.createElement('ol')
    processList.className = 'coach-ways'
    for (const stepText of rec.correctProcess) {
      const li = document.createElement('li')
      li.textContent = stepText
      processList.append(li)
    }

    box.append(
      badge,
      wayEl,
      link,
      coachRow('Sets & Weight', `${rec.sets} sets × ${rec.reps} @ ${rec.weightKg} · Rest ${rec.restSeconds}s`),
      coachRow('Recommended Ages', formatAgeGroups(rec.recommendedAgeGroups)),
      coachRow('Age Guidance', rec.ageGuidance),
      processTitle,
      processList,
      coachRow('Expected Duration', rec.expectedDuration),
      coachRow('Visible Impact', rec.visibleImpactAfter),
      coachRow('Limitation', rec.limitation),
      coachRow('If Pain (Precaution)', rec.painPrecaution, 'coach-precaution'),
      logStatus,
      actions,
    )
    card.append(box)
  }

  const note = document.createElement('p')
  note.className = 'coach-note'
  note.textContent = res.disclaimer
  card.append(note)
  coachReply.replaceChildren(card)
}

async function askCoach(promptText: string, clickedMuscle?: string) {
  if (!coach || !promptText.trim()) return
  selectedPart = clickedMuscle ?? ''
  for (const el of coachParts.children) {
    el.setAttribute('aria-pressed', String(el.textContent === selectedPart))
  }
  coachReply.textContent = 'Analyzing catalog & muscle ledger…'
  const endpoint = coachEndpoint.value.trim() || undefined
  const activeCoach = endpoint && endpoint !== coach.remoteEndpoint ? new CoachEngine(coach.index, endpoint) : coach
  const res = await activeCoach.ask(
    {
      prompt: promptText,
      sex,
      level: coachLevel.value as TrainingLevel,
      ageGroup: coachAge.value as AgeGroup,
      goal: coachGoal.value as TrainingGoal,
      clickedMuscle,
      currentExerciseId: current?.id,
      baseUrl: location.href,
    },
    ledger,
  )
  renderCoachResponse(res)
}

function renderBodyParts() {
  coachParts.replaceChildren(
    ...CANONICAL_MUSCLES.map((part) => {
      const b = chip(part, () => {
        selectedPart = part
        for (const el of coachParts.children) el.setAttribute('aria-pressed', String(el.textContent === part))
        coachPrompt.value = `Improve ${part}: suggest ways, correct process, sets, kg weight, and 3D URL`
        void askCoach(coachPrompt.value, part)
      })
      if (catalogIndex) {
        const resCount = catalogIndex.findExercises({
          muscle: part,
          minShare: 1,
          excludeMobility: true,
          limit: 5,
        }).length
        if (resCount === 0) {
          b.classList.add('coach-part-sparse')
          b.title = `${part}: mobility & isometric control drills only`
        } else if (resCount <= 3) {
          b.classList.add('coach-part-sparse')
          b.title = `${part}: ${resCount} primary resistance clips + mobility drills`
        }
      }
      b.setAttribute('aria-pressed', String(selectedPart === part))
      return b
    }),
  )
}

function mark() {
  $('list').querySelector('[aria-current]')?.removeAttribute('aria-current')
  const link = $('list').querySelector(`[data-id="${current?.id}"]`)
  link?.setAttribute('aria-current', 'true')
  link?.scrollIntoView({ block: 'nearest' })
}

function list() {
  const words = search.value.toLowerCase().split(/\s+/)
  shown = exercises.filter(
    (e) => words.every((w) => e.name.toLowerCase().includes(w)) && (!filter.value || e.muscles.some((m) => m.name === filter.value)),
  )
  $('count').textContent = shown.length === 1 ? '1 exercise' : `${shown.length} exercises`
  $('list').replaceChildren(
    ...shown.map((e) => {
      const item = document.createElement('li')
      const link = document.createElement('a')
      link.href = `#${e.id}/${sex}`
      link.dataset.id = e.id
      link.textContent = e.name
      link.onclick = (event) => {
        if (event.metaKey || event.ctrlKey) return
        event.preventDefault()
        go(e.id)
      }
      item.append(link)
      return item
    }),
  )
  mark()
}

function step(by: number) {
  if (!shown.length) return
  const at = shown.findIndex((e) => e.id === current?.id)
  go(shown[at < 0 ? 0 : (at + by + shown.length) % shown.length].id)
}

function toggle() {
  if (player.playing) player.pause()
  else player.play()
  press()
}

$('previous').onclick = () => step(-1)
$('next').onclick = () => step(1)
$('play').onclick = toggle
time.oninput = () => {
  player.pause()
  player.seek(Number(time.value))
  press()
}
$<HTMLSelectElement>('speed').onchange = (e) => (player.speed = Number((e.target as HTMLSelectElement).value))
search.oninput = list
filter.onchange = () => {
  list()
  if (filter.value) {
    selectedPart = filter.value
    coachClicked.textContent = `Ask Coach about "${filter.value}"`
    coachClicked.dataset.muscle = filter.value
    coachClicked.hidden = false
  } else if (!muscle) {
    selectedPart = ''
    coachClicked.hidden = true
    delete coachClicked.dataset.muscle
  }
  for (const el of coachParts.children) {
    el.setAttribute('aria-pressed', String(el.textContent === selectedPart))
  }
}
for (const b of document.querySelectorAll<HTMLElement>('[data-sex]')) {
  b.onclick = () => (location.hash = `${current?.id}/${b.dataset.sex}`)
}
for (const b of document.querySelectorAll<HTMLElement>('[data-form]')) {
  // A second click on the good form goes back to the whole body.
  b.onclick = () => (b.dataset.form === 'wrong' ? show(mistake ?? current!.mistakes[0], true) : show(wrong ? mistake : null, false))
}
addEventListener('hashchange', open)
addEventListener('keydown', (e) => {
  if (e.target !== document.body) return
  if (e.key === ' ') {
    e.preventDefault()
    toggle()
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    player.pause()
    player.seek(player.frame + (e.key === 'ArrowLeft' ? -1 : 1))
    press()
  }
})

fetch(`${import.meta.env.BASE_URL}catalog.json`)
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  .then((all: CatalogExercise[]) => {
    exercises = all
    catalogIndex = new CatalogIndex(all)
    coach = new CoachEngine(catalogIndex, localStorage.getItem(ENDPOINT_KEY) ?? undefined)
    coachEndpoint.value = localStorage.getItem(ENDPOINT_KEY) ?? ''
    renderBodyParts()
    renderLedger()
    for (const name of [...new Set(all.flatMap((e) => e.muscles.map((m) => m.name)))].sort()) filter.add(new Option(name))
    list()
    return open()
  })
  .catch((error) => {
    console.error(error)
    say('The exercise list could not be loaded.')
  })

function toggleCoach(showPanel = coachDrawer.hidden) {
  coachDrawer.hidden = !showPanel
  coachToggle.setAttribute('aria-expanded', String(showPanel))
}
coachToggle.onclick = () => toggleCoach()
$('coach-close').onclick = () => toggleCoach(false)
$('coach-form').onsubmit = (e) => {
  e.preventDefault()
  void askCoach(coachPrompt.value)
}
for (const b of document.querySelectorAll<HTMLButtonElement>('#coach-examples button[data-ask]')) {
  b.onclick = () => {
    coachPrompt.value = b.dataset.ask!
    void askCoach(coachPrompt.value)
  }
}
coachClicked.onclick = () => {
  const m = coachClicked.dataset.muscle
  if (!m) return
  coachPrompt.value = `Recommend exercises, sets, and timeline for ${m}`
  void askCoach(coachPrompt.value, m)
}
$('coach-extra').onclick = () => {
  if (!catalogIndex) return
  const out = computeExtraMuscleUpdates(
    ledger,
    catalogIndex,
    [],
    sex,
    coachLevel.value as TrainingLevel,
    location.href,
    coachAge.value as AgeGroup,
  )
  ledger = out.ledger
  saveLedger()
  renderLedger()
  const topRecs = out.recommendations.slice(0, 3)
  renderCoachResponse({
    summary: out.deloadTriggered
      ? 'High soreness and RPE detected; deloaded targets.'
      : `Added extra isolation sets for ${out.deltas.slice(0, 3).map((d) => d.muscle).join(', ') || 'lagging muscles'}.`,
    waysOrdered: topRecs.map((r) => `${r.impactRank}. [${r.impactTier.toUpperCase()}] ${r.exerciseName} (${r.sets}×${r.reps} @ ${r.weightKg})`),
    impactWindow: {
      neuralAndForm: '1-3 weeks',
      visibleHypertrophy: '6-10 weeks with progressive overload',
      note: 'Tracked in local Muscle Ledger.',
    },
    muscleLedgerDelta: out.deltas.slice(0, 5),
    recommendations: topRecs,
    disclaimer: 'Educational biomechanics guidance only, not medical advice.',
  })
}
coachLevel.onchange = () => {
  const { target } = WEEKLY_TARGETS[coachLevel.value as TrainingLevel]
  ledger = ledger.map((e) => ({ ...e, weeklyTarget: target + e.extraSetsAdded }))
  saveLedger()
  renderLedger()
}
$('coach-reset').onclick = () => {
  ledger = createLedger(coachLevel.value as TrainingLevel)
  localStorage.setItem(LEDGER_WEEK_KEY, String(Date.now()))
  saveLedger()
  renderLedger()
}
coachEndpoint.onchange = () => {
  const url = coachEndpoint.value.trim()
  if (url) localStorage.setItem(ENDPOINT_KEY, url)
  else localStorage.removeItem(ENDPOINT_KEY)
}
