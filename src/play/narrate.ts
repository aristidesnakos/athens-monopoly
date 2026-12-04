// Plain-language lines for the event log, in the current language.
import type { GameEvent, GameState } from '../game';
import { arrivalOf, card, pick, space, spaceName } from './content';
import { money, t, type Lang } from './i18n';

export function narrate(ev: GameEvent, s: GameState, lang: Lang): string | null {
  const P = (seat: number) => s.players[seat]?.name ?? '?';
  const S = (id: string) => spaceName(id, lang);
  const c = (n: number) => money(lang, n);
  switch (ev.type) {
    case 'round_started': return t(lang, 'n_round', { r: ev.round });
    case 'turn_started': return ev.exiled ? t(lang, 'n_turn_exiled', { p: P(ev.seat) }) : ev.held ? t(lang, 'n_turn_held', { p: P(ev.seat) }) : null;
    case 'rolled': return t(lang, 'n_rolled', { p: P(ev.seat), a: ev.dice[0], b: ev.dice[1] ?? 0, t: ev.total });
    case 'landed': return ev.ignored ? null : t(lang, 'n_landed', { p: P(ev.seat), s: S(ev.space) });
    case 'arrived': return t(lang, 'n_landed', { p: P(ev.seat), s: S(ev.space) });
    case 'passed': return t(lang, space(ev.space).kind === 'start' ? 'n_passed_salary' : 'n_passed', { p: P(ev.seat), s: S(ev.space) });
    case 'money': {
      if (ev.amount === 0) return null;
      if (ev.reason === 'buy' || ev.reason === 'market' || ev.reason === 'compulsory_purchase' || ev.reason === 'upgrade' || ev.reason === 'upgrade_sale' || ev.reason === 'pledge' || ev.reason === 'unpledge' || ev.reason === 'trade' || ev.reason === 'race') return null;
      if (ev.from === 'bank' && ev.to !== 'bank') return t(lang, 'n_money_bank_in', { p: P(ev.to), c: c(ev.amount) });
      if (ev.to === 'bank' && ev.from !== 'bank') return ev.reason === 'fare' ? t(lang, 'n_money_fare', { p: P(ev.from), c: c(ev.amount) }) : ev.space ? t(lang, 'n_money_tax', { p: P(ev.from), c: c(ev.amount), s: S(ev.space) }) : t(lang, 'n_money_bank_out', { p: P(ev.from), c: c(ev.amount) });
      if (ev.from !== 'bank' && ev.to !== 'bank') return ev.reason === 'rent' && ev.space ? t(lang, 'n_money_rent', { p: P(ev.from), q: P(ev.to), c: c(ev.amount), s: S(ev.space) }) : t(lang, 'n_money_pp', { p: P(ev.from), q: P(ev.to), c: c(ev.amount) });
      return null;
    }
    case 'bought': return ev.via === 'compulsory' ? t(lang, 'n_bought_compel', { p: P(ev.seat), q: P(ev.from ?? 0), s: S(ev.space), c: c(ev.price) }) : t(lang, ev.via === 'market' ? 'n_bought_market' : 'n_bought', { p: P(ev.seat), s: S(ev.space), c: c(ev.price) });
    case 'declined': return t(lang, 'n_declined', { p: P(ev.seat), s: S(ev.space) });
    case 'skipped': return ev.what === 'buy' && ev.space ? t(lang, 'n_skip_buy', { p: P(ev.seat), s: S(ev.space) }) : null;
    case 'kleos': return ev.delta === 0 ? null : t(lang, ev.delta > 0 ? 'n_kleos_up' : 'n_kleos_down', { p: P(ev.seat), k: Math.abs(ev.delta) });
    case 'held': return t(lang, 'n_held', { p: P(ev.seat), n: ev.total });
    case 'exile_ended': return t(lang, 'n_exile_ended', { p: P(ev.seat) });
    case 'card_drawn': return t(lang, 'n_card', { p: P(ev.seat), t: pick(card(ev.card)?.card.title, lang) });
    case 'upgraded': return t(lang, ev.free ? 'n_upgraded_free' : 'n_upgraded', { p: P(ev.seat), s: S(ev.space), l: ev.level });
    case 'upgrade_sold': return t(lang, 'n_upgrade_sold', { p: P(ev.seat), s: S(ev.space) });
    case 'pledged': return t(lang, 'n_pledged', { p: P(ev.seat), s: S(ev.space) });
    case 'unpledged': return t(lang, 'n_unpledged', { p: P(ev.seat), s: S(ev.space) });
    case 'trade_proposed': return t(lang, 'n_trade_proposed', { p: P(ev.offer.from), q: P(ev.offer.to) });
    case 'trade_accepted': return t(lang, 'n_trade_accepted', { p: P(ev.offer.from), q: P(ev.offer.to) });
    case 'trade_rejected': return t(lang, 'n_trade_rejected', { p: P(ev.offer.from), q: P(ev.offer.to) });
    case 'rode': return t(lang, 'n_rode', { p: P(ev.seat), s: S(ev.to) });
    case 'ride_declined': return t(lang, 'n_ride_declined', { p: P(ev.seat) });
    case 'decree_proposed': return t(lang, 'n_decree', { p: P(ev.seat), d: decreeName(s, ev.decree, lang) });
    case 'ballot_cast': return t(lang, 'n_ballot', { p: P(ev.seat) });
    case 'vote_result': return t(lang, ev.passed ? 'n_vote_pass' : 'n_vote_fail', { y: ev.yes, n: ev.no });
    case 'trial_declined': return t(lang, 'n_trial_declined', { p: P(ev.seat) });
    case 'trial_opened': return t(lang, 'n_trial_opened', { p: P(ev.prosecutor), q: P(ev.defendant) });
    case 'trial_dice': return t(lang, 'trialDice', { prosecutor: P(ev.prosecutor), defendant: P(ev.defendant), a: ev.prosecutorRoll, b: ev.defendantRoll });
    case 'verdict': return t(lang, ev.guilty ? 'n_verdict_g' : 'n_verdict_i', { q: P(ev.defendant), g: ev.guiltyVotes, i: ev.innocentVotes });
    case 'ostracism_opened': return t(lang, 'n_ostra_open', { p: P(ev.seat) });
    case 'ostracism_result': return ev.exiled === null ? t(lang, 'n_ostra_none') : null;
    case 'ostracised': return t(lang, 'n_ostracised', { p: P(ev.seat), n: ev.turns });
    case 'race_result': return ev.winners.length === 1 ? t(lang, 'n_race_win', { p: P(ev.winners[0]), c: c(ev.prize), k: ev.kleos }) : t(lang, 'n_race_tie');
    case 'market_passed': return t(lang, 'n_market_passed', { p: P(ev.seat) });
    case 'pledges_released': return ev.spaces.length ? t(lang, 'n_pledges_released', { p: P(ev.seat) }) : null;
    case 'debt': return t(lang, 'n_debt', { p: P(ev.seat), c: c(ev.owed) });
    case 'bankrupt': return t(lang, 'n_bankrupt', { p: P(ev.seat) });
    case 'property_transferred': return ev.reason === 'bankruptcy' ? (ev.to === null ? t(lang, 'n_transfer_bank', { s: S(ev.space) }) : t(lang, 'n_transfer', { s: S(ev.space), q: P(ev.to) })) : null;
    case 'game_over': return t(lang, 'n_game_over');
    default: {
      // events added by the finish-and-arrival contract (ENGINE_NOTES.md §4); typed loosely so
      // the UI builds against engines with and without them
      const e = ev as unknown as { type: string; seat?: number; space?: string; place?: number; kleos?: number; by?: number; circuits?: number; required?: number; finalApproach?: boolean };
      if (e.type === 'arrival' && e.space) { const a = arrivalOf(s.rules, e.space); return a ? t(lang, 'n_arrival', { t: a.title[lang], x: a.text[lang] }) : null; }
      if (e.type === 'finished') return t(lang, 'n_finished', { p: P(e.seat ?? 0), n: e.place ?? 1, k: e.kleos ?? 0 });
      if (e.type === 'finale_started') return t(lang, 'n_finale', { p: P(e.by ?? 0) });
      if (e.type === 'circuit_completed') return e.finalApproach ? t(lang, 'n_circuit_final', { p: P(e.seat ?? 0) }) : t(lang, 'n_circuit', { p: P(e.seat ?? 0), n: e.circuits ?? 0, N: e.required ?? 0 });
      return null;
    }
  }
}

/** A decree's text comes from the board content (the Pnyx space carries the list). */
export function decreeName(s: GameState, id: string, lang: Lang): string {
  for (const sp of s.rules.spaces) {
    const e = sp.effect as { type?: string; decrees?: { id: string; en: string; el: string }[] } | null | undefined;
    if (e && e.type === 'vote') { const d = e.decrees?.find(x => x.id === id); if (d) return d[lang]; }
  }
  return id;
}
