# Changelog

All notable releases for `fitness-kinematics-3d` are documented here. Releases are tagged automatically on `main` by `.github/workflows/release.yml` using `tools/release/version.mjs`.

---

## [v2.1.1]

- Documented system architecture (Mermaid pipeline diagram and subsystem breakdown) in `README.md`.

## [v2.1.0]

- Removed Android and iOS/Swift native players; standardized on the Web (`three`) player and application.
- Rebranded project references to `Fitness Kinematics 3D` (`fitness-kinematics-3d`).
- Surfaced `data/equipment/gym3d-LICENSE.txt` directly in the Web UI footer (`web/index.html`).

## [v2.0.3]

- Fixed pushdown elbow-drift mistake direction and mistake routing edge cases in `motions/mistakes.py`.
- Added distal forearm coverage (`fore2L`/`fore2R`) in `motions/muscles.py` and fixed duplicate/sub-1.0 primary muscle shares across catalog sets.
- Hardened `web/src/player/` asset validation, SHA-256 `rigHash` verification, `bounds` orbit reframing, occluding-part fade, and `dispose()` cleanup.
- Fixed Windows path handling in `tools/gym3d/export.mjs`.
- Updated CI checks to run full-catalog playback tests plus `py_compile` and `motions/files.py`.
