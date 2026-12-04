// The welcome and setup dialog: player count, names, tokens, bots for empty seats, language.
import { BOARD, boardFinish, gameTitle, spaceName } from './content';
import { h } from './dom';
import { guideContent } from './guide';
import { t, type Lang } from './i18n';
import { Session, type SetupConfig } from './session';
import { SEAT_COLORS, TOKENS, tokenSvg } from './tokens';

export interface SetupHooks {
  lang(): Lang;
  setLang(l: Lang): void;
  onStart(cfg: SetupConfig): void;
  onResume(): void;
  onExplore(): void;
  seed(): number | string;
  rules(): unknown;
}

interface SeatDraft { name: string; touched: boolean; token: string; bot: boolean }

export function openSetup(root: HTMLElement, hooks: SetupHooks, step: 'welcome' | 'setup' | 'guide' = 'welcome'): () => void {
  const back = h('div', { class: 'modal-back' });
  const dlg = h('div', { class: 'modal card setup', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'setup-title' });
  back.append(dlg); root.append(back);
  let count = 4;
  const seats: SeatDraft[] = TOKENS.map((tk, i) => ({ name: '', touched: false, token: tk.id, bot: i >= 1 }));
  const close = () => back.remove();

  const render = () => {
    const lang = hooks.lang();
    const names = t(lang, 'defaultNames').split(',');
    seats.forEach((s, i) => { if (!s.touched) s.name = names[i]; });
    dlg.replaceChildren();
    const langBtn = h('button', { class: 'pill', 'data-act': 'setup-lang', onclick: () => { hooks.setLang(lang === 'en' ? 'el' : 'en'); render(); }, 'aria-label': t(lang, 'language') }, lang === 'en' ? 'Ελληνικά' : 'English');
    dlg.append(h('div', { class: 'setup-top' },
      h('div', null, h('h1', { id: 'setup-title', class: 'setup-title' }, gameTitle(lang).name.toLocaleUpperCase(lang === 'el' ? 'el-GR' : 'en-US')), h('div', { class: 'setup-sub' }, gameTitle(lang).sub || t(lang, 'welcome'))),
      langBtn));
    if (step === 'guide') {
      dlg.append(guideContent(lang, hooks.rules()));
      dlg.append(h('div', { class: 'setup-actions' }, h('button', { class: 'btn primary', 'data-act': 'guide-back', onclick: () => { step = 'welcome'; render(); } }, t(lang, 'back'))));
      return;
    }
    if (step === 'welcome') {
      dlg.append(h('p', { class: 'setup-blurb' }, t(lang, 'blurb')));
      const saved = Session.peek();
      const col = h('div', { class: 'setup-actions col' });
      if (saved && !saved.over) {
        col.append(h('button', { class: 'btn primary', 'data-act': 'resume', onclick: () => { close(); hooks.onResume(); } }, t(lang, 'resume'),
          h('span', { class: 'btn-sub' }, saved.laps ? `${t(lang, 'roundPlain', { r: saved.round })} · ${saved.names.join(', ')}` : t(lang, 'resumeInfo', { r: saved.round, R: saved.rounds ?? '∞', names: saved.names.join(', ') }))));
      }
      col.append(h('button', { class: saved && !saved.over ? 'btn' : 'btn primary', 'data-act': 'new', onclick: () => { step = 'setup'; render(); } }, t(lang, 'newGame')));
      col.append(h('button', { class: 'btn ghost', 'data-act': 'setup-guide', onclick: () => { step = 'guide'; render(); } }, t(lang, 'guide')));
      col.append(h('button', { class: 'btn ghost', 'data-act': 'explore', onclick: () => { close(); hooks.onExplore(); } }, t(lang, 'explore')));
      dlg.append(col);
      (col.querySelector('.primary') as HTMLElement | null)?.focus();
      return;
    }
    // ---- player count ----
    const counts = h('div', { class: 'seg big', role: 'radiogroup', 'aria-label': t(lang, 'playerCount') });
    for (let n = 2; n <= 6; n++) counts.append(h('button', { class: n === count ? 'segbtn on' : 'segbtn', role: 'radio', 'aria-checked': String(n === count), 'data-count': n, onclick: () => { count = n; render(); } }, String(n)));
    dlg.append(h('div', { class: 'setup-row' }, h('div', { class: 'setup-label' }, t(lang, 'playerCount')), counts));
    // ---- seats ----
    const list = h('div', { class: 'seats' });
    for (let i = 0; i < count; i++) {
      const s = seats[i];
      const toks = h('div', { class: 'tokpick', role: 'radiogroup', 'aria-label': t(lang, 'tokenOf', { n: i + 1 }) });
      for (const tk of TOKENS) {
        const on = s.token === tk.id;
        toks.append(h('button', {
          class: on ? 'tokbtn on' : 'tokbtn', role: 'radio', 'aria-checked': String(on), 'aria-label': tk[lang], title: tk[lang],
          html: tokenSvg(tk.id, on ? SEAT_COLORS[i] : '#9a9488', 30),
          onclick: () => { const other = seats.findIndex((q, k) => k !== i && k < 6 && q.token === tk.id); if (other >= 0) seats[other].token = s.token; s.token = tk.id; render(); },
        }));
      }
      const name = h('input', { class: 'name', type: 'text', maxlength: 16, value: s.name, 'aria-label': t(lang, 'nameOf', { n: i + 1 }), 'data-seat-name': i, oninput: (e: Event) => { s.name = (e.target as HTMLInputElement).value; s.touched = true; } });
      const kind = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t(lang, 'kindOf', { n: i + 1 }) },
        h('button', { class: s.bot ? 'segbtn' : 'segbtn on', role: 'radio', 'aria-checked': String(!s.bot), 'data-seat-human': i, onclick: () => { s.bot = false; render(); } }, t(lang, 'human')),
        h('button', { class: s.bot ? 'segbtn on' : 'segbtn', role: 'radio', 'aria-checked': String(s.bot), 'data-seat-bot': i, onclick: () => { s.bot = true; render(); } }, t(lang, 'bot')));
      list.append(h('div', { class: 'seat', style: `--seat:${SEAT_COLORS[i]}` },
        h('div', { class: 'seat-n', html: tokenSvg(s.token, SEAT_COLORS[i], 34) }), h('div', { class: 'seat-main' }, h('div', { class: 'seat-line' }, name, kind), toks)));
    }
    dlg.append(list);
    const fin = boardFinish();
    const R = (BOARD.settings.rounds_by_players ?? {})[String(count)];
    const mins = [0, 0, 42, 45, 50, 54, 55][count];
    const how = fin ? t(lang, 'startFinish', { a: spaceName(BOARD.start, lang), n: fin.circuits[String(count)] ?? '?', b: spaceName(fin.space, lang) }) : R ? t(lang, 'rounds', { n: R, m: mins }) : '';
    dlg.append(h('p', { class: 'setup-note' }, how + (how ? ' · ' : '') + t(lang, 'firstMover')));
    dlg.append(h('div', { class: 'setup-actions' },
      h('button', { class: 'btn ghost', onclick: () => { step = 'welcome'; render(); } }, t(lang, 'back')),
      h('button', {
        class: 'btn primary', 'data-act': 'start', onclick: () => {
          close();
          hooks.onStart({ seed: hooks.seed(), players: seats.slice(0, count).map((s, i) => ({ name: s.name.trim() || names[i], token: s.token, color: SEAT_COLORS[i], bot: s.bot })) });
        },
      }, t(lang, 'start'))));
  };
  render();
  return close;
}
