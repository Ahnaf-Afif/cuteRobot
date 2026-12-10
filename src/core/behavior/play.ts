// What the robot does when the user plays with it (face gestures, hand signs):
// a short scripted reaction plus a few words in a speech bubble (pure).
import { GESTURE_CONFIG } from '../../config';
import type { PlayGesture } from '../vision/gestures';
import type { Step } from './behavior';

export interface PlayReply {
  steps: Step[];
  /** speech-bubble lines; one is picked at random */
  say: string[];
}

const W = GESTURE_CONFIG.winkMirror;

export const PLAY_REPLIES: Record<PlayGesture, PlayReply> = {
  silly: { steps: [{ ms: 1500, expr: 'silly', impulse: 'wiggle' }, { ms: 500, expr: 'happy', blink: 'single' }], say: ['Bleh! 😜', 'Ha! Same to you! 😝', 'Pbbbt! 😜'] },
  browsUp: { steps: [{ ms: 500, expr: 'surprised', impulse: 'hop' }, { ms: 250, expr: 'neutral' }, { ms: 600, expr: 'surprised', impulse: 'hop' }], say: ['Ooh? 🤨', 'Eyebrow dance! 🕺'] },
  winkL: { steps: [{ ms: 1000, expr: W ? 'winkRight' : 'winkLeft' }, { ms: 300, expr: 'happy' }], say: ['😉', 'Wink wink! 😉'] },
  winkR: { steps: [{ ms: 1000, expr: W ? 'winkLeft' : 'winkRight' }, { ms: 300, expr: 'happy' }], say: ['😉', 'Wink wink! 😉'] },
  puff: { steps: [{ ms: 1300, expr: 'puffy' }, { ms: 500, expr: 'surprised', impulse: 'jolt' }], say: ['Puff puff! 🐡', 'Pop! 🎈'] },
  kiss: { steps: [{ ms: 1800, expr: 'love', impulse: 'bounce' }], say: ['Mwah! 💕', 'Aww 💖'] },
  mouthOpen: { steps: [{ ms: 1000, expr: 'surprised', impulse: 'hop' }], say: ['Wow! 😮', 'Whoa! 😲'] },
  yawn: { steps: [{ ms: 1900, expr: 'yawn' }, { ms: 600, expr: 'sleepy' }], say: ['Yaaawn… that’s catching! 🥱'] },
  laugh: { steps: [{ ms: 1600, expr: 'veryHappy', impulse: 'bounce' }, { ms: 400, expr: 'happy' }], say: ['Hahaha! 😆', 'Hehehe! 😄'] },
  frown: { steps: [{ ms: 1100, expr: 'sad' }, { ms: 900, expr: 'worried' }, { ms: 1300, expr: 'happy', impulse: 'hop' }], say: ['Don’t be sad… smile! 🙂', 'Cheer up! 🌈'] },
  nod: { steps: [{ ms: 1000, expr: 'happy', impulse: 'nod' }], say: ['Yes, yes! 😊', 'Mm-hmm! 👍'] },
  shake: { steps: [{ ms: 1000, expr: 'skeptical', impulse: 'shakeNo' }], say: ['No? 🙃', 'Nope, nope! 🙃'] },
  wave: { steps: [{ ms: 300, expr: 'surprised' }, { ms: 1500, expr: 'veryHappy', impulse: 'wiggle' }, { ms: 400, expr: 'happy' }], say: ['Hi! 👋', 'Hello! 👋', 'Hey there! 👋'] },
  highFive: { steps: [{ ms: 450, expr: 'excited', impulse: 'jolt' }, { ms: 900, expr: 'happy' }], say: ['High five! 🙌'] },
  thumbUp: { steps: [{ ms: 1500, expr: 'proud', impulse: 'bounce' }], say: ['Thanks! 👍', 'You too! 👍'] },
  thumbDown: { steps: [{ ms: 1500, expr: 'sad' }, { ms: 400, expr: 'neutral' }], say: ['Aww… 😢', 'Oh no… 😟'] },
  victory: { steps: [{ ms: 1500, expr: 'excited', impulse: 'hop' }], say: ['Yay! ✌️', 'Peace! ✌️'] },
  love: { steps: [{ ms: 1900, expr: 'love', impulse: 'bounce' }], say: ['Love you too! 💖'] },
  fist: { steps: [{ ms: 400, expr: 'surprised', impulse: 'jolt' }, { ms: 1000, expr: 'proud' }], say: ['Fist bump! 👊'] },
  pointUp: { steps: [{ ms: 1600, expr: 'curious', gaze: { x: 0, y: -1 } }], say: ['What’s up there? 👀'] },
  peekHide: { steps: [{ ms: 2500, expr: 'searching' }], say: ['Where did you go? 🙈'] },
  peekaboo: { steps: [{ ms: 400, expr: 'surprised', impulse: 'jolt' }, { ms: 1500, expr: 'veryHappy', impulse: 'bounce' }], say: ['Peekaboo! 😆', 'There you are! 😆'] },
};

export function pickLine(lines: readonly string[], rnd = Math.random) {
  return lines[Math.floor(rnd() * lines.length) % lines.length];
}
