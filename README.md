<div align="center">

# Fitness Kinematics 3D

680 exercises in 3D, on a male and a female body, with a live web player.

**[Try it in your browser](https://amit1092tiwari.github.io/fitness-kinematics-3d/)**

[![Version](https://img.shields.io/github/v/release/Amit1092tiwari/fitness-kinematics-3d?label=version&color=2f6fed)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/releases)
[![Release](https://img.shields.io/github/actions/workflow/status/Amit1092tiwari/fitness-kinematics-3d/release.yml?branch=main&label=release)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1e5a48)](LICENSE)

<img src="docs/images/demo.gif" alt="The web player: showing one muscle, the wrong and the correct form of the bench press, turning the body, changing to the female body, moving through the frames, and opening a squat, a leg press, a lat pulldown and a treadmill run from the list" width="840" />

</div>

Turn the body, slow it down, look at one muscle, or switch between the correct form and two or three common mistakes while it moves. There are no videos: every exercise is a small motion file, about 160 KB, drawn live.

Every movement is [written as code](motions), without videos or motion capture. [PROVENANCE.md](PROVENANCE.md) says where each part comes from. Originally created by Cihat ([@cihataykas on X](https://x.com/cihataykas)).

**Türkçe:** Erkek ve kadın modelde 680 egzersiz, canlı web oynatıcısıyla. Modeli döndürebilir, yavaşlatabilir, tek bir kası gösterebilir, doğru form ile sık yapılan hata arasında geçebilirsin. Video yoktur, her hareket canlı çizilir.

## Run it

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

The files take about 300 MB.

## Use it on the web

Copy [`web/src/player`](web/src/player) into your project, install `three`, and put the `data` folder on your server.

```ts
import { ExercisePlayer } from './player'

const player = new ExercisePlayer(canvas, { data: '/data' })
await player.load('barbell-bench-press', 'female', [1, 0.4, 0.4])

player.speed = 0.5
player.select(1)                                      // only the first muscle
player.compare({ id: 'flare', region: 'elbows' })        // show a mistake
player.compare({ id: 'flare', region: 'elbows' }, false) // the same view with good form
player.compare(null)                                   // back to the whole body
player.seek(0)                                         // jump to a frame
```

The numbers in `load` are the `share` of each muscle in [`catalog.json`](data/catalog.json). Pass `onFrame` and `onMuscle` in the options to sync UI controls, and call `player.dispose()` when unmounting. The player checks `rigHash` at runtime, reframes wide stations as you orbit, pulses mistake highlights, and fades occluding bars or straps.

You do not have to ship everything. A clip needs its own file, its rig, its skin and its equipment, plus [`data/equipment/gym3d-LICENSE.txt`](data/equipment/gym3d-LICENSE.txt) if you include any `gym-*` files. [docs/FORMAT.md](docs/FORMAT.md) explains the files.

## System Architecture

The system splits offline **procedural motion compilation** (Python + Node/gym3d) from a lightweight **live WebGL runtime** (TypeScript + Three.js), connected by a compact binary format (`TTF1`) and shared rigs/equipment:

```mermaid
flowchart LR
  subgraph Compile["Offline Pipeline (Python & gym3d)"]
    Sets["motions/sets/*.py\n(680 exercise specs)"] --> Flow["flow.py + body.py + fast.py\n(IK, CoM balance, Numba)"]
    Mistakes["mistakes.py + inside.py\n(form errors & self-collision backoff)"] --> Flow
    Gym3D["tools/gym3d/export.mjs\n(gym3d machine meshes)"] --> Gear["gear.py + shapes.py + gym.py\n(cables, bands, benches, rigs)"]
    Flow --> Build["motions/build.py\n(TTF1 packer + SHA-256 dedupe)"]
    Muscles["muscles.py\n(surface triangle masks)"] --> Build
    Gear --> Build
  end

  subgraph Data["Shared Asset Layer (data/)"]
    Build --> Catalog["data/catalog.json\n(680 exercises metadata)"]
    Build --> Clips["data/clips/*.bin\n(1,360 TTF1 clips, ~160 KB avg)"]
    Build --> Equip["data/equipment/\n(shared props & set-* meshes)"]
    Rigs["data/rigs/ & data/skins/\n(male/female skeletons & textures)"]
  end

  subgraph Web["Web Runtime (web/src/)"]
    Catalog --> App["main.ts\n(search, filter, controls)"]
    Clips --> Asset["player/asset.ts\n(Library + SHA-256 rigHash check)"]
    Equip --> Asset
    Rigs --> Asset
    Asset --> Skin["player/skin.ts\n(15 Hz -> 30 fps DQS/LBS skinning)"]
    Skin --> Paint["player/paint.ts\n(muscle & mistake weights)"]
    Paint --> Player["player/index.ts\n(Three.js 6° FOV, Orbit, raycast)"]
    App --> Player
  end
```

### Key Subsystems

1. **Offline Motion & Asset Compiler (`motions/`, `tools/gym3d/`)**
   - **Exercise DSL (`motions/sets/*.py`, `motions/lib.py`)**: 17 movement-family modules define 680 exercises via key poses, timings, muscle shares (`share = 1` for primary), props, and equipment hooks.
   - **Kinematics & Balance Solver (`motions/flow.py`, `motions/body.py`, `motions/fast.py`)**: Converts key poses into smooth cyclic motions using two-bone IK, Winter segment-mass center-of-mass (CoM) balancing, forearm-twist dynamic programming, and optional Numba `@njit` kernels.
   - **Coaching Mistakes & Collision Backoff (`motions/mistakes.py`, `motions/inside.py`)**: Perturbs good key poses into common coaching errors and iteratively scales back penetration (`SHARES`) to avoid self-intersections.
   - **Equipment & Muscle Mapping (`motions/gear.py`, `motions/shapes.py`, `motions/gym.py`, `motions/muscles.py`, `tools/gym3d/`)**: Simplifies `gym3d` machines (`export.mjs`), builds procedural weights/cables/benches, content-addresses static station meshes (`set-*`), and assigns muscle triangle groups.
   - **Packager & Validators (`motions/build.py`, `motions/check.py`, `motions/hold.py`, `motions/files.py`)**: Emits `data/catalog.json` and 1,360 `TTF1` clips, records `rigHash` SHA-256 digests, picks unoccluded mistake camera angles, and validates collisions and asset completeness.

2. **Shared Binary Data Layer (`data/`, `docs/FORMAT.md`)**
   - **`TTF1` Clips (`data/clips/<id>-{male,female}.bin`)**: 16-byte-aligned JSON header followed by packed little-endian `Float32`/`Uint16` buffers (`depth`, `15 Hz` joint matrices, `Bar`/`Parts`/`Rigid` tracks, muscle `faces`, and mistake region vertices).
   - **Shared Rigs & Equipment (`data/rigs/`, `data/skins/`, `data/equipment/`)**: 8 shared male/female rig variants (`grip`, `overhead`, `palm`, `palm-flat`), body textures, and deduplicated equipment meshes.

3. **Web Player & Demo App (`web/src/`)**
   - **Asset Validation (`web/src/player/asset.ts`)**: `Library` and `Asset` fetch clips and shared assets, validate section alignment/bounds and asset names, and verify `rigHash` via Web Crypto SHA-256.
   - **CPU Skinning (`web/src/player/skin.ts`)**: `Skin` interpolates `15 Hz` keyframes to `30 fps` (blending arm/hand joints around pivots and mixing dual-quaternion skinning for arms with linear blend skinning elsewhere) and drives prop/machine transforms.
   - **Surface Tinting (`web/src/player/paint.ts`)**: Computes smoothed per-vertex muscle weights (`paintMuscles`) and geodesic mistake-region falloff (`paintSpot`).
   - **Three.js Renderer (`web/src/player/index.ts`)**: `ExercisePlayer` renders with a `6°` vertical FOV to minimize foreshortening, `OrbitControls` with `bounds` re-framing, custom shader tinting/pulsing, occluding-part fading, raycast muscle picking, and cleanup on `dispose()`.
   - **Demo UI (`web/src/main.ts`, `web/src/sheet.ts`)**: Provides exercise search, muscle filtering, sex/form/speed/scrub controls, `gym3d-LICENSE.txt` attribution, and contact-sheet inspection (`sheet.ts`).

4. **CI & Publishing (`.github/workflows/`)**
   - [`ci.yml`](.github/workflows/ci.yml) runs `npm run check` (`eslint`, `vitest` playback verification across all 1,360 clips, `tsc --noEmit`, `vite build web`), Python syntax checks, and `motions/files.py`.
   - [`release.yml`](.github/workflows/release.yml) computes SemVer tags via [`tools/release/version.mjs`](tools/release/version.mjs) on merges to `main`, creates GitHub Releases, and deploys `web/dist` to GitHub Pages.

## Documentation

| Layer | Document | Purpose |
|---|---|---|
| Product & Governance | [`docs/PRODUCT_REQUIREMENTS.md`](docs/PRODUCT_REQUIREMENTS.md) | Scope, personas, functional/non-functional criteria, roadmap |
| System Architecture | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | End-to-end design, data flow, coordinate conventions, ADRs |
| Biomechanics & Catalog | [`docs/BIOMECHANICS_AND_CATALOG.md`](docs/BIOMECHANICS_AND_CATALOG.md) | Set taxonomy, 22 muscle regions, mistakes, collision rules |
| Data Format Contract | [`docs/FORMAT.md`](docs/FORMAT.md) | `catalog.json`, `TTF1` binary layout, `<rig>.json` schema |
| Web Player SDK | [`docs/WEB_PLAYER_API.md`](docs/WEB_PLAYER_API.md) | `ExercisePlayer`, `Library`, `Skin`, `paint`, `sheet.html` API |
| Motion Pipeline | [`motions/README.md`](motions/README.md) | Python solver, validation, and build CLI commands |
| Equipment & Versioning | [`tools/README.md`](tools/README.md) | `gym3d` exporter and SemVer release bump tooling |
| Testing & QA | [`docs/TESTING.md`](docs/TESTING.md) | Automated checks, 1,360-clip suite, browser verification |
| CI/CD & Hosting | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Workflows, releases, GitHub Pages, CDN headers |
| Security & Provenance | [`SECURITY.md`](SECURITY.md) / [`PROVENANCE.md`](PROVENANCE.md) | Threat posture, vulnerability reporting, asset origins |
| Release History | [`CHANGELOG.md`](CHANGELOG.md) | Version history and notable updates |

## How it works

```
data/                        the exercises
motions/                     the code that makes the movements
tools/gym3d/                 brings the gym machines into data/equipment
web/src/player/              the web player, only needs three.js
web/src/main.ts              the page with the list
```

`npm ci && npm run check` runs the linter, the tests (playing every exercise and mistake on both bodies), and a production build. When `motions/` changes, rebuild clips and `catalog.json` first and verify the Python pipeline:

```bash
python3 motions/build.py
python3 -m py_compile motions/*.py motions/sets/*.py
python3 motions/files.py
python3 motions/check.py
```

## Versions

Version 2 starts with a new history. All exercises were made again from scratch, and the versions before it were taken down.

Every pull request that is merged into `main` becomes a version by itself: the **Release** workflow works out the number and makes a tag and a [GitHub release](https://github.com/Amit1092tiwari/fitness-kinematics-3d/releases). The same workflow puts the web player on [GitHub Pages](https://amit1092tiwari.github.io/fitness-kinematics-3d/).

The number comes from the title of the pull request: `feat: …` raises the middle number, `feat!: …` the first one, and everything else the last one.

## Known limits

- The movements are calculated from key poses, not recorded from a person. Fast lifts look a little soft, and the changes between the steps of a burpee or a get-up a little mechanical.
- In some exercises the body sinks into a pad, the floor or itself by a few centimetres.
- The feet have no toe joint.
- The muscle colours show which muscles work and roughly how hard. They are not measurements.

This is not medical advice.

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE), for the players, the exercises and the body models. Use it for anything, also in a commercial product.

The gym machines and benches (`data/equipment/gym-*`) come from [gym3d](https://github.com/devteamdrew/gym3d), also MIT, by devteamdrew. If you ship them, [their license text](data/equipment/gym3d-LICENSE.txt) has to come along, for example on the licenses page of your app.
