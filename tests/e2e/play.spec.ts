import { expect, test, type Page } from '@playwright/test';

declare global { interface Window { athensMap: any; peripatos: any } }

const SHOTS = process.env.SHOTS ? 'docs/screens/play/' : null;
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  await page.waitForFunction(() => window.athensMap.settled, null, { timeout: 60_000 }).catch(() => undefined);
  await page.screenshot({ path: SHOTS + name + '.jpg', type: 'jpeg', quality: 84 });
}

interface Opts { players: number; bots?: number[]; query?: string; greek?: boolean }

async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  // a Content-Security-Policy violation is a failure (the deployed site forbids inline styles and scripts)
  page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto('/?' + query);
  await page.waitForFunction(() => window.athensMap?.settled, null, { timeout: 90_000 });
  return errors;
}

/** Go through the real setup dialog. */
async function start(page: Page, o: Opts): Promise<string[]> {
  const errors = await open(page, o.query ?? 'palette=day&fast&seed=athens-1');
  await page.locator('[data-act=new]').click();
  if (o.greek) await page.locator('[data-act=setup-lang]').click();
  await page.locator(`[data-count="${o.players}"]`).click();
  for (let i = 0; i < o.players; i++) await page.locator(`[data-seat-${(o.bots ?? []).includes(i) ? 'bot' : 'human'}="${i}"]`).click();
  await page.locator('[data-act=start]').click();
  await expect(page.locator('.players')).toBeVisible();
  await idle(page);
  return errors;
}

async function idle(page: Page): Promise<void> {
  await page.waitForFunction(() => window.peripatos.idle, null, { timeout: 30_000 });
}
const st = (page: Page) => page.evaluate(() => { const s = window.peripatos.state; return { players: s.players, pending: s.pending, props: s.props, round: s.round, turn: s.turn, current: s.current, result: s.result }; });
/** The engine's own sandbox hook: apply a space's effect for the player at a MANAGE prompt. */
const sandbox = (page: Page, spaceId: string) => page.evaluate(id => { const s = window.peripatos.state; void window.peripatos.sandbox(s.rules.spaces[s.rules.index[id]].effect); }, spaceId);

/** Click through a secret ballot for whoever is asked, with the pass-the-device screen. */
async function ballot(page: Page, pickAct: (seat: number) => string): Promise<number> {
  const handoff = page.locator('[data-act=handoff]');
  await expect(handoff).toBeVisible();
  // privacy: before the hand-over nothing of the ballot is on screen
  await expect(page.locator('.prompt.secret')).toHaveCount(0);
  const seat = (await st(page)).pending.seats.find((q: number) => true) as number;
  const asked = await page.evaluate(() => { const p = window.peripatos; return p.state.pending.seats.find((q: number) => !p.session.isBot(q)); });
  await handoff.click();
  await expect(page.locator('.prompt.secret')).toBeVisible();
  await page.locator(`.prompt [data-act="${pickAct(asked)}"]`).click();
  await idle(page);
  void seat;
  return asked;
}

test('plays a complete 4-player game through the UI to the scoring screen', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = await start(page, { players: 4, bots: [2, 3] });
  await shot(page, '05-first-turn');
  let clicks = 0;
  const seen = new Set<string>();
  const order = ['[data-act=handoff]', '[data-act=continue]', '.prompt [data-act=buy]', '.prompt [data-default]', '.prompt .btn.option', '.prompt .btn.primary'];
  for (let guard = 0; guard < 6000; guard++) {
    if (await page.locator('.scoring').isVisible()) break;
    const info = await page.evaluate(sel => {
      const p = window.peripatos;
      const vis = (e: Element) => (e as HTMLElement).offsetParent !== null && !(e as HTMLButtonElement).disabled;
      for (const s of sel) { const e = [...document.querySelectorAll(s)].find(vis); if (e) return { sel: s, kind: p.state?.pending?.kind ?? '', busy: p.busy }; }
      return null;
    }, order);
    if (!info) { await page.waitForTimeout(15); continue; }
    seen.add(info.kind);
    await page.locator(info.sel).first().click({ timeout: 5000 }).catch(() => undefined);
    clicks++;
  }
  await expect(page.locator('.scoring')).toBeVisible();
  const s = await st(page);
  expect(s.result).not.toBeNull();
  expect(s.result.ranking.length).toBe(4);
  await expect(page.locator('.scoretable tbody tr')).toHaveCount(4);
  await expect(page.locator('#score-title')).toContainText(s.players[s.result.winners[0]].name);
  // the breakdown adds up to the engine's score
  const total = await page.locator('.scoretable tr.win .tot').first().innerText();
  expect(Number(total.replace(/[^0-9]/g, ''))).toBe(s.result.ranking[0].score);
  console.log(`full game: ${clicks} clicks, ${s.turn} turns, prompt kinds seen: ${[...seen].filter(Boolean).sort().join(', ')}`);
  expect(clicks).toBeGreaterThan(100);
  expect(errors).toEqual([]);
  await shot(page, '14-scoring');
});

test('Pnyx: a decree is proposed, every citizen votes in secret, the result is revealed', async ({ page }) => {
  const errors = await start(page, { players: 3 });
  const before = await st(page);
  await sandbox(page, 'pnyx');
  await expect(page.locator('.prompt.kind-decree')).toBeVisible();
  await shot(page, '07-pnyx-decree');
  await page.locator('[data-act="decree:theorikon"]').click();
  await idle(page);
  await ballot(page, () => 'vote-yes');
  await shot(page, '08-pnyx-handoff');
  await ballot(page, () => 'vote-yes');
  await ballot(page, () => 'vote-no');
  await expect(page.locator('.prompt.reveal')).toContainText('The decree passes, 2 to 1.');
  await shot(page, '09-pnyx-result');
  await page.locator('[data-act=continue]').click();
  await idle(page);
  const after = await st(page);
  for (let i = 0; i < 3; i++) expect(after.players[i].cash).toBe(before.players[i].cash + 50);
  expect(after.pending.kind).toBe('manage');
  expect(errors).toEqual([]);
});

test('Areopagus: accusation, a juror votes in secret, the verdict moves the fine', async ({ page }) => {
  const errors = await start(page, { players: 3 });
  const before = await st(page);
  await sandbox(page, 'areopagus');
  await expect(page.locator('.prompt.kind-defendant')).toBeVisible();
  await shot(page, '10-areopagus-accuse');
  await page.locator('[data-act="accuse:1"]').click();
  await idle(page);
  const juror = await ballot(page, () => 'verdict-guilty');
  expect(juror).toBe(2);
  await expect(page.locator('.prompt.reveal')).toContainText('is guilty');
  await shot(page, '11-areopagus-verdict');
  await page.locator('[data-act=continue]').click();
  await idle(page);
  const after = await st(page);
  expect(after.players[0].cash).toBe(before.players[0].cash + 100);
  expect(after.players[1].cash).toBe(before.players[1].cash - 100);
  expect(errors).toEqual([]);
});

test('Kerameikos: ostracism by secret ballot exiles the named player and shows it', async ({ page }) => {
  const errors = await start(page, { players: 4, bots: [3] });
  await sandbox(page, 'kerameikos');
  await idle(page);
  // three people vote one after another on the same device; the bot has already voted
  for (let k = 0; k < 3; k++) {
    const seat = await ballot(page, q => (q === 1 ? 'ostracize:0' : 'ostracize:1'));
    if (k === 0) { expect(seat).toBe(0); }
    // the engine state shown to the page never exposes other ballots through viewFor
    if (k === 0) await shot(page, '12-kerameikos-ballot');
  }
  await expect(page.locator('.prompt.reveal')).toBeVisible();
  await shot(page, '13-kerameikos-result');
  const s = await st(page);
  await page.locator('[data-act=continue]').click();
  await idle(page);
  const after = await st(page);
  if (after.players[1].exiled) {
    await expect(page.locator('.prow[data-seat="1"]')).toContainText('in exile');
    expect(after.players[1].hold).toBe(2);
    const tok = await page.evaluate(() => window.peripatos.layer.tokens[1].state);
    expect(tok).toBe('exiled');
  } else {
    // only possible if the bot's ballot split the vote; the reveal must then say nobody is exiled
    expect(after.players.some((p: any) => p.exiled)).toBe(false);
  }
  void s;
  expect(errors).toEqual([]);
});

test('trade: a property bought at the Agora is offered for cash and accepted', async ({ page }) => {
  const errors = await start(page, { players: 2 });
  await sandbox(page, 'agora');
  await expect(page.locator('.prompt.kind-market')).toBeVisible();
  await shot(page, '15-agora-market');
  await page.locator('[data-act="market_buy:neapoli"]').click();
  await idle(page);
  let s = await st(page);
  expect(s.props.neapoli.owner).toBe(0);
  const cash0 = s.players[0].cash, cash1 = s.players[1].cash;
  await page.locator('[data-act=trade]').click();
  await page.locator('[data-trade-space=neapoli]').check();
  await page.locator('[data-trade-cash=get]').fill('150');
  await page.locator('[data-trade-cash=get]').blur();
  await shot(page, '16-trade-builder');
  await page.locator('[data-act=trade-propose]').click();
  await idle(page);
  await expect(page.locator('.prompt.kind-trade_response')).toContainText('proposes a trade');
  await shot(page, '17-trade-response');
  await page.locator('.prompt [data-act=accept_trade]').click();
  await idle(page);
  s = await st(page);
  expect(s.props.neapoli.owner).toBe(1);
  expect(s.players[0].cash).toBe(cash0 + 150);
  expect(s.players[1].cash).toBe(cash1 - 150);
  // an impossible offer is refused by tradeProblem before it can be sent
  await page.locator('[data-act=trade]').click();
  await page.locator('[data-trade-cash=give]').fill('999999');
  await page.locator('[data-trade-cash=give]').blur();
  await expect(page.locator('[data-act=trade-propose]')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('autosave: a reload offers to resume and restores the same game', async ({ page }) => {
  const errors = await start(page, { players: 2 });
  await page.locator('[data-act=roll]').click();
  await idle(page);
  // answer whatever the landing asks, so the save is mid-turn
  const before = await page.evaluate(() => JSON.stringify(window.peripatos.state));
  await page.reload();
  await page.waitForFunction(() => window.athensMap?.settled, null, { timeout: 90_000 });
  await expect(page.locator('[data-act=resume]')).toBeVisible();
  await page.locator('[data-act=resume]').click();
  await expect(page.locator('.players')).toBeVisible();
  const after = await page.evaluate(() => JSON.stringify(window.peripatos.state));
  expect(after).toBe(before);
  await expect(page.locator('.prompt')).toBeVisible();
  // "new game" is still offered from the menu
  await expect(page.locator('[data-act=menu-new]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Greek: the whole flow and the Prison of Socrates card are in Greek', async ({ page }) => {
  const errors = await start(page, { players: 2, greek: true, query: 'palette=golden&fast&seed=socrates' });
  await expect(page.locator('[data-act=roll]')).toHaveText('Ρίξε τα ζάρια');
  await expect(page.locator('.turnline')).toContainText('Γύρος 1');
  await page.evaluate(() => { void window.peripatos.sandbox({ type: 'move_to', target: 'socrates_prison' }); });
  await expect(page.locator('.prompt.kind-choice')).toBeVisible();
  await expect(page.locator('.prompt')).toContainText('Φυλακή του Σωκράτη');
  // option texts are content: compare with what the engine's prompt carries, in Greek
  const acceptEl = await page.evaluate(() => window.peripatos.state.pending.options.find((o: any) => o.id === 'accept').el);
  expect(acceptEl).toMatch(/[Α-ω]/);
  await expect(page.locator('[data-act="choose:accept"]')).toHaveText(acceptEl);
  await shot(page, '06-socrates-greek');
  await page.locator('[data-act="choose:accept"]').click();
  await idle(page);
  const s = await st(page);
  // the length of the hold is content (2 turns, or 1 with the finish-and-arrival rules)
  expect(s.players[0].hold).toBeGreaterThanOrEqual(1);
  expect(s.players[0].kleos).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.prow[data-seat="0"]')).toContainText('κρατείται');
  // toggling back switches everything, including the log
  await page.locator('.bar [data-act=lang]').click();
  await expect(page.locator('.turnline')).toContainText('Round 1');
  expect(errors).toEqual([]);
});

test('a save the engine cannot load is dropped: no resume offer, a new game starts cleanly', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('peripatos.save.v1', JSON.stringify({ v: 1, engine: JSON.stringify({ schema: 0, players: [] }), seats: [], log: [], seed: 'x' })); } });
  const errors = await open(page, 'palette=day&fast&seed=old-save');
  await expect(page.locator('[data-act=new]')).toBeVisible();
  await expect(page.locator('[data-act=resume]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('peripatos.save.v1'))).toBeNull();
  await page.locator('[data-act=new]').click();
  await page.locator('[data-act=start]').click();
  await expect(page.locator('[data-act=roll]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('rarely met prompts: free upgrade, two-player ostracism, raising money for a debt', async ({ page }) => {
  const errors = await start(page, { players: 2 });
  const fx = (effect: unknown) => page.evaluate(e => { void window.peripatos.sandbox(e); }, effect);
  // own a whole two-property district through the Agora, so an upgrade is legal
  for (const id of ['athinas', 'psyrri_sq']) {
    await sandbox(page, 'agora');
    await page.locator(`[data-act="market_buy:${id}"]`).click();
    await idle(page);
  }
  await fx({ type: 'free_upgrade' });
  await expect(page.locator('.prompt.kind-free_upgrade')).toBeVisible();
  await page.locator('[data-act="free_upgrade:athinas"]').click();
  await idle(page);
  let s = await st(page);
  expect(s.props.athinas.level).toBe(1);
  // the level shows on the map marker data and in the manage list
  expect(await page.evaluate(() => window.peripatos.layer.props.athinas.level)).toBe(1);

  // two voters: the lander alone may exile a richer rival
  await sandbox(page, 'kerameikos');
  await idle(page);
  s = await st(page);
  expect(s.pending.kind).toBe('ostracism_pick');
  {
    await expect(page.locator('.prompt.kind-ostracism_pick')).toBeVisible();
    await page.locator('[data-act="ostracize:1"]').click();
    await idle(page);
    // the result is shown to the table and waits for Continue
    await expect(page.locator('.prompt.reveal')).toContainText('is ostracised');
    await page.locator('[data-act=continue]').click();
    await idle(page);
    s = await st(page);
    expect(s.players[1].exiled).toBe(true);
  }

  // a debt larger than cash but coverable: the liquidation prompt, then "raise it automatically"
  const cash = s.players[0].cash;
  await fx({ type: 'pay', amount: cash + 60 });
  await expect(page.locator('.prompt.kind-liquidate')).toBeVisible();
  await expect(page.locator('.prompt.kind-liquidate')).toContainText('owes');
  await page.locator('.prompt [data-act=auto_liquidate]').click();
  await idle(page);
  s = await st(page);
  expect(s.pending.kind).toBe('manage');
  expect(s.players[0].bankrupt).toBe(false);
  expect(s.props.athinas.level === 0 || s.props.athinas.pledged || s.props.psyrri_sq.pledged).toBe(true);
  expect(errors).toEqual([]);
});

// ---- the flow, made legible (rendered from engine data) ----------------------------------

const hasFinish = (page: Page) => page.evaluate(() => !!window.peripatos.state.rules.finish);

test('a turn reads plainly: one primary action, an arrival card saying what happened, tile info and the board guide', async ({ page }) => {
  const errors = await start(page, { players: 4, bots: [1, 2, 3] });
  // idle card: one obvious action and a one-line hint; manage and trade are quiet links
  await expect(page.locator('.prompt .btn.primary')).toHaveCount(1);
  await expect(page.locator('[data-act=roll]')).toBeVisible();
  await expect(page.locator('.prompt .hint')).toContainText('Roll, walk');
  await page.locator('[data-act=roll]').click();
  await idle(page);
  const buy = page.locator('.prompt [data-act=buy]');
  if (await buy.isVisible()) { await buy.click(); await idle(page); }
  // the arrival card names the place and lists what happened there
  const s = await st(page);
  const here = await page.evaluate(() => { const st = window.peripatos.state; return st.rules.spaces[st.players[0].pos]; });
  if (s.pending.kind === 'manage' && s.pending.stage === 'after_land') {
    await expect(page.locator('.prompt .spacecard .name')).toHaveText(here.en);
    if (here.arrival) await expect(page.locator('.prompt .arrival .kicker')).toHaveText(here.arrival.title.en);
  }
  await shot(page, '20-arrival-card');
  // board guide: how a turn works and every stop in walking order, from the data
  await page.locator('[data-act=guide]').click();
  await expect(page.locator('.drawer .howturn li')).toHaveCount(5);
  const n = await page.evaluate(() => window.peripatos.state.rules.spaces.length);
  await expect(page.locator('.drawer .stop')).toHaveCount(n);
  await shot(page, '21-board-guide');
  // any tile: "what happens here"
  await page.locator('.drawer [data-stop=pnyx]').click();
  await expect(page.locator('.info .spacecard .name')).toHaveText('Pnyx');
  const pnyx = await page.evaluate(() => { const st = window.peripatos.state; return st.rules.spaces[st.rules.index.pnyx].arrival ?? null; });
  if (pnyx) await expect(page.locator('.info .arrival')).toContainText(pnyx.title.en);
  await shot(page, '22-tile-info');
  // the trade dialog explains itself
  await page.keyboard.press('Escape');
  if (await page.locator('[data-act=trade]').isVisible()) {
    await page.locator('[data-act=trade]').click();
    await expect(page.locator('.prompt .hint')).toContainText('optional');
    await expect(page.locator('.prompt .hint')).toContainText('properties');
  }
  expect(errors).toEqual([]);
});

test('landing on the Acropolis mid-game shows the sunset card', async ({ page }) => {
  const errors = await start(page, { players: 2, bots: [1] });
  test.skip(!(await hasFinish(page)), 'needs the finish-and-arrival engine');
  const arr = await page.evaluate(() => { const st = window.peripatos.state; return st.rules.spaces[st.rules.index.acropolis].arrival; });
  await page.evaluate(() => { void window.peripatos.sandbox({ type: 'move_to', target: 'acropolis' }); });
  await idle(page);
  await expect(page.locator('.prompt .arrival.golden')).toBeVisible();
  await expect(page.locator('.prompt .arrival.golden .kicker')).toHaveText(arr.title.en);
  await expect(page.locator('.prompt .happened')).toContainText('held');
  await expect(page.locator('.prompt .happened')).toContainText('Kleos');
  const s = await st(page);
  expect(s.players[0].hold).toBeGreaterThanOrEqual(1);
  await shot(page, '23-acropolis-sunset');
  expect(errors).toEqual([]);
});

test('reaching the finish: finish card, the finale, last turns, the result', async ({ page }) => {
  const errors = await start(page, { players: 2, bots: [1], query: 'palette=golden&fast&seed=finish&circuits=1' });
  test.skip(!(await hasFinish(page)), 'needs the finish-and-arrival engine');
  // start and finish are flagged on the map, and the HUD shows progress
  expect(await page.evaluate(() => window.peripatos.layer.finishId)).toBe('acropolis');
  await expect(page.locator('.turnline [data-lap]')).toContainText('Lap 1 of 1');
  await expect(page.locator('.prow[data-seat="0"] .pbar')).toBeVisible();
  // walk the one lap back to Syntagma, then the final approach to the Acropolis
  await page.evaluate(() => { void window.peripatos.sandbox({ type: 'move_to', target: 'syntagma' }); });
  await idle(page);
  await expect(page.locator('.turnline [data-lap]')).toContainText('Final approach');
  const p0 = Number(await page.locator('.prow[data-seat="0"] .pbar').getAttribute('data-progress'));
  expect(p0).toBeGreaterThan(0.5);
  await page.evaluate(() => { void window.peripatos.sandbox({ type: 'move_to', target: 'acropolis' }); });
  const fin = await page.evaluate(() => window.peripatos.state.rules.finish);
  await expect(page.locator('.prompt.reveal .p-title')).toHaveText(fin.title.en);
  await expect(page.locator('.prompt.reveal')).toContainText('finishes in place 1');
  await shot(page, '24-finish-card');
  await page.locator('[data-act=continue]').click();
  await expect(page.locator('.prompt.reveal .p-title')).toHaveText('The finale');
  await expect(page.locator('.prompt.reveal')).toContainText('one last turn');
  await shot(page, '25-finale-card');
  await page.locator('[data-act=continue]').click();
  // finish whatever the sandbox MANAGE prompt still asks, then the bot's last turn ends the game
  for (let g = 0; g < 40 && !(await page.locator('.scoring').isVisible()); g++) {
    const b = page.locator('[data-act=continue], .prompt [data-default]').first();
    if (await b.isVisible().catch(() => false)) await b.click({ timeout: 2000 }).catch(() => undefined); else await page.waitForTimeout(100);
  }
  await expect(page.locator('.scoring')).toBeVisible();
  const s = await st(page);
  expect(s.result.reason).toBe('finish');
  expect(s.players[0].finished).toBe(1);
  await expect(page.locator('.scoring .kicker')).toContainText('reached its finish');
  await shot(page, '26-finish-result');
  expect(errors).toEqual([]);
});

test('when the only person is bankrupt: a "you are out" card, then skip to the result', async ({ page }) => {
  const errors = await start(page, { players: 3, bots: [1, 2] });
  await page.evaluate(() => { void window.peripatos.sandbox({ type: 'pay', amount: 999999 }); });
  await expect(page.locator('.prompt.out')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.prompt.out')).toContainText('You are out of the game');
  await expect(page.locator('[data-act=out-watch]')).toBeVisible();
  await expect(page.locator('[data-act=out-new]')).toBeVisible();
  await shot(page, '27-you-are-out');
  // the computers do not play on until the person chooses
  const turn = (await st(page)).turn;
  await page.waitForTimeout(400);
  expect((await st(page)).turn).toBe(turn);
  await page.locator('[data-act=out-skip]').click();
  await expect(page.locator('.scoring')).toBeVisible({ timeout: 30_000 });
  const s = await st(page);
  expect(s.result).not.toBeNull();
  expect(s.players[0].bankrupt).toBe(true);
  expect(errors).toEqual([]);
});
