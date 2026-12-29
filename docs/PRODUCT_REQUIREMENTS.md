# Product Requirements Document (PRD)

**Product:** Fitness Kinematics 3D (`fitness-kinematics-3d`)  
**Target Platform:** Web (ES2023+ / WebGL / Three.js)  
**Repository:** `Amit1092tiwari/fitness-kinematics-3d`

---

## 1. Product Vision & Scope

Fitness Kinematics 3D provides a lightweight, interactive 3D exercise reference library and embeddable Web player (`ExercisePlayer`). Rather than hosting gigabytes of pre-rendered video or motion capture, all **680 exercises** (male and female bodies, **1,360 clips**) are procedurally solved offline from biomechanical key poses and packed into compact `TTF1` binary clips (~160 KB average) rendered live in the browser.

### In Scope
- Interactive 3D library covering 680 exercises across free weights, machines, cables, bands, suspension straps, bodyweight, Olympic lifts, mobility, and cardio.
- Dual anatomical bodies (`male` and `female`) across 8 shared rig variants (`body-{grip,overhead,palm,palm-flat}-{male,female}`).
- Live WebGL viewport (`ExercisePlayer`) with orbit controls, playback speed control (`0.25x`–`2x`), frame scrubbing, individual muscle isolation/picking, and side-by-side mistake comparison.
- Embeddable TypeScript/Three.js player module (`web/src/player`) with zero server-side runtime dependencies.
- Static hosting deployment (GitHub Pages or any static CDN serving `data/`).

### Out of Scope / Non-Goals
- **Medical or clinical diagnosis**: Muscle colors and movement cues are non-clinical educational estimates, not medical advice or EMG measurements.
- **Native mobile SDKs**: Android and iOS/Swift players were removed in `v2.1.0`; Web is the sole supported runtime target.
- **Backend accounts, telemetry, or PII**: The application is 100% static client-side with zero authentication, cookies, or user-tracking backend.
- **Video / mocap asset ingestion**: Movements are authored procedurally as Python specs (`motions/sets/*.py`), not imported from third-party video or mocap.

---

## 2. Target Personas & Use Cases

| Persona | Primary Goal | Key Interactions |
|---|---|---|
| **Lifters / Gym-Goers** | Check proper joint mechanics and common mistakes before or between sets | Search/filter by muscle, switch `Male`/`Female`, compare `Correct form` vs `Wrong form`, orbit around body, adjust speed |
| **Coaches & Educators** | Demonstrate cues (`Back rounds`, `Knees cave in`, etc.) and target musculature | Highlight a single muscle by chip or 3D click, focus mistake camera guides, step frame-by-frame (`←` / `→`) |
| **Web Integrators** | Embed compact 3D exercise demos in a web app without shipping video | Copy `web/src/player/`, mount `ExercisePlayer` on a `<canvas>`, host required clip/rig/skin/equipment subset + `gym3d-LICENSE.txt` |
| **Biomechanics / Tooling Contributors** | Add or refine exercises, machines, or mistake forms | Author specs in `motions/sets/*.py`, export meshes via `tools/gym3d/`, validate with `motions/check.py` and `npm run check` |

---

## 3. Functional Requirements

| ID | Requirement | Acceptance Criteria (Verified in Code) |
|---|---|---|
| **FR-1** | **Exercise Discovery** | Filter 680 exercises by text query and muscle dropdown from `data/catalog.json`; update hash routing (`#<id>/<sex>`) and browser title (`web/src/main.ts`). |
| **FR-2** | **Dual-Body Playback** | Every catalog entry has matching `<id>-male.bin` and `<id>-female.bin` `TTF1` clips (`web/test/data.test.ts`), interpolable from `15 Hz` keys to `30 fps` (`web/src/player/skin.ts`). |
| **FR-3** | **Low-Distortion Camera** | Use a `6°` vertical FOV (`FOV = 6`) to minimize perspective foreshortening; auto-reframe wide stations using clip `bounds` while orbiting (`web/src/player/index.ts`). |
| **FR-4** | **Mistake Comparison & Guides** | `compare(mistake, wrong)` smoothly blends (`0.6s`) between `'good'` and mistake pose tracks, pans to `guides[mistake.id]`, pulses spot highlights (`paintSpot`), and fades occluding bar/pad parts to `0.2` opacity. |
| **FR-5** | **Muscle Highlighting & Picking** | Highlight all working muscles weighted by `share` (`[0, 1]`), isolate a single muscle via `select(index)` or 3D raycast (`onMuscle`), and sync transport frame via `onFrame` and `seek(frame)`. |
| **FR-6** | **Integrity & Safety Validation** | Validate `"TTF1"` magic bytes, header bounds, aligned buffer sections, path-traversal-free asset names, and SHA-256 `rigHash` matching (`web/src/player/asset.ts`). |
| **FR-7** | **License Attribution** | Surface `data/equipment/gym3d-LICENSE.txt` link visibly in the Web UI (`web/index.html`) for `gym-*` meshes. |
| **FR-8** | **Inspection Contact Sheets** | Render multi-angle / mistake comparison contact sheets via `web/sheet.html` (`web/src/sheet.ts`) for visual QA. |

---

## 4. Non-Functional Requirements & Quality Budgets

| Category | Target / Constraint | Enforcement Mechanism |
|---|---|---|
| **Clip Payload Size** | Compact binary clips (~160 KB average; ~286 MB full `data/`) | `15 Hz` pose storage, Uint16 indices/UVs, SHA-256 `set-*` equipment deduplication (`motions/build.py`) |
| **Runtime Performance** | Smooth `30 fps` interpolation in browser WebGL; capped tab-wake delta (`dt <= 1/12`) | TypedArray views over packed `ArrayBuffer`, DQS/LBS CPU skinning (`web/src/player/skin.ts`), reduced-motion support |
| **Data Consistency** | Zero missing clips/equipment, zero duplicate muscles, max `share == 1`, zero `TTF1` framing regressions | `npm run check` (`eslint`, `tsc --noEmit`, Vitest `web/test/data.test.ts` on all 1,360 clips), `motions/files.py` |
| **Browser & Runtime** | Node.js `>= 22` for tooling/CI; modern ES2023+ browser with WebGL and Web Crypto (`crypto.subtle`) | `package.json` `engines`, `tsconfig.json` `ES2023`, GitHub Actions `node-version: 24` |

---

## 5. Known Product Limitations & Roadmap Priorities

Current documented limits (mirrored in `README.md`):
- Procedural key-pose solving makes very fast lifts or multi-step transitions slightly mechanical compared to live video/mocap.
- Minor pad/floor/self-penetration (centimeter scale) remains in constrained poses; rigs have no articulated toe joint.
- Muscle weighting (`[0, 1]` `share`) represents relative visual emphasis rather than clinical EMG activation.

Future product roadmap candidates:
1. Extend `motions/check.py` and `motions/files.py clean` checks directly into automated asset-PR gating.
2. Enrich catalog metadata with movement patterns, equipment filters, and granular muscle heads where helpful.
3. Keep `web/src/player/` publishable as a standalone package if external Web consumers request npm distribution alongside source copy.
