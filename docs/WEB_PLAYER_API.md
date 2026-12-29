# Web Player SDK & Demo API

The `web/` package provides a zero-backend Three.js runtime (`web/src/player/`) and an interactive demo + QA contact-sheet application (`web/src/main.ts`, `web/src/sheet.ts`).

---

## 1. Embedding `ExercisePlayer`

Copy `web/src/player/` into your TypeScript/JavaScript project, install `three` (`^0.188.0`), and serve the required assets from `data/` (clip `.bin`, rig `.{bin,json}`, skin `.jpg`, referenced equipment `.{bin,json}`, plus `data/equipment/gym3d-LICENSE.txt` if shipping `gym-*` files).

```ts
import { ExercisePlayer } from './player'

const player = new ExercisePlayer(canvas, {
  data: '/data',
  accent: 0xff5a4e,
  background: null, // transparent canvas
  onFrame: (frame) => console.log(`Frame ${frame + 1} / ${player.frames}`),
  onMuscle: (muscle) => player.select(muscle), // 1-based muscle group, 0 = all
})

await player.load('barbell-bench-press', 'female', [1, 0.4, 0.4])
```

### Constructor: `new ExercisePlayer(canvas, options)`

| Option | Type | Default | Description |
|---|---|---|---|
| `data` | `string` | *(required)* | Base URL of the `data/` directory (trailing slash trimmed automatically). |
| `accent` | `THREE.ColorRepresentation` | `0xff5a4e` | Highlight tint color applied to active muscles. |
| `background` | `THREE.ColorRepresentation \| null` | `null` | Scene background color, or `null` for alpha transparency. |
| `onFrame` | `(frame: number) => void` | `undefined` | Invoked whenever playback advances or `seek()` updates the current frame. |
| `onMuscle` | `(muscle: number) => void` | `undefined` | Invoked on canvas tap/click (`< 5 px` drag); passes 1-based muscle index or `0` for background/non-muscle skin. |

---

## 2. Public Properties & Methods

### Readable State & Configuration
- `player.library: Library` — Shared fetch/cache loader for clips, rigs, equipment, and skins.
- `player.skin: Skin | null` — Active CPU skinner (`null` before first `load()`).
- `player.playing: boolean` — Playback state (`true` initially).
- `player.frame: number` — Current integer frame (`Math.floor(clock)`).
- `player.frames: number` — Total frames in loaded clip (`0` if unloaded).
- `player.fps: number` — Clip frame rate (`30` by default).
- `player.speed: number` — Playback speed multiplier (`1` by default; `tempo` mistakes automatically double effective rate via `(1 + rush)` when no custom timing track exists).

### Lifecycle & Control Methods

| Method | Signature | Behavior |
|---|---|---|
| **`load`** | `(id: string, sex: Sex, opacity?: number[]) => Promise<boolean>` | Aborts in-flight loads, fetches clip + verified `rigHash` rig + equipment + skin texture, resets pose to frame `0`, sets `home` `6°` FOV view, starts auto-rotate (unless reduced motion). Returns `false` if superseded/aborted. |
| **`play` / `pause`** | `() => void` | Resumes or pauses the animation loop. |
| **`seek`** | `(frame: number) => void` | Wraps `frame` modulo `frames`, evaluates skin/props immediately, and fires `onFrame`. |
| **`select`** | `(muscle: number) => void` | Highlights only 1-based muscle `muscle`, or all weighted muscles when `0`. |
| **`compare`** | `(mistake: Mistake \| null, wrong?: boolean, instant?: boolean) => void` | Smoothly cross-fades pose weights (`0.6s`, or immediate if `instant` / `prefers-reduced-motion`), moves camera to `guides[mistake.id]`, pulses mistake region (`0xff2417` bad / `0x03d173` good), and fades occluding parts (`opacity: 0.2`). Pass `null` to restore `'good'` and `home` view. |
| **`lookAt`** | `(framing: Framing) => void` | Jumps camera immediately to an explicit `Framing` (`{ center, from, height, width, radius? }`) and updates occluding-part visibility. |
| **`setColors`** | `(accent, background) => void` | Dynamically updates muscle highlight tint and scene background. |
| **`resize`** | `() => void` | Recomputes canvas aspect, projection matrix, and `home`/`guide` framing (also wired automatically to `ResizeObserver`). |
| **`render`** | `() => void` | Renders one immediate WebGL frame without waiting for `requestAnimationFrame`. |
| **`dispose`** | `() => void` | Aborts pending requests, cancels `rAF`, unbinds pointer listeners, disconnects `ResizeObserver`, disposes controls/geometries/materials/textures, and releases the WebGLRenderer. |

---

## 3. Headless Core Modules (`web/src/player/`)

- **`asset.ts` (`Asset`, `Library`, `readClip`)**: Browser/Node-compatible binary parser. Enforces `"TTF1"` magic (`0x54544631`), `16`-byte-aligned payload offset, `fps > 0`, typed-array byte bounds & alignment, sanitized filenames (`..` / `/` / `\` rejected), and `sha256()` validation against `clip.header.rigHash`.
- **`skin.ts` (`Skin`)**: Runs completely without DOM/WebGL (usable in workers and `vitest`). Blends poses around joint pivots, evaluates `overheadSwitch` bar clearance, applies Dual-Quaternion Skinning to arms (`arm[i] === 1`) and Linear Blend Skinning elsewhere, and updates smooth vertex normals (`shade()`).
- **`paint.ts` (`paintMuscles`, `paintSpot`)**: Generates `[0, 1]` vertex weights with 6-pass surface smoothing for muscles and BFS geodesic falloff for mistake spot regions (`<region>L`, `<region>R`).

---

## 4. Contact Sheet Tool (`web/sheet.html` / `web/src/sheet.ts`)

Used for offline/local visual QA via Vite dev server (`npm run dev`):

| Mode Query | Example | Output |
|---|---|---|
| **Standard multi-view** | `/sheet.html?ids=barbell-bench-press&sex=male,female&n=6&views=front,side` | Grid of keyframes across specified camera presets (`front`, `side`, `left`, `back`, `angle`, `top`, `home`). |
| **Compact summary strip** | `/sheet.html?ids=barbell-squat,deadlift&shots=home:0,home:.5,side:.5&across=2` | Side-by-side summary strip per exercise (`times`, `zoom` optional). |
| **Mistake diff pairs** | `/sheet.html?ids=barbell-bench-press&wrong=1&across=2&most=3` | Good vs wrong pairs captured at the frame of maximum Euclidean skin divergence using each mistake's `guides[id]` camera. |
