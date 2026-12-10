import { describe, expect, it } from 'vitest';
import { ROBOT_SOUND_CONFIG as C } from '../src/config';
import { EXPRESSION_SOUNDS, ROBOT_SOUNDS, SoundCues } from '../src/core/behavior/sounds';
import { EXPRESSION_NAMES } from '../src/core/eyes/expressions';

describe('robot sounds', () => {
  it('maps only to known expressions and sounds', () => {
    for (const [expr, s] of Object.entries(EXPRESSION_SOUNDS)) {
      expect(EXPRESSION_NAMES).toContain(expr);
      expect(ROBOT_SOUNDS).toContain(s);
    }
    expect(EXPRESSION_SOUNDS.crossEyed).toBe('eep'); // scared when the face is too close
    expect(EXPRESSION_SOUNDS.sleeping).toBeUndefined();
  });

  it('never plays sounds in quick succession', () => {
    const c = new SoundCues();
    expect(c.next('happy', 0)).toBe('chirp');
    expect(c.next('surprised', C.minGapMs - 1)).toBeNull();
    expect(c.next('surprised', C.minGapMs)).toBe('boop');
  });

  it('does not repeat the same sound right away', () => {
    const c = new SoundCues();
    expect(c.next('happy', 0)).toBe('chirp');
    expect(c.next('happy', C.minGapMs * 2)).toBeNull();
    expect(c.next('happy', C.sameGapMs)).toBe('chirp');
  });

  it('silent expressions stay silent', () => {
    const c = new SoundCues();
    expect(c.next('neutral', 0)).toBeNull();
    expect(c.next('blink', 5000)).toBeNull();
  });
});
