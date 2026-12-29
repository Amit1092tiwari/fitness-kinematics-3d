# Security Policy

## Scope & Architecture Posture

`fitness-kinematics-3d` is a **100% static, client-side WebGL application and asset library**. By design:
- There is **no backend server**, **no database**, **no authentication**, and **no user telemetry or PII storage**.
- All 3D clips, rigs, equipment meshes, and textures are read-only static assets fetched over HTTPS and parsed locally in browser memory.

---

## Built-In Runtime Protections

1. **Rig Cryptographic Verification (`web/src/player/asset.ts`)**:
   - Every `TTF1` clip header records `rigHash` (SHA-256 of the target `data/rigs/<rig>.bin`).
   - `Library.rig()` verifies the loaded rig binary via Web Crypto (`crypto.subtle.digest('SHA-256', ...)`) when `crypto.subtle` is available and rejects mismatches before skinning.
2. **Binary Bounds & Alignment Checks (`web/src/player/asset.ts`, `web/src/player/skin.ts`)**:
   - `readClip()` validates the `"TTF1"` magic header (`0x54544631`), `16`-byte-aligned payload offset within buffer bounds, `counts.length === colors.length`, and `fps > 0`.
   - `Asset.array()` verifies integer offsets, non-negative lengths, byte alignment (`BYTES_PER_ELEMENT`), and end-of-buffer bounds before instantiating `Float32Array` / `Uint16Array` / `Uint8Array` views.
   - `Skin` validates `depth` and `timings` tracks in `[0, 1]` and rejects malformed keyframe buffer sizes.
3. **Path Traversal Guard (`web/src/player/asset.ts`)**:
   - `safeName()` rejects empty names, `..`, `/`, and `\` before constructing `fetch()` URLs for clips, rigs, and equipment.
4. **CI Token Hygiene (`.github/workflows/`)**:
   - `pr-title.yml` runs with `permissions: {}`.
   - `ci.yml` restricts jobs to `permissions: contents: read`.
   - `release.yml` grants write scopes (`contents: write`, `pages: write`, `id-token: write`) only to the dedicated release and deployment jobs on `refs/heads/main`.

---

## Supported Versions

Only the latest release on the `main` branch (`v2.x`) receives security updates.

---

## Reporting a Vulnerability

If you discover a security issue (for example, malformed-binary handling in `web/src/player/`, a dependency vulnerability in `three`/`vite`, or a GitHub Actions workflow flaw):
1. **Do not** open a public issue with exploit details.
2. Use **GitHub Private Vulnerability Reporting** under the repository's **Security -> Advisories** tab, or contact the repository owner privately (`@Amit1092tiwari`) with reproduction steps and affected versions.
3. Expected triage targets: acknowledgment within 3 business days and a fix PR or advisory on `main` as soon as verified.
