// All tunable numbers live here so they are easy to adjust on the real tablet.

export const EYE_CONFIG = {
  springStiffness: 170,
  /** < 1 gives a little overshoot (lively), 1 = no overshoot */
  springDampingRatio: 0.72,
  gazeStiffness: 260,
  blinkMs: 170,
  blinkSlowMs: 420,
  /** gaze -1..1 → offset in eye units */
  gazeRangeX: 0.55,
  gazeRangeY: 0.38,
};

export const IDLE_CONFIG = {
  blinkMinMs: 2000,
  blinkMaxMs: 6000,
  doubleBlinkChance: 0.2,
  saccadeMinMs: 1200,
  saccadeMaxMs: 4200,
  saccadeRangeX: 0.38,
  saccadeRangeY: 0.22,
  centerReturnChance: 0.35,
  /** mischief interval (ms) at playfulness 1; divided by playfulness level */
  mischiefMinMs: 40000,
  mischiefMaxMs: 90000,
};

export const RENDER_CONFIG = {
  /** glow blur radius (fraction of the eye height) at strength 1 */
  glowRadius: 0.14,
  /** never let the glow spread beyond this many device pixels */
  glowMaxPx: 90,
};

export const QUALITY_CONFIG = {
  /** frame cap: the Pad 5 screen runs at 120 Hz, the eyes never need more than 60 fps */
  maxFps: 60,
  /** battery saver cap (low battery and not charging, or lying face down) */
  economyFps: 30,
  /** at or below this battery level (0–1) and not charging → battery saver */
  economyBatteryLevel: 0.2,
  /** measure the frame rate over windows of this length */
  windowMs: 2000,
  /** a window below this share of the target rate counts as "slow" */
  slowShare: 0.83,
  /** a window at or above this share counts as "good" */
  goodShare: 0.95,
  /** slow windows in a row before quality is lowered one step */
  downWindows: 2,
  /** good windows in a row before trying one step higher (doubles after each drop, up to maxUpWindows) */
  upWindows: 15,
  maxUpWindows: 240,
  /** frames longer than this (tab switch, debugger) are ignored */
  ignoreFrameMs: 250,
  /** tier 1: glow strength multiplier (a smaller blur is much cheaper) */
  tier1Glow: 0.5,
};

export const ROBOT_SOUND_CONFIG = {
  /** at least this long between two robot sounds */
  minGapMs: 1200,
  /** the same sound not again within … */
  sameGapMs: 4000,
  /** robot sounds are quieter in night mode */
  nightVolume: 0.5,
};

export const DRIFT_CONFIG = {
  /** maximum drift from the centre, CSS pixels */
  maxPx: 10,
  /** pick a new drift target every … */
  intervalMs: 3 * 60 * 1000,
  /** how long the move to the new target takes */
  moveMs: 40 * 1000,
};

export const NIGHT_CONFIG = {
  /** auto night mode hours (local time): from … to */
  startHour: 22,
  endHour: 6,
};

export const TOUCH_CONFIG = {
  /** max movement (CSS px) for something to count as a tap */
  tapMovePx: 18,
  tapMaxMs: 320,
  /** wait this long after a tap to see if a second one follows */
  doubleTapMs: 280,
  /** hold still this long → long press (petting starts) */
  longPressMs: 550,
  /** finger faster than this (px/s) = dragging, slower = stroking/petting */
  petMaxSpeed: 900,
  /** petting this long (s) → love eyes */
  loveAfterSec: 3,
  /** taps closer together than this form one "poking" burst */
  pokeGapMs: 900,
  annoyedAt: 3,
  angryAt: 5,
  ignoreAt: 7,
  /** how long the robot sulks ("I'm ignoring you") */
  ignoreMs: 5000,
  swipeMaxMs: 450,
};

export const MOTION_CONFIG = {
  /** linear acceleration (m/s²) that counts as a shake peak */
  shakePeak: 11,
  /** peaks needed within shakeWindowMs */
  shakePeaks: 3,
  shakeWindowMs: 1000,
  /** strong shake: peaks above this → longer dizzy */
  strongShakePeak: 22,
  /** small sharp spike after stillness = knock on the table */
  knockMin: 1.6,
  knockMax: 9,
  knockSettleMs: 250,
  /** "still" means linear acceleration below this */
  stillLevel: 0.45,
  stillForPickupMs: 3000,
  pickupLevel: 1.4,
  pickupSustainMs: 300,
  /** device z gravity (m/s²) beyond which it's lying flat */
  flatZ: 8.8,
  faceDownMs: 2000,
  flatLongMs: 60000,
  /** gravity baseline follows slowly so normal desk angle = no tilt */
  tiltBaselineSec: 8,
  /** gravity change (fraction of g) for full eye roll */
  tiltFull: 0.45,
  /** ignore sensor events closer than this (ms) */
  minIntervalMs: 15,
};

export const LIGHT_CONFIG = {
  /** lux below this → dark room */
  darkLux: 8,
  brightLux: 25,
  /** camera brightness (0..1) thresholds, used in Phase 3 */
  darkCam: 0.12,
  brightCam: 0.22,
  /** a reading must persist this long before switching */
  holdMs: 10000,
};

export const SOUND_CONFIG = {
  /** analyse audio level this often */
  intervalMs: 50,
  /** sudden loud: dB above the running background AND above absolute floor */
  loudJumpDb: 22,
  loudMinDb: -28,
  /** clap: very short peak that drops back quickly */
  clapMaxMs: 160,
  clapJumpDb: 18,
  /** noisy room: level above this for noisyForMs */
  noisyDb: -32,
  noisyForMs: 60000,
  cooldownMs: 2500,
};

export const BATTERY_CONFIG = {
  low: 0.15,
  /** level must recover above this to clear "low" (hysteresis) */
  lowClear: 0.2,
};

export const MOOD_CONFIG = {
  /** no interaction this long → bored */
  boredAfterMs: 15 * 60 * 1000,
  /** late night: sleepy after this long without interaction */
  nightSleepyAfterMs: 5 * 60 * 1000,
  /** late night: falls asleep after this long */
  nightSleepAfterMs: 30 * 60 * 1000,
  /** hours considered "late night" (for mood) */
  lateStart: 23,
  lateEnd: 5,
  morningStart: 5,
  morningEnd: 10,
  /** active after midnight this long → gentle "rest" hint */
  restHintAfterMs: 60 * 60 * 1000,
};

export const VISION_CONFIG = {
  /** face analysis rate (frames per second); lowered automatically if the device is slow */
  faceFps: 8,
  minFps: 3,
  /** outside a study session (camera only for following the face): fewer analyses */
  idleFps: 6,
  /** battery saver */
  economyFps: 3,
  /** phone (object) detection interval */
  phoneIntervalMs: 1000,
  /** hand-sign model (wave, thumbs up…) at most this often (ms), only outside study sessions */
  handIntervalMs: 150,
  cameraWidth: 640,
  cameraHeight: 480,
  /** if inference takes more than this share of the frame interval, slow down */
  loadLimit: 0.5,
};

/** play: face gestures and hand signs the robot answers (blendshape scores 0..1) */
export const GESTURE_CONFIG = {
  /** the same gesture is answered at most this often */
  cooldownMs: 3000,
  /** at most one reply this often (one face can trigger several gestures at once) */
  replyGapMs: 1800,
  /** ভেংচি / funny face: scrunched nose or mouth pulled to one side */
  sillyOn: 0.45, sillyOff: 0.25, sillyHoldMs: 300,
  browsOn: 0.55, browsOff: 0.35, browsHoldMs: 300,
  /** wink: one eye closed this much while the other stays open (longer than a blink) */
  winkClosed: 0.6, winkOpen: 0.3, winkHoldMs: 280,
  /** MediaPipe's "left eye" is the user's left; the robot copies it on the same screen side */
  winkMirror: false,
  puffOn: 0.45, puffOff: 0.25, puffHoldMs: 400,
  kissOn: 0.6, kissOff: 0.4, kissHoldMs: 400,
  mouthOpenOn: 0.5, mouthOpenOff: 0.3, mouthOpenHoldMs: 350,
  /** mouth open this long = a yawn (yawns are catching!) */
  yawnHoldMs: 1800,
  laughSmile: 0.6, laughJaw: 0.3, laughHoldMs: 300,
  frownOn: 0.4, frownOff: 0.25, frownHoldMs: 600,
  /** nod / head shake: head turns back and forth at least this many degrees, twice, within the window */
  nodDeg: 6, shakeDeg: 9, swingWindowMs: 1600, swingCount: 2,
  /** hand signs: model score and hand frames in a row */
  handMinScore: 0.6, handFrames: 2,
  /** open palm held this long = "hi" */
  waveHoldMs: 450,
  /** open palm this big (close to the camera) = high five */
  highFiveSize: 0.38,
  /** peekaboo: hands this big hid the face, and the face came back within … */
  peekHandSize: 0.22, peekMaxMs: 8000, peekMinMs: 700,
};

/** games and "I'm bored, play with me!" */
export const GAME_CONFIG = {
  /** "Copy me": rounds, time per round, pause between rounds */
  copyRounds: 5,
  copyRoundMs: 10000,
  copyPauseMs: 1800,
  /** staring contest: the robot gives up (blinks) after a random time in this range */
  stareMinMs: 15000,
  stareMaxMs: 25000,
  /** eyes this closed in any frame = the user blinked */
  stareBlink: 0.5,
  /** no face this long during the staring contest = looked away */
  stareLostMs: 2500,
  /** someone is in front of the camera but has not played for this long → bored, invite */
  boredAfterMs: 90000,
  /** then invite again every … , at most this many times in a row */
  inviteEveryMs: 75000,
  maxInvites: 3,
  /** an invitation is answered by a wave / thumbs up within … */
  inviteAnswerMs: 15000,
};

export const PRESENCE_CONFIG = {
  /** consecutive face detections needed before "present" */
  appearFrames: 2,
  /** no face this long → "absent" (short gaps are just missed frames) */
  absentAfterMs: 1500,
  /** face position → gaze gain (1 = edge of camera image is full gaze) */
  gazeGainX: 1.6,
  gazeGainY: 1.3,
  /** smoothing time constant for the gaze (s) */
  gazeSmoothSec: 0.18,
  /** camera is beside the screen: shift the "straight ahead" point (−0.5…0.5 of image) */
  centerOffsetX: 0,
  centerOffsetY: 0.05,
  // ---- step (গ) reactions ----
  /** greet when someone appears after being away at least this long */
  greetAfterMs: 20000,
  /** face box wider than this share of the image = very close */
  closeWidth: 0.5,
  closeEndWidth: 0.42,
  closeHoldMs: 400,
  /** smile blendshape above this, held this long → smile back */
  smileOn: 0.55,
  smileOff: 0.3,
  smileHoldMs: 350,
  smileCooldownMs: 8000,
  /** nobody seen for this long → bored, then asleep (camera on only) */
  nobodyBoredMs: 2 * 60 * 1000,
  nobodySleepMs: 5 * 60 * 1000,
};

export const FOCUS_CONFIG = {
  // ---- calibration ----
  calibrationMs: 5000,
  /** faces needed for a usable baseline (else it keeps calibrating quietly in the background) */
  calibrationMinSamples: 8,
  /** the posture spread seen while calibrating widens the limits, but at most this much (deg) */
  calibrationMaxSpread: 15,

  // ---- head range around the baseline (degrees, "normal" sensitivity) ----
  yawLimit: 32,
  pitchUpLimit: 22,
  /** looking DOWN at a book or notebook is normal studying → generous */
  pitchDownLimit: 45,
  /** sign of "looking down" in our pitch numbers; flip to -1 if the debug overlay shows the opposite */
  pitchDownSign: 1,
  /** the face may vanish when the user looks far down at a notebook: wait this long before "away" */
  lostWhileDownMs: 90_000,
  /** "looking down" for the rule above = this share of pitchDownLimit */
  lostDownShare: 0.5,

  // ---- eyes closed / drowsy ----
  eyesClosedOn: 0.6,
  eyesClosedOff: 0.4,
  /** looking down makes the eye-blink scores rise: require more */
  eyesClosedWhenDown: 0.85,
  /** one closure this long = drowsy */
  drowsyClosedMs: 4000,
  /** or this many closures of drowsyBlinkMs+ within drowsyWindowMs */
  drowsyBlinkMs: 1500,
  drowsyEpisodes: 3,
  drowsyWindowMs: 60_000,
  /** after a burst of long blinks, count as drowsy for this long */
  drowsyHoldMs: 10_000,

  // ---- phone ----
  phoneMinScore: 0.45,
  /** consecutive phone checks (≈1/s) with / without a phone to switch */
  phoneOnChecks: 3,
  phoneOffChecks: 3,

  // ---- uncertain ----
  /** camera brightness below this = too dark to judge */
  darkBrightness: 0.08,
  /** face box closer than this to the image edge = partial face */
  edgeMargin: 0.01,
  /** no vision result for this long = camera stalled (freeze, don't punish) */
  stallMs: 5000,

  // ---- "not studying": facing the tablet screen with the eyes NOT looking down at a book ----
  // Absolute camera angles (not relative to the calibration), because the calibration may
  // have been done while just sitting. Reading a book on the desk = head and/or eyes down.
  /** face turned less than this left/right (deg) … */
  idleYawMax: 18,
  /** … and tilted up/down less than this (deg) … */
  idlePitchMax: 12,
  /** … and eyes looking down less than this (0..1 eyeLookDown) = looking at the screen */
  idleLookDownMax: 0.4,

  // ---- grace periods at "normal" sensitivity (away / looking away come from settings) ----
  gracePhoneMs: 5000,
  graceDrowsyMs: 5000,
  /** "just sitting, not studying": looking at the robot screen instead of the book this long */
  graceIdleMs: 30000,
  /** must look focused this long before counting as back */
  backToFocusMs: 1500,
  /** sensitivity: grace periods × graceScale, head limits × angleScale */
  graceScale: { relaxed: 1.6, normal: 1, strict: 0.6 },
  angleScale: { relaxed: 1.25, normal: 1, strict: 0.8 },

  // ---- phone question ----
  /** after "না, রাখছি": no alerts for this long while the phone is put away */
  phoneDownGraceMs: 30_000,

  // ---- encouragement ----
  encourageMinMs: 4 * 60_000,
  encourageMaxMs: 8 * 60_000,
  /** focused-time milestones (minutes); after the last one, every hour */
  milestonesMin: [15, 25, 45, 60, 90, 120, 150, 180, 240],
  /** a "personal best" only counts once the old best is at least this long */
  personalBestMinMs: 10 * 60_000,
  celebrateMs: 5000,
  /** update steps longer than this are treated as a hiccup, not counted */
  maxStepMs: 5000,
};

export const UI_CONFIG = {
  controlBarHideMs: 4000,
  /** corner hot-zone size as a fraction of the shorter screen side */
  cornerZone: 0.14,
  swipeMinPx: 60,
  toastMs: 8000,
  galleryStepMs: 2600,
};
