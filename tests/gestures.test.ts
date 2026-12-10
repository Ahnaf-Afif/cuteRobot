import { describe, expect, it } from 'vitest';
import { GESTURE_CONFIG as C } from '../src/config';
import { PlayGestures, type PlayGesture } from '../src/core/vision/gestures';
import type { FaceObservation, HandObservation, VisionResult } from '../src/core/vision/types';

const face = (o: Partial<FaceObservation> = {}): FaceObservation => ({
  cx: 0.5, cy: 0.45, w: 0.25, h: 0.3, yaw: 0, pitch: 0, roll: 0, eyesClosed: 0.1, smile: 0, ...o,
});
const hand = (o: Partial<HandObservation> = {}): HandObservation => ({ sign: 'palm', score: 0.9, x: 0.5, y: 0.4, size: 0.2, ...o });

const STEP = 150;

/** feed for `ms`; collect gestures */
function feed(g: PlayGestures, t: number, ms: number, f: FaceObservation | null, h?: HandObservation | null, out: PlayGesture[] = []) {
  const end = t + ms;
  for (; t < end; t += STEP) {
    const r: VisionResult = { t, face: f, brightness: 0.5, inferMs: 10, hand: h };
    out.push(...g.push(r));
  }
  return { t, out };
}

describe('face gestures', () => {
  it('a funny face (scrunched nose or twisted mouth) is noticed once', () => {
    const g = new PlayGestures();
    const { out } = feed(g, 0, 2000, face({ sneer: 0.7 }));
    expect(out).toEqual(['silly']);
    const g2 = new PlayGestures();
    expect(feed(g2, 0, 1000, face({ mouthSide: -0.6 })).out).toEqual(['silly']);
  });

  it('needs to be held: a quick twitch is ignored', () => {
    const g = new PlayGestures();
    let { t, out } = feed(g, 0, 150, face({ brows: 0.8 }));
    ({ out } = feed(g, t, 1000, face(), undefined, out));
    expect(out).toEqual([]);
  });

  it('wink: one eye closed; a normal blink (both eyes) is not a wink', () => {
    const g = new PlayGestures();
    expect(feed(g, 0, 600, face({ blinkL: 0.9, blinkR: 0.9, eyesClosed: 0.9 })).out).toEqual([]);
    expect(feed(g, 1000, 600, face({ blinkL: 0.9, blinkR: 0.05 })).out).toEqual(['winkL']);
    expect(feed(g, 5000, 600, face({ blinkL: 0.05, blinkR: 0.85 })).out).toEqual(['winkR']);
  });

  it('mouth open → "wow", kept open → yawn; laughing is a laugh', () => {
    const g = new PlayGestures();
    expect(feed(g, 0, 2500, face({ jawOpen: 0.7 })).out).toEqual(['mouthOpen', 'yawn']);
    const g2 = new PlayGestures();
    expect(feed(g2, 0, 1000, face({ jawOpen: 0.5, smile: 0.8 })).out).toEqual(['laugh']);
  });

  it('puffed cheeks, kiss, sad mouth', () => {
    expect(feed(new PlayGestures(), 0, 800, face({ cheekPuff: 0.7 })).out).toEqual(['puff']);
    expect(feed(new PlayGestures(), 0, 800, face({ pucker: 0.8 })).out).toEqual(['kiss']);
    expect(feed(new PlayGestures(), 0, 1000, face({ frown: 0.6 })).out).toEqual(['frown']);
  });

  it('nodding and shaking the head', () => {
    const g = new PlayGestures();
    const out: PlayGesture[] = [];
    let t = 0;
    for (const p of [0, 10, 0, 10, 0]) ({ t } = feed(g, t, 300, face({ pitch: p }), undefined, out));
    expect(out).toContain('nod');
    const g2 = new PlayGestures();
    const out2: PlayGesture[] = [];
    t = 0;
    for (const y of [0, -14, 0, -14, 0]) ({ t } = feed(g2, t, 300, face({ yaw: y }), undefined, out2));
    expect(out2).toContain('shake');
    expect(out2).not.toContain('nod');
  });

  it('the same gesture again right away is not answered twice', () => {
    const g = new PlayGestures();
    let { t, out } = feed(g, 0, 600, face({ cheekPuff: 0.7 }));
    ({ t } = feed(g, t, 300, face(), undefined, out));
    ({ out } = feed(g, t, 600, face({ cheekPuff: 0.7 }), undefined, out));
    expect(out).toEqual(['puff']);
  });
});

describe('hand signs', () => {
  it('open palm held up = hi; very close palm = high five', () => {
    expect(feed(new PlayGestures(), 0, 1000, face(), hand()).out).toEqual(['wave']);
    expect(feed(new PlayGestures(), 0, 1000, face(), hand({ size: 0.5 })).out).toEqual(['highFive']);
  });

  it('thumbs up, victory, I-love-you need a sure score and two frames', () => {
    expect(feed(new PlayGestures(), 0, 1000, face(), hand({ sign: 'thumbUp' })).out).toEqual(['thumbUp']);
    expect(feed(new PlayGestures(), 0, 1000, face(), hand({ sign: 'victory', score: 0.3 })).out).toEqual([]);
    expect(feed(new PlayGestures(), 0, STEP, face(), hand({ sign: 'love' })).out).toEqual([]);
    expect(feed(new PlayGestures(), 0, 1000, face(), hand({ sign: 'love' })).out).toEqual(['love']);
  });

  it('peekaboo: hands hide the face, then it comes back', () => {
    const g = new PlayGestures();
    const out: PlayGesture[] = [];
    let { t } = feed(g, 0, 1000, face(), null, out);
    ({ t } = feed(g, t, 300, face(), hand({ size: 0.4, sign: 'none' }), out));
    ({ t } = feed(g, t, 2000, null, hand({ size: 0.4, sign: 'none' }), out));
    feed(g, t, 600, face(), null, out);
    expect(out).toEqual(['peekHide', 'peekaboo']);
  });

  it('leaving (no hands) is not peekaboo', () => {
    const g = new PlayGestures();
    let { t, out } = feed(g, 0, 1000, face(), null);
    ({ t } = feed(g, t, 3000, null, null, out));
    feed(g, t, 600, face(), null, out);
    expect(out).toEqual([]);
    expect(C.peekMaxMs).toBeGreaterThan(C.peekMinMs);
  });
});
