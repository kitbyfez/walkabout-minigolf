# Walkabout Minigolf — GitHub Pages Deploy Plan

Prepared: Tue 2026-12-08 (PT). Status: **ready to publish — nothing pushed.**

Live URL once published: **https://kitbyfez.github.io/walkabout-minigolf/**

## What is already done (local, verified)

- **Production build is clean.** `npm run build` (runs `iwsdk-blocks check` + `vite build`) exited 0 in ~1m 29s.
  - `dist/` total: **9.7 MB** (largest: `assets/index-*.js` 6.2 MB / 2.0 MB gzip; Havok physics WASM 2.1 MB / 664 kB gzip).
  - Only warnings: Rollup chunk-size note (>500 kB main chunk) and zod `@__PURE__` comment notes — harmless.
- **Bundle trim applied** per the `iwsdk-hosting` skill (`npx @iwsdk/cli bundle report`):
  `vite.config.ts` now sets `iwsdkDev({ bundle: { fonts: ['inter'], exclude: ['audio', 'camera', 'environmentRaycast', 'gaze', 'layers', 'sceneUnderstanding'] } })`.
  The "audio" exclusion is the IWSDK audio feature, not the game's sound effects — the kit plays its cue WAVs through plain WebAudio, and the report showed `usedBy: []` for it. The build fails loudly if anything actually uses an excluded feature; it passed.
- **`.nojekyll` added** to `public/.nojekyll` (copied into `dist/.nojekyll`). Required for GitHub Pages so Jekyll doesn't strip dot/underscore paths (matters for a future `.well-known/`).
- **Static bundle verified serving locally** (plain `python3 -m http.server` on `dist/`, the closest match to Pages' static hosting):
  - `GET /`, `/scenes/main.iwsdk.scene.json`, `/audio/chime.mp3`, `/assets/index-*.js`, `/assets/HavokPhysics-*.wasm` — all **200**.
  - Headless Chromium (SwiftShader WebGL) boot: canvas created at full 1280×800 viewport, **0 console errors, 0 failed requests** over 25 s. Screenshot at `.verify/gh-pages-flat-boot.png` shows the park room, green, rails, obstacles, trees and flag rendering correctly.
  - **Subpath check:** served under `/walkabout-minigolf/` (symlink test) — index returns 200 and the bundle reference is relative (`./assets/index-*.js`), so the project-site subpath works. `base: './'` is already set in `vite.config.ts`; no config change needed. Asset URLs in code use `import.meta.env.BASE_URL` (`src/assets.ts`, `src/blocks/kit/audio.ts`).
- **Typecheck clean** (`npm run typecheck` exit 0) before the build.

## Repo / branch / base path

| Item | Value |
| --- | --- |
| Repo | `kitbyfez/walkabout-minigolf` |
| Source branch | `main` (local git repo has **no commits yet** — source must be committed and pushed first) |
| Pages branch | `gh-pages` (populated by the `gh-pages` npm package from `dist/`) |
| Base path | `/walkabout-minigolf/` (project site; `base: './'` handles it) |
| Pages source setting | Deploy from branch `gh-pages`, folder `/ (root)` |

## ⚠️ Repo existence is UNVERIFIED — check first

`gh repo view kitbyfez/walkabout-minigolf` failed **twice** (12:30 and 12:38 PT) with the same transport error:

```
Post "https://api.github.com/graphql": stream error: stream ID 15; REFUSED_STREAM; received from peer
```

That is a failing API call, **not** proof the repo doesn't exist. Do not create a duplicate blindly. At publish time, run the view command once more; only if it then reports "not found" (404) should the repo be created.

## Exact publish steps (run in the user's chat, in order)

```bash
cd ~/workspace/walkabout-minigolf

# 1. Confirm or create the repo (only create on a clean 404, not on an API error)
gh repo view kitbyfez/walkabout-minigolf \
  || gh repo create kitbyfez/walkabout-minigolf --public --description "Walkabout-style VR minigolf built with IWSDK 1.3.0-rc.0"

# 2. Commit and push the source (first commit; nothing is committed yet)
git add -A
git commit -m "Walkabout Minigolf — IWSDK 1.3.0-rc.0, physics-toybox starter"
git branch -M main
git remote add origin https://github.com/kitbyfez/walkabout-minigolf.git   # skip if already set
git push -u origin main

# 3. Rebuild (picks up public/.nojekyll and any last changes; dist/ is gitignored)
npm run build

# 4. Publish dist/ to the gh-pages branch (--dotfiles is REQUIRED so .well-known/ ships later)
npx -y gh-pages -d dist --dotfiles

# 5. If Pages isn't already enabled for this repo, enable it (one-time):
#    Settings → Pages → Build and deployment → Source: "Deploy from a branch"
#    → Branch: gh-pages, folder: / (root). Or via API:
gh api repos/kitbyfez/walkabout-minigolf/pages -X POST -f source='{"branch":"gh-pages","path":"/"}' || true
```

Then wait ~1–2 min for Pages to build and verify:

```bash
for u in / /scenes/main.iwsdk.scene.json /audio/chime.mp3 /.nojekyll; do
  printf '%s ' "$u"; curl -s -o /dev/null -w '%{http_code}\n' "https://kitbyfez.github.io/walkabout-minigolf$u"
done
```

Expected: all 200. Then open https://kitbyfez.github.io/walkabout-minigolf/ in the Quest Browser and tap Enter VR — no dev server needed.

## What is NOT in this deploy (known gaps, not blockers for playing)

- **No `manifest.webmanifest` or PWA icons yet.** Nothing in `public/` provides them, and `index.html` has no `<link rel="manifest">`. This does **not** block opening and playing the game in the Quest Browser. It **does** block the later TWA/APK packaging step (`iwsdk-pwa-packaging` skill) — manifest + icons must be added and republished first.
- **No `.well-known/assetlinks.json` yet.** Only needed after the signing keystore exists, for the TWA. Subpath caveat: it must live at the **origin root** (`https://kitbyfez.github.io/.well-known/assetlinks.json`), i.e. in the `kitbyfez/kitbyfez.github.io` user-site repo — Felix controls that account, so this is possible, just a separate publish.
- **No GitHub Actions workflow.** The `gh-pages` CLI route above is the per-host recipe from the `iwsdk-hosting` skill; a Pages workflow that builds from source on push is an optional later improvement.
- **`vite preview` did not bind** during local verification (process ran, port never listened; empty log). Irrelevant to Pages — the plain static server check above is the representative one — but worth knowing if anyone retries `npm run preview` locally.

## Rollback / republish

Web-only changes need only a republish: `npm run build && npx -y gh-pages -d dist --dotfiles`. The installed/live page picks it up on next load. No rebuild of any native package is involved at this stage.
