# Tooling Guide (`tools/`)

The `tools/` directory contains offline Node.js utilities for importing procedural `gym3d` machines into the motion/asset pipeline and automating semantic version calculation in CI.

---

## 1. Gym Equipment Exporter (`tools/gym3d/`)

Turns procedural equipment builders from [gym3d](https://github.com/devteamdrew/gym3d) (MIT) into simplified binary meshes (`data/equipment/`) and kinematic metadata (`motions/gym/*.info.json`).

### Files
- `load.mjs` — Boots a headless Vite SSR loader (`createServer` with `middlewareMode: true`) with minimal `document`/`window`/2D-canvas stubs so Three.js `gym3d` ES modules run cleanly in Node without a browser.
- `pieces.mjs` — Declarative catalog (`PIECES`, `COLORS`) specifying machine `options`, plate mounts (`plates`), initial settings (`set`), offset tweaks (`move`), articulated sweeps (`sweep`), mesh simplification budgets (`error`, `share`), and held-object anchors (`held`).
- `export.mjs` — Evaluates each piece across `STEPS = 24` sweep increments, separates rigid sub-assemblies (`groups`), simplifies triangles via `meshoptimizer` (`MeshoptSimplifier`), writes `Uint16`-indexed meshes (capped at `<= 65,535` vertices), extracts cable paths and pad/handle oriented bounding boxes (`spots`), and saves metadata.

### Usage

Requires Node.js `>= 22`, `npm install`, and a local checkout of `gym3d`:

```bash
# Export all configured pieces in tools/gym3d/pieces.mjs
GYM3D=/path/to/gym3d node tools/gym3d/export.mjs

# Export specific piece IDs only
GYM3D=/path/to/gym3d node tools/gym3d/export.mjs leg-press-45 cable-column
```

### Generated Outputs
- **Machines (`!spec.held`)**:
  - `data/equipment/gym-<piece>[-<group>].{json,bin}`
  - `motions/gym/<piece>.info.json` (`size`, `groups`, `sweeps`, `cables`, `spots`, `marks`)
- **Held Props (`spec.held`)**:
  - `data/equipment/gym-held-<name>.{json,bin}` (intermediate held meshes consumed by `motions/shapes.py` during `motions/build.py`)

> Note: Keep `data/equipment/gym3d-LICENSE.txt` with exported `gym-*` assets. After modifying held props or machines, rebuild affected clips (`python3 motions/build.py ...`) and run `npm run check`.

---

## 2. Release Versioning (`tools/release/version.mjs`)

Computes the next SemVer version on `main` from merged PR commit titles since the last `v*` tag.

### Rules (`nextVersion(last, titles)`)
1. If no `v*` tag exists in history: returns `'2.0.0'`.
2. If no commits exist since `last`: keeps the current version (`major.minor.patch`).
3. If any commit matches `/^\w+(\(.+?\))?!:/`: increments **major** (`(major + 1).0.0`).
4. Else if any commit matches `/^feat(\(.+?\))?:/`: increments **minor** (`major.(minor + 1).0`).
5. Otherwise: increments **patch** (`major.minor.(patch + 1)`).

### Local Preview & Testing

```bash
node tools/release/version.mjs
npm test -- version.test.ts
```

> Both `tools/gym3d/` and `tools/release/` are linted by ESLint (`npm run lint`); `tools/release` is typechecked by `tsconfig.json`.
