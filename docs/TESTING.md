# Testing & Quality Assurance

This document covers automated and manual verification across the Web player, binary data integrity, tooling, and Python motion pipeline.

---

## 1. Automated Web & Data Suite (Node.js `>= 22`)

Run the full CI gate locally with one command:

```bash
npm ci
npm run check
```

`npm run check` expands (in [`package.json`](../package.json)) to four sequential stages:

| Stage | Command | What It Verifies |
|---|---|---|
| **1. Lint** | `npm run lint` (`eslint web tools`) | ESLint + `typescript-eslint` rules across `web/` and `tools/` (`eslint.config.js`). |
| **2. Unit & Exhaustive Clip Tests** | `npm test` (`vitest run --root web`) | Runs `web/test/version.test.ts` and `web/test/data.test.ts`. |
| **3. Typecheck** | `tsc --noEmit` | Strict TypeScript checks across `web/src`, `web/test`, `web/vite.config.ts`, and `tools/release` (`tsconfig.json`). |
| **4. Production Bundle** | `vite build web` | Verifies production bundling and copies `data/` into `web/dist/`. |

### Inside `web/test/data.test.ts` (Exhaustive 1,360-Clip Verification)
Every run executes these assertions against live `data/`:
- **Manifest completeness**: `data/clips/` contains exact `<id>-male.bin` and `<id>-female.bin` pairs matching `data/catalog.json` with zero extras.
- **Full-catalog playback (`male` and `female`)**: Loads all `1,360` clips, verifies SHA-256 `rigHash` against `data/rigs/*.bin`, confirms `counts.length === e.muscles.length + 1`, checks every referenced `equipment/*.bin` buffer, verifies `frames`/`fps`, checks that every catalog mistake exists in `skin.modes` and `header.guides`, and evaluates `Skin.pose()` across `'good'` and all mistakes (`|v| < 6` coordinate sanity).
- **Blend continuity**: Asserts incremental form transitions (`good: 0.999, flare: 0.001`) produce bounded continuous displacement (`0 < step < 0.002`).
- **Muscle isolation**: Verifies `paintMuscles()` isolates single groups (`0 < chest < all`) and emits `0` when weights are zero.
- **Security & bounds guards**: Tests Web Crypto `sha256()`, negative-frame wrap-around, unaligned section rejection (`Damaged section`), and path-traversal rejection in `Library.clip('../secret', 'male')`.

### Inside `web/test/version.test.ts`
Tests `nextVersion()` (`tools/release/version.mjs`) for initial `2.0.0`, no-op tags, patch bumps, `feat(scope):` minor bumps, and `!:` major breaking bumps.

---

## 2. Python Motion & Asset Pipeline Checks

Run before and after editing anything in `motions/` or `tools/gym3d/`:

```bash
# 1. Syntax check all Python modules and exercise sets (also runs in CI)
python3 -m py_compile motions/*.py motions/sets/*.py

# 2. Verify all clips & equipment files exist and detect unused set-* files (also runs in CI)
python3 motions/files.py
# Prune unreferenced set-* equipment files after rebuilding:
python3 motions/files.py clean

# 3. Run full 3D collision & foot-slide checks across catalog
python3 motions/check.py
python3 motions/check.py wrong

# Or check specific exercises:
python3 motions/check.py barbell-bench-press goblet-squat
```

### Additional Diagnostic Tools (`motions/README.md`)
- `python3 motions/hold.py <piece-or-exercise>` — Prints machine pad/handle coordinates and cable endpoints.
- `python3 motions/see.py <exercise-id>` — Renders quick Python-side diagnostics (`look.sh` helper).

---

## 3. Manual Browser & Contact-Sheet Smoke Checks

When modifying `web/src/player/` or exercise form:
1. Start the dev server: `npm run dev`.
2. Verify representative exercises in `http://localhost:5173/`:
   - Free-weight bar + bench + mistakes: `#barbell-bench-press/male` & `#barbell-bench-press/female`
   - Dual held dumbbells: `#alternating-hammer-curl/male`
   - Articulated machine parts + `bounds` orbit reframing: `#machine-leg-press/male`
   - Translucent water surface: `#backstroke-swim/male`
3. Check contact sheets via `web/sheet.html` (e.g., `?ids=barbell-bench-press,barbell-squat&wrong=1`) to confirm mistake divergence and camera angles.
4. Confirm the `Equipment license (gym3d, MIT)` footer link opens `/equipment/gym3d-LICENSE.txt` (`HTTP 200`).
