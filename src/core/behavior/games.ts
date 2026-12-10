// Little camera games and the "I'm bored, play with me!" invitation (pure:
// time comes in, commands for the robot come out).
import { GAME_CONFIG } from '../../config';
import type { ExpressionName } from '../eyes/expressions';
import type { PlayGesture } from '../vision/gestures';
import type { FaceObservation } from '../vision/types';
import type { Step } from './behavior';
import { PLAY_REPLIES } from './play';

type Cfg = typeof GAME_CONFIG;
export type GameKind = 'copyMe' | 'stare';

/** What the game wants the robot to do right now. */
export type GameCmd =
  | { type: 'say'; text: string; ms: number }
  | { type: 'play'; steps: Step[] }
  /** keep this face until changed (null = let go) */
  | { type: 'hold'; expr: ExpressionName | null }
  | { type: 'win' }
  | { type: 'end' };

interface Task { id: string; prompt: string; accept: PlayGesture[]; example: PlayGesture; hand?: boolean }

export const COPY_TASKS: Task[] = [
  { id: 'wave', prompt: 'Wave hi at me! 👋', accept: ['wave', 'highFive'], example: 'wave', hand: true },
  { id: 'thumbUp', prompt: 'Thumbs up! 👍', accept: ['thumbUp'], example: 'thumbUp', hand: true },
  { id: 'victory', prompt: 'Show me peace ✌️', accept: ['victory'], example: 'victory', hand: true },
  { id: 'love', prompt: 'Show me 🤟 (I love you)', accept: ['love'], example: 'love', hand: true },
  { id: 'highFive', prompt: 'High five! 🙌 (palm close to me)', accept: ['highFive'], example: 'highFive', hand: true },
  { id: 'silly', prompt: 'Make a funny face! 😜', accept: ['silly'], example: 'silly' },
  { id: 'brows', prompt: 'Raise your eyebrows! 🤨', accept: ['browsUp'], example: 'browsUp' },
  { id: 'wink', prompt: 'Wink at me! 😉', accept: ['winkL', 'winkR'], example: 'winkL' },
  { id: 'puff', prompt: 'Puff your cheeks! 🐡', accept: ['puff'], example: 'puff' },
  { id: 'kiss', prompt: 'Make a kiss face! 😘', accept: ['kiss'], example: 'kiss' },
  { id: 'wow', prompt: 'Open your mouth wide! 😮', accept: ['mouthOpen', 'yawn'], example: 'mouthOpen' },
  { id: 'laugh', prompt: 'Laugh out loud! 😆', accept: ['laugh'], example: 'laugh' },
  { id: 'nod', prompt: 'Nod your head: yes! 🙂', accept: ['nod'], example: 'nod' },
  { id: 'shake', prompt: 'Shake your head: no! 🙃', accept: ['shake'], example: 'shake' },
];

export interface GameOptions {
  /** hand-sign model available (otherwise only face tasks) */
  hands: boolean;
  random?: () => number;
}

export class Game {
  readonly kind: GameKind;
  active = true;
  score = 0;
  round = 0;
  private phase: 'intro' | 'task' | 'between' | 'countdown' | 'staring' | 'over' = 'intro';
  private phaseEnd = 0;
  private task: Task | null = null;
  private used = new Set<string>();
  private rnd: () => number;
  private count = 3;
  private lastFaceT = -1;
  private robotGivesUpAt = 0;

  constructor(kind: GameKind, private opts: GameOptions, private C: Cfg = GAME_CONFIG) {
    this.kind = kind;
    this.rnd = opts.random ?? Math.random;
  }

  start(now: number): GameCmd[] {
    this.phaseEnd = now + 2200;
    if (this.kind === 'copyMe') return [{ type: 'say', text: `Copy me! ${this.C.copyRounds} rounds 🎮`, ms: 2200 }, { type: 'play', steps: [{ ms: 1500, expr: 'excited', impulse: 'hop' }] }];
    return [{ type: 'say', text: 'Staring contest! Don’t blink… 👀', ms: 2200 }, { type: 'hold', expr: 'stare' }];
  }

  /** stop early (user closed it, a study session started…) */
  stop(): GameCmd[] {
    if (!this.active) return [];
    this.active = false;
    return [{ type: 'hold', expr: null }, { type: 'end' }];
  }

  gesture(g: PlayGesture, now: number): GameCmd[] {
    if (!this.active || this.kind !== 'copyMe' || this.phase !== 'task' || !this.task) return [];
    if (!this.task.accept.includes(g)) return [];
    this.score++;
    this.phase = 'between';
    this.phaseEnd = now + this.C.copyPauseMs;
    return [
      { type: 'say', text: `Yes! ⭐ ${this.score}/${this.C.copyRounds}`, ms: this.C.copyPauseMs },
      { type: 'play', steps: [{ ms: 1200, expr: 'excited', impulse: 'bounce' }, { ms: 400, expr: 'happy' }] },
    ];
  }

  /** every vision result (the staring contest watches the eyes) */
  face(f: FaceObservation | null, now: number): GameCmd[] {
    if (!this.active || this.kind !== 'stare') return [];
    if (f) this.lastFaceT = now;
    if (this.phase !== 'staring') return [];
    if (f && f.eyesClosed >= this.C.stareBlink) {
      return this.finish(now, [
        { type: 'hold', expr: null },
        { type: 'say', text: 'You blinked! I win! 😆', ms: 3000 },
        { type: 'play', steps: [{ ms: 1600, expr: 'veryHappy', impulse: 'bounce' }, { ms: 500, expr: 'proud' }] },
      ]);
    }
    if (this.lastFaceT >= 0 && now - this.lastFaceT > this.C.stareLostMs) {
      return this.finish(now, [
        { type: 'hold', expr: null },
        { type: 'say', text: 'You looked away! I win 😜', ms: 3000 },
        { type: 'play', steps: [{ ms: 1500, expr: 'proud', impulse: 'bounce' }] },
      ]);
    }
    return [];
  }

  update(now: number): GameCmd[] {
    if (!this.active || now < this.phaseEnd) {
      if (this.active && this.kind === 'stare' && this.phase === 'staring' && now >= this.robotGivesUpAt) return this.robotLoses(now);
      return [];
    }
    if (this.phase === 'over') { this.active = false; return [{ type: 'hold', expr: null }, { type: 'end' }]; }
    return this.kind === 'copyMe' ? this.nextCopy(now) : this.nextStare(now);
  }

  // ---------------- copy me ----------------

  private nextCopy(now: number): GameCmd[] {
    if (this.phase === 'task') {
      // time is up for this round
      this.phase = 'between';
      this.phaseEnd = now + this.C.copyPauseMs;
      return [
        { type: 'say', text: 'Time’s up! 😅', ms: this.C.copyPauseMs },
        { type: 'play', steps: [{ ms: 1200, expr: 'sad' }, { ms: 300, expr: 'neutral' }] },
      ];
    }
    if (this.round >= this.C.copyRounds) {
      const n = this.score, all = this.C.copyRounds;
      return this.finish(now, [
        { type: 'say', text: n === all ? `Perfect! ${n}/${all} 🏆` : n >= all - 1 ? `Amazing! ${n}/${all} 🏆` : `You got ${n}/${all}! 🎉`, ms: 3500 },
        { type: 'play', steps: [{ ms: 1800, expr: n >= all / 2 ? 'excited' : 'happy', impulse: 'bounce' }, { ms: 600, expr: 'proud' }] },
        ...(n >= all - 1 ? [{ type: 'win' } as GameCmd] : []),
      ]);
    }
    this.round++;
    const pool = COPY_TASKS.filter((t) => (this.opts.hands || !t.hand) && !this.used.has(t.id));
    const task = pool[Math.floor(this.rnd() * pool.length) % pool.length];
    this.task = task;
    this.used.add(task.id);
    this.phase = 'task';
    this.phaseEnd = now + this.C.copyRoundMs;
    return [
      { type: 'say', text: `${this.round}/${this.C.copyRounds}: ${task.prompt}`, ms: this.C.copyRoundMs },
      // the robot shows how (its own version of the gesture)
      { type: 'play', steps: PLAY_REPLIES[task.example].steps },
    ];
  }

  // ---------------- staring contest ----------------

  private nextStare(now: number): GameCmd[] {
    if (this.phase === 'intro') {
      this.phase = 'countdown';
      this.count = 3;
    }
    if (this.phase === 'countdown') {
      if (this.count > 0) {
        this.phaseEnd = now + 1000;
        return [{ type: 'say', text: `${this.count--}…`, ms: 1000 }, { type: 'hold', expr: 'stare' }];
      }
      if (this.lastFaceT < 0 || now - this.lastFaceT > this.C.stareLostMs) {
        return this.finish(now, [{ type: 'hold', expr: null }, { type: 'say', text: 'I can’t see you 🙈 Sit in front of me!', ms: 3000 }]);
      }
      this.phase = 'staring';
      this.phaseEnd = Infinity;
      this.robotGivesUpAt = now + this.C.stareMinMs + this.rnd() * (this.C.stareMaxMs - this.C.stareMinMs);
      return [{ type: 'say', text: 'Go! 👀', ms: 1200 }, { type: 'hold', expr: 'stare' }];
    }
    return [];
  }

  private robotLoses(now: number): GameCmd[] {
    return this.finish(now, [
      { type: 'hold', expr: null },
      { type: 'play', steps: [{ ms: 350, expr: 'neutral', blink: 'single' }, { ms: 1400, expr: 'dizzy' }, { ms: 600, expr: 'happy' }] },
      { type: 'say', text: 'I blinked… you win! 🏆', ms: 3500 },
      { type: 'win' },
    ]);
  }

  private finish(now: number, cmds: GameCmd[]): GameCmd[] {
    this.phase = 'over';
    this.phaseEnd = now + 3500;
    return cmds;
  }
}

/**
 * Someone sits in front of the camera but doesn't play: after a while the
 * robot gets bored and asks to play (a few times, then it gives up).
 */
export class BoredInviter {
  private invites = 0;
  private lastInvite = -Infinity;
  /** which game the current invitation offers, and until when it can be answered */
  offer: { game: GameKind; answer: PlayGesture; until: number } | null = null;
  /** any "yes" counts as an answer, whatever the robot asked for */
  static readonly YES: readonly PlayGesture[] = ['wave', 'highFive', 'thumbUp', 'nod', 'victory', 'love'];

  constructor(private C: Cfg = GAME_CONFIG) {}

  /** the user did something (touch, gesture…): start counting again */
  interacted() { this.invites = 0; this.offer = null; }

  update(now: number, s: { present: boolean; idleMs: number; allowed: boolean; hands?: boolean }, rnd = Math.random): GameCmd[] | null {
    if (this.offer && now > this.offer.until) this.offer = null;
    if (!s.allowed || !s.present) { if (!s.present) this.invites = 0; return null; }
    if (s.idleMs < this.C.boredAfterMs) { this.invites = 0; return null; }
    if (this.invites >= this.C.maxInvites || now - this.lastInvite < this.C.inviteEveryMs) return null;
    this.invites++;
    this.lastInvite = now;
    const stare = rnd() < 0.4;
    // without the hand model the answer is a nod
    const hands = s.hands ?? true;
    const answer: PlayGesture = !hands ? 'nod' : stare ? 'thumbUp' : 'wave';
    this.offer = { game: stare ? 'stare' : 'copyMe', answer, until: now + this.C.inviteAnswerMs };
    const how = !hands ? 'nod 🙂 or tap me' : stare ? 'give me a 👍 or tap me' : 'wave 👋 or tap me';
    return [
      { type: 'play', steps: [{ ms: 1800, expr: 'bored' }, { ms: 2600, expr: 'pleading', impulse: 'hop' }] },
      { type: 'say', text: stare ? `I’m bored… staring contest? ${how[0].toUpperCase() + how.slice(1)}!` : `I’m bored… play with me? ${how[0].toUpperCase() + how.slice(1)}!`, ms: 6000 },
    ];
  }

  /** the user tapped the robot while it was asking → the game to start */
  accept(now: number): GameKind | null {
    const o = this.offer;
    if (!o || now > o.until) return null;
    this.offer = null;
    return o.game;
  }

  /** a gesture that answers the invitation → the game to start */
  answer(g: PlayGesture, now: number): GameKind | null {
    const o = this.offer;
    if (!o || now > o.until || (g !== o.answer && !BoredInviter.YES.includes(g))) return null;
    this.offer = null;
    return o.game;
  }
}
