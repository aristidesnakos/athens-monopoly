/** One test group per effect type of RULES.md §8.1–8.2 (civic types are in civic.test.ts). */
import { describe, expect, it } from 'vitest';
import { createGame, type Effect } from '../../src/game';
import { act, board, cards, evs, fx, game, order, own, tweak } from './helpers';

const base = () => game(4, 1); // cash 1300 / 1400 / 1500 / 1600, seat 0 in MANAGE before rolling
const at = (pos: number, seat = 0) => tweak(base(), (c) => (c.players[seat].pos = pos));
const cash = (r: { state: { players: { cash: number }[] } }) => r.state.players.map((p) => p.cash);

describe('collect', () => {
  it('from the bank, with per_property counting pledged properties', () => {
    expect(cash(fx(base(), { type: 'collect', amount: 100 }))).toEqual([1400, 1400, 1500, 1600]);
    const s = tweak(base(), (c) => {
      own(c, 0, 'neapoli', 'kallidromiou');
      c.props.neapoli.pledged = true;
    });
    const r = fx(s, { type: 'collect', amount: 0, per_property: 15 });
    expect(evs(r, 'money')).toEqual([{ type: 'money', from: 'bank', to: 0, amount: 30, reason: 'effect' }]);
  });

  it('targets all (you first, then seat order after you), others, and every tied leader', () => {
    const all = fx(base(), { type: 'collect', amount: 50, who: 'all' }, 2);
    expect(evs(all, 'money').map((e) => e.to)).toEqual([2, 3, 0, 1]);
    const others = fx(base(), { type: 'collect', amount: 50, who: 'others' }, 2);
    expect(evs(others, 'money').map((e) => e.to)).toEqual([3, 0, 1]);
    expect(evs(fx(base(), { type: 'collect', amount: 10, who: 'leader' }), 'money').map((e) => e.to)).toEqual([3]);
    const tie = tweak(base(), (c) => (c.players[1].cash = 1600));
    expect(evs(fx(tie, { type: 'collect', amount: 10, who: 'leader' }), 'money').map((e) => e.to)).toEqual([1, 3]);
  });

  it('from each_other: every other active player pays, one at a time in seat order', () => {
    const r = fx(base(), { type: 'collect', amount: 25, from: 'each_other' }, 1);
    expect(evs(r, 'money').map((e) => [e.from, e.to, e.amount])).toEqual([
      [2, 1, 25],
      [3, 1, 25],
      [0, 1, 25],
    ]);
  });

  it('from leader_ahead: only if strictly ahead; ties go to the first in seat order after you', () => {
    const r = fx(base(), { type: 'collect', amount: 80, from: 'leader_ahead' });
    expect(evs(r, 'money')).toEqual([{ type: 'money', from: 3, to: 0, amount: 80, reason: 'effect' }]);
    expect(evs(fx(base(), { type: 'collect', amount: 80, from: 'leader_ahead' }, 3), 'money')).toEqual([]);
    const tie = tweak(base(), (c) => {
      c.players[1].cash = 1700;
      c.players[3].cash = 1700;
    });
    expect(evs(fx(tie, { type: 'collect', amount: 80, from: 'leader_ahead' }, 2), 'money')[0].from).toBe(3);
    expect(evs(fx(tie, { type: 'collect', amount: 80, from: 'leader_ahead' }, 0), 'money')[0].from).toBe(1);
  });
});

describe('pay', () => {
  it('to the bank: amount + per_property + per_level', () => {
    const s = tweak(base(), (c) => {
      own(c, 0, 'neapoli', 'kallidromiou', 'exarcheia_sq');
      c.props.neapoli.level = 2;
      c.props.kallidromiou.level = 1;
    });
    const r = fx(s, { type: 'pay', amount: 20, per_property: 10, per_level: 25 });
    expect(evs(r, 'money')).toEqual([{ type: 'money', from: 0, to: 'bank', amount: 20 + 30 + 75, reason: 'effect' }]);
  });

  it('to each_other, and a sum of 0 does nothing', () => {
    const r = fx(base(), { type: 'pay', amount: 20, to: 'each_other' }, 3);
    expect(evs(r, 'money').map((e) => [e.from, e.to])).toEqual([
      [3, 0],
      [3, 1],
      [3, 2],
    ]);
    expect(evs(fx(base(), { type: 'pay', per_property: 10 }), 'money')).toEqual([]);
  });

  it('who: all pays one at a time (Eisphora)', () => {
    const s = tweak(base(), (c) => {
      own(c, 1, 'neapoli');
      c.props.neapoli.level = 2;
      own(c, 3, 'gazi_sq');
      c.props.gazi_sq.level = 1;
    });
    const r = fx(s, { type: 'pay', who: 'all', per_level: 25 }, 2);
    expect(evs(r, 'money').map((e) => [e.from, e.amount])).toEqual([
      [3, 25],
      [1, 50],
    ]);
  });
});

describe('hold', () => {
  it('takes the maximum, and the held turn skips rolling but keeps MANAGE', () => {
    let r = fx(base(), { type: 'hold', turns: 2 });
    r = fx(r.state, { type: 'hold', turns: 1 });
    expect(r.state.players[0].hold).toBe(2);
    expect(evs(r, 'held')).toEqual([{ type: 'held', seat: 0, turns: 1, total: 2 }]);
    // finish seat 0's turn (roll and land), let the others pass, until seat 0's next turn
    let s = r.state;
    const seen: string[] = [];
    let guard = 0;
    while (!(s.pending!.kind === 'manage' && s.pending!.seats[0] === 0 && s.turn > 1)) {
      const seat = s.pending!.seats[0];
      const x = act(s, defaultFor(s, seat)!);
      seen.push(...x.events.map((e) => e.type));
      s = x.state;
      if (++guard > 200) throw new Error('loop');
    }
    expect(s.pending).toMatchObject({ kind: 'manage', stage: 'held' });
    const done = act(s, { type: 'done', seat: 0 });
    expect(evs(done, 'hold_served')).toEqual([{ type: 'hold_served', seat: 0, remaining: 1 }]);
    expect(evs(done, 'rolled').filter((e) => e.seat === 0)).toEqual([]);
  });
});

import { defaultAction } from '../../src/game';
const defaultFor = (s: Parameters<typeof defaultAction>[0], seat: number) => defaultAction(s, seat);

describe('move_to', () => {
  it('a full lap when the target is your own space: passes the Acropolis, lands on Syntagma once', () => {
    const r = fx(base(), { type: 'move_to', target: 'syntagma', pass: true });
    expect(evs(r, 'moved')[0].path).toHaveLength(44);
    expect(evs(r, 'passed').map((e) => e.space)).toEqual(['acropolis']);
    expect(evs(r, 'money')).toEqual([{ type: 'money', from: 'bank', to: 0, amount: 150, reason: 'effect' }]);
    expect(r.state.players[0].kleos).toBe(1);
  });

  it('passing Syntagma pays the salary; pass:false passes nothing', () => {
    const r = fx(at(30), { type: 'move_to', target: 'lycabettus', pass: true });
    expect(evs(r, 'passed').map((e) => e.space)).toEqual(['syntagma']);
    expect(r.state.players[0].cash).toBe(1450);
    expect(r.state.pending).toMatchObject({ kind: 'choice' });
    const rock = fx(at(30), { type: 'move_to', target: 'acropolis', pass: false });
    expect(evs(rock, 'passed')).toEqual([]);
    expect(rock.state.players[0]).toMatchObject({ pos: order('acropolis'), kleos: 2, cash: 1300 });
  });

  it('next:<kind> goes to the first such space strictly ahead, wrapping', () => {
    const r = fx(at(12), { type: 'move_to', target: 'next:transit' });
    expect(r.state.players[0].pos).toBe(order('monastiraki'));
    expect(r.state.pending).toMatchObject({ kind: 'ride' });
    const w = fx(at(order('akropoli')), { type: 'move_to', target: 'next:transit' });
    expect(w.state.players[0].pos).toBe(order('omonia'));
    expect(evs(w, 'passed').map((e) => e.space)).toEqual(['syntagma']);
  });

  it('Athena’s rock from Lycabettus: no salary, lands on the Acropolis (2 Kleos)', () => {
    const r = act(fx(at(order('dexameni')), { type: 'move', steps: 1 }), { type: 'choose', seat: 0, option: 'rock' });
    expect(r.state.players[0]).toMatchObject({ pos: order('acropolis'), kleos: 2, cash: 1300 });
  });
});

describe('draw', () => {
  it('applies the top card as yours and puts it at the bottom', () => {
    const s = tweak(base(), (c) => (c.decks.mythos = ['athena_olive', ...c.decks.mythos.filter((x) => x !== 'athena_olive')]));
    const r = fx(s, { type: 'draw', deck: 'mythos' });
    expect(evs(r, 'card_drawn')).toEqual([{ type: 'card_drawn', seat: 0, deck: 'mythos', card: 'athena_olive' }]);
    expect(r.state.players[0].cash).toBe(1400);
    expect(r.state.decks.mythos.at(-1)).toBe('athena_olive');
    expect(r.state.decks.mythos).toHaveLength(16);
  });

  it('every shipped card resolves without error from any space', () => {
    for (const d of cards.decks)
      for (const c of d.cards)
        for (const pos of [0, 5, 23, 33, 43]) {
          let r = fx(at(pos), c.effect as Effect);
          let guard = 0;
          while (r.state.pending!.kind !== 'manage' || r.state.pending!.seats[0] !== 0) {
            const seat = r.state.pending!.seats[0];
            r = act(r, defaultFor(r.state, seat)!);
            if (++guard > 50) throw new Error('loop');
          }
        }
  });
});

describe('toll', () => {
  it('pays the owner current rent × multiplier, else nothing', () => {
    const s = tweak(base(), (c) => own(c, 1, 'neapoli'));
    expect(evs(fx(s, { type: 'toll', space: 'neapoli', multiplier: 2 }), 'money')).toEqual([
      { type: 'money', from: 0, to: 1, amount: 24, reason: 'toll', space: 'neapoli' },
    ]);
    expect(evs(fx(base(), { type: 'toll', space: 'neapoli' }), 'skipped')[0]).toMatchObject({ what: 'toll' });
    const pledged = tweak(s, (c) => (c.props.neapoli.pledged = true));
    expect(evs(fx(pledged, { type: 'toll', space: 'neapoli' }), 'money')).toEqual([]);
    expect(evs(fx(s, { type: 'toll', space: 'neapoli' }, 1), 'money')).toEqual([]);
  });
});

describe('choice', () => {
  it('asks for one option and applies only it', () => {
    const them = cards.decks[0].cards.find((c) => c.id === 'themistocles_silver')!.effect as Effect;
    const r = fx(base(), them);
    expect(r.state.pending).toMatchObject({ kind: 'choice', seats: [0] });
    const f = act(r, { type: 'choose', seat: 0, option: 'fleet' });
    expect(f.state.players[0]).toMatchObject({ kleos: 2, cash: 1300 });
    expect(() => act(r, { type: 'choose', seat: 0, option: 'nope' })).toThrow(/unknown option/);
  });
});

describe('kleos', () => {
  it('changes Kleos per target, floored at 0', () => {
    let r = fx(base(), { type: 'kleos', amount: 3 });
    r = fx(r.state, { type: 'kleos', amount: -5 });
    expect(r.state.players[0].kleos).toBe(0);
    expect(fx(base(), { type: 'kleos', amount: 1, who: 'others' }).state.players.map((p) => p.kleos)).toEqual([0, 1, 1, 1]);
  });
});

describe('move', () => {
  it('forward passes and lands; backward wraps, passes nothing, no salary', () => {
    const f = fx(at(order('anafiotika')), { type: 'move', steps: 2 });
    expect(evs(f, 'passed').map((e) => e.space)).toEqual(['acropolis']);
    expect(f.state.players[0].kleos).toBe(1);
    expect(f.state.pending).toMatchObject({ kind: 'defendant' });
    const b = fx(at(1), { type: 'move', steps: -3 });
    expect(b.state.players[0].pos).toBe(42);
    expect(evs(b, 'moved')[0]).toMatchObject({ path: [0, 43, 42], backward: true });
    expect(evs(b, 'passed')).toEqual([]);
    expect(evs(b, 'money').filter((e) => e.from === 'bank' && e.amount === 150)).toEqual([]);
    expect(evs(b, 'card_drawn')[0].deck).toBe('polis');
  });
});

describe('seq', () => {
  it('applies in order', () => {
    const r = fx(base(), { type: 'seq', effects: [{ type: 'collect', amount: 40 }, { type: 'kleos', amount: 1 }] });
    expect(r.events.filter((e) => e.type === 'money' || e.type === 'kleos').map((e) => e.type)).toEqual(['money', 'kleos']);
  });

  it('stops if you go bankrupt part-way', () => {
    const s = tweak(game(3, 1), (c) => (c.players[1].cash = 10));
    const r = fx(s, { type: 'seq', effects: [{ type: 'pay', amount: 500 }, { type: 'kleos', amount: 1 }] }, 1);
    expect(r.state.players[1]).toMatchObject({ bankrupt: true, kleos: 0 });
  });

  it('binds "leader" once for the whole seq (the Trierarchy leader pays and gets the Kleos)', () => {
    const s = tweak(base(), (c) => (c.players[2].cash = 1550));
    const tri = board.spaces[26].effect!.decrees!.find((d) => d.id === 'liturgy')!.effect as Effect;
    const r = fx(s, tri);
    expect(r.state.players[3]).toMatchObject({ cash: 1450, kleos: 2 });
    expect(r.state.players[2].kleos).toBe(0);
  });
});

describe('none and release_pledges', () => {
  it('none does nothing', () => {
    const r = fx(base(), { type: 'none' });
    expect(r.events.map((e) => e.type)).toEqual(['manage_opened']);
  });

  it('release_pledges frees pledges for self or all, at no cost', () => {
    const s = tweak(base(), (c) => {
      own(c, 0, 'neapoli');
      own(c, 2, 'athinas');
      c.props.neapoli.pledged = c.props.athinas.pledged = true;
    });
    const self = fx(s, { type: 'release_pledges' });
    expect([self.state.props.neapoli.pledged, self.state.props.athinas.pledged]).toEqual([false, true]);
    const all = fx(s, { type: 'release_pledges', who: 'all' });
    expect([all.state.props.neapoli.pledged, all.state.props.athinas.pledged]).toEqual([false, false]);
    expect(evs(all, 'money')).toEqual([]);
  });
});

describe('free_upgrade', () => {
  const card: Effect = { type: 'free_upgrade', fallback: { type: 'collect', amount: 100 } };
  it('offers properties you could legally upgrade, for free', () => {
    const s = tweak(base(), (c) => own(c, 0, 'neapoli', 'kallidromiou', 'athinas'));
    const r = fx(s, card);
    expect(r.state.pending).toMatchObject({ kind: 'free_upgrade', spaces: ['neapoli', 'kallidromiou'] });
    const u = act(r, { type: 'free_upgrade', seat: 0, space: 'kallidromiou' });
    expect(u.state.props.kallidromiou.level).toBe(1);
    expect(evs(u, 'money')).toEqual([]);
    const no = act(r, { type: 'free_upgrade', seat: 0, space: null });
    expect(no.state.players[0].cash).toBe(1300); // declining does not trigger the fallback
  });

  it('applies the fallback when nothing can be upgraded', () => {
    const s = tweak(base(), (c) => {
      own(c, 0, 'neapoli', 'kallidromiou');
      c.props.kallidromiou.pledged = true;
    });
    expect(fx(s, card).state.players[0].cash).toBe(1400);
  });
});

describe('landing nesting limit', () => {
  it('effect-caused landings nest at most 3 deep; a fourth does nothing', () => {
    const b = JSON.parse(JSON.stringify(board));
    b.spaces[43].effect = { type: 'move_to', target: 'national_garden' };
    const s = tweak(createGame(b, cards, { players: 2, seed: 1 }), (c) => (c.players[0].pos = 43));
    const r = fx(s, { type: 'move_to', target: 'national_garden' });
    expect(evs(r, 'landed').map((e) => [e.depth, e.ignored])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, true],
    ]);
    expect(r.state.players[0].cash).toBe(1300 + 4 * 150);
  });
});
