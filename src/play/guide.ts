// The board guide: how a turn works, then every stop in walking order with what happens there.
// Everything about the stops is read from the content data, so content edits need no UI change.
import { SPACES, arrivalOf, boardFinish, group } from './content';
import { h } from './dom';
import { money, t, type Key, type Lang } from './i18n';

export function guideContent(lang: Lang, rules: unknown, onPick?: (id: string) => void): HTMLElement {
  const fin = boardFinish();
  const box = h('div', { class: 'guide' });
  box.append(h('h3', null, t(lang, 'howTurn')));
  box.append(h('ol', { class: 'howturn' }, (['turn1', 'turn2', 'turn3', 'turn4', fin ? 'turn5' : 'turn5nofinish'] as Key[]).map(k => h('li', null, t(lang, k)))));
  box.append(h('h3', null, t(lang, 'allStops', { n: SPACES.length })));
  const list = h('ol', { class: 'stops' });
  for (const sp of SPACES) {
    const g = group(sp.group), arr = arrivalOf(rules, sp.id);
    const tag = sp.kind === 'start' ? t(lang, 'startLabel') : fin?.space === sp.id ? t(lang, 'finishLabel') : t(lang, ('kind_' + sp.kind) as Key);
    const item = h(onPick ? 'button' : 'div', { class: 'stop', 'data-stop': sp.id, onclick: onPick ? () => onPick(sp.id) : undefined },
      h('span', { class: 'stop-n' }, String(sp.order)),
      h('span', { class: 'stop-main' },
        h('b', null, sp[lang]), h('small', null, ' ' + tag + (g ? ' · ' + g[lang] : '') + (sp.price ? ' · ' + money(lang, sp.price) : '')),
        arr ? h('span', { class: 'stop-ev' }, h('i', null, arr.title[lang] + ': '), arr.outcome ? arr.outcome[lang] : arr.text[lang]) : null));
    item.style.setProperty('--district', g?.color ?? (sp.kind === 'start' ? '#c8553a' : fin?.space === sp.id ? '#d9a441' : '#8a8478'));
    list.append(h('li', null, item));
  }
  box.append(list);
  return box;
}
