# CI/CD & Deployment Guide

All testing, versioning, GitHub Releases, and static site hosting are automated through GitHub Actions in `.github/workflows/`.

---

## 1. Workflow Pipeline Overview

| Workflow | Trigger | Purpose | Permissions |
|---|---|---|---|
| **PR Title** (`.github/workflows/pr-title.yml`) | `pull_request` (`opened`, `edited`, `synchronize`, `reopened`) | Enforces Conventional Commit format: `<type>[(scope)][!]: <1..100 chars>` | `{}` (none) |
| **CI** (`.github/workflows/ci.yml`) | `push` (`main`), `pull_request`, `workflow_dispatch` | Runs `npm run check` on Node 24 + `py_compile` + `python3 motions/files.py` | `contents: read` |
| **Release** (`.github/workflows/release.yml`) | `push` (`main`), `workflow_dispatch` | Creates SemVer tag + GitHub Release, builds `web/dist`, deploys to GitHub Pages | `contents: write` (`release`), `pages: write` & `id-token: write` (`demo`) |

---

## 2. How Releases & Versioning Work

Merges to `main` (squash/merge PRs) automatically determine release versions:
1. `release` job checks out history + `tools/` and runs `node tools/release/version.mjs`.
2. Any PR title with `feat:` triggers a minor bump; `...!: ` triggers a major bump; `fix:`, `docs:`, `chore:`, etc. trigger a patch bump.
3. If the computed tag (`vX.Y.Z`) does not yet exist, `gh release create "$tag" --target "$GITHUB_SHA" --title "$tag" --generate-notes` tags the commit and publishes GitHub Release notes.

> Because PR titles drive released version numbers directly, maintainers should ensure PR titles accurately reflect breaking changes (`!:`) vs features (`feat:`) vs fixes/docs before merging.

---

## 3. GitHub Pages & Production Build

`web/vite.config.ts` sets:
- `base: './'` so the built site works from both root domains and repository subpaths (e.g., `/<repo>/`).
- `publicDir: '../data'` so Vite copies the static `data/` tree (`catalog.json`, `clips/`, `equipment/`, `rigs/`, `skins/`) directly into `web/dist/`.

The `site` job in `release.yml` runs `npm ci && npm run check`, uploads `web/dist` via `actions/upload-pages-artifact@v5`, and the `demo` job deploys it via `actions/deploy-pages@v5`.

### Repository Prerequisite
For `deploy-pages@v5` to succeed on a fork or new repository:
- Enable **GitHub Pages** in **Settings -> Pages -> Source: GitHub Actions**.

---

## 4. Self-Hosting / CDN Deployment Checklist

If deploying `web/dist/` (or a custom subset of `data/` with `web/src/player/`) to Nginx, S3/CloudFront, Cloudflare Pages, or Vercel:
1. **Static MIME types**: Serve `.json` as `application/json`, `.bin` as `application/octet-stream`, and `.jpg` as `image/jpeg`.
2. **Compression & Caching**:
   - Enable Brotli/Gzip on `.json`, `.bin`, `.js`, `.css` assets.
   - Cache `data/rigs/`, `data/equipment/set-*`, and `data/skins/` aggressively (`Cache-Control: public, max-age=31536000, immutable` when content-hashed/versioned); keep `data/catalog.json` short-lived or version-busted.
3. **CORS Headers** (if hosting `data/` on a separate CDN origin from the HTML app): Configure `Access-Control-Allow-Origin` so `fetch()` and WebGL `TextureLoader` requests succeed.
4. **Required Attribution**: Ensure `data/equipment/gym3d-LICENSE.txt` remains deployed alongside `gym-*` files and is reachable from your UI/licenses view.
