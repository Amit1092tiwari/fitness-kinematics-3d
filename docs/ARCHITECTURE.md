# System Architecture

This document details the architecture of `fitness-kinematics-3d`, spanning offline procedural motion generation, binary asset packaging, WebGL runtime skinning, and automated CI/CD publishing.

---

## 1. Architectural Overview

The system separates **offline biomechanical compilation** (Python + Node/`gym3d`) from a **zero-backend Web runtime** (TypeScript + Three.js). The contract between both worlds is the static `data/` directory (`catalog.json`, `TTF1` clips, deduplicated equipment meshes, shared rigs, and skins).

```mermaid
flowchart TB
  subgraph L2["L2: Equipment & Release Tooling (tools/)"]
    Gym3DSrc["Upstream gym3d checkout"] --> Export["tools/gym3d/export.mjs\n+ load.mjs + pieces.mjs"]
    Version["tools/release/version.mjs\n(SemVer from PR titles)"]
  end

  subgraph L3["L3: Motion Solver & Biomechanics (motions/)"]
    Sets["motions/sets/*.py + lib.py\n(681 specs, 17 movement modules)"] --> Solver["flow.py + body.py + fast.py\n(2-bone IK, Winter CoM, DP twist)"]
    Mistakes["mistakes.py + inside.py\n(form errors & SHARES backoff)"] --> Solver
    Export --> GymPy["motions/gym/*.info.json\n+ gear.py + gym.py + shapes.py"]
    Solver --> Build["motions/build.py"]
    GymPy --> Build
    Muscles["muscles.py\n(22 surface triangle regions)"] --> Build
    Build --> Check["motions/check.py & files.py\n(collision & manifest checks)"]
  end

  subgraph L4["L4: Shared Binary Asset Layer (data/)"]
    Build --> Catalog["data/catalog.json"]
    Build --> Clips["data/clips/<id>-{male,female}.bin\n(1,362 TTF1 clips)"]
    Build --> Equip["data/equipment/\n(held props, gym-*, set-<sha256>, gym3d-LICENSE.txt)"]
    Rigs["data/rigs/body-*-{male,female}.{json,bin}"]
    Skins["data/skins/{male,female}.jpg"]
  end

  subgraph L5["L5: Web SDK & App (web/)"]
    AssetTS["player/asset.ts\n(Library cache + SHA-256 rigHash)"]
    SkinTS["player/skin.ts\n(15 Hz -> 30 fps DQS/LBS + pivots)"]
    PaintTS["player/paint.ts\n(smoothed muscles + geodesic spot)"]
    PlayerTS["player/index.ts\n(ExercisePlayer: 6° FOV, Orbit, raycast)"]
    UI["main.ts / index.html / sheet.ts"]
    Catalog --> UI
    Clips & Equip & Rigs --> AssetTS --> SkinTS --> PaintTS --> PlayerTS
    Skins --> PlayerTS
    UI --> PlayerTS
  end

  subgraph L7["L7: Agentic AI Coach (web/src/coach/)"]
    Catalog --> CoachIdx["CatalogIndex + MuscleLedger\n(22 muscles, fractional share credit)"]
    CoachIdx --> CoachEng["CoachEngine + applyCoachCommand\n(local S&C rules or validated /api/coach)"]
    CoachEng --> PlayerTS
  end

  subgraph L6["L6: CI/CD & Distribution (.github/workflows/)"]
    PR["pr-title.yml"] --> CI["ci.yml (npm run check + py_compile + files.py)"]
    CI --> Rel["release.yml (GitHub Release + GitHub Pages)"]
    Version --> Rel
  end
```

---

## 2. Layer Responsibilities & Interfaces

### L2 — Equipment & Release Tooling (`tools/`)
- **`tools/gym3d/`**: Uses Vite SSR mode (`load.mjs`) to evaluate upstream `gym3d` machine builders in Node without a browser, sweeps articulated controls (`STEPS = 24`), detects rigid sub-groups (`groups`), simplifies meshes via `meshoptimizer` (`slim`), computes pad/handle bounding boxes (`spots`) and cable splines (`cables`), and outputs `data/equipment/gym-*.{bin,json}` plus `motions/gym/<piece>.info.json` (`export.mjs`).
- **`tools/release/version.mjs`**: Computes the next SemVer version (`major`, `minor`, `patch`) from Conventional Commit PR titles since the latest merged `v*` tag (`!` = major, `feat:` = minor, other = patch).

### L3 — Motion Solver & Biomechanics (`motions/`)
- **Declarative DSL (`lib.py`, `sets/*.py`)**: Defines exercises via body poses (`keys`), normalized timing curves (`times`), rig selector (`grip`, `overhead`, `palm`, `palm-flat`), muscle shares, props, and machine hooks (`gear(g)`).
- **Kinematic & Dynamic Solver (`flow.py`, `body.py`, `fast.py`)**: Solves limb targets with two-bone IK, centers posture over the support base via Winter segment-mass center-of-mass (`body.py`), chooses low-strain forearm twist paths using cyclic dynamic programming (`Flow.ease`), and injects optional Numba `@njit` kernels (`fast.py`) with pure-NumPy fallbacks.
- **Mistakes & Collision Backoff (`mistakes.py`, `inside.py`)**: Perturbs clean key poses (`spoil`) for each coaching mistake and tries progressively smaller mistake amplitudes (`SHARES = (1., .85, .7, .55, .42, .3)`) when self-intersection thresholds (`ROOM` / `FREE`) are exceeded.
- **Packer (`build.py`)**: Emits `TTF1` clips at `15 Hz` keyframe spacing (`FPS = 30`, `keys = count // 2`), deduplicates static station geometry via truncated SHA-256 (`set-<12hex>`), computes `rigHash`, generates floor contact-shadow disks (`shadows`), and selects unoccluded mistake camera angles (`guide`, preferring `< 8` obstructing points along the view ray).

### L4 — Binary Data Contract (`data/`, `docs/FORMAT.md`)
- **`TTF1` Clip Format**: `4` bytes magic (`"TTF1"`) + `uint32` little-endian payload offset (`16`-byte aligned) + space-padded JSON header (`rig`, `rigHash`, `fps`, `paths`, `timings`, `offsets`, `counts`, `colors`, `bounds`, `camera`, `guides`, `layout`) + `4`-byte aligned binary payload (`depth`, `good`, `<mistake>`, `*Bar`, `*Parts`, `*Rigid`, `faces`, region vertex sets).
- **Shared Rig & Equipment Pairs**: JSON metadata (`layout`, `counts`, `colors`, plus `joints` for rigs) paired with tightly packed `.bin` buffers to maximize deduplication and browser caching.

### L5 — Web Runtime & Application (`web/src/`)
- **`Library` & `Asset` (`asset.ts`)**: Caches shared rigs and equipment promises (evicting failed downloads so retries work), sanitizes asset paths, validates `"TTF1"` offsets and typed-array byte alignment, and verifies `rigHash` asynchronously via Web Crypto (`crypto.subtle.digest('SHA-256', ...)`).
- **`Skin` (`skin.ts`)**: Evaluates weighted blends across `'good'` and active mistake tracks, applies `overheadSwitch` clearance interpolation (`0.29` bell-curve window) when transitioning across the head, blends shoulder/elbow/wrist matrices around anatomical joint pivots, and deforms vertices on the CPU using Dual-Quaternion Skinning (DQS) on arm spans and Linear Blend Skinning (LBS) on torso/legs, followed by per-frame smooth vertex normal recomputation (`shade`).
- **`paintMuscles` & `paintSpot` (`paint.ts`)**: Converts `[0, 1]` muscle shares into shader weights with inverse `smoothstep` normalization and 6-pass geodesic mesh diffusion across skin triangles (`paintMuscles`), and computes shortest-path surface distance fade (`paintSpot`) around mistake region vertices (`*L`/`*R`).
- **`ExercisePlayer` (`index.ts`)**:
  - Uses `PerspectiveCamera(6, aspect, 0.1, 200)` (`6°` vertical FOV) to approximate orthographic joint proportions while preserving orbit depth.
  - Dynamically expands/centers orbit distance using clip `bounds` (`reframeBounds`) as the user rotates around wide machines.
  - Injects custom `onBeforeCompile` shader uniforms (`paint_tint`, `paint_bias`, `paint_gain`, `paint_most`) onto `MeshStandardMaterial` to highlight muscles or pulse red/green mistake spots.
  - Casts rays along camera view lines from `guide.center` against primitive machine parts (`revealGuide`) and drops occluding parts to `opacity: 0.2`.

---

## 3. Key Architectural Decisions (ADRs)

| Decision | Choice Made | Rationale & Trade-offs |
|---|---|---|
| **Motion Representation** | Procedural IK key-pose compiler -> `15 Hz` `TTF1` matrices (`30 fps` interpolated) | ~160 KB avg clip vs multi-MB video/mocap; enables live mistake blending (`0.6s` cross-fade) and camera re-framing, at the cost of slightly mechanical explosive transitions. |
| **Skinning Location** | CPU skinning in TypeScript (`Skin`) uploading `position`/`normal`/`paint` buffers | Allows exact vertex positions on CPU for triangle-level raycast muscle picking (`pick`), geodesic spot painting (`paintSpot`), and direct unit testing in Node (`vitest`) without WebGL context mocking. |
| **Perspective vs Ortho Camera** | `6°` narrow-FOV perspective camera | Eliminates wide-angle foreshortening when judging joint angles (knees/back/bar path) while remaining compatible with standard Three.js `OrbitControls` distance zooming. |
| **Asset Deduplication** | Content-addressed `set-<sha256[:12]>` equipment + 8 shared rigs | Avoids duplicating static machine meshes across 681 exercises and both sexes; requires `motions/files.py clean` after builds to prune stale `set-*` orphans. |
| **Rig Geometry Metadata** | Serialized `version`, `height`, `anchors`, and `gripAxes` in `data/rigs/*.json` (with fallback) | Single source of truth consumed by both `motions/rig.py` and `web/src/player/skin.ts` without changing `<rig>.bin` (`rigHash`). |
| **Platform Scope** | Web-only runtime (`v2.1.0+`) | Eliminated 3-way native maintenance drift across SwiftUI/RealityKit and Android/GLSL ES 3 while preserving core asset format stability. |
