// Friendly Focus Mode messages. `{t}` = a duration in words ("২৫ মিনিট").
// Pools are varied so they don't repeat too often.

import type { Lang } from '../time/format';

export type MsgKey =
  | 'milestone' | 'milestoneHour' | 'personalBest' | 'target' | 'encourage' | 'welcomeBack'
  | 'away' | 'lookingAway' | 'idle' | 'drowsy' | 'onPhone' | 'level2' | 'level3'
  | 'phoneDown' | 'breakStart' | 'longBreakStart' | 'breakTip' | 'breakEnd'
  | 'summaryGreat' | 'summaryGood' | 'summaryShort' | 'summaryHard';

const BN: Record<MsgKey, string[]> = {
  milestone: [
    'দারুণ! {t} পড়া হয়ে গেল! 🎉',
    '{t}! তুমি তো দারুণ করছ 💪',
    'বাহ! {t} মন দিয়ে পড়লে 🌟',
    '{t} শেষ! এভাবেই চালিয়ে যাও 🚀',
    'অসাধারণ! {t} ফোকাস 👏',
    '{t} হয়ে গেল, আমি তোমাকে নিয়ে গর্বিত 😊',
    'চমৎকার! {t} পরেও তুমি থামোনি ✨',
    '{t}! একটু একটু করে পাহাড় জয় হচ্ছে ⛰️',
    'দেখো দেখো, {t} হয়ে গেছে! 🎈',
    '{t} মনোযোগ! মাথাটা আজ খুব কাজ করছে 🧠',
    'সাবাশ! {t} পড়া শেষ 🙌',
    '{t}! প্রতিটা মিনিট কাজে লাগছে ⏳',
  ],
  milestoneHour: [
    '{t}! তুমি অসাধারণ! 💪',
    '{t}! তুমি তো চ্যাম্পিয়ন 🏆',
    '{t} পড়া! আজকের দিনটা তোমার 🌞',
    '{t}! এমন মনোযোগ সবার থাকে না 🌟',
    '{t} হয়ে গেল! একটু পানি খেয়ে নিও 💧',
  ],
  personalBest: [
    'আজকের রেকর্ড ভাঙলে! 🌟',
    'নিজের রেকর্ড নিজেই ভাঙলে! 🏅',
    'নতুন সেরা! এটাই তোমার সবচেয়ে লম্বা পড়া 🎉',
    'রেকর্ড ভাঙা হলো! আমি খুব খুশি 🥳',
  ],
  target: [
    'লক্ষ্য পূরণ! {t} পড়া শেষ 🎯🎉',
    'আজকের লক্ষ্য ছুঁয়ে ফেললে! 🏁 চাইলে আরও পড়তে পারো',
  ],
  encourage: [
    'চালিয়ে যাও, আমি তোমার সাথে আছি 🙂',
    'ভালো হচ্ছে, এভাবেই 👍',
    'তুমি পারবে 💪',
    'মন দিয়ে পড়ছ, দেখে ভালো লাগছে 😊',
    'একটু একটু করেই অনেক হয় 🌱',
    'আমি পাশে আছি, তুমি পড়ো 📚',
    'দারুণ মনোযোগ! 🎯',
    'আজকের পরিশ্রম কালকের সাফল্য ✨',
  ],
  welcomeBack: [
    'এই তো ফিরে এসেছ! 🙂',
    'স্বাগতম! চলো আবার শুরু করি 📚',
    'তোমাকে মিস করছিলাম 😊',
    'ফিরে আসার জন্য ধন্যবাদ 💙',
  ],
  away: ['কোথায় গেলে? 👀', 'আমি অপেক্ষা করছি… 🙂'],
  lookingAway: ['ফোকাস ফিরিয়ে আনো 🙂', 'এদিকে তাকাও, বইটা ডাকছে 📖'],
  idle: ['পড়ছ না তো! বইটা খোলো 📖', 'আমার দিকে না, বইয়ের দিকে তাকাও 🙂', 'বসে আছ, কিন্তু পড়ছ কি? 🤔'],
  drowsy: ['ঘুম পাচ্ছে? একটু পানি খাও 💧', 'চোখ বন্ধ হয়ে আসছে… একটু উঠে হাঁটো 🚶'],
  onPhone: ['ফোনটা একটু রাখো তো 📵', 'ফোন পরে, পড়া আগে 🙂'],
  level2: ['ফিরে এসো প্লিজ 🥺', 'একটু মন দাও না 🥺'],
  level3: ['ফোকাস হারিয়ে গেছে! ফিরে এসো 📚'],
  phoneDown: ['সাবাশ! ফোন রেখে দিলে 👏', 'এই তো! এবার পড়ায় মন দাও 🙂'],
  breakStart: ['বিরতি! {t} বিশ্রাম নাও ☕'],
  longBreakStart: ['লম্বা বিরতি! {t} আরাম করো 🌿'],
  breakTip: [
    'একটু হাঁটাহাঁটি করো 🚶',
    'এক গ্লাস পানি খাও 💧',
    'হাত-পা একটু টানটান করো 🙆',
    'জানালা দিয়ে দূরে তাকাও, চোখ আরাম পাবে 👀',
    'গভীর করে কয়েকটা শ্বাস নাও 🌬️',
  ],
  breakEnd: ['বিরতি শেষ! চলো আবার শুরু করি 📚'],
  summaryGreat: [
    'অসাধারণ সেশন! আজ তুমি দারুণ মনোযোগী ছিলে 🌟',
    'খুব ভালো পড়া হলো! নিজেকে একটা ছোট্ট পুরস্কার দাও 🎁',
  ],
  summaryGood: [
    'ভালো হয়েছে! পরেরবার আরও ভালো হবে 💪',
    'বেশ ভালো! প্রতিদিন একটু একটু করে 🌱',
  ],
  summaryShort: ['ছোট্ট শুরু, কিন্তু শুরু তো! 🙂', 'অল্প হলেও পড়েছ, এটাই আসল 👍'],
  summaryHard: [
    'আজ মনোযোগ একটু ছুটে যাচ্ছিল, কোনো ব্যাপার না, কাল আবার চেষ্টা করব 🤝',
    'মন বসাতে কষ্ট হচ্ছিল? ছোট ছোট সেশনে (পমোডোরো) চেষ্টা করে দেখো 🍅',
  ],
};

const EN: Record<MsgKey, string[]> = {
  milestone: [
    'Great! {t} of studying done! 🎉',
    "{t}! You're doing great 💪",
    'Wow! {t} of real focus 🌟',
    '{t} done! Keep it going 🚀',
    'Amazing! {t} focused 👏',
    "{t} — I'm proud of you 😊",
  ],
  milestoneHour: ["{t}! You're amazing! 💪", "{t}! You're a champion 🏆", '{t}! Maybe drink some water 💧'],
  personalBest: ['New personal record! 🌟', 'You beat your own record! 🏅', 'Your longest session ever! 🎉'],
  target: ['Goal reached! {t} done 🎯🎉', 'You hit your goal! 🏁 Keep going if you like'],
  encourage: ["Keep going, I'm with you 🙂", 'Nice and steady 👍', 'You can do it 💪', 'Great focus! 🎯'],
  welcomeBack: ["There you are! 🙂", "Welcome back! Let's continue 📚", 'I missed you 😊'],
  away: ['Where did you go? 👀', "I'm waiting… 🙂"],
  lookingAway: ['Bring your focus back 🙂', 'Look here, your book is calling 📖'],
  idle: ["You're not studying! Open your book 📖", 'Look at your book, not at me 🙂', "You're sitting here… but are you studying? 🤔", 'Time only counts while you read 📚'],
  drowsy: ['Sleepy? Drink some water 💧', 'Eyes closing… take a short walk 🚶'],
  onPhone: ['Put the phone down for a bit 📵', 'Phone later, study first 🙂'],
  level2: ['Please come back 🥺', 'Just a little more focus 🥺'],
  level3: ['Focus lost! Come back 📚'],
  phoneDown: ['Nice! Phone put away 👏', 'There we go! Back to studying 🙂'],
  breakStart: ['Break! Rest for {t} ☕'],
  longBreakStart: ['Long break! Relax for {t} 🌿'],
  breakTip: ['Walk around a little 🚶', 'Drink a glass of water 💧', 'Stretch your arms and legs 🙆', 'Look far away to rest your eyes 👀'],
  breakEnd: ["Break's over! Let's go again 📚"],
  summaryGreat: ['Amazing session! You were really focused today 🌟'],
  summaryGood: ['Well done! Next time will be even better 💪'],
  summaryShort: ['A small start is still a start! 🙂'],
  summaryHard: ["Focus kept slipping today — no problem, we'll try again tomorrow 🤝"],
};

/** Picks messages without repeating the last few of each pool. */
export class MessagePicker {
  private recent = new Map<MsgKey, string[]>();

  constructor(private lang: () => Lang, private rnd: () => number = Math.random) {}

  pick(key: MsgKey, vars: { t?: string } = {}): string {
    const pool = (this.lang() === 'bn' ? BN : EN)[key];
    const recent = this.recent.get(key) ?? [];
    const fresh = pool.filter((m) => !recent.includes(m));
    const from = fresh.length ? fresh : pool;
    const msg = from[Math.floor(this.rnd() * from.length) % from.length];
    recent.push(msg);
    while (recent.length > Math.floor(pool.length / 2)) recent.shift();
    this.recent.set(key, recent);
    return msg.replace('{t}', vars.t ?? '');
  }
}

/** Which kind of friendly comment fits a finished session. */
export function summaryKind(focusedMs: number, distractedMs: number): MsgKey {
  if (focusedMs < 5 * 60_000) return 'summaryShort';
  const ratio = focusedMs / Math.max(1, focusedMs + distractedMs);
  if (ratio >= 0.85 && focusedMs >= 25 * 60_000) return 'summaryGreat';
  if (ratio >= 0.6) return 'summaryGood';
  return 'summaryHard';
}

/** every pool, for tests */
export const MESSAGE_POOLS = { bn: BN, en: EN };
