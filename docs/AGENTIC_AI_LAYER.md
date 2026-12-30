# Agentic AI Coaching Layer (L7 Architecture & Implementation)

> **Status:** Implemented (`L7`) via [`web/src/coach/`](../web/src/coach/index.ts), wired into [`web/src/main.ts`](../web/src/main.ts), and tested in [`web/test/coach.test.ts`](../web/test/coach.test.ts). Remote LLM gateway (`/api/coach`) remains optional.

This document specifies how to add an **Agentic AI Coaching & Progression Layer (`L7`)** on top of `fitness-kinematics-3d`'s existing binary asset catalog (`L4`) and `ExercisePlayer` WebGL runtime (`L5`), enabling personalized exercise recommendations, set/volume planning, realistic impact timelines, dynamic muscle-volume updates, and direct 3D player control.

---

## 1. Architectural Placement (`L7` Above `L4` & `L5`)

The core Web player (`web/src/player/`) stays **100% deterministic and zero-backend**. The Agentic AI layer sits *above* the catalog and player SDK as a constrained tool-using orchestrator:

```mermaid
flowchart TB
  User["User Goal / Check-In\n(target part, constraints, soreness, time)"] --> Agent

  subgraph L7["L7: Agentic AI Coaching Layer"]
    Agent["Coach Orchestrator\n(Intent + Safety Guardrails)"] --> Retriever["Catalog Retriever Tool\n(filters data/catalog.json)"]
    Agent --> Planner["Volume & Timeline Engine\n(deterministic S&C rules)"]
    Agent --> State["Muscle Adaptation Ledger\n(weekly sets, fatigue, overload)"]
    State --> Updater["Muscle Extra Updation\n(+/- sets, swaps, deload triggers)"]
  end

  Catalog["L4: data/catalog.json\n(681 exercises, 22 muscles, share weights)"] --> Retriever
  Retriever --> Agent
  Planner --> Action["Validated Plan + 3D Player Commands"]
  Updater --> Action

  subgraph L5["L5: Existing Web Runtime"]
    Action --> Player["ExercisePlayer SDK\n(load, select, compare, speed, seek)"]
  end
```

### Core Architectural Principles
1. **Zero-Hallucination Grounding**: The agent never invents exercise slugs, muscle names, or mistake IDs. Every recommended movement must resolve deterministically against `data/catalog.json` (`id`, `muscles[].name`, `muscles[].share`, `mistakes[].id`).
2. **LLM for Reasoning, Deterministic Code for Numbers**: Language models classify user intent, explain biomechanical trade-offs, and narrate coaching cues; deterministic S&C rules enforce weekly set caps, fractional `share` accounting, and safety limits.
3. **Bidirectional 3D Coupling**: Recommendations emit structured `ExercisePlayer` actions (`load(id, sex, shares)`, `select(muscleIndex)`, `compare(mistake, true)`, `speed`) so the 3D mannequin immediately demonstrates the target muscle and common mistakes.
4. **Non-Clinical Boundary**: Enforces the repository's non-medical disclaimer—declining clinical injury diagnosis or post-surgical rehab prescriptions and recommending qualified medical clearance when acute pain is reported.

---

## 2. Recommendation, Volume & Adaptation Data Model

### A. Inputs & User Profile Context
- **Goal**: `hypertrophy` | `strength` | `endurance` | `mobility` | `conditioning`
- **Age Group**: `youth` (`13–17`) | `adult` (`18–49`, default) | `midlife` (`50–64`) | `senior` (`65+`) — scales load (`0.65×`–`1.0×`), caps sets (`<= 3` for youth/senior), adds recovery rest (`+15–30s`), and excludes high-impact plyos or heavy spinal axial lifts for `senior` / `youth`.
- **Target Body Part / Focus**: Mapped to the **22 canonical surface muscles** in `docs/BIOMECHANICS_AND_CATALOG.md` (`Chest`, `Lats`, `Upper Back`, `Traps`, `Lower Back`, `Front Delts`, `Side Delts`, `Rear Delts`, `Biceps`, `Triceps`, `Forearms`, `Quads`, `Hamstrings`, `Glutes`, `Adductors`, `Abductors`, `Calves`, `Tibialis`, `Hip Flexors`, `Core`, `Obliques`, `Neck`)
- **Experience Level**: `beginner` | `intermediate` | `advanced`
- **Environment & Schedule**: Days/week, minutes/session, equipment available, joint sensitivities

### B. Deterministic Set & Volume Rules (Per Muscle / Week)

Weekly dose is computed using primary sets (`share === 1.0`) plus fractional credit (`share >= 0.4`) from compound lifts:

| Training Level | Maintenance Dose | Productive Growth Range | Max Per-Session / Muscle | Typical Rep & Rest Guidance |
|---|---|---|---|---|
| **Beginner** | ~4 sets/week | **6–10 effective sets/week** | 3–6 sets | 8–12 reps @ RPE 7–8, 90–120s rest |
| **Intermediate** | ~6 sets/week | **10–16 effective sets/week** | 4–8 sets | 6–15 reps @ RPE 7.5–9, 90–180s rest |
| **Advanced** | ~6–8 sets/week | **12–20 effective sets/week** | 5–8 sets | Periodized heavy (4–6) + metabolic (10–20) |

### C. Expected Impact Timeline Matrix

Agents must present realistic, non-exaggerated timelines rather than overnight promises:

| Duration | Observable Physiological & Skill Impact | Recommended 3D Player Focus |
|---|---|---|
| **Weeks 1–2** | Neuromuscular coordination, movement confidence, reduced form breakdown | Emphasize `compare(mistake)` form review and slower playback (`speed = 0.5`) |
| **Weeks 3–4** | Measurable strength gains on tracked lifts; better mind-muscle connection | Focus `select(muscleIndex)` on primary agonists (`share === 1`) |
| **Weeks 6–8** | Early visible muscle fullness/hypertrophy and work-capacity increases | Introduce progressive `+1–2` extra sets for lagging muscles if recovery is high |
| **Weeks 10–12+** | Distinct structural hypertrophy / recomposition (with adequate protein & sleep) | Re-assess lagging muscle shares; rotate angles or schedule a 1-week deload |

---

## 3. Adaptive "Muscle Extra Updation" Loop

After logged sessions or weekly check-ins, the **Muscle Adaptation Ledger** updates each of the 22 muscles (`effectiveSets`, `soreness`, `rpeTrend`, `repProgression`):

1. **Lagging / Under-Stimulated Muscle Trigger (`effectiveSets < target` and soreness low)**:
   - Adds **+1 to +2 extra sets** using high-isolation exercises (`share === 1.0` for the lagging muscle, low systemic fatigue) such as `side-delts` (`dumbbell-lateral-raise`), `rear-delts`, `calves`, or `biceps`.
2. **Fractional Overlap Prevention**:
   - Reads `muscles[].share` in `data/catalog.json` so pressing volume (`barbell-bench-press`: `Chest=1.0`, `Front Delts=0.6`, `Triceps=0.6`) automatically credits `Front Delts` and `Triceps`, preventing accidental over-prescription of extra triceps/front-delt sets.
3. **Joint Discomfort / Mistake Swap Trigger**:
   - When the user reports shoulder/elbow/lower-back discomfort, keeps the target muscle stimulus constant while swapping free-weight axial loads for stabilized `s_machines` options (e.g., `barbell-bench-press` → `machine-chest-press`) and surfacing the exercise's matching mistake cue in `ExercisePlayer`.
4. **Overreaching / Deload Trigger (`RPE >= 9.5` across 2+ weeks or rep drop)**:
   - Drops extra sets and cuts weekly set targets by ~40% for 1 week.

### Structured Output Contract (Agent → Web UI)

Every response begins with an ordered `waysOrdered` ladder (`least` → `moderate` → `most` impactful), and each recommendation carries its limitation, 3D exercise deep link (`#id/sex`), sets, kg weight guidance, expected duration, visible-impact window, and pain precaution:

```json
{
  "summary": "Ways ordered least to most impactful for Side Delts.",
  "waysOrdered": [
    "1. [LEAST] Band Lateral Raise (3×12-20 @ 0 kg (bodyweight / light band tension))",
    "2. [MODERATE] Dumbbell Lateral Raise (4×10-15 @ 2 × 4-6 kg (each hand))"
  ],
  "impactWindow": {
    "neuralAndForm": "2-4 weeks (neural efficiency & bar/load control)",
    "visibleHypertrophy": "6-10 weeks for visible hypertrophy (with progressive overload, adequate protein, and sleep)"
  },
  "muscleLedgerDelta": [
    { "muscle": "Side Delts", "previousWeeklySets": 6, "updatedWeeklySets": 8, "reason": "Extra isolation volume added (+2 sets)" }
  ],
  "recommendations": [
    {
      "impactRank": 2,
      "impactTier": "moderate",
      "way": "Moderate impact (Dumbbell) — stabilized Side Delts tension",
      "exerciseId": "dumbbell-lateral-raise",
      "exerciseName": "Dumbbell Lateral Raise",
      "exerciseLink": "#dumbbell-lateral-raise/male",
      "exerciseUrl": "https://amit1092tiwari.github.io/fitness-kinematics-3d/#dumbbell-lateral-raise/male",
      "primaryMuscle": "Side Delts",
      "limitation": "Requires free-weight stabilization and balanced left-right control across the full range of motion.",
      "correctProcess": [
        "Setup: Set shoulder blades down slightly and keep a soft elbow bend without rocking the torso. Hold dumbbell grips evenly with neutral, stacked wrists.",
        "Controlled Phase: Lower or initiate smoothly over 2-3 seconds while feeling tension build across Side Delts.",
        "Drive & Peak: Execute the working phase smoothly (1-2s) to full pain-free range without momentum or torso swing.",
        "Form Check (3D 0.5x): Avoid \"Body swings to help\" and \"Arms go too high\"; reset posture cleanly between reps."
      ],
      "sets": 4,
      "reps": "10-15",
      "weightKg": "2 × 4-8 kg (each hand)",
      "restSeconds": 75,
      "expectedDuration": "~8 min/session across 6-10 weeks (consistent progression)",
      "visibleImpactAfter": "Noticeable strength/fullness in 3-5 weeks; visible 6-10 weeks with steady overload & protein.",
      "painPrecaution": "Stop if sharp/radiating lumbar pain occurs; reduce load 20-30%... Not medical advice—stop immediately and consult a clinician if sharp or persistent pain continues.",
      "playerCommand": {
        "exerciseId": "dumbbell-lateral-raise",
        "sex": "male",
        "selectMuscleName": "Side Delts",
        "compareMistakeId": "high",
        "showWrong": false,
        "speed": 1
      }
    }
  ]
}
```

---

## 4. Example User Questions & Expected Agent Behavior

### A. Muscle-Part & Set Volume Recommendation
> **Q1:** *"I want to build my upper chest and side shoulders in 3 days a week. Which exercises should I do, how many sets, and when will I see results?"*
- **Agent Reasoning**:
  - Filters `catalog.json` for `Chest` + `Front Delts` incline patterns (`barbell-incline-bench-press` / `dumbbell-incline-bench-press`) and `Side Delts` (`share === 1`, e.g. `dumbbell-lateral-raise`).
  - Prescribes `8–12` weekly sets for Chest and `10–14` for Side Delts across 3 sessions (`3–4` sets/exercise, `8–15` reps).
  - Sets impact expectation: strength/form control in `2–3 weeks`; visible shoulder cap/upper chest fullness in `6–10 weeks`.
  - **3D Action**: Loads `barbell-incline-bench-press` on the player, selects `Chest` (`select(1)`), and pre-links `flare` (`elbows`) / `half` (`chest`) form checks.

### B. Duration & Impact Timeline Expectations
> **Q2:** *"How long will it take to visibly strengthen and grow my glutes and hamstrings doing 9 sets per week?"*
- **Agent Reasoning**:
  - Distinguishes neural strength (`2–4 weeks`, improving hip hinge coordination via `barbell-romanian-deadlift` and `barbell-hip-thrust`) from measurable glute/hamstring hypertrophy (`6–12 weeks`).
  - Checks fractional `share` weights (`Glutes` + `Hamstrings`) and explains progressive overload (`+1 rep` or `+2.5 kg` when top of rep range is hit cleanly).
  - **3D Action**: Loads `barbell-romanian-deadlift`, highlights `Hamstrings` / `Glutes`, and surfaces the `back` ("Back rounds") mistake via `compare`.

### C. Adaptive "Muscle Extra Updation" (Mid-Program Check-In)
> **Q3:** *"My chest is growing fast after 4 weeks, but my biceps and rear delts feel fresh and haven't changed much. Update my plan with extra work for those parts."*
- **Agent Reasoning**:
  - Reads current `Muscle Adaptation Ledger`, verifies `Biceps` fractional credit from rows/pulldowns (`lat-pulldown` `Biceps=0.6`, `machine-seated-cable-row` `Biceps=0.6`), and identifies headroom before hitting per-session fatigue limits.
  - Updates the plan with **+3 extra weekly sets** of `Biceps` (`dumbbell-incline-curl` / `dumbbell-hammer-curl`) and **+3 extra sets** of `Rear Delts` (`cable-rope-face-pulls` / `dumbbell-rear-delt-fly`) placed at the start or end of upper sessions, without adding extra `Chest` sets.
  - **3D Action**: Updates plan ledger JSON and loads the newly added isolation lift with `select(muscleIndex)` active on `Rear Delts` / `Biceps`.

### D. Joint Discomfort & Machine Substitution
> **Q4:** *"Barbell squats hurt my lower back at the bottom. What machine alternative targets quads with less lower-back fatigue, and what mistake should I watch for?"*
- **Agent Reasoning**:
  - Compares `Quads` (`share === 1`) vs `Lower Back` load across `sets` (`a_squat` vs `s_machines`: `machine-hack-squat` has `Quads=1.0`, `Glutes=0.75`, `Adductors=0.35`, and no `Lower Back` entry).
  - Recommends `machine-hack-squat` or `machine-leg-press` (`3–4 sets × 10–12 reps`), explaining how the back pad reduces spinal loading while keeping high quad stimulus.
  - Advises stopping if acute/radiating pain persists (non-medical guardrail).
  - **3D Action**: Calls `player.load('machine-hack-squat', sex, shares)`, selects `Quads`, and toggles `compare({ id: 'knees', region: 'knees' })` / `half` (`hips`) cues.

### E. Time-Constrained Session
> **Q5:** *"I only have 25 minutes today to hit full back and core. Give me the most efficient exercises and sets."*
- **Agent Reasoning**:
  - Selects high-overlap compound vertical/horizontal pulls (`lat-pulldown`, `machine-seated-cable-row` hitting `Lats`, `Upper Back`, `Biceps`, and `Rear Delts` simultaneously) + 1 trunk stability drill (`Core`), formatted as a paired superset (`3 sets` each, `60–75s` alternating rest) fitting `~25 minutes`.

---

## 5. Architecture Notes & Deployment Options

1. **Enriched `data/catalog.json` metadata (`L4`)**: `motions/build.py` emits explicit `equipment`, `movementPattern`, and `isMobility` tags directly from compiled clip headers into `data/catalog.json`, eliminating brittle title-string matching during AI retrieval and pain-safe machine filtering.
2. **Hosting Architecture Choice (`L6`/`L7`)**:
   - **Recommended:** Keep `web/dist/` + `data/` static on GitHub Pages and deploy a thin stateless edge proxy (`/api/coach`) for LLM tool orchestration, schema validation, rate limiting, and API key secrecy.
   - **Alternative:** Client-side WebGPU LLM (`WebLLM`) keeps zero backend infrastructure at the expense of multi-GB model downloads and weaker structured reasoning on mobile devices.
3. **Evaluation Harness (`L6`)**: `web/test/coach.test.ts` verifies that 100% of agent responses resolve to valid `catalog.json` IDs, maintain fractional `share` sums, enforce safety/pain precedence over volume expansion, and lock the non-medical disclaimer.
