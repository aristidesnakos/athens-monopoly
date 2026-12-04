/** Multi-player civic mechanics (RULES.md §8.3–8.7), including the 2-player fallbacks. */
import { describe, expect, it } from 'vitest';
import { defaultAction, floor10, type Effect, type GameState } from '../../src/game';
import { act, board, evs, fx, game, order, own, tweak, type Run } from './helpers';

const E = (id: string) => board.spaces.find((s) => s.id === id)!.effect as Effect;
const at = (s: GameState, pos: number, seat = 0) => tweak(s, (c) => (c.players[seat].pos = pos));

/** Answer every prompt with its timer default until `pred` holds. */
function until(r: Run, pred: (s: GameState) => boolean): Run {
  let guard = 0;
  while (!pred(r.state)) {
    const seat = r.state.pending!.seats[0];
    r = act(r, defaultAction(r.state, seat)!);
    if (++guard > 500) throw new Error('until: no progress');
  }
  return r;
}

describe('ride (metro)', () => {
  const omonia = () => at(game(4, 1), order('omonia'));

  it('offers the other stations and the start', () => {
    const r = fx(omonia(), E('omonia'));
    expect(r.state.pending).toMatchObject({ kind: 'ride', fare: 20, destinations: ['syntagma', 'monastiraki', 'akropoli'] });
  });

  it('underground: no pass effects except the salary, and arriving at a station does not land', () => {
    const r = act(fx(omonia(), E('omonia')), { type: 'ride', seat: 0, to: 'akropoli' });
    expect(r.state.players[0]).toMatchObject({ pos: order('akropoli'), cash: 1280, kleos: 0 }); // passed the Acropolis: nothing
    expect(evs(r, 'arrived')).toEqual([{ type: 'arrived', seat: 0, space: 'akropoli' }]);
    expect(evs(r, 'landed')).toEqual([]);
    expect(r.state.pending).toMatchObject({ kind: 'manage' });
    const back = act(fx(at(game(4, 1), order('akropoli')), E('akropoli')), { type: 'ride', seat: 0, to: 'monastiraki' });
    expect(back.state.players[0].cash).toBe(1300 - 20 + 150);
  });

  it('riding to Syntagma lands there: the salary once', () => {
    const r = act(fx(omonia(), E('omonia')), { type: 'ride', seat: 0, to: 'syntagma' });
    expect(r.state.players[0].cash).toBe(1300 - 20 + 150);
    expect(evs(r, 'landed')).toEqual([{ type: 'landed', seat: 0, space: 'syntagma', depth: 1, ignored: false }]);
  });

  it('can be declined, and is skipped when the fare cannot be paid', () => {
    expect(evs(act(fx(omonia(), E('omonia')), { type: 'ride', seat: 0, to: null }), 'ride_declined')).toHaveLength(1);
    const poor = tweak(omonia(), (c) => (c.players[0].cash = 10));
    expect(fx(poor, E('omonia')).state.pending).toMatchObject({ kind: 'manage' });
    expect(() => act(fx(omonia(), E('omonia')), { type: 'ride', seat: 0, to: 'omonia' })).toThrow(/cannot ride/);
  });
});

describe('vote (Pnyx)', () => {
  const open = (s = game(4, 1), decree = 'theorikon', seat?: number) => act(fx(s, E('pnyx'), seat), { type: 'decree', seat: seat ?? 0, decree });

  it('the proposer chooses a decree, every non-exiled player votes, strict majority passes', () => {
    const r = open();
    expect(r.state.pending).toMatchObject({ kind: 'vote', seats: [0, 1, 2, 3] });
    const tie = act(r, { type: 'vote', seat: 3, yes: true }, { type: 'vote', seat: 0, yes: true }, { type: 'vote', seat: 1, yes: false }, { type: 'vote', seat: 2, yes: false });
    expect(evs(tie, 'vote_result')[0]).toMatchObject({ yes: 2, no: 2, passed: false });
    expect(evs(tie, 'money')).toEqual([]);
    const pass = act(r, { type: 'vote', seat: 0, yes: true }, { type: 'vote', seat: 1, yes: true }, { type: 'vote', seat: 2, yes: true }, { type: 'vote', seat: 3, yes: false });
    expect(evs(pass, 'vote_result')[0]).toMatchObject({ yes: 3, no: 1, passed: true, ballots: { 0: true, 1: true, 2: true, 3: false } });
    expect(pass.state.players.map((p) => p.cash)).toEqual([1350, 1450, 1550, 1650]);
  });

  it('ballots are private: no result until everyone has voted, and nobody votes twice', () => {
    const r = act(open(), { type: 'vote', seat: 1, yes: true });
    expect(evs(r, 'vote_result')).toEqual([]);
    expect(() => act(r, { type: 'vote', seat: 1, yes: false })).toThrow(/not asked/);
  });

  it('exiled players do not vote', () => {
    const s = tweak(game(4, 1), (c) => Object.assign(c.players[2], { exiled: true, hold: 2 }));
    expect(open(s).state.pending).toMatchObject({ seats: [0, 1, 3] });
  });

  it('two players: both must vote yes', () => {
    const r = open(game(2, 1), 'seisachtheia');
    expect(evs(act(r, { type: 'vote', seat: 0, yes: true }, { type: 'vote', seat: 1, yes: false }), 'vote_result')[0].passed).toBe(false);
    expect(evs(act(r, { type: 'vote', seat: 0, yes: true }, { type: 'vote', seat: 1, yes: true }), 'vote_result')[0].passed).toBe(true);
  });
});

describe('trial (Areopagus)', () => {
  const open = (s = game(4, 1)) => fx(s, E('areopagus'));

  it('may be declined', () => {
    const r = open();
    expect(r.state.pending).toMatchObject({ kind: 'defendant', candidates: [1, 2, 3] });
    expect(evs(act(r, { type: 'accuse', seat: 0, defendant: null }), 'trial_declined')).toHaveLength(1);
  });

  it('the other players are the jury; a tie acquits and the prosecutor pays the penalty', () => {
    const r = act(open(), { type: 'accuse', seat: 0, defendant: 3 });
    expect(r.state.pending).toMatchObject({ kind: 'jury', seats: [1, 2], jurors: [1, 2] });
    const tie = act(r, { type: 'verdict', seat: 1, guilty: true }, { type: 'verdict', seat: 2, guilty: false });
    expect(evs(tie, 'verdict')[0]).toMatchObject({ guilty: false, guiltyVotes: 1, innocentVotes: 1 });
    expect(evs(tie, 'money')).toEqual([{ type: 'money', from: 0, to: 3, amount: 50, reason: 'penalty' }]);
    const guilty = act(r, { type: 'verdict', seat: 2, guilty: true }, { type: 'verdict', seat: 1, guilty: true });
    expect(evs(guilty, 'money')).toEqual([{ type: 'money', from: 3, to: 0, amount: 100, reason: 'fine' }]);
  });

  it('exiled players sit on no jury but can be accused', () => {
    const s = tweak(game(4, 1), (c) => Object.assign(c.players[2], { exiled: true, hold: 2 }));
    const r = act(open(s), { type: 'accuse', seat: 0, defendant: 2 });
    expect(r.state.pending).toMatchObject({ jurors: [1, 3] });
    const x = tweak(game(4, 1), (c) => Object.assign(c.players[1], { exiled: true, hold: 2 }));
    expect(act(open(x), { type: 'accuse', seat: 0, defendant: 2 }).state.pending).toMatchObject({ jurors: [3] });
  });

  it('with no jurors (2 players) prosecutor and defendant roll one die each; guilty only if the prosecutor is strictly higher', () => {
    let guiltySeen = 0;
    let acquitSeen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = act(fx(game(2, seed), E('areopagus')), { type: 'accuse', seat: 0, defendant: 1 });
      const d = evs(r, 'trial_dice')[0];
      const guilty = d.prosecutorRoll > d.defendantRoll;
      expect(evs(r, 'verdict')[0].guilty).toBe(guilty);
      expect(evs(r, 'money')[0]).toMatchObject(guilty ? { from: 1, to: 0, amount: 100 } : { from: 0, to: 1, amount: 50 });
      if (guilty) guiltySeen++;
      else acquitSeen++;
    }
    expect(guiltySeen).toBeGreaterThan(0);
    expect(acquitSeen).toBeGreaterThan(0);
  });
});

describe('ostracism (Kerameikos)', () => {
  const open = (s = game(4, 1), seat?: number) => fx(s, E('kerameikos'), seat);

  it('3+ voters: most votes with a quorum of ⌈voters/2⌉ and no tie is exiled for 2 turns and loses 1 Kleos', () => {
    const s = tweak(game(4, 1), (c) => (c.players[3].kleos = 3));
    const r = open(s);
    expect(r.state.pending).toMatchObject({ kind: 'ostracism', seats: [0, 1, 2, 3], candidates: [0, 1, 2, 3] });
    const x = act(r, { type: 'ostracize', seat: 0, name: 3 }, { type: 'ostracize', seat: 1, name: 3 }, { type: 'ostracize', seat: 3, name: null }, { type: 'ostracize', seat: 2, name: 1 });
    expect(evs(x, 'ostracism_result')[0]).toMatchObject({ exiled: 3, tally: { 3: 2, 1: 1 } });
    expect(x.state.players[3]).toMatchObject({ hold: 2, exiled: true, kleos: 2 });
  });

  it('a tie, or too few votes, exiles nobody', () => {
    const tie = act(open(), { type: 'ostracize', seat: 0, name: 3 }, { type: 'ostracize', seat: 1, name: 3 }, { type: 'ostracize', seat: 2, name: 1 }, { type: 'ostracize', seat: 3, name: 1 });
    expect(evs(tie, 'ostracism_result')[0].exiled).toBeNull();
    const five = act(open(game(5, 1)), ...[0, 1, 2, 3, 4].map((v) => ({ type: 'ostracize' as const, seat: v, name: v < 2 ? 4 : v === 2 ? 3 : null })));
    expect(evs(five, 'ostracism_result')[0]).toMatchObject({ exiled: null, tally: { 4: 2, 3: 1 } }); // 5 voters need 3
  });

  it('nobody can name themselves; held, returning and exiled players are not candidates', () => {
    expect(() => act(open(), { type: 'ostracize', seat: 1, name: 1 })).toThrow(/cannot name/);
    const s = tweak(game(5, 1), (c) => {
      c.players[1].returning = true;
      c.players[2].hold = 1;
      Object.assign(c.players[3], { exiled: true, hold: 2 });
    });
    expect(open(s).state.pending).toMatchObject({ voters: [0, 1, 2, 4], candidates: [0, 4] });
  });

  it('2 voters or fewer: you alone may ostracise a candidate whose score is strictly higher than yours', () => {
    const r = open(game(2, 1));
    expect(r.state.pending).toMatchObject({ kind: 'ostracism_pick', seats: [0], candidates: [1] });
    expect(act(r, { type: 'ostracize', seat: 0, name: 1 }).state.players[1]).toMatchObject({ exiled: true, hold: 2 });
    const leader = open(game(2, 1), 1);
    expect(leader.state.pending).toMatchObject({ kind: 'manage' });
    expect(evs(leader, 'ostracism_result')[0].exiled).toBeNull();
    // 3 players with one in exile: 2 voters, trailing rule
    const s = tweak(game(3, 1), (c) => Object.assign(c.players[2], { exiled: true, hold: 1 }));
    expect(open(s).state.pending).toMatchObject({ kind: 'ostracism_pick', candidates: [1] });
  });

  it('exile: no MANAGE, no votes, no juries, no race, no trades; rent still collected; returning immunity after release', () => {
    // play seat 0 to its after-landing MANAGE, then send it to the Kerameikos
    let r = until({ state: game(3, 4), events: [] }, (s) => s.pending!.kind === 'manage' && s.pending!.stage === 'after_land' && s.current === 0);
    r = { state: tweak(r.state, (c) => (c.players[0].pos = order('kerameikos') - 1)), events: [] };
    r = act(fx(r.state, { type: 'move', steps: 1 }), { type: 'ostracize', seat: 1, name: 0 }, { type: 'ostracize', seat: 2, name: 0 }, { type: 'ostracize', seat: 0, name: null });
    expect(r.state.players[0]).toMatchObject({ exiled: true, hold: 2 });
    // seat 0's turn ended at once (no MANAGE while exiled)
    expect(r.state.pending).toMatchObject({ kind: 'manage', seats: [1] });
    expect((r.state.pending as { tradePartners: number[] }).tradePartners).toEqual([2]);
    expect(() => act(r, { type: 'propose_trade', seat: 1, to: 0, give: { cash: 10, spaces: [] }, get: { cash: 0, spaces: [] } })).toThrow(/exiled/);
    // exiled players keep collecting rent
    const rent = fx(tweak(r.state, (c) => own(c, 0, 'neapoli')), { type: 'move_to', target: 'neapoli' }, 1);
    expect(evs(rent, 'money').find((e) => e.reason === 'rent')).toMatchObject({ from: 1, to: 0, amount: 12 });
    // no vote, no jury, no race
    expect(act(fx(r.state, E('pnyx'), 1), { type: 'decree', seat: 1, decree: 'theorikon' }).state.pending).toMatchObject({ seats: [1, 2] });
    expect(fx(r.state, E('stadium'), 1).events.find((e) => e.type === 'race_rolls')).toMatchObject({ rolls: [{ seat: 1 }, { seat: 2 }] });
    // two held turns without MANAGE, then released and immune until the end of the next real turn
    const held: boolean[] = [];
    r = until(r, (s) => {
      return s.current === 0 && s.turnKind === 'normal' && s.pending?.kind === 'manage' && s.pending.stage === 'before_roll';
    });
    for (const e of evs(r, 'turn_started')) if (e.seat === 0) held.push(e.held);
    expect(held).toEqual([true, true, false]);
    expect(evs(r, 'manage_opened').filter((e) => e.seat === 0 && e.stage === 'held')).toEqual([]);
    expect(r.state.players[0]).toMatchObject({ exiled: false, hold: 0, returning: true });
    expect(fx(r.state, E('kerameikos'), 1).state.pending).toMatchObject({ candidates: [1, 2] });
  });
});

describe('race (Panathenaic Stadium)', () => {
  it('the field is every non-held player plus you; you get +1; the single highest wins prize and Kleos', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = tweak(game(4, seed), (c) => (c.players[2].hold = 1));
      const r = fx(s, E('stadium'));
      const heats = evs(r, 'race_rolls');
      expect(heats[0].rolls.map((x) => [x.seat, x.bonus])).toEqual([
        [0, 1],
        [1, 0],
        [3, 0],
      ]);
      const res = evs(r, 'race_result')[0];
      const last = heats.at(-1)!.rolls;
      const m = Math.max(...last.map((x) => x.total));
      if (res.winners.length === 1) {
        expect(last.filter((x) => x.total === m).map((x) => x.seat)).toEqual(res.winners);
        expect(r.state.players[res.winners[0]].kleos).toBe(1);
        expect(res.prize).toBe(100);
      }
      for (const h of heats.slice(1)) expect(h.rolls.every((x) => x.bonus === 0)).toBe(true);
      expect(heats.length).toBeLessThanOrEqual(3);
    }
  });

  it('after two tied re-rolls the prize is split, rounded down to ₯10, without Kleos', () => {
    let splits = 0;
    for (let seed = 1; seed <= 600 && splits < 3; seed++) {
      const r = fx(game(6, seed), E('stadium'));
      const res = evs(r, 'race_result')[0];
      if (res.winners.length > 1) {
        splits++;
        expect(evs(r, 'race_rolls')).toHaveLength(3);
        expect(res.prize).toBe(floor10(100 / res.winners.length));
        expect(res.kleos).toBe(0);
        expect(r.state.players.every((p) => p.kleos === 0)).toBe(true);
        expect(evs(r, 'money').filter((e) => e.reason === 'race').map((e) => e.to)).toEqual(res.winners);
      }
    }
    expect(splits).toBeGreaterThan(0);
  });
});

describe('market (Ancient Agora)', () => {
  it('buy any unowned property at its price', () => {
    const r = fx(game(4, 1), E('agora'));
    expect((r.state.pending as { buy: string[] }).buy).toHaveLength(23);
    const b = act(r, { type: 'market_buy', seat: 0, space: 'exarcheia_sq' });
    expect(b.state.props.exarcheia_sq.owner).toBe(0);
    expect(evs(b, 'money')).toEqual([{ type: 'money', from: 0, to: 'bank', amount: 120, reason: 'market', space: 'exarcheia_sq' }]);
  });

  it('compulsory purchase at price × 1.5 rounded up to ₯10, paid to the owner, with all restrictions', () => {
    const s = tweak(game(4, 1), (c) => {
      own(c, 1, 'athinas', 'neapoli', 'veikou', 'gazi_sq', 'persefonis');
      own(c, 2, 'ifestou', 'mets');
      Object.assign(c.players[3], { exiled: true, hold: 2 });
      own(c, 3, 'tripodon');
      c.props.neapoli.level = 1;
      c.props.veikou.pledged = true;
    });
    // custom premium to exercise rounding: 140 × 1.55 = 217 → 220
    const r = fx(s, { type: 'market', premium: 1.55 });
    const p = r.state.pending as { compel: { space: string; price: number }[] };
    expect(p.compel).toEqual([
      { space: 'athinas', price: 220 },
      { space: 'ifestou', price: 350 },
      { space: 'mets', price: 310 },
    ]); // not neapoli (upgraded), veikou (pledged), gazi (whole district), tripodon (owner exiled)
    const c = act(fx(s, E('agora')), { type: 'market_compel', seat: 0, space: 'ifestou' });
    expect(evs(c, 'money')).toEqual([{ type: 'money', from: 0, to: 2, amount: 330, reason: 'compulsory_purchase', space: 'ifestou' }]);
    expect(c.state.props.ifestou.owner).toBe(0);
    expect(() => act(fx(s, E('agora')), { type: 'market_compel', seat: 0, space: 'gazi_sq' })).toThrow(/compulsorily/);
  });

  it('can pass', () => {
    expect(evs(act(fx(game(4, 1), E('agora')), { type: 'market_pass', seat: 0 }), 'market_passed')).toHaveLength(1);
  });
});

describe('choices on specific spaces', () => {
  it('Prison of Socrates: accept holds 1 turn for 2 Kleos; Crito costs ₯60 and walks out', () => {
    const accept = act(fx(game(4, 1), E('socrates_prison')), { type: 'choose', seat: 0, option: 'accept' });
    expect(accept.state.players[0]).toMatchObject({ hold: 1, kleos: 2 });
    const crito = act(fx(game(4, 1), E('socrates_prison')), { type: 'choose', seat: 0, option: 'crito' });
    expect(crito.state.players[0]).toMatchObject({ hold: 0, cash: 1240 });
  });

  it('Theatre of Dionysus comedy: the leader pays only if ahead of you', () => {
    const c = act(fx(game(4, 1), E('theatre_dionysus')), { type: 'choose', seat: 0, option: 'comedy' });
    expect(evs(c, 'money')).toEqual([{ type: 'money', from: 3, to: 0, amount: 80, reason: 'effect' }]);
  });

  it('Temple of Olympian Zeus: ₯20 + ₯25 per upgrade level', () => {
    const s = tweak(game(4, 1), (c) => {
      own(c, 0, 'neapoli', 'kallidromiou');
      c.props.neapoli.level = 3;
    });
    expect(fx(s, E('olympieion')).state.players[0].cash).toBe(1300 - 95);
  });
});
