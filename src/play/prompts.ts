// One interface per engine prompt kind. Everything offered here comes from legalActions()
// (trades are built from tradeable() and checked with tradeProblem()); the buttons only send
// actions, they decide nothing.
import {
  legalActions, liquidationValue, pledgeValue, propertiesOf, rentOf, tradeProblem, tradeable, unpledgeCost, upgradeCost, upgradeRefund,
  type Action, type GameState, type Pending, type Seat, type TradeOffer,
} from '../game';
import { arrivalOf, finishOf, group, pick, space, spaceName } from './content';
import type { Effect } from '../game';
import { h } from './dom';
import { money, t, type Lang } from './i18n';
import { decreeName } from './narrate';
import { tokenSvg } from './tokens';

export interface PromptCtx {
  lang: Lang;
  /** The engine state as this seat may see it (viewFor). */
  state: GameState;
  seat: Seat;
  seats: { token: string; color: string; bot: boolean }[];
  act(a: Action): void;
  /** Sub-view of the MANAGE prompt, kept by the controller across re-renders. */
  ui: { sub: 'main' | 'manage' | 'trade'; trade: TradeDraft | null; marketTab: 'buy' | 'compel' };
  rerender(): void;
  /** Space the acting player has just arrived at, for the lore block. */
  arrival: string | null;
  /** Lines narrated since this player's last decision. */
  recent: string[];
  /** What happened at the space just landed on (rent, purchase, the event's results). */
  happened: string[];
  /** Ask the map to pulse these spaces and accept clicks on them. */
  targets(map: Record<string, Action>): void;
  showSpace(id: string): void;
}

export interface TradeDraft { to: Seat; giveCash: number; getCash: number; give: Set<string>; get: Set<string> }

export interface PromptView { title: string; body: (HTMLElement | null)[]; actions: HTMLElement[]; secret?: boolean }

export function chip(ctx: { state: GameState; seats: PromptCtx['seats'] }, seat: Seat, size = 20): HTMLElement {
  return h('span', { class: 'chip', html: tokenSvg(ctx.seats[seat].token, ctx.seats[seat].color, size) }, h('span', { class: 'chip-name' }, ctx.state.players[seat].name));
}

function btn(label: string | (Node | string)[], a: Action | (() => void), ctx: PromptCtx, opts: { primary?: boolean; def?: boolean; act?: string; sub?: string; cls?: string; disabled?: boolean } = {}): HTMLButtonElement {
  const b = h('button', {
    class: 'btn' + (opts.primary ? ' primary' : '') + (opts.cls ? ' ' + opts.cls : ''),
    'data-act': opts.act ?? (typeof a === 'function' ? undefined : a.type), 'data-default': opts.def ? '1' : undefined, disabled: opts.disabled ? true : undefined,
    onclick: () => (typeof a === 'function' ? a() : ctx.act(a)),
  }, ...(Array.isArray(label) ? label : [label]));
  if (opts.sub) b.append(h('span', { class: 'btn-sub' }, opts.sub));
  return b;
}

export function levelPips(level: number, max = 3): HTMLElement {
  const e = h('span', { class: 'pips', 'aria-hidden': 'true' });
  for (let i = 0; i < max; i++) e.append(h('i', { class: i < level ? 'on' : '' }));
  return e;
}

/** Name, district, price and rent ladder of a space, with its lore. */
/** A one-line reading of a simple effect (pass effects); null when it is not a plain gain or cost. */
export function effectLine(e: Effect | null | undefined, lang: Lang): string | null {
  if (!e) return null;
  if (e.type === 'collect' && e.amount && !e.per_property && (e.who ?? 'self') === 'self') return t(lang, 'fxCollect', { c: money(lang, e.amount) });
  if (e.type === 'pay' && e.amount && !e.per_property && !e.per_level && (e.who ?? 'self') === 'self') return t(lang, 'fxPay', { c: money(lang, e.amount) });
  if (e.type === 'kleos' && e.amount > 0 && (e.who ?? 'self') === 'self') return t(lang, 'fxKleos', { k: e.amount });
  return null;
}

export function spaceCard(id: string, st: GameState | null, lang: Lang, seats: PromptCtx['seats'], opts: { lore?: boolean; compact?: boolean; event?: boolean; happened?: string[] } = {}): HTMLElement {
  const sp = space(id), g = group(sp.group), ps = st?.props[id];
  const card = h('div', { class: 'spacecard' + (opts.compact ? ' compact' : ''), style: `--district:${g?.color ?? '#6b6456'}` });
  card.append(h('div', { class: 'kicker' }, t(lang, ('kind_' + sp.kind) as 'kind_start') + (g ? ' · ' + g[lang] : '')));
  card.append(h('div', { class: 'name' }, sp[lang]));
  card.append(h('div', { class: 'second', lang: lang === 'el' ? 'en' : 'el' }, sp[lang === 'el' ? 'en' : 'el']));
  if (sp.kind === 'property' && sp.rent && ps && st) {
    const owner = ps.owner;
    const row = h('div', { class: 'facts' });
    row.append(h('span', { class: 'fact' }, h('b', null, t(lang, 'price')), ' ', money(lang, sp.price ?? 0)));
    row.append(h('span', { class: 'fact' }, h('b', null, t(lang, 'upgradeCost')), ' ', money(lang, upgradeCost(st, id))));
    row.append(h('span', { class: 'fact' }, h('b', null, t(lang, 'owner')), ' ', owner === null ? t(lang, 'unowned') : chip({ state: st, seats }, owner, 16)));
    card.append(row);
    const ladder = h('div', { class: 'ladder', role: 'list', 'aria-label': t(lang, 'rent') });
    sp.rent.forEach((r, i) => {
      const cur = owner !== null && ps.level === i;
      const val = cur ? rentOf(st, id) : r;
      ladder.append(h('span', { class: cur ? 'rung on' : 'rung', role: 'listitem' }, h('small', null, i === 0 ? t(lang, 'rent') : t(lang, 'level', { n: i })), money(lang, val)));
    });
    card.append(ladder);
    if (ps.pledged) card.append(h('div', { class: 'badge warn' }, t(lang, 'pledged')));
  }
  // the space's arrival event, straight from the engine's compiled rules (any space can have one)
  else if (sp.kind === 'property' && sp.price) card.append(h('div', { class: 'facts' }, h('span', { class: 'fact' }, h('b', null, t(lang, 'price')), ' ', money(lang, sp.price)), sp.rent ? h('span', { class: 'fact' }, h('b', null, t(lang, 'rent')), ' ', sp.rent.map(r => money(lang, r)).join(' / ')) : null));
  // what happens here: the space's arrival event, straight from the data (any space can have one)
  const arr = arrivalOf(st?.rules, id);
  const fin = finishOf(st?.rules)?.space === id;
  if (arr && opts.event !== false) {
    card.append(h('div', { class: 'arrival' + (fin ? ' golden' : ''), 'data-arrival': arr.id },
      h('div', { class: 'kicker' }, arr.title[lang]),
      arr.outcome ? h('p', { class: 'outcomeline' }, arr.outcome[lang]) : null,
      !opts.compact || !arr.outcome ? h('p', { class: 'arrtext' }, arr.text[lang]) : null));
  }
  const pass = effectLine((sp as { pass_effect?: Effect | null }).pass_effect, lang);
  if (pass && !opts.compact) card.append(h('div', { class: 'passline' }, h('b', null, t(lang, 'passingBy') + ': '), pass));
  if (opts.happened?.length) card.append(h('div', { class: 'happened' }, h('div', { class: 'kicker' }, t(lang, 'whatHappened')), h('ul', null, opts.happened.slice(-5).map(l => h('li', null, l)))));
  if (opts.lore !== false) card.append(h('p', { class: 'lore' }, pick(sp.lore, lang)));
  return card;
}

function recentBlock(ctx: PromptCtx): HTMLElement | null {
  if (!ctx.recent.length) return null;
  return h('ul', { class: 'recent' }, ctx.recent.slice(-4).map(l => h('li', null, l)));
}

function propRow(ctx: PromptCtx, id: string, acts: Action[]): HTMLElement {
  const st = ctx.state, lang = ctx.lang, sp = space(id), g = group(sp.group), ps = st.props[id];
  const row = h('div', { class: 'proprow', style: `--district:${g?.color ?? '#888'}` });
  row.append(h('button', { class: 'propname', onclick: () => ctx.showSpace(id), title: t(lang, 'goThere') }, h('i', { class: 'swatch' }), sp[lang], levelPips(ps.level), ps.pledged ? h('span', { class: 'badge warn' }, t(lang, 'pledgedShort')) : null));
  const bs = h('div', { class: 'propacts' });
  for (const a of acts) {
    if (!('space' in a) || a.space !== id) continue;
    if (a.type === 'upgrade') bs.append(btn(t(lang, 'upgrade', { c: money(lang, upgradeCost(st, id)) }), a, ctx, { cls: 'small' }));
    else if (a.type === 'sell_upgrade') bs.append(btn(t(lang, 'sellUpgrade', { c: money(lang, upgradeRefund(st, id)) }), a, ctx, { cls: 'small' }));
    else if (a.type === 'pledge') bs.append(btn(t(lang, 'pledge', { c: money(lang, pledgeValue(st, id)) }), a, ctx, { cls: 'small' }));
    else if (a.type === 'unpledge') bs.append(btn(t(lang, 'unpledge', { c: money(lang, unpledgeCost(st, id)) }), a, ctx, { cls: 'small' }));
  }
  row.append(bs);
  return row;
}

function sideText(st: GameState, lang: Lang, cash: number, spaces: string[]): string {
  const parts = [...(cash ? [money(lang, cash)] : []), ...spaces.map(id => spaceName(id, lang))];
  return parts.length ? parts.join(', ') : t(lang, 'nothing');
}

export function offerBlock(ctx: { state: GameState; seats: PromptCtx['seats']; lang: Lang }, o: TradeOffer): HTMLElement {
  const lang = ctx.lang;
  return h('div', { class: 'offer' },
    h('div', { class: 'offer-side' }, h('div', { class: 'offer-h' }, t(lang, 'youGive', { name: ctx.state.players[o.from].name })), h('div', { class: 'offer-v' }, sideText(ctx.state, lang, o.give.cash, o.give.spaces))),
    h('div', { class: 'offer-arrow', 'aria-hidden': 'true' }, '⇄'),
    h('div', { class: 'offer-side' }, h('div', { class: 'offer-h' }, t(lang, 'youGet', { name: ctx.state.players[o.to].name })), h('div', { class: 'offer-v' }, sideText(ctx.state, lang, o.get.cash, o.get.spaces))));
}

function tradeBuilder(ctx: PromptCtx, p: Extract<Pending, { kind: 'manage' }>): PromptView {
  const st = ctx.state, lang = ctx.lang, me = ctx.seat;
  const d = (ctx.ui.trade ??= { to: p.tradePartners[0], giveCash: 0, getCash: 0, give: new Set(), get: new Set() });
  if (!p.tradePartners.includes(d.to)) { d.to = p.tradePartners[0]; d.get.clear(); d.getCash = 0; }
  const offer: TradeOffer = { from: me, to: d.to, give: { cash: d.giveCash, spaces: [...d.give] }, get: { cash: d.getCash, spaces: [...d.get] } };
  const problem = tradeProblem(st, offer);
  const partners = h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': t(lang, 'tradeWith') },
    p.tradePartners.map(q => h('button', { class: q === d.to ? 'segbtn on' : 'segbtn', role: 'radio', 'aria-checked': String(q === d.to), 'data-partner': q, onclick: () => { d.to = q; d.get.clear(); d.getCash = 0; ctx.rerender(); } }, chip(ctx, q, 18))));
  const side = (who: Seat, set: Set<string>, cash: number, setCash: (n: number) => void, key: string) => {
    const box = h('fieldset', { class: 'tradeside' }, h('legend', null, t(lang, 'youGive', { name: st.players[who].name })));
    const input = h('input', { type: 'number', min: 0, max: st.players[who].cash, step: 10, value: cash || '', placeholder: '0', inputmode: 'numeric', 'aria-label': `${t(lang, 'cashAmount')}: ${st.players[who].name}`, 'data-trade-cash': key,
      onchange: (e: Event) => { setCash(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0))); ctx.rerender(); } });
    box.append(h('label', { class: 'cashin' }, '₯', input, h('small', null, '/ ' + money(lang, st.players[who].cash))));
    const list = tradeable(st, who);
    if (!list.length) box.append(h('div', { class: 'muted' }, t(lang, 'noTradeable')));
    for (const id of list) {
      const g = group(space(id).group);
      box.append(h('label', { class: 'check', style: `--district:${g?.color ?? '#888'}` },
        h('input', { type: 'checkbox', checked: set.has(id), 'data-trade-space': id, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) set.add(id); else set.delete(id); ctx.rerender(); } }),
        h('i', { class: 'swatch' }), spaceName(id, lang), st.props[id].pledged ? h('span', { class: 'badge warn' }, t(lang, 'pledgedShort')) : null));
    }
    return box;
  };
  const why = !problem ? null : problem === 'empty trade' ? t(lang, 'tp_empty') : problem.includes('lacks the cash') ? t(lang, 'tp_cashA', { name: st.players[problem.startsWith('proposer') ? me : d.to].name }) : t(lang, 'tp_other');
  return {
    title: t(lang, 'trade'),
    body: [h('p', { class: 'hint' }, t(lang, 'tradeHint')), !tradeable(st, me).length && !tradeable(st, d.to).length ? h('p', { class: 'muted small', 'data-note': 'no-props' }, t(lang, 'tradeNoProps')) : null, partners, h('div', { class: 'tradegrid' }, side(me, d.give, d.giveCash, n => { d.giveCash = n; }, 'give'), side(d.to, d.get, d.getCash, n => { d.getCash = n; }, 'get')), why ? h('div', { class: 'muted', role: 'status' }, why) : null],
    actions: [
      btn(t(lang, 'cancel'), () => { ctx.ui.sub = 'main'; ctx.ui.trade = null; ctx.rerender(); }, ctx, { cls: 'ghost', act: 'trade-cancel' }),
      btn(t(lang, 'propose'), () => { ctx.ui.sub = 'main'; ctx.ui.trade = null; ctx.act({ type: 'propose_trade', seat: me, to: offer.to, give: offer.give, get: offer.get }); }, ctx, { primary: true, act: 'trade-propose', disabled: !!problem }),
    ],
  };
}

/** Build the prompt for `ctx.seat`, who is one of `state.pending.seats`. */
export function buildPrompt(ctx: PromptCtx): PromptView {
  const st = ctx.state, lang = ctx.lang, me = ctx.seat, p = st.pending!;
  const acts = legalActions(st, me);
  const find = <T extends Action['type']>(type: T) => acts.find(a => a.type === type) as Extract<Action, { type: T }> | undefined;
  const P = (q: Seat) => st.players[q].name;
  const arrival = ctx.arrival ? spaceCard(ctx.arrival, st, lang, ctx.seats, { compact: true, lore: false, happened: ctx.happened }) : null;
  ctx.targets({});

  switch (p.kind) {
    case 'manage': {
      if (ctx.ui.sub === 'trade' && p.tradePartners.length) return tradeBuilder(ctx, p);
      const mine = propertiesOf(st, me);
      if (ctx.ui.sub === 'manage') {
        return {
          title: t(lang, 'manage'),
          body: [mine.length ? h('div', { class: 'proplist' }, mine.map(id => propRow(ctx, id, acts))) : h('div', { class: 'muted' }, t(lang, 'noProps')), h('div', { class: 'muted small' }, t(lang, 'needMajority'))],
          actions: [btn(t(lang, 'done'), () => { ctx.ui.sub = 'main'; ctx.rerender(); }, ctx, { primary: true, def: true, act: 'manage-done' })],
        };
      }
      const done = find('done')!;
      const main = p.stage === 'before_roll' ? btn(t(lang, 'roll'), done, ctx, { primary: true, def: true, act: 'roll', cls: 'big' })
        : p.stage === 'held' ? btn(t(lang, 'stayHeld'), done, ctx, { primary: true, def: true, act: 'end' })
          : btn(t(lang, 'endTurn'), done, ctx, { primary: true, def: true, act: 'end' });
      // one obvious action; managing and trading are optional and sit below it as quiet links
      const links = h('div', { class: 'sidelinks' });
      if (mine.length) links.append(btn(t(lang, 'manage'), () => { ctx.ui.sub = 'manage'; ctx.rerender(); }, ctx, { act: 'manage', cls: 'link' }));
      if (p.tradePartners.length) links.append(btn(t(lang, 'trade'), () => { ctx.ui.sub = 'trade'; ctx.rerender(); }, ctx, { act: 'trade', cls: 'link' }));
      const held = p.stage === 'held' ? h('div', { class: 'badge warn' }, t(lang, 'heldLong', { n: st.players[me].hold })) : null;
      const hint = h('p', { class: 'hint' }, t(lang, p.stage === 'before_roll' ? 'turnHint' : p.stage === 'held' ? 'heldHint' : 'afterHint'));
      return { title: t(lang, 'yourMove', { name: P(me) }), body: [arrival, held, arrival ? null : recentBlock(ctx), hint], actions: [main, links] };
    }
    case 'liquidate': {
      const need = p.debt.owed - st.players[me].cash;
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [h('p', null, t(lang, 'liquidateQ', { name: P(me), owed: money(lang, p.debt.owed), cash: money(lang, st.players[me].cash), need: money(lang, need) })),
          h('div', { class: 'muted small' }, `${money(lang, liquidationValue(st, me))} max`),
          h('div', { class: 'proplist' }, propertiesOf(st, me).map(id => propRow(ctx, id, acts)))],
        actions: [btn(t(lang, 'autoLiq'), find('auto_liquidate')!, ctx, { primary: true, def: true })],
      };
    }
    case 'trade_response':
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [h('p', null, t(lang, 'tradeOffer', { from: P(p.offer.from), to: P(p.offer.to) })), offerBlock(ctx, p.offer)],
        actions: [btn(t(lang, 'reject'), find('reject_trade')!, ctx, { def: true }), btn(t(lang, 'accept'), find('accept_trade')!, ctx, { primary: true })],
      };
    case 'buy':
      return {
        title: t(lang, 'buyQ', { space: spaceName(p.space, lang), c: money(lang, p.price) }),
        body: [spaceCard(p.space, st, lang, ctx.seats), recentBlock(ctx)],
        actions: [btn(t(lang, 'decline'), find('decline')!, ctx, { def: true }), btn(t(lang, 'buy', { c: money(lang, p.price) }), find('buy')!, ctx, { primary: true })],
      };
    case 'choice':
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [arrival, recentBlock(ctx), h('div', { class: 'options' }, p.options.map((o, i) => btn(o[lang], { type: 'choose', seat: me, option: o.id }, ctx, { cls: 'option', def: i === 0, act: 'choose:' + o.id })))],
        actions: [],
      };
    case 'ride': {
      const map: Record<string, Action> = {};
      const list = acts.filter((a): a is Extract<Action, { type: 'ride' }> => a.type === 'ride' && a.to !== null);
      for (const a of list) map[a.to!] = a;
      ctx.targets(map);
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [arrival, h('p', null, t(lang, 'rideQ', { c: money(lang, p.fare) })), h('div', { class: 'options' }, list.map(a => btn(t(lang, 'rideTo', { space: spaceName(a.to!, lang) }), a, ctx, { cls: 'option', act: 'ride:' + a.to })))],
        actions: [btn(t(lang, 'stay'), { type: 'ride', seat: me, to: null }, ctx, { def: true, act: 'ride-stay' })],
      };
    }
    case 'decree':
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [arrival, h('p', null, t(lang, 'decreeQ')), h('div', { class: 'options' }, p.decrees.map((d, i) => btn(d[lang], { type: 'decree', seat: me, decree: d.id }, ctx, { cls: 'option', def: i === 0, act: 'decree:' + d.id })))],
        actions: [],
      };
    case 'vote':
      return {
        title: t(lang, 'decisionFor', { name: P(me) }), secret: true,
        body: [h('p', null, t(lang, 'voteQ', { name: P(p.ctx.actor) })), h('p', { class: 'quote' }, p.decree[lang]), h('div', { class: 'muted small' }, t(lang, 'secret', { name: P(me) }))],
        actions: [btn(t(lang, 'voteNo'), { type: 'vote', seat: me, yes: false }, ctx, { def: true, act: 'vote-no' }), btn(t(lang, 'voteYes'), { type: 'vote', seat: me, yes: true }, ctx, { primary: true, act: 'vote-yes' })],
      };
    case 'defendant':
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [arrival, h('p', null, t(lang, 'trialQ', { fine: money(lang, p.fine), penalty: money(lang, p.penalty) })),
          h('div', { class: 'options' }, p.candidates.map(q => btn([t(lang, 'accuse', { name: '' }), chip(ctx, q, 18)], { type: 'accuse', seat: me, defendant: q }, ctx, { cls: 'option', act: 'accuse:' + q })))],
        actions: [btn(t(lang, 'noTrial'), { type: 'accuse', seat: me, defendant: null }, ctx, { def: true, act: 'accuse-none' })],
      };
    case 'jury':
      return {
        title: t(lang, 'decisionFor', { name: P(me) }), secret: true,
        body: [h('p', null, t(lang, 'juryQ', { prosecutor: P(p.prosecutor), defendant: P(p.defendant) })), h('div', { class: 'muted small' }, t(lang, 'secret', { name: P(me) }))],
        actions: [btn(t(lang, 'innocent'), { type: 'verdict', seat: me, guilty: false }, ctx, { def: true, act: 'verdict-innocent' }), btn(t(lang, 'guilty'), { type: 'verdict', seat: me, guilty: true }, ctx, { primary: true, act: 'verdict-guilty' })],
      };
    case 'ostracism':
    case 'ostracism_pick': {
      const secret = p.kind === 'ostracism';
      const names = acts.filter((a): a is Extract<Action, { type: 'ostracize' }> => a.type === 'ostracize' && a.name !== null);
      return {
        title: t(lang, 'decisionFor', { name: P(me) }), secret,
        body: [secret ? null : arrival, h('p', null, t(lang, secret ? 'ostraQ' : 'ostraPickQ', { n: p.turns })),
          h('div', { class: 'options' }, names.map(a => btn([t(lang, 'ostraName', { name: '' }), chip(ctx, a.name!, 18)], a, ctx, { cls: 'option', act: 'ostracize:' + a.name }))),
          secret ? h('div', { class: 'muted small' }, t(lang, 'secret', { name: P(me) })) : null],
        actions: [btn(t(lang, secret ? 'abstain' : 'nobody'), { type: 'ostracize', seat: me, name: null }, ctx, { def: true, act: 'ostracize-none' })],
      };
    }
    case 'market': {
      const map: Record<string, Action> = {};
      const buys = acts.filter((a): a is Extract<Action, { type: 'market_buy' }> => a.type === 'market_buy');
      const compels = acts.filter((a): a is Extract<Action, { type: 'market_compel' }> => a.type === 'market_compel');
      for (const a of [...compels, ...buys]) map[a.space] = a;
      ctx.targets(map);
      const tab = ctx.ui.marketTab === 'compel' && compels.length ? 'compel' : buys.length ? 'buy' : compels.length ? 'compel' : 'buy';
      const tabs = h('div', { class: 'seg', role: 'tablist' },
        h('button', { class: tab === 'buy' ? 'segbtn on' : 'segbtn', role: 'tab', 'aria-selected': String(tab === 'buy'), disabled: !buys.length || undefined, onclick: () => { ctx.ui.marketTab = 'buy'; ctx.rerender(); } }, `${t(lang, 'marketBuy')} (${buys.length})`),
        h('button', { class: tab === 'compel' ? 'segbtn on' : 'segbtn', role: 'tab', 'aria-selected': String(tab === 'compel'), disabled: !compels.length || undefined, 'data-act': 'market-tab-compel', onclick: () => { ctx.ui.marketTab = 'compel'; ctx.rerender(); } }, `${t(lang, 'marketCompel')} (${compels.length})`));
      const item = (id: string, price: number, a: Action, owner: Seat | null) => {
        const g = group(space(id).group);
        return h('button', { class: 'btn option market', style: `--district:${g?.color ?? '#888'}`, 'data-act': a.type + ':' + id, onclick: () => ctx.act(a) },
          h('i', { class: 'swatch' }), h('span', { class: 'grow' }, spaceName(id, lang), owner !== null ? h('small', null, ' ' + t(lang, 'from', { name: P(owner) })) : null), h('b', null, money(lang, price)));
      };
      const list = tab === 'buy' ? buys.map(a => item(a.space, space(a.space).price ?? 0, a, null)) : compels.map(a => item(a.space, p.compel.find(c => c.space === a.space)?.price ?? 0, a, st.props[a.space].owner));
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [arrival, h('p', null, t(lang, 'marketQ', { p: p.premium })), tabs, h('div', { class: 'options scroll' }, list)],
        actions: [btn(t(lang, 'marketPass'), find('market_pass')!, ctx, { def: true })],
      };
    }
    case 'free_upgrade': {
      const ups = acts.filter((a): a is Extract<Action, { type: 'free_upgrade' }> => a.type === 'free_upgrade' && a.space !== null);
      const map: Record<string, Action> = {};
      for (const a of ups) map[a.space!] = a;
      ctx.targets(map);
      return {
        title: t(lang, 'decisionFor', { name: P(me) }),
        body: [h('p', null, t(lang, 'freeUpQ')), recentBlock(ctx), h('div', { class: 'options' }, ups.map(a => btn([spaceName(a.space!, lang), levelPips(st.props[a.space!].level)], a, ctx, { cls: 'option', act: 'free_upgrade:' + a.space })))],
        actions: [btn(t(lang, 'noUpgrade'), { type: 'free_upgrade', seat: me, space: null }, ctx, { def: !ups.length, act: 'free_upgrade-none' })],
      };
    }
  }
}

export { decreeName };
