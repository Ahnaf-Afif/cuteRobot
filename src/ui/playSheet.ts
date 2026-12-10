// "🎮 Play" sheet: pick a camera game, or stop the one that is running.
import type { GameKind } from '../core/behavior/games';
import { t } from './i18n';
import { button } from './settingsPanel';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export class PlaySheet {
  readonly el = el('div', 'panel focus-start play-sheet');
  isOpen = false;

  constructor() {
    this.el.style.display = 'none';
    // keep touches away from the robot's canvas
    for (const ev of ['pointerdown', 'pointerup', 'pointermove'] as const) this.el.addEventListener(ev, (x) => x.stopPropagation());
  }

  open(running: GameKind | null, onPick: (kind: GameKind) => void, onStop: () => void) {
    const L = t();
    this.el.innerHTML = '';
    const head = el('div', 'panel-head');
    head.append(el('h2', '', '🎮 ' + L.playTitle), button(L.close + ' ✕', () => this.close(), 'primary'));
    const body = el('div', 'panel-body');
    const inner = el('div', 'inner');
    inner.append(el('p', 'focus-q', L.playChoose));
    const cards = el('div', 'cards');
    const desc: Record<GameKind, string> = { copyMe: L.gameCopyDesc, stare: L.gameStareDesc };
    const icons: Record<GameKind, string> = { copyMe: '🪞', stare: '👀' };
    for (const kind of ['copyMe', 'stare'] as const) {
      const c = el('button', 'card' + (running === kind ? ' on' : ''));
      c.append(el('span', 'card-icon', icons[kind]), el('span', 'card-title', L.gameNames[kind]), el('span', 'card-desc', desc[kind]));
      c.addEventListener('click', (e) => { e.stopPropagation(); this.close(); onPick(kind); });
      cards.append(c);
    }
    inner.append(cards);
    if (running) inner.append(button('⏹ ' + L.gameStop, () => { this.close(); onStop(); }));
    inner.append(el('p', 'play-try', L.playTry));
    body.append(inner);
    this.el.append(head, body);
    this.el.style.display = '';
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }
}
