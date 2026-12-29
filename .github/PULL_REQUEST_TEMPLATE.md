## Summary

<!-- Keep the PR title in Conventional Commit format so pr-title.yml passes and release versioning works:
     feat: ... | fix: ... | docs: ... | chore: ... | refactor!: ... -->

## Layer(s) Touched

- [ ] `motions/` (exercise sets, solver, mistakes, muscles, rebuild `data/`)
- [ ] `tools/` (`gym3d` export or release tooling)
- [ ] `web/` (`ExercisePlayer` SDK or demo UI)
- [ ] `docs/` / `.github/` (documentation or CI/CD)

## Verification

- [ ] `npm run check` passes (lint, all 1,360 clip tests, `tsc --noEmit`, `vite build web`)
- [ ] If `motions/` changed: ran `python3 motions/build.py`, `python3 -m py_compile motions/*.py motions/sets/*.py`, `python3 motions/files.py`, and `python3 motions/check.py`
- [ ] If `gym-*` equipment changed: `data/equipment/gym3d-LICENSE.txt` attribution remains intact
