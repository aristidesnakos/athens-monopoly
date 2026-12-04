/** Landing, rent, MANAGE, trades, debt, bankruptcy and the end of the game (RULES.md §4, §6, §9–12). */
import { describe, expect, it } from 'vitest';
import { defaultAction, legalActions, scoreOf, type GameState } from '../../src/game';
import { act, board, evs, fixtureGame, fx, game, order, own, tweak, type Run } from './helpers';

const base = () => game(4, 1);
const to = (id: string, seat = 0, s = base()) => fx(s, { type: 'move_to', target: id, pass: false }, seat);

function until(r: Run, pred: (s: GameState) => boolean): Run {
  let guard = 0;
  while (!pred(r.state)) {
    if (r.state.result) throw new Error('game ended');
    r = act(r, defaultAction(r.state, r.state.pending!.seats[0])!);
    if (++guard > 2000) throw new Error('until: no progress');
  }
  return r;
}

describe('landing on property', () => {
  it('unowned: buy at its price, or decline and it stays unowned (no auction)', () => {
    const r = to('neapoli', 0, fixtureGame(4, 1)); // fixture: Neapoli's arrival is a plain +₯20
    expect(r.state.pending).toMatchObject({ kind: 'buy', space: 'neapoli', price: 100 });
    const b = act(r, { type: 'buy', seat: 0 });
    expect(b.state.props.neapoli.owner).toBe(0);
    expect(b.state.players[0].cash).toBe(1200 + 20); // ₯100 price, then the housewarming arrival gift
    const d = act(r, { type: 'decline', seat: 0 });
    expect(d.state.props.neapoli.owner).toBeNull();
    expect(d.state.pending).toMatchObject({ kind: 'manage' });
  });

  it('no prompt when the price cannot be paid in cash', () => {
    const s = tweak(fixtureGame(4, 1), (c) => (c.players[0].cash = 99));
    const r = to('neapoli', 0, s);
    expect(r.state.pending).toMatchObject({ kind: 'manage' });
    expect(evs(r, 'skipped')[0]).toMatchObject({ what: 'buy', reason: 'cannot_afford' });
  });

  it('rent: r0, doubled for a whole district (pledged siblings count), r[level] when upgraded, none when pledged or own', () => {
    const rent = (id: string) => board.spaces.find((x) => x.id === id)!.rent!; // ladders are balance data, read them
    const rentPaid = (s: GameState, id: string) => evs(to(id, 0, s), 'money').find((e) => e.reason === 'rent')?.amount ?? 0;
    let s = tweak(base(), (c) => own(c, 1, 'neapoli', 'kallidromiou'));
    expect(rentPaid(s, 'neapoli')).toBe(rent('neapoli')[0]);
    s = tweak(s, (c) => {
      own(c, 1, 'exarcheia_sq');
      c.props.exarcheia_sq.pledged = true;
    });
    expect(rentPaid(s, 'neapoli')).toBe(2 * rent('neapoli')[0]);
    expect(rentPaid(s, 'exarcheia_sq')).toBe(0);
    s = tweak(s, (c) => (c.props.kallidromiou.level = 2));
    expect(rentPaid(s, 'kallidromiou')).toBe(rent('kallidromiou')[2]);
    expect(rentPaid(tweak(s, (c) => own(c, 0, 'neapoli')), 'neapoli')).toBe(0);
    const held = tweak(s, (c) => Object.assign(c.players[1], { hold: 2, exiled: true }));
    expect(rentPaid(held, 'kallidromiou')).toBe(rent('kallidromiou')[2]);
  });

  it('passing Syntagma by dice or move pays the salary; landing on it pays once', () => {
    const r = fx(tweak(base(), (c) => (c.players[0].pos = 40)), { type: 'move', steps: 6 });
    expect(evs(r, 'passed').map((e) => e.space)).toEqual(['syntagma']);
    expect(evs(r, 'money')[0]).toMatchObject({ from: 'bank', to: 0, amount: 150 });
    const l = fx(tweak(base(), (c) => (c.players[0].pos = 40)), { type: 'move', steps: 4 });
    expect(evs(l, 'money').filter((e) => e.amount === 150)).toHaveLength(1);
  });

  it('a dice turn: roll 2 dice, walk, land, then MANAGE again', () => {
    const r = act(base(), { type: 'done', seat: 0 });
    const roll = evs(r, 'rolled')[0];
    expect(roll.dice).toHaveLength(2);
    expect(roll.dice.every((d) => d >= 1 && d <= 6)).toBe(true);
    expect(evs(r, 'moved')[0]).toMatchObject({ from: 0, to: roll.total, via: 'dice' });
    expect(evs(r, 'landed')[0]).toMatchObject({ depth: 0 });
  });
});

describe('MANAGE', () => {
  const majority = () =>
    tweak(base(), (c) => {
      own(c, 0, 'neapoli', 'kallidromiou', 'voukourestiou');
      own(c, 1, 'exarcheia_sq');
    });

  it('upgrade needs a majority (2 of 3, 2 of 2), no own pledged property in the district, and level < 3', () => {
    const s = majority();
    const ups = legalActions(s).filter((a) => a.type === 'upgrade').map((a) => (a as { space: string }).space);
    expect(ups).toEqual(['neapoli', 'kallidromiou']);
    let r = act(s, { type: 'upgrade', seat: 0, space: 'neapoli' }, { type: 'upgrade', seat: 0, space: 'neapoli' }, { type: 'upgrade', seat: 0, space: 'neapoli' });
    expect(r.state.props.neapoli.level).toBe(3); // no even-building rule
    expect(r.state.players[0].cash).toBe(1300 - 150);
    expect(() => act(r, { type: 'upgrade', seat: 0, space: 'neapoli' })).toThrow(/cannot upgrade/);
    const pledged = act(s, { type: 'pledge', seat: 0, space: 'kallidromiou' });
    expect(() => act(pledged, { type: 'upgrade', seat: 0, space: 'neapoli' })).toThrow(/cannot upgrade/);
    const two = tweak(base(), (c) => own(c, 0, 'athinas', 'psyrri_sq'));
    expect(legalActions(two).filter((a) => a.type === 'upgrade')).toHaveLength(2);
    r = act(s, { type: 'upgrade', seat: 0, space: 'neapoli' }, { type: 'sell_upgrade', seat: 0, space: 'neapoli' });
    expect(r.state.players[0].cash).toBe(1300 - 50 + 25);
  });

  it('pledge 50% at level 0 only; unpledge 55% rounded up to ₯10', () => {
    const s = majority();
    let r = act(s, { type: 'pledge', seat: 0, space: 'voukourestiou' });
    expect(r.state.players[0].cash).toBe(1300 + 180);
    r = act(r, { type: 'unpledge', seat: 0, space: 'voukourestiou' });
    expect(evs(r, 'money').at(-1)).toMatchObject({ amount: 200, reason: 'unpledge' }); // 198 → 200
    const up = act(s, { type: 'upgrade', seat: 0, space: 'neapoli' });
    expect(() => act(up, { type: 'pledge', seat: 0, space: 'neapoli' })).toThrow(/cannot pledge/);
  });

  it('a held (not exiled) player still gets MANAGE during the held turn', () => {
    let r = fx(base(), { type: 'hold', turns: 1 });
    r = until(r, (s) => s.current === 0 && s.turn > 1 && s.pending?.kind === 'manage');
    expect(r.state.pending).toMatchObject({ stage: 'held' });
  });
});

describe('trades', () => {
  const s0 = () =>
    tweak(base(), (c) => {
      own(c, 0, 'neapoli', 'gazi_sq');
      own(c, 1, 'kallidromiou', 'athinas');
      c.props.gazi_sq.pledged = true;
    });

  it('proposal → response by the partner → back to the proposer’s MANAGE', () => {
    const r = act(s0(), { type: 'propose_trade', seat: 0, to: 1, give: { cash: 50, spaces: ['gazi_sq'] }, get: { cash: 0, spaces: ['kallidromiou'] } });
    expect(r.state.pending).toMatchObject({ kind: 'trade_response', seats: [1] });
    const yes = act(r, { type: 'accept_trade', seat: 1 });
    expect(yes.state.props.kallidromiou.owner).toBe(0);
    expect(yes.state.props.gazi_sq).toMatchObject({ owner: 1, pledged: true });
    expect(yes.state.players.slice(0, 2).map((p) => p.cash)).toEqual([1250, 1450]);
    expect(yes.state.pending).toMatchObject({ kind: 'manage', seats: [0], stage: 'before_roll' });
    const no = act(r, { type: 'reject_trade', seat: 1 });
    expect(no.state.props.kallidromiou.owner).toBe(1);
    expect(no.state.pending).toMatchObject({ kind: 'manage', seats: [0] });
  });

  it('rejects upgraded properties, missing cash, empty offers, self and non-owned properties', () => {
    const s = tweak(s0(), (c) => {
      own(c, 1, 'exarcheia_sq');
      c.props.kallidromiou.level = 1;
    });
    const t = (give: { cash: number; spaces: string[] }, get: { cash: number; spaces: string[] }, to = 1) =>
      act(s, { type: 'propose_trade', seat: 0, to, give, get });
    expect(() => t({ cash: 0, spaces: [] }, { cash: 0, spaces: ['kallidromiou'] })).toThrow(/upgraded/);
    expect(() => t({ cash: 5000, spaces: [] }, { cash: 0, spaces: ['athinas'] })).toThrow(/lacks the cash/);
    expect(() => t({ cash: 0, spaces: [] }, { cash: 0, spaces: [] })).toThrow(/empty/);
    expect(() => t({ cash: 1, spaces: [] }, { cash: 0, spaces: [] }, 0)).toThrow(/yourself/);
    expect(() => t({ cash: 0, spaces: ['athinas'] }, { cash: 0, spaces: [] })).toThrow(/not owned/);
    expect(() => t({ cash: -1, spaces: [] }, { cash: 0, spaces: [] })).toThrow(/malformed/);
  });
});

describe('debt and bankruptcy', () => {
  it('a debtor who can raise the money is asked to liquidate, then the payment completes', () => {
    const s = tweak(base(), (c) => {
      c.players[0].cash = 30;
      own(c, 0, 'neapoli', 'kallidromiou', 'dexameni');
      c.props.neapoli.level = 2;
    });
    let r = fx(s, { type: 'pay', amount: 100 });
    expect(r.state.pending).toMatchObject({ kind: 'liquidate', seats: [0], debt: { owed: 100, to: 'bank' } });
    expect(evs(r, 'debt')[0]).toMatchObject({ owed: 100, cash: 30 });
    r = act(r, { type: 'sell_upgrade', seat: 0, space: 'neapoli' }); // +25 → 55
    expect(r.state.pending).toMatchObject({ kind: 'liquidate' });
    r = act(r, { type: 'pledge', seat: 0, space: 'dexameni' }); // +160 → 215, pays 100
    expect(r.state.players[0].cash).toBe(115);
    expect(r.state.pending).toMatchObject({ kind: 'manage' });
  });

  it('auto liquidation: upgrades highest level first, cheapest district first, then pledge cheapest first', () => {
    const s = tweak(base(), (c) => {
      c.players[0].cash = 0;
      own(c, 0, 'neapoli', 'kallidromiou', 'voukourestiou', 'kolonaki_sq');
      c.props.neapoli.level = 1;
      c.props.voukourestiou.level = 1;
      c.props.kolonaki_sq.level = 2;
    });
    const r = act(fx(s, { type: 'pay', amount: 140 }), { type: 'auto_liquidate', seat: 0 });
    const steps = r.events.filter((e) => e.type === 'upgrade_sold' || e.type === 'pledged').map((e) => [e.type, (e as { space: string }).space]);
    expect(steps).toEqual([
      ['upgrade_sold', 'kolonaki_sq'], // 85
      ['upgrade_sold', 'neapoli'], // 25 → 110
      ['upgrade_sold', 'voukourestiou'], // 85 → 195 ≥ 140
    ]);
    expect(r.state.players[0].cash).toBe(55);
  });

  it('bankrupt to one player: everything is liquidated, cash and (pledged) properties go to the creditor; the turn ends at once', () => {
    const s = tweak(base(), (c) => {
      c.players[0].cash = 20;
      own(c, 0, 'neapoli');
      c.props.neapoli.level = 1;
      own(c, 1, 'kolonaki_sq', 'voukourestiou', 'dexameni');
      c.props.kolonaki_sq.level = 3;
    });
    const r = to('kolonaki_sq', 0, s);
    expect(r.state.players[0]).toMatchObject({ bankrupt: true, cash: 0, bankruptOrder: 1 });
    expect(r.state.props.neapoli).toEqual({ owner: 1, level: 0, pledged: true });
    expect(r.state.players[1].cash).toBe(1400 + 20 + 25 + 50);
    expect(evs(r, 'bankrupt')[0]).toEqual({ type: 'bankrupt', seat: 0, creditors: [1] });
    expect(r.state.pending).toMatchObject({ kind: 'manage', seats: [1], stage: 'before_roll' });
  });

  it('bankrupt to the bank or to several players: properties return to the bank, cash split rounding down', () => {
    const s = tweak(base(), (c) => {
      c.players[0].cash = 10;
      own(c, 0, 'neapoli');
      c.props.neapoli.pledged = true;
    });
    const many = fx(s, { type: 'pay', amount: 20, to: 'each_other' });
    expect(many.state.props.neapoli).toEqual({ owner: null, level: 0, pledged: false });
    expect(evs(many, 'money').filter((e) => e.reason === 'bankruptcy').map((e) => [e.to, e.amount])).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
      ['bank', 1],
    ]);
    const bank = fx(s, { type: 'pay', amount: 500 });
    expect(evs(bank, 'money').filter((e) => e.reason === 'bankruptcy')).toEqual([{ type: 'money', from: 0, to: 'bank', amount: 10, reason: 'bankruptcy' }]);
  });

  it('a non-current debtor can be asked to liquidate (the defendant paying a fine)', () => {
    const s = tweak(base(), (c) => {
      c.players[2].cash = 40;
      own(c, 2, 'mets');
    });
    let r = act(fx(s, { type: 'trial', fine: 100, penalty: 50 }), { type: 'accuse', seat: 0, defendant: 2 }, { type: 'verdict', seat: 1, guilty: true }, { type: 'verdict', seat: 3, guilty: true });
    expect(r.state.pending).toMatchObject({ kind: 'liquidate', seats: [2] });
    r = act(r, { type: 'auto_liquidate', seat: 2 });
    expect(r.state.players[2].cash).toBe(40);
    expect(r.state.players[0].cash).toBe(1400);
  });

  it('bankrupt seats are skipped, and the game ends after the turn in which only one player remains', () => {
    const s = tweak(game(3, 1), (c) => (c.players[1].cash = 0));
    let r = fx(s, { type: 'collect', amount: 50, from: 'each_other' });
    expect(r.state.players[1].bankrupt).toBe(true);
    r = until(r, (x) => x.current !== 0);
    expect(r.state.current).toBe(2);
    const two = tweak(game(2, 1), (c) => (c.players[1].cash = 0));
    r = fx(two, { type: 'collect', amount: 50, from: 'each_other' });
    expect(r.state.result).toBeNull();
    r = until(r, (x) => !!x.result || x.current !== 0);
    expect(r.state.result).toMatchObject({ reason: 'last_player', winners: [0] });
    expect(r.state.result!.ranking.map((e) => [e.seat, e.rank, e.bankrupt])).toEqual([
      [0, 1, false],
      [1, 2, true],
    ]);
  });
});

describe('end of game and score', () => {
  it('score = cash + prices (pledged minus pledge value) + levels × upgrade cost + Kleos × 50', () => {
    const s = tweak(base(), (c) => {
      own(c, 0, 'neapoli', 'kallidromiou', 'voukourestiou');
      c.props.neapoli.level = 2;
      c.props.voukourestiou.pledged = true;
      c.players[0].kleos = 3;
    });
    expect(scoreOf(s, 0)).toBe(1300 + 100 + 100 + (360 - 180) + 2 * 50 + 150);
  });

  it('ends after round R; ranking by score, ties by Kleos, then shared; bankrupt players last, later above earlier', () => {
    let r = until({ state: game(3, 1, { rounds: 1 }), events: [] }, (x) => x.current === 2 && x.pending?.kind === 'manage' && x.pending.stage === 'after_land');
    const fixed = (k: number[], bk: (number | null)[] = [null, null, null]) =>
      tweak(r.state, (c) => {
        for (const id of Object.keys(c.props)) c.props[id] = { owner: null, level: 0, pledged: false };
        c.players.forEach((p, i) => Object.assign(p, { cash: 1000, kleos: k[i], bankrupt: bk[i] !== null, bankruptOrder: bk[i] }));
      });
    let x = act(fixed([1, 3, 2]), { type: 'done', seat: 2 });
    expect(x.state.result).toMatchObject({ reason: 'rounds', round: 1, winners: [1] });
    expect(x.state.result!.ranking.map((e) => e.seat)).toEqual([1, 2, 0]);
    // equal money: Kleos decides, equal Kleos: shared
    x = act(
      tweak(fixed([2, 2, 0]), (c) => (c.players[2].cash = 1100)),
      { type: 'done', seat: 2 },
    );
    expect(x.state.result!.ranking.map((e) => [e.seat, e.rank])).toEqual([
      [0, 1],
      [1, 1],
      [2, 3],
    ]);
    expect(x.state.result!.winners).toEqual([0, 1]);
    r = until({ state: game(3, 1, { rounds: 1 }), events: [] }, (y) => y.current === 2 && y.pending?.kind === 'manage' && y.pending.stage === 'after_land');
    x = act(fixed([0, 0, 0], [null, 1, 2]), { type: 'done', seat: 2 });
    expect(x.state.result).toMatchObject({ reason: 'last_player' });
    expect(x.state.result!.ranking.map((e) => e.seat)).toEqual([0, 2, 1]);
  });
});

describe('landing positions', () => {
  it('order helper matches the board', () => {
    expect(order('kerameikos')).toBe(14);
  });
});
