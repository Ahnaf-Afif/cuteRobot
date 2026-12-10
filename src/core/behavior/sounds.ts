// Which short robot sound goes with which expression, and how often one may
// play (pure; the sounds themselves are synthesised in platform/alerts.ts).
import { ROBOT_SOUND_CONFIG } from '../../config';
import type { ExpressionName } from '../eyes/expressions';

export type RobotSound =
  | 'chirp' | 'giggle' | 'aww' | 'trill' | 'boop' | 'eep' | 'grr' | 'hmph'
  | 'womp' | 'wobble' | 'yawn' | 'bonk' | 'hm' | 'purr' | 'blip' | 'raspberry' | 'pop' | 'tada';

export const ROBOT_SOUNDS: readonly RobotSound[] = [
  'chirp', 'giggle', 'aww', 'trill', 'boop', 'eep', 'grr', 'hmph', 'womp', 'wobble', 'yawn', 'bonk', 'hm', 'purr', 'blip',
  'raspberry', 'pop', 'tada',
];

/** expressions without an entry stay silent (blinks, sleeping, neutral, …) */
export const EXPRESSION_SOUNDS: Partial<Record<ExpressionName, RobotSound>> = {
  happy: 'chirp',
  veryHappy: 'giggle',
  proud: 'chirp',
  love: 'aww',
  excited: 'trill',
  surprised: 'boop',
  crossEyed: 'eep', // face too close: scared
  angry: 'grr',
  annoyed: 'hmph',
  sad: 'womp',
  dizzy: 'wobble',
  yawn: 'yawn',
  knockedOut: 'bonk',
  curious: 'hm',
  squint: 'purr',
  winkLeft: 'blip',
  winkRight: 'blip',
  silly: 'raspberry',
  puffy: 'pop',
};

/**
 * Decides when a sound plays: only when the expression changes because of
 * something the user did (touch, shake, camera…), never in quick succession,
 * and the same sound not again right away.
 */
export class SoundCues {
  private lastAny = -Infinity;
  private lastBy = new Map<RobotSound, number>();

  constructor(private cfg = ROBOT_SOUND_CONFIG) {}

  next(expr: ExpressionName, now: number): RobotSound | null {
    const s = EXPRESSION_SOUNDS[expr];
    if (!s) return null;
    if (now - this.lastAny < this.cfg.minGapMs) return null;
    if (now - (this.lastBy.get(s) ?? -Infinity) < this.cfg.sameGapMs) return null;
    this.played(s, now);
    return s;
  }

  /** a sound played directly (a reply to the user's gesture): counts for the gaps */
  played(s: RobotSound, now: number) {
    this.lastAny = now;
    this.lastBy.set(s, now);
  }
}
