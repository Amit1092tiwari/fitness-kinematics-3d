<div align="center">

# Fitness Kinematics 3D

681 exercises in 3D, on male and female anatomical bodies, with a live WebGL player.

**[Try it in your browser](https://amit1092tiwari.github.io/fitness-kinematics-3d/)**

[![Version](https://img.shields.io/github/v/release/Amit1092tiwari/fitness-kinematics-3d?label=version&color=2f6fed)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/Amit1092tiwari/fitness-kinematics-3d/ci.yml?branch=main&label=ci)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/actions/workflow/status/Amit1092tiwari/fitness-kinematics-3d/release.yml?branch=main&label=release)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1e5a48)](LICENSE)

</div>

There are no videos or motion capture: every movement is procedurally solved as code into a compact binary clip (`~160 KB` average) and drawn live in the browser.

- **681 exercises × 2 bodies (`1,362` clips)**: Free weights, machines, cables, bands, suspension straps, Olympic lifts, mobility, and cardio across `8` shared rigs.
- **Zero-foreshortening framing**: `6°` vertical FOV camera with `OrbitControls` and automatic `bounds` re-framing around wide machines.
- **Muscle isolation & 3D picking**: Highlights weighted target muscles (`share`), isolates any muscle via chip or direct mesh click, and scrubs frame-by-frame (`0.25×`–`2×`).
- **Mistake comparison**: Smoothly cross-fades between correct form and common coaching mistakes, pans to unoccluded guides, pulses affected joints, and fades obstructing bars or straps.

## Quick Start

Requires **Node.js 22+** and about `281 MB` on disk for `data/`.

```bash
npm ci
npm run dev      # Start local demo at http://localhost:5173
npm run check    # Run ESLint, all 1,360 clip tests, tsc --noEmit, and Vite build
```

Rebuilding clips or running geometry checks in `motions/` also requires **Python 3** with `numpy` (and optional `numba`); see [`motions/README.md`](motions/README.md) and [`docs/TESTING.md`](docs/TESTING.md).

## Use `ExercisePlayer` on the Web

Copy [`web/src/player`](web/src/player) into your project (or resolve the root `exports` entry in [`package.json`](package.json)), install `three`, and serve the required `data/` files:

```ts
import { ExercisePlayer } from './player'

const player = new ExercisePlayer(canvas, { data: '/data' })
await player.load('barbell-bench-press', 'female', [1, 0.4, 0.4])

player.speed = 0.5
player.select(1)                                       // highlight only the first muscle
player.compare({ id: 'flare', region: 'elbows' })        // show mistake form
player.compare({ id: 'flare', region: 'elbows' }, false) // same camera view with good form
player.compare(null)                                   // restore whole-body view
player.seek(0)                                         // jump to a specific frame
// player.dispose()                                    // call when unmounting
```

`load()` expects the ordered muscle `share` weights from [`catalog.json`](data/catalog.json) and verifies `rigHash` via Web Crypto SHA-256 at runtime. You can ship a subset of `data/` (clip `.bin`, rig `.json`/`.bin`, skin `.jpg`, referenced equipment `.json`/`.bin`), keeping [`data/equipment/gym3d-LICENSE.txt`](data/equipment/gym3d-LICENSE.txt) alongside any `gym-*` meshes. Full SDK options and contact-sheet tooling (`web/sheet.html`) are documented in [`docs/WEB_PLAYER_API.md`](docs/WEB_PLAYER_API.md) and [`docs/FORMAT.md`](docs/FORMAT.md).

## Architecture at a Glance

```mermaid
flowchart LR
  subgraph Compile["Offline Pipeline (Python & gym3d)"]
    Sets["motions/sets/*.py\n(681 exercise specs)"] --> Flow["flow.py + body.py + fast.py\n(IK, CoM balance, Numba)"]
    Mistakes["mistakes.py + inside.py\n(form errors & self-collision backoff)"] --> Flow
    Gym3D["tools/gym3d/export.mjs\n(gym3d machine meshes)"] --> Gear["gear.py + shapes.py + gym.py\n(cables, bands, benches, rigs)"]
    Flow --> Build["motions/build.py\n(TTF1 packer + SHA-256 dedupe)"]
    Muscles["muscles.py\n(surface triangle masks)"] --> Build
    Gear --> Build
  end

  subgraph Data["Shared Asset Layer (data/)"]
    Build --> Catalog["data/catalog.json\n(681 exercises metadata)"]
    Build --> Clips["data/clips/*.bin\n(1,362 TTF1 clips, ~160 KB avg)"]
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

| Path | Role |
|---|---|
| `data/` | Compiled `catalog.json`, `TTF1` clips, deduplicated equipment, shared rigs, skins |
| `motions/` | Offline Python kinematics solver, muscles, mistakes, collision checks, `gym-held-*` intermediates |
| `tools/` | `gym3d` procedural machine exporter (`export.mjs`) and SemVer helper (`version.mjs`) |
| `web/src/player/` | Standalone Three.js player SDK (`ExercisePlayer`, `Library`, `Asset`, `Skin`, `paint`) |
| `web/src/coach/` | L7 catalog-grounded AI Coach engine, fractional muscle ledger, and player bridge |
| `web/src/` | Interactive browser app (`main.ts`) and QA contact-sheet generator (`sheet.ts`) |

For detailed data flow, solver design, rig schema contracts, and ADRs, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Documentation

| Layer | Document | Purpose |
|---|---|---|
| Product & Governance | [`docs/PRODUCT_REQUIREMENTS.md`](docs/PRODUCT_REQUIREMENTS.md) | Scope, personas, functional/non-functional criteria, roadmap |
| System Architecture | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | End-to-end design, data flow, coordinate conventions, ADRs |
| Biomechanics & Catalog | [`docs/BIOMECHANICS_AND_CATALOG.md`](docs/BIOMECHANICS_AND_CATALOG.md) | Set taxonomy, 22 muscle regions, mistakes, collision rules |
| Data Format Contract | [`docs/FORMAT.md`](docs/FORMAT.md) | `catalog.json`, `TTF1` binary layout, `<rig>.json` schema |
| Web Player SDK | [`docs/WEB_PLAYER_API.md`](docs/WEB_PLAYER_API.md) | `ExercisePlayer`, `Library`, `Skin`, `paint`, `sheet.html` API |
| Agentic AI Layer (L7) | [`docs/AGENTIC_AI_LAYER.md`](docs/AGENTIC_AI_LAYER.md) | AI coach prescriptions, Muscle Ledger, impact timelines, example prompts |
| Motion Pipeline | [`motions/README.md`](motions/README.md) | Python solver, validation, and build CLI commands |
| Equipment & Versioning | [`tools/README.md`](tools/README.md) | `gym3d` exporter and SemVer release bump tooling |
| Testing & QA | [`docs/TESTING.md`](docs/TESTING.md) | Automated checks, 1,360-clip suite, browser verification |
| CI/CD & Hosting | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Workflows, releases, GitHub Pages, CDN headers |
| Security & Provenance | [`SECURITY.md`](SECURITY.md) / [`PROVENANCE.md`](PROVENANCE.md) | Threat posture, vulnerability reporting, asset origins |
| Release History | [`CHANGELOG.md`](CHANGELOG.md) | Version history and notable updates |

## Known Limits

- Movements are solved from key poses rather than recorded motion capture, so explosive lifts look slightly soft and multi-step floor transitions slightly mechanical.
- Minor pad, floor, or self-penetration (a few centimetres) remains in constrained poses, and feet have no toe joint.
- Muscle colors indicate estimated relative involvement, not clinical EMG measurements.

**This is not medical advice.**

## Provenance, Contributing & License

Originally created by Cihat ([@cihataykas on X](https://x.com/cihataykas)); see [`PROVENANCE.md`](PROVENANCE.md) for movement, anatomical, and biomechanical attribution. Merges to `main` are versioned automatically via Conventional Commit PR titles (`feat:` minor, `feat!:` major, others patch) and published to GitHub Releases and Pages ([`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)). Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a PR.

<details>
<summary>Türkçe özet</summary>

Erkek ve kadın modelde 681 egzersiz, canlı web oynatıcısıyla. Modeli döndürebilir, yavaşlatabilir, tek bir kası gösterebilir, doğru form ile sık yapılan hata arasında geçebilirsin. Video yoktur; her hareket canlı çizilir.

</details>

- **[MIT License](LICENSE)** for the web player, exercise specifications, and body models (free for commercial and non-commercial use).
- **Gym machines and benches (`data/equipment/gym-*`)** originate from [gym3d](https://github.com/devteamdrew/gym3d) (MIT, by devteamdrew); keep [`data/equipment/gym3d-LICENSE.txt`](data/equipment/gym3d-LICENSE.txt) alongside distributed `gym-*` assets.
