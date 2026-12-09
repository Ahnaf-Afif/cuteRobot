# Project Spec: Study Companion Robot (Browser / PWA)

> **To Claude Code:** This file is the full brief for the project. Read all of it before writing any code. The user is a Bangla speaker and not necessarily a programmer. **Always talk to the user in simple Bangla (Bengali script)**, explain how to run and test things step by step, and keep technical jargon to a minimum. Code, comments and commit messages may be in English.
>
> You have full access to this folder. Do the work yourself (scaffold, install packages, download models, write code, run builds). Work in the phases listed in section 12. At the end of each phase, stop, tell the user in Bangla what is done and exactly how to test it on the tablet/phone, and wait for feedback before starting the next phase.
>
> Early on, create a short `CLAUDE.md` in this folder with the key rules from this spec (pure black, Bangla communication, privacy, phases) and a progress checklist you keep updated, so future sessions keep context.

---

## 1. What we are building

A "desk robot" that lives on a screen, inspired by the expressive animated-eye style of small desk robots like EMO. It shows two expressive eyes on a pure-black screen, reacts to touch, movement and the user's face, shows a clock and date, and has a **Focus / Study Mode** that watches (via the front camera) whether the user is studying, counts focused time, encourages them, and nudges them back when they get distracted.

- **Platform:** a web app running in **Chrome on Android**, installable as a **PWA** (Add to Home screen → fullscreen, works offline after first load). A native Android app may come later, so keep the core logic cleanly separated from browser APIs.
- **Target devices:**
  - **Primary:** Xiaomi Pad 5, 11-inch, 2560×1600 (16:10), AMOLED-class usage expectations, mostly **landscape**, standing on a desk facing the user.
  - **Secondary:** an Android phone, portrait and landscape.
- **Must also run on a desktop browser with a webcam** for development (mouse simulates touch, keyboard shortcuts trigger states).
- **Design originality:** the eye style is "inspired by" that genre (rounded-rectangle glowing eyes). Do not copy any brand's assets, names, logos or exact animations. Design our own.

## 2. Hard rules

1. **Pure black background by default: exactly `#000000`** (rgb 0,0,0) on `html`, `body`, the canvas clear color and every full-screen surface. The screen must look completely off except for the eyes/clock. No grey UI chrome, no gradients bleeding into the background, no glow that tints the whole background. The eye glow (if enabled) must fall off to true black within a short radius. Verify by sampling pixels of the rendered canvas in a test.
2. **No sounds** except Focus Mode alerts (section 8.5). Idle/cute animations are silent. Alert sounds must be switchable off.
3. **Privacy:** all camera, microphone and sensor processing happens on-device. Never upload, store or record camera frames or audio. Only numbers (e.g. "face visible: yes", audio level) are used. No backend, no accounts, no analytics, no external requests after the app is loaded (models, fonts and libraries are bundled locally).
4. **Graceful fallbacks:** every sensor may be missing or denied. The app must keep working with whatever is available and show a small, dismissible note (in Bangla) when a feature is unavailable.
5. **Performance:** smooth 60 fps eyes on the Pad 5. Vision runs throttled (see 7.3) and must never stutter the eye animation.
6. **AMOLED burn-in protection:** the clock and eyes are on screen for hours. Slowly drift their position by a few pixels every few minutes, and offer a night/dim mode.

## 3. Tech stack (suggested; adjust if you have a strong reason, and tell the user why)

- **Vite + TypeScript**, no heavy UI framework needed (vanilla TS + small modules). Rendering of the eyes on a single `<canvas>` (2D context is enough; use devicePixelRatio for crispness).
- **MediaPipe Tasks Vision** (`@mediapipe/tasks-vision`) for on-device face landmarks / blendshapes / head pose and object detection (to spot a phone in hand). Download the `.task` / `.tflite` model files and WASM files into `public/` so the app works offline. Check the current package docs for exact API names and model URLs; do not trust this spec's naming blindly.
- **PWA:** web app manifest (fullscreen/standalone display, black theme/background color, icons), service worker for offline caching (e.g. `vite-plugin-pwa`).
- **Storage:** `localStorage` for settings, IndexedDB (or localStorage if small) for study session history. Wrap all storage access in try/catch.
- **Font:** bundle a Bengali-capable font locally (e.g. Noto Sans Bengali) for Bangla text and digits.

## 4. Running on the tablet (HTTPS is required)

Camera, microphone, motion sensors, wake lock and notifications only work in a **secure context** (HTTPS or `localhost`). Set up and document, in Bangla, at least these options:

1. **Deploy to free HTTPS hosting** (recommended for daily use): GitHub Pages, Netlify or Cloudflare Pages. Add an `npm run deploy` script or a GitHub Actions workflow and walk the user through the one-time setup (account, repo) slowly.
2. **USB testing during development:** enable USB debugging on the tablet, then use Chrome DevTools port forwarding (`chrome://inspect` → Port forwarding) or `adb reverse tcp:5173 tcp:5173`, so the tablet opens `http://localhost:5173`, which counts as secure.
3. Optional: LAN dev server with a self-signed certificate (`@vitejs/plugin-basic-ssl`, `vite --host`). Verify that camera access actually works this way before recommending it.

Also explain how to "Add to Home screen" in Chrome so it opens fullscreen, and how to stop MIUI/HyperOS from killing it or dimming the screen (wake lock covers screen-on while the app is visible).

## 5. The eyes (core feature)

### 5.1 Look
- Two rounded-rectangle eyes, default color **cyan-blue** (e.g. `#3FD0FF`) on pure black. Optional soft glow (on by default, small radius, strength adjustable, never tinting the background).
- Eyes scale to the screen using the shorter side (`vmin`-style) so they look right on the 11" tablet and on a phone, in any orientation.

### 5.2 Expression engine
Build a parametric eye model, not a set of fixed images. Each eye has parameters such as: width, height, corner radius, x/y offset (gaze), top-lid angle and coverage, bottom-lid coverage (for happy "smiling" eyes), scale, rotation, and optional overlay shapes (heart, star/sparkle, spiral, "X", tear, "zzz"). Expressions are named presets of these parameters, and the engine **tweens smoothly** between them with easing (spring/ease-out). Left and right eyes can differ (wink, skeptical brow).

### 5.3 Expressions to implement (at minimum)
neutral, blink, double blink, happy (curved bottom lids), very happy / bounce, love (heart eyes), excited (sparkle), surprised (big round), curious (one eye bigger, head tilt), skeptical / side-eye ("sus"), annoyed, angry (slanted top lids), sad (drooping outer lids, optional tear), worried, sleepy (half-closed, slow blinks), sleeping (closed lines + slow "zzz"), yawn, dizzy (spiral or wobble), wink (left/right), squint (pleased, as if being petted), bored (looking around, half lids), searching (looking left-right), focused/determined (narrowed, steady), proud (happy squint with small bounce), pleading ("come back" big soft eyes), cross-eyed (something very close).

### 5.4 Idle life (silent)
- Random natural blinking (every ~2–6 s, occasional double blink).
- Small saccades and gaze shifts; when the camera sees a face, the eyes follow the user's face position smoothly.
- Every so often, a little **cute mischief**: peek to the side, wiggle, roll eyes, a sneaky wink, a tiny bounce, look at the clock, pretend to doze off and jolt awake. Keep these varied and not too frequent (configurable "playfulness" level).
- Mood drifts with context: time of day (sleepier late at night), how long since the last interaction, battery level, and Focus Mode.

### 5.5 Behavior system
A small state machine / priority system decides what the eyes do: user interaction reactions (highest), Focus Mode states, sensor events, then idle. Reactions should interrupt idle gracefully and then ease back. Provide a **demo/gallery screen** (hidden in settings and on a keyboard shortcut) that cycles through every expression, for testing.

## 6. Clock and date (very important to the user)

- Large, clean clock. Layout modes the user can choose:
  - **Eyes + clock** (default): eyes on top, clock below (landscape: eyes centered, clock under them; portrait: stacked).
  - **Clock focus:** big clock, small eyes above.
  - **Eyes only.**
  - A quick gesture (e.g. swipe up/down) switches layout modes.
- Options: 12h/24h, show/hide seconds, **Bangla digits or English digits**, date on/off.
- Date: English Gregorian date with weekday (in Bangla, e.g. "বুধবার, ৯ ডিসেম্বর ২০২৬"). Optional: Bangla calendar (বঙ্গাব্দ) date, using the Bangladesh revised calendar rules; only include if you implement it correctly and test it.
- Clock color follows the eye color by default (separately changeable), dimmed slightly so the eyes stay the hero.
- In Focus Mode the focus timer becomes prominent and the clock stays visible but smaller.

## 7. Sensors: use everything the phone/tablet offers

Map each sensor to fitting reactions in different scenarios. All thresholds go in one config file so they are easy to tune.

### 7.1 Touch (Pointer Events)
- Single tap on an eye → blink/surprised; tap elsewhere → curious look toward the tap point.
- Double tap → happy bounce.
- Long press / slow stroking ("petting") → squint of pleasure, then love eyes if it continues.
- Drag a finger → eyes follow the finger.
- Rapid repeated pokes → escalating annoyed → angry → "fine, I'm ignoring you" (looks away), then forgives after a few seconds.
- Two-finger tap or tap on a corner → shows the settings button (see 10). Make sure touch reactions and UI gestures don't conflict.
- Disable browser zoom, pull-to-refresh and text selection (`touch-action`, `overscroll-behavior`, viewport meta).

### 7.2 Motion & orientation (DeviceMotion / DeviceOrientation; request permission where needed)
- Shake → dizzy (stronger shake → longer dizzy + annoyed after).
- Tilt → eyes "roll" toward the low side (gravity), with parallax.
- Picked up (sudden motion after stillness) → wakes up / surprised / curious.
- Laid flat face-up for a long time → relaxed / looks up.
- Face-down (phone) → sleeping; screen goes to minimal mode.
- Bump/knock on the table (small sharp spike) → startled blink.
- Orientation change → smooth re-layout with a little "whoa" look.

### 7.3 Camera (front camera, MediaPipe)
- Run vision at ~5–10 fps for face, ~1 fps for object detection (phone), adaptive to device load; consider a Web Worker or at least decoupling from the render loop. Pause vision when the tab is hidden.
- Outside Focus Mode (optional, setting "camera always on" default **off** to save battery; on in Focus Mode):
  - Eyes follow the user's face.
  - User appears after being away → happy greeting.
  - User very close to the screen → cross-eyed / surprised.
  - User smiles (blendshapes) → robot smiles back.
  - No one around for several minutes → bored → sleeps.
- Estimate scene brightness from camera frames as a fallback light sensor.

### 7.4 Light
- Use `AmbientLightSensor` if available (often behind a Chrome flag); otherwise use the camera brightness estimate when the camera is on, otherwise the clock time.
- Dark room → night mode: dimmer eyes and clock, sleepier mood. Never brighten the background.

### 7.5 Microphone (optional, default off, explicit toggle)
- Only the audio **level** is computed, nothing recorded.
- Sudden loud sound → startled. Clap → looks toward the user / happy. Long loud environment during Focus Mode → small "it's noisy" note (not counted as a distraction).

### 7.6 Battery (Battery Status API)
- Low battery → tired eyes and a small battery hint. Plugged in → brief happy "yum" reaction. Fully charged → proud.

### 7.7 Other
- Screen Wake Lock: keep the screen on while the app is open (re-acquire after visibility changes).
- Vibration API for alerts where supported (tablets may have none; fail silently).
- Fullscreen API on first tap.
- Page Visibility: pause heavy work when hidden.
- Time of day: morning "fresh" eyes, late-night sleepy eyes and a gentle "rest" hint after a long night session.

## 8. Focus / Study Mode (the user's main use case)

### 8.1 Starting
- A clear "পড়া শুরু" (Start studying) button (big, easy to hit) and a gesture shortcut.
- Session types: **Free** (count-up stopwatch, default), **Pomodoro** (default 25 min focus / 5 min break, long break after 4; all configurable), **Target** (e.g. "study 2 hours").
- The start tap also unlocks audio (Web Audio needs a user gesture) and requests camera/notification permissions if not yet granted.
- **Calibration (~5 s):** "যেভাবে পড়বে সেভাবে বসো" (sit the way you study). Record the user's normal face position, head yaw/pitch range and face size, because the tablet's camera angle and the user's posture differ every time. Looking **down at a book or notebook is normal studying** and must count as focused.

### 8.2 Detecting focus (on-device, camera)
Signals: face visible, face position/size, head yaw & pitch relative to the calibrated baseline, eyes closed (blendshapes) duration, phone detected in frame (object detector "cell phone" class, require several consecutive detections), person absent.

States (with hysteresis and configurable grace periods, e.g. 15–30 s):
- **FOCUSED:** present, head within the calibrated study range (including looking down).
- **AWAY:** no face/person for longer than the grace period (user got up).
- **LOOKING_AWAY:** head turned far away from the baseline for longer than the grace period.
- **ON_PHONE:** a phone is detected in the user's hands/near the face for a sustained time.
- **DROWSY:** eyes closed for several seconds repeatedly, or head drooping a lot.
- **UNCERTAIN:** poor light / partial face; do not punish the user, just keep the last state and show a small hint about lighting or camera angle.

A **sensitivity** setting (relaxed / normal / strict) scales the thresholds and grace periods.

### 8.3 Phone use can be legitimate
The user sometimes studies on the phone. Setting "ফোন ব্যবহার" with three options:
- **Ask me** (default): when ON_PHONE is detected, the robot shows a big friendly question on screen: "পড়ার জন্য ফোন ব্যবহার করছ?" with two large buttons: "হ্যাঁ, পড়ছি" (allows phone for a configurable period, e.g. 15 min, then asks again) and "না, রাখছি" (no penalty; the robot cheers when the phone is put down).
- **Always allowed:** phone use counts as focused.
- **Distraction:** phone use counts as a distraction.

### 8.4 Pause without penalty
A "বিরতি" (pause) button for water/bathroom/prayer. Paused time is not counted as distraction. Pomodoro breaks work the same way: during breaks the robot relaxes, suggests stretching or drinking water, and announces when the break ends.

### 8.5 Bringing the user back (escalation)
When a non-focused state passes its grace period:
1. **Level 1 (silent):** worried / searching eyes, eyes look toward where the user went, small text "কোথায় গেলে?" or "ফোকাস ফিরিয়ে আনো 🙂".
2. **Level 2 (after ~30 s more):** pleading eyes, a soft chime (Web Audio, generated or a small bundled sound), vibration if available.
3. **Level 3 (after ~1–2 min more):** a stronger but still friendly alert sound, a system notification ("ফোকাস হারিয়ে গেছে! ফিরে এসো 📚") via the service worker's `showNotification` (needed on Android Chrome), animated "come back" eyes.
- Every level, its timing, the sound (choose from 3–4 options), the volume, vibration and notifications are configurable and can be turned off.
- **AWAY** (user got up) should be gentler: level 1 only, unless the user is away for a long time (configurable), then a single notification.
- When the user returns to FOCUSED: a happy "welcome back" reaction, never scolding.

### 8.6 Time tracking and encouragement
- Show the **focused time** big and clear during the session (Bangla or English digits per setting), plus Pomodoro countdown if used, and the clock smaller.
- Focused time only accumulates while FOCUSED (or phone-allowed). Distracted time and the number of distractions are tracked separately.
- **Encouragement:** while the user stays focused, the robot shows occasional quiet positive reactions (proud squint, determined eyes, a small nod-bounce). At milestones (e.g. every 15 min, 25 min, 1 hour, 2 hours, and on a personal best) a bigger celebration: happy bounce, sparkles or hearts, and a short Bangla message such as:
  - "দারুণ! ২৫ মিনিট টানা পড়লে! 🎉"
  - "এক ঘণ্টা! তুমি অসাধারণ! 💪"
  - "আজকের রেকর্ড ভাঙলে! 🌟"
  - "চালিয়ে যাও, আমি তোমার সাথে আছি 🙂"
  Write a varied pool of such messages (30+), so they don't repeat too often. Celebrations must be short and not distract from studying (no sound unless the user turns "celebration sound" on; default off).
- **Session summary** at the end: total focused time, distracted time, number of distractions, longest focused streak, a friendly comment.
- **History:** a simple screen with today's total, the last 7 days (simple bar chart) and a streak counter (days in a row with at least X minutes, configurable). Stored locally only.

### 8.7 Ending
"পড়া শেষ" (Finish) button → summary → back to normal mode with a happy, proud reaction.

## 9. Customization (settings, saved locally)

- **Eye color:** presets (blue, cyan, white, green, purple, pink, orange, red, yellow) + custom color picker.
- **Background color:** default `#000000` (pure black, labeled "AMOLED কালো"); allow other colors, but always keep a one-tap "back to pure black" option.
- Glow on/off and strength; eye size; brightness / night mode (auto by time or light, or manual).
- Clock settings (section 6), digit language (Bangla/English), UI language (Bangla default, English optional).
- Playfulness level, camera-always-on, microphone on/off, motion reactions on/off.
- Focus Mode settings (session type, Pomodoro lengths, sensitivity, grace periods, phone policy, alert levels, sounds, volume, vibration, notifications, milestones, streak target).
- Reset to defaults. Export/import settings as JSON (nice to have).
- Show a live preview of the eyes while changing colors.

## 10. UI rules

- The screen is normally **only eyes + clock on black**. No permanent buttons.
- A tap on a corner (or two-finger tap) reveals a minimal, dark control bar (start focus, settings, layout, fullscreen) that fades out after ~4 s of no interaction. Controls use the eye color at low intensity on black, not grey panels.
- Settings open in a full-screen black panel with large touch targets suitable for both tablet and phone.
- All user-facing text in Bangla by default.
- First-run onboarding (2–3 short screens, Bangla): what the robot does, that camera processing stays on the device, permission requests explained one by one, "Add to Home screen" tip.

## 11. Developer tools

- **Debug overlay** (toggle via settings → "ডেভেলপার" or keyboard `D`): small camera preview with face box/landmarks, current focus state, yaw/pitch, eye-closed score, phone-detection score, fps (render and vision), sensor readings, battery, light estimate. This is essential for tuning thresholds on the real tablet.
- Keyboard shortcuts on desktop: number keys trigger expressions, `S` simulates shake, `F` toggles focus mode, arrow keys simulate tilt, `G` opens the expression gallery.
- Keep logic testable: unit tests (Vitest) for the focus state machine (feed it fake signal sequences), timers/accumulation, the Bangla digit/date formatting and settings persistence. A test that checks the default background pixel is exactly `#000000`.

## 12. Phases (stop after each one and report to the user in Bangla)

1. **Phase 1: Eyes and clock.** Project setup, canvas eye engine with all expressions and smooth tweening, idle life (blinking, gaze, mischief), clock + date with layout modes, settings for colors/background/glow/clock, pure-black AMOLED, burn-in drift, responsive tablet/phone layout, fullscreen, wake lock, expression gallery. Explain how to run it on the PC and on the tablet (section 4).
2. **Phase 2: Touch and sensors.** Touch reactions, motion/orientation, battery, light (with fallbacks), optional microphone, time-of-day mood.
3. **Phase 3: Camera.** MediaPipe setup (local models), face following, greeting, closeness, smile mirroring, debug overlay.
4. **Phase 4: Focus Mode.** Session types, calibration, focus state machine, phone policy, pause, escalation alerts (sound, vibration, notification), focused-time tracking, encouragement and milestones, session summary.
5. **Phase 5: Polish and ship.** History and streaks, PWA install + offline, onboarding, performance and battery tuning on the Pad 5, deployment to HTTPS hosting, a short Bangla `README_BN.md` explaining how to use and update it.

## 13. Acceptance checklist

- [ ] Background is exactly `#000000` by default; the screen looks off apart from eyes/clock on the AMOLED tablet.
- [ ] Eyes animate smoothly at ~60 fps on the Xiaomi Pad 5 with the camera running.
- [ ] Eye color and background color can be changed and are remembered after reload.
- [ ] Clock and date are clear and readable from a study desk distance on the tablet, and fit nicely on a phone.
- [ ] Idle animations and cute reactions make no sound.
- [ ] Touch, shake, tilt, pick-up, battery and (if available) light cause fitting reactions.
- [ ] Focus Mode: looking down at a book counts as focused; getting up, looking away for long, sleeping and phone use are detected after the grace period; the phone policy works.
- [ ] Alerts escalate as described and can be configured or turned off; returning gives a happy reaction.
- [ ] Focused time, distractions and milestones are tracked; summary and history work.
- [ ] Works offline after first load; installable to the home screen; nothing leaves the device.
- [ ] Missing/denied sensors never break the app.
- [ ] The user received clear Bangla instructions to run, test, deploy and update it.
