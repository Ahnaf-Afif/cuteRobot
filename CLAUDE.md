# CLAUDE.md — Study Companion Robot

Full brief: `PROJECT_SPEC.md` (read it before big changes).

## Key rules
- **Talk to the user in simple Bangla (Bengali script).** They are not necessarily a programmer: explain how to run/test step by step, minimal jargon. Code/comments in English.
- **The app's UI is English-only** (user's choice, 2026-12-10): `sanitize()` pins uiLang/digits to 'en' and the Bangla date off; the language/digit/Bangla-date rows were removed from Settings. The Bangla strings and formatters are kept in code (i18n `bn`, core/time) but unused. Docs for the user (`*_BN.md`) stay in Bangla and quote the English button labels.
- **Pure black by default: `#000000`** on html, body, canvas clear and every full-screen surface. Glow must fall off to true black; never tint the background. A test samples canvas pixels (`tests/render.test.ts`).
- **Sounds:** Focus Mode alerts plus short synthesised robot reaction sounds (user asked for them, 2026-12-10; `core/behavior/sounds.ts` decides when, `AlertAudio.sfx` plays them). Robot sounds only for reaction/sensor-layer expression changes, never during a study session, rate-limited (`ROBOT_SOUND_CONFIG`). Master switch `soundOn` (control bar 🔊/🔇) mutes everything via `AlertAudio.muted`.
- **Privacy:** all camera/mic/sensor processing on-device; never store/upload frames or audio; no backend, analytics, or external requests at runtime (fonts/models/libs bundled locally).
- **Graceful fallbacks:** every sensor may be missing/denied → keep working, show a small dismissible Bangla note (`src/ui/toast.ts`).
- **Performance:** 60 fps eyes on Xiaomi Pad 5; vision throttled and decoupled from render loop.
- **Burn-in protection:** slow pixel drift of eyes + clock (`src/core/drift.ts`), night/dim mode.
- Keep core logic (`src/core/**`) free of DOM/browser APIs so it can be reused in a native app and unit-tested.
- All tunable thresholds live in `src/config.ts`.
- Work in phases (spec §12). After each phase: stop, report in Bangla with exact test steps for tablet/phone, wait for feedback.

## Layout of the code
- `src/core/eyes/` — parametric eye model, expression presets, spring tweening engine (pure TS).
- `src/core/behavior/` — priority behavior system + idle life (blink, saccades, mischief).
- `src/core/time/` — Bangla/English digit, clock, Gregorian + Bangla (বঙ্গাব্দ, BD revised 2019) date formatting.
- `src/core/settings.ts` — settings model, defaults, persistence (storage injected, try/catch).
- `src/render/` — canvas eye renderer.
- `src/ui/` — DOM: clock, control bar, settings panel, gallery, toasts, debug overlay, Focus Mode (`focusMode.ts` controller + `focusViews.ts`), history, onboarding.
- `src/core/focus/` — Focus Mode logic (pure, unit-tested in `tests/focus.test.ts`).
- `src/platform/` — browser APIs: wake lock, fullscreen, storage, sensors, camera (`vision.ts` VisionService).
- `src/core/vision/` — numbers-only vision types, head pose, presence tracker (pure). `src/vision/` — MediaPipe detector + Web Worker.
- `tests/` — Vitest.

## Commands
- `npm run dev` (PC: http://localhost:5173), `npm run dev:lan`, `npm run dev:https`
- `npm test`, `npm run typecheck`, `npm run build`

## Progress
- [x] Phase 1: Eyes and clock (engine, all expressions, idle life, clock/date + layouts, settings, AMOLED black, drift, responsive, fullscreen, wake lock, gallery)
- [x] Phase 2: Touch and sensors (core/input/*: touch, motion, sound, environment; core/behavior/reactions.ts; platform/sensors.ts) — awaiting user review on the tablet
- [x] Phase 3: Camera — split into steps, git commit after each (user later said: finish the rest in one go, report once) — awaiting user review on the tablet
  - [x] (ক) MediaPipe setup + local models (`npm run models` → public/mediapipe), vision Web Worker, VisionService (camera, throttle/adaptive fps, pause when hidden), `cameraAlwaysOn` setting, camera brightness → LightModel
  - [x] (খ) eyes follow the user's face (`core/vision/presence.ts`: presence hysteresis + smoothed gaze; x flipped because the camera image is not mirrored; touch gaze wins). Debug switch `?vision=cpu`.
  - [x] (গ) greeting on return, too-close → cross-eyed/surprised, smile mirroring, bored → sleep when nobody around (`Reactions.userAppeared/userLeft/face`; camera expressions sit on the sensor layer and never steal it from motion; `computeMood({ nobodyMs })`; thresholds in `PRESENCE_CONFIG`)
  - [x] (ঘ) debug overlay `src/ui/debugOverlay.ts` (D / Settings → ডেভেলপার): mirrored camera preview drawn at 10 fps (display only, `VisionService.preview`), face box + landmark dots, phone box, numbers (face pose/eyesClosed/smile, phone score, presence, render + vision fps, sensors, battery, light); focus state placeholder until Phase 4
- [x] Phase 4: Focus Mode — awaiting user review on the tablet. Pure core in `src/core/focus/` (calibration, detector state machine with grace/hysteresis, session: counting/pomodoro/escalation/phone policy/milestones, messages, history store); glue `src/ui/focusMode.ts`; views `src/ui/focusViews.ts`; alerts `src/platform/alerts.ts` (Web Audio synth, vibrate, notifications via `public/sw.js`). Thresholds in `FOCUS_CONFIG`.
- [x] Phase 5: Polish and ship — awaiting user review on the tablet. History screen `src/ui/historyView.ts` (pure stats in `src/core/focus/stats.ts`: last 7 days, streak; chart bar colour = eye colour clamped to OKLCH L 0.49–0.69 via `src/core/color.ts`); onboarding `src/ui/onboarding.ts` (first run, key `robo.onboarded.v1`; reopen from Settings → Other); PWA `src/platform/pwa.ts` (install prompt, SW registration, safe update: new SW waits until no session/panel is open, then reloads once + toast); manifest + icons (`scripts/make-icons.ts` → public/icons); performance `src/core/quality.ts` (FrameLimiter: 60 fps cap on the 120 Hz Pad 5, 30 fps battery saver; QualityGovernor tiers: smaller glow → no glow + 30 fps; thresholds in `QUALITY_CONFIG`), camera rate 8 fps in a session / 5 idle / 3 battery saver (`VisionService.maxFps`); GitHub Pages workflow `.github/workflows/deploy.yml`; user guide `README_BN.md`. Not pushed or deployed yet: needs the user's GitHub account.

## Notes
- From Phase 3 the user wants a git commit after every step. Git for Windows installed via winget (user approved); it may not be on PATH in old shells → use `C:\Program Files\Git\cmd\git.exe`. Repo-local identity "Study Robot Dev <robot@localhost>" (user's choice; don't use their personal email). In PowerShell 5 write the commit message to a file and use `git commit -F <file>` (here-strings get mangled).
- **Windows Application Control blocks some downloaded native `.node` binaries** (rolldown, rollup). That is why we use Vite 6 + Vitest 3 (esbuild works) and `overrides: rollup → @rollup/wasm-node` in package.json. Don't upgrade to Vite 7+/rolldown without checking. `@napi-rs/canvas` loads fine (used in tests).
- `scripts/contact-sheet.ts` renders every expression into one PNG: `npx vite-node scripts/contact-sheet.ts out.png`.
- Dev URL hashes: `#settings`, `#gallery`, `#history`, `#onboarding`.
- Keyboard (desktop): `F` study session start/finish, 1–9/0 quick expressions, `[` `]` cycle all, `G` gallery, `I` history, `L` layout, `D` debug overlay, `,` settings, `B` blink, `S`/`Shift+S` shake, arrows tilt, `K` knock, `U` pickup, `V` face-down toggle, `C` clap, `N` loud, `P` plugged, `O` orientation, Esc closes.
- Browser automation: headless Edge + CDP (Node's built-in WebSocket) works; dev builds expose `window.__robo`. In headless, `requestFullscreen` clogs the input pipeline → stub it out in test scripts. Headless viewport at window-size 1280×800 is actually 1250×705.
- MediaPipe `@mediapipe/tasks-vision` 1.3.0, ES-module WASM build only. Gotcha: in a module worker a second task fails with "ModuleFactory not set" (loader is import()-cached) → `src/vision/detector.ts` imports the loader once and sets `self.ModuleFactory` before every `createFromOptions` (fileset with empty `wasmLoaderPath`). Worker protocol uses request ids (one slot = lost replies).
- Face-following end-to-end test: build an MJPEG clip from the test photo (moving/zooming) and pass `--use-file-for-fake-video-capture=clip.mjpeg`; use `?vision=cpu` in headless (SwiftShader GPU starves the page).
- Vision is verified in headless Edge with `--use-fake-device-for-media-stream` + a test photo passed in via CDP (`__robo.vision.analyseImage(blob)`); test photos live in the scratchpad, never in the repo.
- Focus Mode notes: grace time is held in `pendingMs` and settled as focused or distracted once decided; the page being hidden (other app) counts as looking away after the grace period; `pagehide` saves the running session to history; sessions under 1 min are not stored. "Just sitting" (user feedback: time counted while not studying): state `idle` = facing the screen with absolute angles (|yaw| < idleYawMax, |pitch| < idlePitchMax) and eyes not down (`FaceObservation.lookDown` from the eyeLookDown blendshapes < idleLookDownMax) for `graceIdleMs` (30 s); absolute because the calibration may have been done while just sitting. Setting `idleCheck` (on). Verified with the sweep clip (frontal photo: lookDown ≈ 0.15–0.25 → idle after 30 s, 0 focused time); thresholds not yet verified with a real book on the Pad 5. Pitch sign for "looking down" is `FOCUS_CONFIG.pitchDownSign` (unverified on a real face looking down). Dev keys while a session runs: `A` away, `J` look away, `W` just sitting (idle), `H` phone, `Z` drowsy (toggle simulation), `T` +5 min; `F` start/finish. E2E scripts: scratchpad `cdp-focus.mjs` (simulated walk-through) and `cdp-focus-real.mjs` (real detection with a leave clip).
- Not yet verified on the real Pad 5: motion thresholds (MOTION_CONFIG), sound thresholds, 60 fps, camera thresholds (PRESENCE_CONFIG: closeWidth, smileOn, gaze gains/centre offset), GPU delegate speed.
- PWA/offline: `public/sw.js` is the dev-only service worker (no caching). The build overwrites `dist/sw.js` from `scripts/sw-template.js` via `scripts/pwa-plugin.mjs` (plain JS + `.d.mts`, because tsconfig has no Node types): precache list, shell cache `robo-shell-<hash>`, models cache `robo-models-<hash of model files>` (kept across app updates). Offline/update E2E: scratchpad `cdp-offline.mjs` and `cdp-update.mjs` against `npm run preview` (port 4173). The update test must close the onboarding first, because an open panel blocks the reload (intended).
- User-facing docs: `README_BN.md` (use, install, deploy, update), `HOW_TO_RUN_BN.md` (dev/test), `CHECKLIST_BN.md` (what the user should check, Phases 1–5).
- This PC's Edge has the Dark Reader extension even in fresh headless profiles. It greyed the page (rgb 24,26,27) a few seconds after load. `<meta name="darkreader-lock">` in index.html stops it; keep that tag. E2E note: `Runtime.evaluate` with top-level `await` fails silently unless wrapped in an async IIFE. Screen-by-screen no-Bangla scan: scratchpad `cdp-nobangla.mjs`.
