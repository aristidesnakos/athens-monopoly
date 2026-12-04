// Two dice, drawn with CSS pips. The result always comes from the engine; this only shows it.
import { h } from './dom';

const PIPS: number[][] = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

function face(n: number): HTMLElement {
  const d = h('div', { class: 'die', 'data-n': n });
  for (let i = 0; i < 9; i++) d.append(h('span', { class: PIPS[n].includes(i) ? 'pip on' : 'pip' }));
  return d;
}

export class Dice {
  el = h('div', { class: 'dice hidden', role: 'img' });
  private timer = 0;

  /** Tumble for `ms`, then settle on `values`. Resolves when the dice have settled. */
  roll(values: number[], ms: number, label: string): Promise<void> {
    clearTimeout(this.timer);
    this.el.classList.remove('hidden', 'settled');
    this.el.setAttribute('aria-label', label);
    const show = (v: number[]) => { this.el.replaceChildren(...v.map(face)); };
    if (ms <= 0) { show(values); this.el.classList.add('settled'); return Promise.resolve(); }
    this.el.classList.add('tumbling');
    return new Promise(res => {
      const t0 = performance.now();
      let k = 0;
      const step = () => {
        if (performance.now() - t0 >= ms) { show(values); this.el.classList.remove('tumbling'); this.el.classList.add('settled'); res(); return; }
        // faces flicker deterministically while tumbling; the outcome is already decided by the engine
        show(values.map((v, i) => ((v + k * (i + 2) + i) % 6) + 1)); k++;
        this.timer = window.setTimeout(step, 70 + k * 6);
      };
      step();
    });
  }
  hideSoon(ms: number): void { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.el.classList.add('hidden'), ms); }
  hide(): void { clearTimeout(this.timer); this.el.classList.add('hidden'); }
}
