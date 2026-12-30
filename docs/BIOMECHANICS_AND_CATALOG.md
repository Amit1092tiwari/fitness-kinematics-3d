# Biomechanics & Catalog Specification

This document defines the exercise taxonomy, anatomical muscle mapping, coaching mistake engine, and geometric validation rules implemented in `motions/`.

---

## 1. Exercise Library & Module Taxonomy

The catalog (`data/catalog.json`) contains **682 exercises** defined across movement-family modules in `motions/sets/` (`s_machines.py` merges machine stations into their target movement families via `fit()`, so `catalog.json` uses the 17 family `set` values alongside explicit `equipment`, `movementPattern`, and `isMobility` tags):

| File | Movement Domain | File | Movement Domain |
|---|---|---|---|
| `a_squat.py` | Squats & split squats | `k_rows.py` | Horizontal rows |
| `b_lunge.py` | Lunges & step-ups | `l_pulls.py` | Vertical pulls & pulldowns |
| `c_legs.py` | Machine/isolation leg moves | `m_core.py` | Trunk flexion, anti-rotation, planks |
| `d_hinge.py` | Deadlifts, RDLs, hip hinges, bridges | `n_power.py` | Olympic lifts, jumps, throws |
| `e_glutes.py` | Glute isolation & abduction/extension | `p_straps.py` | Suspension strap movements |
| `f_bench.py` | Horizontal & incline/decline chest presses | `q_mobility.py` | Stretches & mobility drills |
| `g_push.py` | Push-ups, dips, chest flies | `r_cardio.py` | Running, rowing, biking, swimming, sleds |
| `h_press.py` | Overhead & shoulder presses | `s_machines.py` | Plate-loaded/selectorized machine stations |
| `i_raise.py` | Shoulder raises, shrugs, calf raises | | |

Each exercise emits two `TTF1` clips (`<id>-male.bin`, `<id>-female.bin`) using one of 8 shared rigs (`body-{grip,overhead,palm,palm-flat}-{male,female}`) defined by `ex(...)` in `motions/lib.py`:
- `'palm-flat'` when `'flat'` is in `arm` / `armL` / `armR`
- `'grip'` when `prop` is set or `arm` is `'bar'` / `'hang'`
- `'palm'` otherwise

---

## 2. Muscle Vocabulary & Allocation Rules

`motions/lib.py` maps 2-letter shortcodes (`SHORT`) to **22 surface muscle groups**:

| Code | Muscle Name | Code | Muscle Name |
|---|---|---|---|
| `q` | Quads | `rd` | Rear Delts |
| `g` | Glutes | `tr` | Triceps |
| `h` | Hamstrings | `bi` | Biceps |
| `ad` | Adductors | `fa` | Forearms |
| `ab` | Abductors | `la` | Lats |
| `ca` | Calves | `ub` | Upper Back |
| `ti` | Tibialis | `tp` | Traps |
| `hf` | Hip Flexors | `lb` | Lower Back |
| `ch` | Chest | `co` | Core |
| `fd` | Front Delts | `ob` | Obliques |
| `sd` | Side Delts | `ne` | Neck |

### Catalog Invariants (`data/catalog.json` & `motions/muscles.py`)
1. **Primary agonist weight (`share == 1`)**: As specified in `docs/FORMAT.md`, the hardest-working muscle in every exercise carries `share = 1.0`, with secondary muscles scaled in `(0, 1]`.
2. **Unique muscle list per exercise**: `muscles.groups(rig, names)` assigns each skin triangle to at most one muscle (`used |= m`) in list order. Listing the same muscle twice produces an empty `0`-triangle trailing group.
3. **Triangle partitioning**: `clip.header.counts` always equals `[unhighlighted_triangles * 3, ...muscle_i_triangles * 3]`, matching `catalog.json` `muscles.length + 1` (enforced by `web/test/data.test.ts`).
4. **Surface-mask boundaries (`muscles.py`)**: Regions are partitioned geometrically on `rig.rest` using body-height fractions (`v = c[:, 1] / rig.h`), bone dominance (`upper`, `fore0..2`, `chest`, `pelvis`, `thigh`, `shin`), surface normal orientation (`nx`, `nz`), and cylindrical arm angles (`ang`).

---

## 3. Biomechanical Solver & Rig Conventions

- **Anthropometry (`motions/rig.py`)**:
  - Female rig height: `1.71 m`; Male rig height: `1.82 m`.
  - Spatial scale factor `S = body.h / 1.82` scales prop offsets, raised platforms, and `'real'` metric parameters in `Flow` (`motions/flow.py`).
  - Segment masses follow Winter anthropometric ratios in `motions/body.py` for center-of-mass (`CoM`) equilibrium over stance feet or bench contact (`sit` / `pin`).
- **Kinematic Guards (`motions/build.py`)**: During compilation, `build.py` inspects joint flexion, forearm twist, wrist bend, floor clearance, and peak acceleration, flagging edge cases with diagnostic tags:
  - `REACH` (`slack > 4 mm`), `KNEE` (`< 25°`), `ELBOW` (`< 22°`), `TWIST` (`< -25°` or `> 210°`), `WRIST` (`> 62°`), `FLOOR` (`< -22 mm`), `JERK` (`acc > threshold`).

---

## 4. Coaching Mistake Engine (`motions/mistakes.py`, `motions/inside.py`)

Each mistake is modeled procedurally by modifying good key poses (`spoil`) and re-solving full body balance and IK:

```
(id, label, region, view, changes)
```

- **Target regions (`SPOTS` in `motions/build.py`)**: `knees`, `elbows`, `wrists`, `shoulders`, `hips`, `feet`, `arms`, `back`, `torso`, `chest`, `neck`. Each exports left/right vertex index sets (`<region>L`, `<region>R`) used by `paintSpot` in the Web player.
- **`tempo` optimization**: `TEMPO` (`"Rushing the reps"`) has `changes = None`; the clip reuses `'good'` poses and doubles playback speed (`1 + rush`) in `ExercisePlayer` unless a custom `'tempo'` timing track is packed.
- **Unoccluded camera selection (`guide`)**: Tests candidate viewpoints (`side`, `front`, `high`, `home`) against room geometry rays from the region centroid, choosing a view with `< 8` occluding points when possible, and widens framing to keep the marked joint in view throughout the rep.
- **Self-collision backoff (`inside.py`)**: Tests mistake fractions `SHARES = (1.0, 0.85, 0.7, 0.55, 0.42, 0.3)` so severe errors never force unnatural limb penetration beyond `max(FREE[k], good[k] + ROOM[k])` (`legs`: `8 mm` / `10 mm`, `lap`: `25 mm` / `30 mm`, `arms`: `15 mm` / `20 mm`, `cross`: `12 mm` / `20 mm`).

---

## 5. Collision & Asset Integrity Checks (`motions/check.py`, `motions/files.py`)

| Check Tool | Scope | Failure / Warning Thresholds |
|---|---|---|
| **`motions/files.py`** | Asset completeness & orphan detection | Missing `<id>-{male,female}.bin` or `.json`/`.bin` equipment files -> non-zero exit; detects unreferenced `set-*` meshes (`clean` deletes unused `set-*` files). |
| **`motions/check.py`** | Good-form collision & slide tolerances | `gear > 12 mm`, `pad > 35 mm`, `arms > 20 mm`, `floor > 22 mm`, `feet` slide `> 12 mm/step` (excluding `r_cardio`). |
| **`motions/check.py wrong`** | Mistake vs good penetration delta | `gear > max(30 mm, good + 12 mm)` or `pad > max(50 mm, good + 12 mm)`. |
