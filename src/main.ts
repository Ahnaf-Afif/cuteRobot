import '@fontsource-variable/noto-sans-bengali';
import './style.css';

import { Behavior } from './core/behavior/behavior';
import { Reactions, type Hint } from './core/behavior/reactions';
import { Drift, effectiveBrightness } from './core/drift';
import { EyeEngine } from './core/eyes/engine';
import { EXPRESSION_NAMES, type ExpressionName } from './core/eyes/expressions';
import { BatteryModel, computeMood, LightModel } from './core/input/environment';
import { MotionAnalyzer } from './core/input/motion';
import { SoundAnalyzer } from './core/input/sound';
import { TouchInterpreter, type TouchGesture } from './core/input/touch';
import { computeLayout, type Layout } from './core/layout';
import { FrameLimiter, QualityGovernor } from './core/quality';
import { GESTURE_CONFIG, QUALITY_CONFIG, VISION_CONFIG } from './config';
import { LAYOUT_MODES, SettingsStore, type Settings } from './core/settings';
import { enterFullscreen, fullscreenSupported, isStandalone, safeLocalStorage, toggleFullscreen, WakeLockKeeper } from './platform/screen';
import { MicMeter, MotionSensor, screenAngle, watchAmbientLight, watchBattery, type SensorStatus } from './platform/sensors';
import { VisionService } from './platform/vision';
import { PresenceTracker } from './core/vision/presence';
import { PlayGestures, type PlayGesture } from './core/vision/gestures';
import type { VisionResult } from './core/vision/types';
import { BoredInviter, Game, type GameCmd, type GameKind } from './core/behavior/games';
import { PLAY_REPLIES, pickLine } from './core/behavior/play';
import { SpeechBubble } from './ui/bubble';
import { PlaySheet } from './ui/playSheet';
import { browserLayerFactory, EyeRenderer, hexToRgb } from './render/eyeRenderer';
import { ClockView } from './ui/clock';
import { ControlBar } from './ui/controlBar';
import { DebugOverlay } from './ui/debugOverlay';
import { FocusMode } from './ui/focusMode';
import { HistoryStore } from './core/focus/history';
import { facingScreen, type FocusState } from './core/focus/detector';
import { AlertAudio } from './platform/alerts';
import { EXPRESSION_SOUNDS, ROBOT_SOUNDS, SoundCues } from './core/behavior/sounds';
import { ROBOT_SOUND_CONFIG } from './config';
import { canInstall, initPwa, justUpdated, promptInstall } from './platform/pwa';
import { HistoryView } from './ui/historyView';
import { Onboarding } from './ui/onboarding';
import { Gallery } from './ui/gallery';
import { setLang, t } from './ui/i18n';
import { SettingsPanel } from './ui/settingsPanel';
import { toast } from './ui/toast';

// ---------- state ----------
const store = new SettingsStore(safeLocalStorage());
let S: Settings = store.get();
setLang(S.uiLang);

const canvas = document.getElementById('eyes') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
const engine = new EyeEngine();
const behavior = new Behavior(engine);
const drift = new Drift();
const renderer = new EyeRenderer(ctx, browserLayerFactory);
const clock = new ClockView(document.getElementById('clock')!);
const wakeLock = new WakeLockKeeper();

let layout: Layout = computeLayout(innerWidth, innerHeight, S.layout, S.eyeSize);
let dpr = 1;
let lastClock = 0;

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

const reactions = new Reactions(behavior, engine, {
  toGaze: (x, y) => ({
    x: clamp1((x - layout.eyeCx) / (layout.unit * 1.6)),
    y: clamp1((y - layout.eyeCy) / (layout.unit * 1.2)),
  }),
  onEye: (x, y) => Math.abs(x - layout.eyeCx) < layout.unit * 1.6 && Math.abs(y - layout.eyeCy) < layout.unit * 0.7,
  hint: (h) => showHint(h),
});
reactions.lastInteraction = performance.now();

function showHint(h: Hint) {
  const L = t();
  if (h === 'batteryLow') toast(L.batteryLow);
  else if (h === 'rest') toast(L.rest, { ms: 12000 });
  else if (h === 'noisy') toast(L.noisy);
}

// ---------- UI ----------
const gallery = new Gallery(behavior, engine);
let previewRenderer: EyeRenderer | null = null;
const audio = new AlertAudio();
const panel = new SettingsPanel(store, {
  openGallery: () => gallery.open(),
  toggleDebug: () => debug.toggle(),
  onClose: () => { previewRenderer = null; },
  testSound: () => { audio.unlock(); audio.play(S.alertSound, 1, S.alertSoundOn ? S.alertVolume : 0); },
  testRobotSound: () => { audio.unlock(); audio.sfx(ROBOT_SOUNDS[Math.floor(Math.random() * ROBOT_SOUNDS.length)], S.robotSounds ? S.robotVolume : 0); },
  openHistory: () => openHistory(),
  openOnboarding: () => onboarding.open(),
  canInstall,
  install: () => void promptInstall(),
});
document.body.append(panel.el);

// ---------- Focus / Study Mode ----------
const history = new HistoryStore(safeLocalStorage());
const focus = new FocusMode({
  store, behavior, engine, history, audio,
  ensureCamera: () => cameraForFocus(),
  releaseCamera: () => { if (!S.cameraAlwaysOn) void setCamera(false, false); },
  openFocusSettings: () => openSettings(true),
  openHistory: () => openHistory(),
  onChange: () => {
    bar.build();
    behavior.playfulness = playfulness();
    if (game && focus.active) runGame(game.stop()); // studying beats playing
  },
});
document.body.append(...focus.elements);

const historyView = new HistoryView(history, () => S, () => focus.openStart());
document.body.append(historyView.el);
function openHistory() {
  if (gallery.isOpen) gallery.close();
  bar.hide();
  historyView.open();
}

const onboarding = new Onboarding({
  storage: safeLocalStorage(),
  enableMotion: async () => { store.set({ motionReactions: true }); await setMotion(true); return motionSensor.status !== 'denied'; },
  onClose: () => {},
});
document.body.append(onboarding.el);

const playSheet = new PlaySheet();
document.body.append(playSheet.el);
const bubble = new SpeechBubble();
document.body.append(bubble.el);

/** a full-screen panel is open: the robot ignores gestures and shortcut keys */
const overlayOpen = () => gallery.isOpen || focus.panelOpen || historyView.isOpen || onboarding.isOpen || playSheet.isOpen;

/** calmer idle mischief while studying */
const playfulness = () => (focus.active ? Math.min(S.playfulness, 1) : S.playfulness) as Settings['playfulness'];

const bar = new ControlBar({
  startStudy: () => focus.openStart(),
  settings: () => openSettings(),
  history: () => openHistory(),
  play: () => openPlay(),
  layout: () => cycleLayout(1),
  fullscreen: async () => {
    if (!fullscreenSupported() || !(await toggleFullscreen())) toast(t().noFullscreen, { once: 'nofs' });
  },
  togglePause: () => focus.togglePause(),
  finish: () => focus.finish(),
  session: () => ({ active: focus.active, paused: focus.paused, inBreak: focus.inBreak }),
  soundOn: () => S.soundOn,
  toggleSound: () => {
    audio.unlock();
    store.set({ soundOn: !S.soundOn });
    toast(S.soundOn ? '🔊 ' + t().soundBtnOn : '🔇 ' + t().soundBtnOff, { ms: 1500 });
    if (S.soundOn && S.robotSounds) audio.sfx('chirp', S.robotVolume);
  },
});
document.body.append(bar.el);

const debug = new DebugOverlay();
document.body.append(debug.el);

const battEl = document.createElement('div');
battEl.id = 'batt';
battEl.style.display = 'none';
document.body.append(battEl);

function openSettings(atFocus = false) {
  if (gallery.isOpen) gallery.close();
  bar.hide();
  if (atFocus) panel.openAtFocus(); else panel.open();
  const pctx = panel.preview.getContext('2d', { alpha: false });
  previewRenderer = pctx ? new EyeRenderer(pctx, browserLayerFactory) : null;
}

function cycleLayout(dir: number) {
  const i = LAYOUT_MODES.indexOf(S.layout);
  const next = LAYOUT_MODES[(i + dir + LAYOUT_MODES.length) % LAYOUT_MODES.length];
  store.set({ layout: next });
  behavior.request('reaction', 'curious', 700);
  toast(t().layoutNames[next], { ms: 1500 });
}

// ---------- settings → visuals ----------
function applySettings() {
  setLang(S.uiLang);
  document.documentElement.lang = S.uiLang;
  const [r, g, b] = hexToRgb(S.eyeColor);
  const root = document.documentElement.style;
  root.setProperty('--accent', S.eyeColor);
  root.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  root.setProperty('--bg', S.bgColor);
  document.documentElement.style.background = S.bgColor;
  document.body.style.background = S.bgColor;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', S.bgColor);
  behavior.playfulness = playfulness();
  audio.muted = !S.soundOn;
  resize();
}

store.subscribe((s, prev) => {
  S = s;
  if (s.uiLang !== prev.uiLang) bar.build();
  if (s.micEnabled !== prev.micEnabled) void setMic(s.micEnabled, true);
  if (s.motionReactions !== prev.motionReactions) void setMotion(s.motionReactions);
  if (s.cameraAlwaysOn !== prev.cameraAlwaysOn) void setCamera(s.cameraAlwaysOn, true);
  if (!s.touchReactions) behavior.setExternalGaze(null);
  applySettings();
});

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  layout = computeLayout(w, h, S.layout, S.eyeSize);
  behavior.clockGaze = layout.clockGaze;
  lastClock = 0;
}
window.addEventListener('resize', resize);

let lastAngle = screenAngle();
function onOrientation() {
  setTimeout(resize, 200);
  const a = screenAngle();
  if (a === lastAngle) return;
  lastAngle = a;
  motion.resetBaseline();
  if (!gallery.isOpen) reactions.orientationChanged(performance.now());
}
window.addEventListener('orientationchange', onOrientation);
try { screen.orientation?.addEventListener('change', onOrientation); } catch { /* old browsers */ }

// ---------- touch ----------
let firstInteraction = true;

function onFirstInteraction() {
  if (!firstInteraction) return;
  firstInteraction = false;
  if (!isStandalone() && fullscreenSupported()) void enterFullscreen();
  void wakeLock.enable().then((st) => {
    if (st === 'insecure') toast(t().wakeLockInsecure, { once: 'wl' });
    else if (st === 'unsupported' || st === 'failed') toast(t().noWakeLock, { once: 'wl' });
  });
  // iOS-style permission prompts need a gesture; harmless elsewhere
  if (S.motionReactions && motionSensor.status !== 'ok') void setMotion(true);
  mic.resume();
  audio.unlock(); // browsers allow sound only after a tap
}

const touch = new TouchInterpreter(onGesture, () => ({ w: innerWidth, h: innerHeight }));

function onGesture(g: TouchGesture) {
  const now = performance.now();
  switch (g.type) {
    case 'corner':
      if (bar.visible) bar.hide(); else bar.show();
      return;
    case 'twoFingerTap':
      bar.show();
      return;
    case 'swipe':
      if (overlayOpen()) return;
      if (g.dir === 'left' || g.dir === 'right') focus.openStart(); // gesture shortcut: start studying
      else cycleLayout(g.dir === 'up' ? 1 : -1);
      return;
  }
  if (overlayOpen()) return;
  if ((g.type === 'tap' || g.type === 'doubleTap') && bar.visible) { bar.hide(); return; }
  // the robot asked to play and got tapped: yes!
  if ((g.type === 'tap' || g.type === 'doubleTap') && !game && playAllowed()) {
    const kind = inviter.accept(now);
    if (kind) { reactions.interaction(now); void startGame(kind); return; }
  }
  if (!S.touchReactions) { reactions.interaction(now); return; }
  reactions.touch(g, now);
}

canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  touch.pointerDown(e.pointerId, e.clientX, e.clientY, performance.now());
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && e.buttons === 0) return; // hover is not a touch
  touch.pointerMove(e.pointerId, e.clientX, e.clientY, performance.now());
});
canvas.addEventListener('pointerup', (e) => {
  onFirstInteraction();
  touch.pointerUp(e.pointerId, e.clientX, e.clientY, performance.now());
});
canvas.addEventListener('pointercancel', (e) => touch.pointerCancel(e.pointerId));
// safety: if the "finger up" never arrives (capture lost, app switched), end the touch
canvas.addEventListener('lostpointercapture', (e) => touch.pointerCancel(e.pointerId));
window.addEventListener('blur', () => touch.cancelAll());
document.addEventListener('visibilitychange', () => { if (document.hidden) touch.cancelAll(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- motion ----------
const motion = new MotionAnalyzer((ev) => {
  if (!S.motionReactions || gallery.isOpen) return;
  reactions.motion(ev, performance.now());
});
const motionSensor = new MotionSensor((s) => motion.push(s, screenAngle()));
const isTouchDevice = (navigator.maxTouchPoints ?? 0) > 0;

async function setMotion(on: boolean) {
  if (!on) { motionSensor.stop(); engine.setLean(0, 0); return; }
  const st = await motionSensor.start();
  if (st === 'denied') toast(t().motionDenied, { once: 'motion' });
  else if (st === 'unsupported' && isTouchDevice) toast(t().noMotion, { once: 'motion' });
  else if (isTouchDevice) {
    // API exists but some devices never deliver events
    setTimeout(() => {
      if (S.motionReactions && motionSensor.status !== 'ok') toast(t().noMotion, { once: 'motion' });
    }, 5000);
  }
}

// ---------- battery ----------
const battery = new BatteryModel((ev) => {
  if (S.batteryReactions) reactions.battery(ev);
});
let batteryStatus: SensorStatus = 'waiting';
void watchBattery((level, charging) => battery.update(level, charging)).then((st) => { batteryStatus = st; });

// ---------- light ----------
const light = new LightModel();
const lightStatus = watchAmbientLight((lux) => light.pushLux(performance.now(), lux));

// ---------- microphone (level only, default off) ----------
const sound = new SoundAnalyzer((ev) => {
  if (!gallery.isOpen) reactions.sound(ev, performance.now());
});
const mic = new MicMeter((tm, db) => sound.push(tm, db));

async function setMic(on: boolean, userAction: boolean) {
  if (!on) { mic.stop(); return; }
  const st = await mic.start();
  const L = t();
  if (st === 'ok') { if (userAction) toast(L.micOn); return; }
  toast(st === 'insecure' ? L.micInsecure : st === 'unsupported' ? L.micUnsupported : L.micDenied);
  store.set({ micEnabled: false });
}

// ---------- camera (on-device vision, numbers only) ----------
const presence = new PresenceTracker((present, now) => {
  if (gallery.isOpen) return;
  // while studying, Focus Mode does its own "welcome back"
  if (present) { if (focus.active) reactions.lastSeen = now; else reactions.userAppeared(now); }
  else reactions.userLeft();
});
/** last phone-detector run (for the debug overlay) */
const lastPhone = { checked: -1, score: null as number | null };
const vision = new VisionService((r) => {
  light.pushCamera(r.t, r.brightness);
  if (r.phone !== undefined) { lastPhone.checked = r.t; lastPhone.score = r.phone?.score ?? null; }
  presence.push(r);
  if (presence.present && r.face && !gallery.isOpen) reactions.face(r.face, r.t);
  focus.pushVision(r);
  onPlayVision(r);
});

/** Focus Mode turns the camera on even when "camera always on" is off */
async function cameraForFocus(): Promise<boolean> {
  if (vision.status === 'running') return true;
  const st = await vision.start();
  if (st === 'running') { reactions.cameraOn(performance.now()); return true; }
  const L = t();
  if (st !== 'off') toast(st === 'insecure' ? L.cameraInsecure : st === 'unsupported' ? L.cameraUnsupported : st === 'denied' ? L.cameraDenied : L.cameraError);
  return false;
}

async function setCamera(on: boolean, userAction: boolean) {
  if (!on) {
    vision.stop(); presence.reset(); reactions.cameraOff(); lastPhone.checked = -1; play.reset();
    if (game) runGame(game.stop());
    return;
  }
  const L = t();
  if (userAction) toast(L.cameraLoading, { ms: 4000 });
  const st = await vision.start();
  if (st === 'running') { reactions.cameraOn(performance.now()); if (userAction) toast(L.cameraOn); return; }
  if (st === 'off') return; // turned off again while loading
  toast(st === 'insecure' ? L.cameraInsecure : st === 'unsupported' ? L.cameraUnsupported : st === 'denied' ? L.cameraDenied : L.cameraError);
  store.set({ cameraAlwaysOn: false });
}

// ---------- play: copy faces and hand signs, little games, "I'm bored" ----------
const play = new PlayGestures();
const inviter = new BoredInviter();
let game: Game | null = null;
/** the camera was switched on only for the game: switch it off afterwards */
let gameCamera = false;
let lastReply = -Infinity;
/** last hand-model run (debug overlay) */
let lastHand: VisionResult['hand'] & object | null = null;
let lastHandT = -1;

/** the robot may answer faces and hand signs right now */
const playAllowed = () => S.playReactions && !focus.active && !panel.isOpen && !overlayOpen() && !reactions.isFaceDown && !gallery.isOpen;

function onPlayVision(r: VisionResult) {
  if (r.hand !== undefined) { lastHandT = r.t; lastHand = r.hand ?? null; }
  const gs = play.push(r);
  if (game) {
    for (const g of gs) runGame(game?.gesture(g, r.t) ?? []);
    if (game) runGame(game.face(r.face, r.t));
    return;
  }
  playGestures(gs, r.t);
}

function playGestures(gs: PlayGesture[], now: number) {
  if (!gs.length || !playAllowed()) return;
  // an answer to "I'm bored, play with me?"
  for (const g of gs) {
    const kind = inviter.answer(g, now);
    if (kind) { reactions.interaction(now); void startGame(kind); return; }
  }
  reactions.interaction(now);
  inviter.interacted();
  if (now - lastReply < GESTURE_CONFIG.replyGapMs) return;
  lastReply = now;
  const reply = PLAY_REPLIES[gs[0]];
  behavior.play(reply.steps);
  bubble.show(pickLine(reply.say));
  // its sound now (the frame loop's gaps would often swallow it)
  const k = reply.steps[0].expr ? EXPRESSION_SOUNDS[reply.steps[0].expr] : undefined;
  if (k && S.robotSounds) { cues.played(k, now); audio.sfx(k, robotVolume()); }
}

function runGame(cmds: GameCmd[]) {
  for (const c of cmds) {
    if (c.type === 'say') bubble.show(c.text, c.ms);
    else if (c.type === 'play') behavior.play(c.steps);
    else if (c.type === 'hold') { if (c.expr) behavior.request('reaction', c.expr, 60_000); else behavior.clear('reaction'); }
    else if (c.type === 'win') audio.sfx('tada', S.robotSounds ? robotVolume() : 0);
    else if (c.type === 'end') endGame();
  }
}

async function startGame(kind: GameKind) {
  if (focus.active) return;
  if (game) runGame(game.stop());
  if (vision.status !== 'running') {
    toast(t().cameraLoading, { ms: 4000 });
    if (!(await cameraForFocus())) { toast(t().playNeedsCamera, { ms: 3000 }); return; }
    gameCamera = !S.cameraAlwaysOn;
  }
  if (focus.active) return; // a study session started while the camera was loading
  play.reset();
  inviter.interacted();
  game = new Game(kind, { hands: vision.info.hands });
  vision.maxFps = kind === 'stare' ? VISION_CONFIG.faceFps : vision.maxFps;
  runGame(game.start(performance.now()));
}

function robotVolume() {
  return S.robotVolume * (effectiveBrightness(S, new Date().getHours(), light.dark).night ? ROBOT_SOUND_CONFIG.nightVolume : 1);
}

function endGame() {
  game = null;
  bubble.hide();
  lastReply = performance.now();
  reactions.interaction(performance.now());
  if (gameCamera) {
    gameCamera = false;
    if (!S.cameraAlwaysOn && !focus.active) void setCamera(false, false);
  }
}

function openPlay() {
  if (gallery.isOpen) gallery.close();
  bar.hide();
  playSheet.open(game?.kind ?? null, (k) => void startGame(k), () => { if (game) runGame(game.stop()); });
}

// ---------- keyboard (desktop testing) ----------
const QUICK: ExpressionName[] = ['neutral', 'happy', 'love', 'surprised', 'angry', 'sad', 'sleepy', 'dizzy', 'skeptical', 'excited'];
let cycleIdx = 0;
const simTilt = { x: 0, y: 0 };
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (onboarding.isOpen) onboarding.close();
    else if (historyView.isOpen) historyView.close();
    else if (focus.sheet.isOpen) focus.sheet.close();
    else if (playSheet.isOpen) playSheet.close();
    else if (game) runGame(game.stop());
    else if (panel.isOpen) panel.close();
    else if (gallery.isOpen) gallery.close();
    else bar.hide();
    return;
  }
  if (panel.isOpen || overlayOpen()) return;
  const now = performance.now();
  // dev: simulate what the camera would see during a session
  if (import.meta.env.DEV && focus.active) {
    const sim: Record<string, FocusState> = { a: 'away', j: 'lookingAway', h: 'onPhone', z: 'drowsy', w: 'idle' };
    if (sim[k]) { focus.simulate(sim[k]); e.preventDefault(); return; }
    if (k === 't') { focus.devAdvance(5 * 60_000); e.preventDefault(); return; }
  }
  if (k === 'f') { if (focus.active) focus.finish(); else void focus.start(S.focusType); e.preventDefault(); return; }
  if (/^[0-9]$/.test(k)) {
    const n = k === '0' ? 9 : Number(k) - 1;
    behavior.request('reaction', QUICK[n], 3000);
  } else if (k === '[' || k === ']') {
    cycleIdx = (cycleIdx + (k === ']' ? 1 : -1) + EXPRESSION_NAMES.length) % EXPRESSION_NAMES.length;
    const name = EXPRESSION_NAMES[cycleIdx];
    behavior.request('reaction', name, 3000);
    toast(name, { ms: 1200 });
  } else if (k === 'g') gallery.toggle();
  else if (k === 'l') cycleLayout(1);
  else if (k === 'i') openHistory();
  else if (k === 'y') openPlay();
  else if (k === 'd') debug.toggle();
  else if (k === ',') openSettings();
  else if (k === 'b') engine.blink();
  else if (k === 's') reactions.motion({ type: 'shake', strong: e.shiftKey }, now); // Shift+S = strong shake
  else if (k === 'k') reactions.motion({ type: 'knock' }, now);
  else if (k === 'u') reactions.motion({ type: 'pickup' }, now);
  else if (k === 'v') reactions.motion({ type: reactions.isFaceDown ? 'faceDownEnd' : 'faceDown' }, now);
  else if (k === 'c') reactions.sound({ type: 'clap' }, now);
  else if (k === 'n') reactions.sound({ type: 'loud' }, now);
  else if (k === 'o') reactions.orientationChanged(now);
  else if (k === 'p') reactions.battery({ type: 'plugged' });
  else if (k === 'arrowleft') simTilt.x = -1;
  else if (k === 'arrowright') simTilt.x = 1;
  else if (k === 'arrowup') simTilt.y = -1;
  else if (k === 'arrowdown') simTilt.y = 1;
  else return;
  e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'arrowright') simTilt.x = 0;
  if (k === 'arrowup' || k === 'arrowdown') simTilt.y = 0;
});

// ---------- mood (once a second) ----------
function updateMood(now: number, date: Date) {
  light.expire(now);
  const batteryLow = S.batteryReactions && battery.low;
  updateBatteryBadge(batteryLow);
  // camera analyses: full rate while studying, fewer otherwise
  // (the staring contest needs every blink)
  vision.maxFps = focus.active || game?.kind === 'stare' ? VISION_CONFIG.faceFps : economy() ? VISION_CONFIG.economyFps : VISION_CONFIG.idleFps;
  // bored and someone is there: ask to play
  const camOn = vision.status === 'running';
  const night = effectiveBrightness(S, date.getHours(), light.dark).night;
  const invite = inviter.update(now, {
    present: camOn && presence.present,
    idleMs: now - reactions.lastInteraction,
    allowed: playAllowed() && !game && !night && !bar.visible,
    hands: vision.info.hands,
  });
  if (invite) runGame(invite);
  const studyMood = focus.mood;
  if (studyMood) { behavior.baseMood = studyMood; return; }
  // camera on: a face in front of the robot counts as "someone is here"
  const camera = vision.status === 'running' || vision.status === 'paused';
  const seen = camera ? (presence.present ? now : reactions.lastSeen) : -Infinity;
  const sinceInteractionMs = now - Math.max(reactions.lastInteraction, seen);
  const nobodyMs = camera ? sinceInteractionMs : undefined;
  behavior.baseMood = S.timeMood
    ? computeMood({ hour: date.getHours(), sinceInteractionMs, batteryLow, dark: light.dark, nobodyMs })
    // time-of-day mood off: only battery and "nobody around" count
    : computeMood({ hour: 12, sinceInteractionMs: 0, batteryLow, dark: null, nobodyMs });
}

function updateBatteryBadge(batteryLow: boolean) {
  if (batteryLow && battery.level !== null) {
    battEl.style.display = '';
    battEl.textContent = `🔋 ${Math.round(battery.level * 100)}%`;
  } else battEl.style.display = 'none';
}

// ---------- main loop ----------
let last = performance.now();
let lastMood = 0;
let frames = 0;
let fpsT = last;
let renderFps = 0;
let lastDebugText = 0;
const limiter = new FrameLimiter();
const cues = new SoundCues();
let lastExpr = '';
const quality = new QualityGovernor();

/** battery saver: low battery and not charging, or lying face down */
function economy() {
  const low = battery.level !== null && battery.level <= QUALITY_CONFIG.economyBatteryLevel && !battery.charging;
  return low || reactions.isFaceDown;
}

function frame(now: number) {
  const eco = economy();
  // frame cap (120 Hz screens draw at most 60 fps; 30 in battery saver)
  if (!limiter.shouldDraw(now, quality.targetFps(eco))) { requestAnimationFrame(frame); return; }
  const dt = (now - last) / 1000;
  last = now;
  quality.frame(now, dt * 1000, eco);
  const date = new Date();

  touch.tick(now);
  reactions.update(now);
  // hand signs only when someone may play (the hand model costs time)
  vision.wantHands = !focus.active && (S.playReactions || game !== null);
  if (game) {
    // (the Play sheet itself may stay open over a running game: it can stop it)
    if (focus.active || panel.isOpen || gallery.isOpen || focus.panelOpen || historyView.isOpen || onboarding.isOpen) runGame(game.stop());
    else runGame(game.update(now));
  }
  if (now - lastMood > 1000) { lastMood = now; updateMood(now, date); }

  // eyes follow the user's face (a finger on the screen wins)
  presence.update(now);
  if (!touch.holding) {
    behavior.setExternalGaze(vision.status === 'running' && presence.present ? presence.gaze : null);
  }

  const lean = simTilt.x || simTilt.y ? simTilt : S.motionReactions && motionSensor.status === 'ok' ? motion.tilt : { x: 0, y: 0 };
  engine.setLean(lean.x, lean.y);

  behavior.update(now);
  engine.update(dt);

  const bright = effectiveBrightness(S, date.getHours(), light.dark);
  const faceDown = reactions.isFaceDown;
  const brightness = faceDown ? bright.value * 0.25 : bright.value;
  const off = drift.update(now, S.burnInDrift);
  // robot sounds: when the face changes because of something the user did (not while studying)
  const ex = engine.expressionName;
  if (ex !== lastExpr) {
    lastExpr = ex;
    const layer = behavior.activeLayer;
    if (S.robotSounds && !focus.active && !gallery.isOpen && !panel.isOpen && (layer === 'reaction' || layer === 'sensor')) {
      const k = cues.next(ex, now);
      if (k) audio.sfx(k, S.robotVolume * (bright.night ? ROBOT_SOUND_CONFIG.nightVolume : 1));
    }
  }

  const opts = { eyeColor: S.eyeColor, bgColor: S.bgColor, glow: S.glow && !faceDown && quality.glowScale > 0, glowStrength: S.glowStrength * quality.glowScale, brightness };

  if (panel.isOpen && previewRenderer) {
    const pc = panel.preview;
    const w = Math.round(pc.clientWidth * dpr);
    const h = Math.round(pc.clientHeight * dpr);
    if (pc.width !== w || pc.height !== h) { pc.width = w; pc.height = h; }
    const unit = Math.min(h * 0.42, (w * 0.86) / 2.4) * S.eyeSize;
    previewRenderer.draw(engine.output, engine.fx, { width: w, height: h, cx: w / 2, cy: h / 2, unit }, opts);
  } else {
    renderer.draw(engine.output, engine.fx, {
      width: canvas.width,
      height: canvas.height,
      cx: (layout.eyeCx + off.x) * dpr,
      cy: (layout.eyeCy + off.y) * dpr,
      unit: layout.unit * dpr,
    }, opts);
  }

  focus.update(now, layout, off, brightness, date);
  if (bubble.visible) {
    if (focus.active || panel.isOpen || overlayOpen()) bubble.hide();
    else bubble.place(layout, off, brightness);
  }
  if (now - lastClock > 200) {
    lastClock = now;
    // face-down = minimal screen; while studying the Focus Mode display has its own small clock
    const hideClock = faceDown || focus.active;
    clock.update(date, S, hideClock ? { ...layout, clock: { ...layout.clock, show: false } } : layout, off, brightness);
  }

  frames++;
  if (now - fpsT >= 1000) {
    renderFps = Math.round((frames * 1000) / (now - fpsT));
    frames = 0;
    fpsT = now;
  }
  if (debug.visible) {
    debug.draw(now, vision, S.eyeColor);
    if (now - lastDebugText >= 250) { lastDebugText = now; debug.setText(debugText(renderFps, bright.night)); }
  }

  requestAnimationFrame(frame);
}

function debugText(fps: number, night: boolean) {
  const now = performance.now();
  const f = (v: number, d = 1) => v.toFixed(d);
  const g = motion.gravity;
  return [
    `${fps} fps  quality: tier ${quality.tier}  cap ${quality.targetFps(economy())} fps${economy() ? ' (battery saver)' : ''}`,
    `expr: ${engine.expressionName}  layer: ${behavior.activeLayer ?? 'mood'}  mood: ${behavior.baseMood}`,
    `motion: ${motionSensor.status}  g=(${f(g.x)}, ${f(g.y)}, ${f(g.z)})  lin=${f(motion.linear, 2)}`,
    `tilt: (${f(motion.tilt.x, 2)}, ${f(motion.tilt.y, 2)})  angle: ${screenAngle()}  faceDown: ${reactions.isFaceDown}`,
    `battery: ${batteryStatus} ${battery.level !== null ? Math.round(battery.level * 100) + '%' : '-'} ${battery.charging ? '⚡' : ''}`,
    `light: ${lightStatus} src=${light.source} val=${light.value === null ? '-' : f(light.value)} dark=${light.dark}  night=${night}`,
    `mic: ${mic.status} level=${f(sound.level)}dB bg=${f(sound.background)}dB`,
    `camera: ${vision.status} ${vision.info.backend}/${vision.info.delegate} ${f(vision.fps)}fps ${f(vision.inferMs, 0)}ms` +
      (vision.info.phoneError ? `  phone model: ${vision.info.phoneError}` : ''),
    faceLine(),
    `phone: ${lastPhone.checked < 0 ? '-' : lastPhone.score === null ? 'none' : f(lastPhone.score, 2)}` +
      (lastPhone.checked < 0 ? '' : `  (checked ${f((now - lastPhone.checked) / 1000)}s ago)`),
    handLine(),
    `presence: ${presence.present} gaze=(${f(presence.gaze.x, 2)}, ${f(presence.gaze.y, 2)})  close: ${reactions.isClose}  smiling: ${reactions.isSmiling}`,

    focus.debugText(now),
    `idle: ${Math.round((now - reactions.lastInteraction) / 1000)}s  nobody: ${vision.status === 'running' && !presence.present ? Math.round((now - reactions.lastSeen) / 1000) + 's' : '-'}`,
  ].join('\n');

  function handLine() {
    const info = vision.info;
    const hs = !info.hands ? `off${info.handError ? ' (' + info.handError + ')' : ''}`
      : lastHandT < 0 ? '-' : !lastHand ? 'none' : `${lastHand.sign} ${f(lastHand.score, 2)} size=${f(lastHand.size, 2)}`;
    return `hand: ${hs}${lastHandT >= 0 ? `  (${f((now - lastHandT) / 1000)}s ago)` : ''}  game: ${game ? game.kind + ' ' + game.score + '/' + game.round : '-'}` +
      `  invite: ${inviter.offer ? inviter.offer.game + '→' + inviter.offer.answer : '-'}`;
  }

  function faceLine() {
    const fc = vision.status === 'running' ? vision.last?.face : null;
    if (!fc) return 'face: -';
    return `face: w=${f(fc.w, 2)} yaw=${f(fc.yaw, 0)}° pitch=${f(fc.pitch, 0)}° roll=${f(fc.roll, 0)}°` +
      `  eyesClosed=${f(fc.eyesClosed, 2)} smile=${f(fc.smile, 2)} lookDown=${f(fc.lookDown ?? 0, 2)}${facingScreen(fc) ? ' (looking at screen)' : ''}`;
  }
}

applySettings();
behavior.start(performance.now());
requestAnimationFrame(frame);
if (S.motionReactions) void setMotion(true);
if (S.micEnabled) void setMic(true, false);
if (S.cameraAlwaysOn) void setCamera(true, false);

// offline + install; a new version switches in only when no session or panel is open
initPwa({ canReload: () => !focus.active && focus.stage === 'idle' && !panel.isOpen && !overlayOpen() });
const updated = justUpdated();
if (updated) setTimeout(() => toast(t().updated, { ms: 4000 }), 800);
// first run: short introduction; afterwards the usual corner-tap hint
if (onboarding.needed && !location.hash) onboarding.open();
else if (!updated) setTimeout(() => toast(t().hint, { once: 'hint', ms: 6000 }), 1500);

// Dev only: expose internals for automated browser checks.
if (import.meta.env.DEV) Object.assign(window, { __robo: { engine, behavior, reactions, touch, bar, vision, store, presence, focus, history, historyView, onboarding, audio,
  play: { gestures: (gs: PlayGesture[]) => { const n = performance.now(); if (game) for (const g of gs) runGame(game?.gesture(g, n) ?? []); else playGestures(gs, n); }, startGame, stopGame: () => game && runGame(game.stop()), get game() { return game; }, inviter, bubble, openPlay } } });

// Dev shortcuts: open with #settings or #gallery in the URL.
if (location.hash === '#settings') openSettings();
if (location.hash === '#gallery') gallery.open();
if (location.hash === '#history') openHistory();
if (location.hash === '#onboarding') onboarding.open();
