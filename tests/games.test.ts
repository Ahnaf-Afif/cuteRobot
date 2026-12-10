import { describe, expect, it } from 'vitest';
import { GAME_CONFIG as C } from '../src/config';
import { BoredInviter, COPY_TASKS, Game, type GameCmd } from '../src/core/behavior/games';
import { PLAY_REPLIES } from '../src/core/behavior/play';
import type { FaceObservation } from '../src/core/vision/types';

const face = (o: Partial<FaceObservation> = {}): FaceObservation => ({
  cx: 0.5, cy: 0.45, w: 0.25, h: 0.3, yaw: 0, pitch: 0, roll: 0, eyesClosed: 0.1, smile: 0, ...o,
});
const said = (cmds: GameCmd[]) => cmds.filter((c) => c.type === 'say').map((c) => (c as { text: string }).text);

/** run update() in 100 ms steps, collecting commands */
function run(g: Game, from: number, ms: number, out: GameCmd[] = [], f?: FaceObservation | null) {
  let t = from;
  for (; t < from + ms; t += 100) {
    if (f !== undefined) out.push(...g.face(f, t));
    out.push(...g.update(t));
  }
  return t;
}

describe('Copy me', () => {
  it('every task has a reply the robot can show', () => {
    for (const task of COPY_TASKS) expect(PLAY_REPLIES[task.example]).toBeDefined();
  });

  it('asks, accepts the right gesture, counts the score, ends after all rounds', () => {
    const g = new Game('copyMe', { hands: true, random: () => 0 });
    const out: GameCmd[] = [...g.start(0)];
    let t = run(g, 0, 2300, out);
    expect(g.round).toBe(1);
    // the first task (random 0) is the first unused one: wave
    expect(said(out).at(-1)).toContain('Wave');
    expect(g.gesture('thumbUp', t)).toEqual([]); // wrong gesture: nothing
    expect(said(g.gesture('wave', t))).toEqual([`Yes! ⭐ 1/${C.copyRounds}`]);
    // remaining rounds: let them time out
    t = run(g, t, (C.copyRounds - 1) * (C.copyRoundMs + C.copyPauseMs) + C.copyPauseMs + 500, out);
    expect(said(out).some((s) => s.includes(`1/${C.copyRounds}`) && s.includes('You got'))).toBe(true);
    run(g, t, 4000, out);
    expect(g.active).toBe(false);
    expect(out.at(-1)).toEqual({ type: 'end' });
  });

  it('without the hand model only face tasks are asked', () => {
    const g = new Game('copyMe', { hands: false, random: () => 0 });
    const out: GameCmd[] = [...g.start(0)];
    run(g, 0, 2300, out);
    expect(said(out).at(-1)).toContain('funny face');
  });
});

describe('Staring contest', () => {
  it('blinking loses', () => {
    const g = new Game('stare', { hands: true, random: () => 0 });
    const out: GameCmd[] = [...g.start(0)];
    let t = run(g, 0, 6000, out, face());
    expect(said(out)).toContain('Go! 👀');
    out.push(...g.face(face({ eyesClosed: 0.8 }), t));
    expect(said(out).at(-1)).toContain('You blinked');
    t = run(g, t, 4000, out);
    expect(g.active).toBe(false);
  });

  it('the robot gives up and blinks if you hold out', () => {
    const g = new Game('stare', { hands: true, random: () => 0 });
    const out: GameCmd[] = [...g.start(0)];
    run(g, 0, 6000 + C.stareMinMs + 500, out, face());
    expect(said(out).at(-1)).toContain('you win');
    expect(out).toContainEqual({ type: 'win' });
  });

  it('nobody in front of the camera → it does not start', () => {
    const g = new Game('stare', { hands: true });
    const out: GameCmd[] = [...g.start(0)];
    run(g, 0, 6000, out, null);
    expect(said(out).at(-1)).toContain('can’t see you');
  });
});

describe('BoredInviter', () => {
  it('invites after a while without play, a few times, and the right answer starts the game', () => {
    const b = new BoredInviter();
    const st = (idleMs: number) => ({ present: true, idleMs, allowed: true });
    expect(b.update(0, st(C.boredAfterMs - 1))).toBeNull();
    const inv = b.update(1000, st(C.boredAfterMs), () => 0.9);
    expect(said(inv!)[0]).toMatch(/wave/i);
    expect(b.answer('shake', 2000)).toBeNull();
    expect(b.answer('thumbUp', 2000)).toBe('copyMe'); // any "yes" will do
    // gives up after maxInvites
    let n = 1;
    for (let t = 1000 + C.inviteEveryMs; t < 1000 + C.inviteEveryMs * 10; t += C.inviteEveryMs) if (b.update(t, st(C.boredAfterMs * 5))) n++;
    expect(n).toBe(C.maxInvites);
  });

  it('never while someone plays, nobody is there, or it is not allowed', () => {
    const b = new BoredInviter();
    expect(b.update(0, { present: false, idleMs: 1e9, allowed: true })).toBeNull();
    expect(b.update(0, { present: true, idleMs: 1e9, allowed: false })).toBeNull();
    expect(b.update(0, { present: true, idleMs: 1000, allowed: true })).toBeNull();
  });
});
