// The play controller: owns the session, turns engine events into animation and narration,
// and shows the prompt the engine is waiting on. It never decides a rule: state is rendered
// from viewFor(), actions come from legalActions() and go through reduce().
import type { AthensMap, PickResult } from '../map';
import type { RouteData } from '../map/routing';
import { mountUI, type Chrome } from '../ui';
import {
  IllegalActionError, debugApplyEffect, defaultAction, hasMajority, ownsDistrict, pledgeValue, propertiesOf, scoreOf, upgradeCost, viewFor,
  type Action, type Effect, type GameEvent, type GameState, type Seat,
} from '../game';
import { BoardLayer, type PropMark, type SpaceMark } from './boardLayer';
import { BOARD, SPACES, arrivalOf, boardFinish, finishOf, gameTitle, type ProgressInfo, card as cardById, deck as deckById, group, pick, space, spaceName } from './content';
import { Dice } from './dice';
import { clear, h } from './dom';
import { guideContent } from './guide';
import { money, t, type Key, type Lang } from './i18n';
import { decreeName, narrate } from './narrate';
import { buildPrompt, chip, levelPips, spaceCard, type PromptCtx, type PromptView } from './prompts';
import { Session, type SetupConfig } from './session';
import { openSetup } from './setup';
import { tokenSvg } from './tokens';

interface ViewPlayer { cash: number; kleos: number; pos: number; hold: number; exiled: boolean; bankrupt: boolean; finished: number | null }
interface View { players: ViewPlayer[]; props: Record<string, PropMark>; current: Seat; round: number }

export interface PlayOptions { fast: boolean; explore: boolean; seed?: string; source: string; board: boolean; /** Shorter game: laps before the finish. */ circuits?: number }



export function mountPlay(map: AthensMap, route: RouteData | null, opts: PlayOptions): void {
  const lang = (): Lang => map.lang;
  const ui = document.getElementById('ui')!;
  let quick = opts.fast; // also switched on to watch the rest of a game the player is out of
  const still = () => map.reducedMotion || quick;
  const wait = (ms: number) => (quick || ms <= 0 ? Promise.resolve() : new Promise<void>(r => setTimeout(r, ms)));

  // ---- board geometry ----------------------------------------------------------------------
  const snapped = new Map((route?.spaces ?? []).map(s => [s.id, s.p]));
  const marks: SpaceMark[] = SPACES.map(sp => {
    const p = snapped.get(sp.id) ?? map.lonLatToWorld(sp.lat, sp.lon);
    return { id: sp.id, order: sp.order, kind: sp.kind, x: p[0], y: p[1], color: group(sp.group)?.color ?? '#3d4a5c', label: sp[lang()] };
  });
  const legs: [number, number][][] = marks.map((m, i) => route?.legs[i]?.pts ?? [[m.x, m.y], [marks[(i + 1) % marks.length].x, marks[(i + 1) % marks.length].y]]);
  const layer = new BoardLayer(map, marks, legs);
  layer.visible = opts.board;
  map.addOverlay(layer.draw, layer.hit);
  if (opts.board) map.setRoute(legs);

  // ---- state -------------------------------------------------------------------------------
  let session: Session | null = null;
  let view: View | null = null;
  let busy = false;
  let botTimer = 0;
  let arrival: { seat: Seat; space: string; lines: string[] } | null = null;
  let outChoice: 'ask' | 'watch' | null = null;
  let recent: string[] = [];
  let unlocked: Seat | null = null;
  let follow = true;
  let skipAnim = false;
  let revealView: { view: PromptView; done: () => void } | null = null;
  let targetMap: Record<string, Action> = {};
  let closeSetup: (() => void) | null = null;
  const walking = new Set<Seat>();
  const pui: PromptCtx['ui'] = { sub: 'main', trade: null, marketTab: 'buy' };
  let promptKey = '';
  let mounted = false;

  // ---- DOM ---------------------------------------------------------------------------------
  const chrome: Chrome = mountUI(map, opts.source, {
    boardOn: opts.board,
    title: l => gameTitle(l),
    onBoard: on => { layer.visible = on; map.setRoute(on ? legs : null); },
    onRender: () => { if (mounted) renderAll(); },
    onInfo: p => { layer.setActive(p && p.type === 'space' ? p.id : null); },
    spaceInfo: (id, cardEl) => fillInfo(id, cardEl),
  });
  const turnline = h('div', { class: 'turnline hidden', 'aria-live': 'polite' });
  chrome.head.append(turnline);
  const playersEl = h('div', { class: 'card players hidden', role: 'list' });
  const promptEl = h('section', { class: 'card prompt hidden', 'aria-live': 'polite' });
  const drawer = h('aside', { class: 'card drawer hidden' });
  const dice = new Dice();
  const modalRoot = h('div', { class: 'modals' });
  const logBtn = h('button', { class: 'pill', 'data-act': 'log', 'aria-pressed': 'false', onclick: () => toggleDrawer('log') });
  const distBtn = h('button', { class: 'pill', 'data-act': 'districts', 'aria-pressed': 'false', onclick: () => toggleDrawer('districts') });
  const newBtn = h('button', { class: 'pill', 'data-act': 'menu-new', onclick: () => { if (!session || session.state.result || confirm(t(lang(), 'confirmNew'))) openSetupDialog('setup'); } });
  const guideBtn = h('button', { class: 'pill', 'data-act': 'guide', 'aria-pressed': 'false', onclick: () => toggleDrawer('guide') });
  chrome.bar.append(guideBtn, logBtn, distBtn, newBtn);
  ui.append(playersEl, drawer, dice.el, promptEl, modalRoot);
  let drawerTab: 'log' | 'districts' | 'guide' | null = null;
  map.canvas.addEventListener('pointerdown', () => { follow = false; });

  // ---- helpers -----------------------------------------------------------------------------
  const st = (): GameState => session!.state;
  const name = (seat: Seat) => st().players[seat].name;
  const seatColor = (seat: Seat) => session!.seats[seat].color;
  const isSecret = (k: string) => k === 'vote' || k === 'jury' || k === 'ostracism';

  /** Bring a world point to the part of the screen the prompt card does not cover. */
  function focus(x: number, y: number, zoom?: number, dur = 700): void {
    const cam = map.camera, z = zoom ?? cam.zoom;
    const narrow = cam.w < 720;
    const fy = narrow ? cam.h * 0.34 : cam.h * 0.44, fx = narrow ? cam.w / 2 : cam.w * 0.52;
    const a = cam.screenToPlane(cam.w / 2, cam.h / 2, 0), b = cam.screenToPlane(fx, fy, 0), k = cam.zoom / z;
    map.flyTo(x + (a[0] - b[0]) * k, y + (a[1] - b[1]) * k, z, still() ? 0 : dur);
  }
  const playZoom = () => Math.max(map.camera.zoom, map.camera.w < 720 ? 1.25 : 1.6);

  function syncView(): void {
    const s = st();
    view = {
      players: s.players.map(p => ({ cash: p.cash, kleos: p.kleos, pos: p.pos, hold: p.hold, exiled: p.exiled, bankrupt: p.bankrupt, finished: (p as { finished?: number | null }).finished ?? null })),
      props: Object.fromEntries(Object.entries(s.props).map(([id, p]) => [id, { owner: p.owner, level: p.level, pledged: p.pledged }])),
      current: s.current, round: s.round,
    };
  }

  function layout(): void {
    if (!session || !view) { layer.tokens = []; layer.props = {}; return; }
    layer.seatColors = session.seats.map(s => s.color); layer.seatTokens = session.seats.map(s => s.token);
    layer.props = view.props;
    const here = new Map<number, number[]>();
    view.players.forEach((p, i) => { if (!p.bankrupt && !walking.has(i)) { const l = here.get(p.pos) ?? []; l.push(i); here.set(p.pos, l); } });
    const old = new Map(layer.tokens.map(k => [k.seat, k]));
    layer.tokens = view.players.map((p, i) => {
      const o = old.get(i);
      const [x, y] = walking.has(i) && o ? [o.x, o.y] : layer.restPoint(p.pos, i, here.get(p.pos) ?? [i]);
      return { seat: i, token: session!.seats[i].token, color: session!.seats[i].color, x, y, at: walking.has(i) ? -1 : p.pos, state: p.bankrupt ? 'bankrupt' : p.finished ? 'finished' : p.exiled ? 'exiled' : p.hold > 0 ? 'held' : 'ok', current: i === view!.current && !st().result };
    });
  }
  const tokenAt = (seat: Seat): [number, number] => { const k = layer.tokens.find(q => q.seat === seat); return k ? [k.x, k.y] : [marks[0].x, marks[0].y]; };

  // ---- HUD ---------------------------------------------------------------------------------
  function renderPlayers(): void {
    if (!session || !view) { playersEl.classList.add('hidden'); turnline.classList.add('hidden'); return; }
    const L = lang(), s = st();
    playersEl.classList.remove('hidden'); turnline.classList.remove('hidden');
    playersEl.setAttribute('aria-label', t(L, 'players'));
    const R = s.options.rounds, fin = finishOf(s.rules);
    const prog = (viewFor(s, null) as unknown as { progress?: ProgressInfo[] }).progress ?? [];
    const lapText = (q: ProgressInfo | undefined, short: boolean): string => !q || q.circuitsRequired === null ? '' : q.finished ? t(L, 'finishedPlace', { n: q.finished })
      : q.finalApproach ? t(L, short ? 'finalShort' : 'finalApproach', { n: q.stepsToFinish ?? 0 }) : t(L, short ? 'lapShort' : 'lapOf', { n: Math.min(q.circuits + 1, q.circuitsRequired), N: q.circuitsRequired });
    turnline.replaceChildren(h('span', { class: 'roundno' }, fin ? t(L, 'roundPlain', { r: view.round }) : R ? t(L, 'round', { r: Math.min(view.round, R), R }) : t(L, 'roundFree', { r: view.round })),
      h('span', { class: 'turnwho' }, s.result ? t(L, 'gameOver') : t(L, 'turnOf', { name: name(view.current) })),
      ...(fin && !s.result ? [h('span', { class: 'lapline', 'data-lap': '1' }, lapText(prog[view.current], false) + ' · ' + t(L, 'finishLabel') + ': ' + spaceName(fin.space, L))] : []));
    placePlayers();
    playersEl.replaceChildren(h('div', { class: 'prow phead', 'aria-hidden': 'true' }, h('span', null), h('span', null, t(L, 'cash')), h('span', { title: t(L, 'kleos') }, '★'), h('span', { title: t(L, 'props') }, '⌂'), h('span', null, t(L, 'score'))));
    view.players.forEach((p, i) => {
      const cur = i === view!.current && !s.result;
      const nprops = Object.values(view!.props).filter(q => q.owner === i).length;
      const status = p.bankrupt ? t(L, 'bankrupt') : p.finished ? t(L, 'finishedPlace', { n: p.finished }) : p.exiled ? t(L, 'exiled', { n: p.hold }) : p.hold > 0 ? t(L, 'held', { n: p.hold }) : prog[i]?.lastTurn ? t(L, 'lastTurn') : '';
      const lap = p.bankrupt || p.finished ? '' : lapText(prog[i], true);
      const row = h('button', {
        class: 'prow' + (cur ? ' cur' : '') + (p.bankrupt ? ' out' : ''), role: 'listitem', 'data-seat': i, 'aria-current': cur ? 'true' : undefined, style: `--seat:${seatColor(i)}`,
        'aria-label': `${name(i)}${session!.isBot(i) ? ' (' + t(L, 'botTag') + ')' : ''}: ${t(L, 'cash')} ${money(L, p.cash)}, ${t(L, 'kleos')} ${p.kleos}, ${t(L, 'props')} ${nprops}, ${t(L, 'score')} ${p.bankrupt ? '–' : scoreOf(s, i)}${status ? ', ' + status : ''}${lap ? ', ' + lap : ''}${cur ? ', ' + t(L, 'turnOf', { name: name(i) }) : ''}`,
        onclick: () => { const [x, y] = tokenAt(i); follow = false; focus(x, y, playZoom()); },
      },
        h('span', { class: 'pname' }, h('span', { class: 'ptok', html: tokenSvg(session!.seats[i].token, seatColor(i), 24) }), h('span', { class: 'pn' }, h('span', { class: 'pn1' }, cur ? h('i', { class: 'turnmark', 'aria-hidden': 'true' }, '▶') : null, name(i)), status ? h('small', { class: 'status' }, status) : null, !status && (lap || session!.isBot(i)) ? h('small', { class: 'bot' }, [session!.isBot(i) ? t(L, lap ? 'botShort' : 'botTag') : '', lap].filter(Boolean).join(' · ')) : null)),
        h('span', { class: 'pcash', 'data-cash': i }, money(L, p.cash)), h('span', { class: 'pkleos' }, String(p.kleos)), h('span', { class: 'pprops' }, String(nprops)), h('span', { class: 'pscore' }, p.bankrupt ? '–' : money(L, scoreOf(s, i))));
      // progress toward the finish: laps walked plus the final approach, as one bar
      const q = prog[i];
      if (fin && q && q.circuitsRequired !== null && !p.bankrupt) {
        const total = q.circuitsRequired * s.rules.spaces.length + fin.order;
        const frac = q.finished ? 1 : q.stepsToFinish === null ? 0 : Math.max(0, Math.min(1, 1 - q.stepsToFinish / total));
        const bar = h('span', { class: 'pbar', role: 'img', 'aria-label': `${t(L, 'progressTo')}: ${Math.round(frac * 100)}%`, 'data-progress': frac.toFixed(3) }, h('i'));
        (bar.firstChild as HTMLElement).style.width = (frac * 100).toFixed(1) + '%';
        row.append(bar);
      }
      playersEl.append(row);
    });
    placePlayers();
  }
  /** Keep the player table below the head card, whatever the head currently holds. */
  function placePlayers(): void {
    // on phones too: the head card grows when it carries the lap line
    const top = chrome.head.offsetTop + chrome.head.offsetHeight + (map.camera.w >= 720 ? 8 : 5);
    playersEl.style.top = top + 'px';
    // the guide, log and tile card open below the player strip on a phone
    ui.style.setProperty('--below-players', top + playersEl.offsetHeight + 6 + 'px');
  }
  new ResizeObserver(placePlayers).observe(chrome.head);
  function flashCash(seat: Seat, up: boolean): void {
    const e = playersEl.querySelector(`[data-cash="${seat}"]`);
    if (!e || !view) return;
    e.textContent = money(lang(), view.players[seat].cash);
    e.classList.remove('up', 'down'); void (e as HTMLElement).offsetWidth; e.classList.add(up ? 'up' : 'down');
  }

  function toggleDrawer(tab: 'log' | 'districts' | 'guide' | null): void {
    drawerTab = drawerTab === tab ? null : tab;
    renderDrawer();
  }
  function renderDrawer(): void {
    const L = lang();
    logBtn.textContent = t(L, 'log'); distBtn.textContent = t(L, 'districts'); newBtn.textContent = t(L, 'newGame');
    logBtn.classList.toggle('on', drawerTab === 'log'); distBtn.classList.toggle('on', drawerTab === 'districts');
    logBtn.setAttribute('aria-pressed', String(drawerTab === 'log')); distBtn.setAttribute('aria-pressed', String(drawerTab === 'districts'));
    guideBtn.textContent = t(L, 'guide'); guideBtn.classList.toggle('on', drawerTab === 'guide'); guideBtn.setAttribute('aria-pressed', String(drawerTab === 'guide'));
    logBtn.classList.toggle('hidden', !session); distBtn.classList.toggle('hidden', !session);
    if (!drawerTab || (!session && drawerTab !== 'guide')) { drawer.classList.add('hidden'); return; }
    drawer.classList.remove('hidden');
    const head = h('div', { class: 'drawer-head' }, h('h2', null, t(L, drawerTab === 'log' ? 'log' : drawerTab === 'guide' ? 'guide' : 'districts')), h('button', { class: 'x', 'aria-label': t(L, 'close'), onclick: () => toggleDrawer(drawerTab) }, '×'));
    const body = h('div', { class: 'drawer-body' });
    if (drawerTab === 'guide') {
      body.append(guideContent(L, session?.state.rules ?? null, showSpace));
    } else if (drawerTab === 'log' && session) {
      const ol = h('ol', { class: 'loglist' });
      for (const e of session.log.slice(-120)) {
        const line = narrate(e.ev, st(), L);
        if (!line) continue;
        ol.append(h('li', { class: e.ev.type === 'round_started' ? 'sep' : e.ev.type === 'turn_started' || e.ev.type === 'rolled' ? 'turn' : '' }, line));
      }
      body.append(ol);
      requestAnimationFrame(() => { body.scrollTop = body.scrollHeight; });
    } else if (session) {
      const s = st();
      for (const g of BOARD.groups) {
        const members = s.rules.groups[g.id].members;
        const maj = s.players.find(p => !p.bankrupt && hasMajority(s, p.seat, g.id));
        const box = h('div', { class: 'district', style: `--district:${g.color}` }, h('div', { class: 'district-h' }, h('i', { class: 'swatch' }), h('b', null, g[L]), h('small', null, `${t(L, 'upgradeCost')} ${money(L, g.upgrade_cost)}`)));
        if (maj) box.append(h('div', { class: 'muted small' }, t(L, ownsDistrict(s, maj.seat, g.id) ? 'wholeDistrict' : 'majority', { name: maj.name })));
        for (const id of members) {
          const ps = s.props[id];
          box.append(h('button', { class: 'drow', onclick: () => showSpace(id) }, h('span', { class: 'grow' }, spaceName(id, L)), levelPips(ps.level), ps.pledged ? h('span', { class: 'badge warn' }, t(L, 'pledgedShort')) : null,
            ps.owner === null ? h('small', null, money(L, space(id).price ?? 0)) : h('span', { html: tokenSvg(session!.seats[ps.owner].token, seatColor(ps.owner), 18, name(ps.owner)) })));
        }
        body.append(box);
      }
    }
    drawer.replaceChildren(head, body);
  }

  function showSpace(id: string): void {
    const m = layer.space(id);
    if (!m) return;
    follow = false;
    // on a phone the drawer and the tile card share the same place: one at a time
    if (map.camera.w < 720 && drawerTab) { drawerTab = null; renderDrawer(); }
    focus(m.x, m.y, Math.max(map.camera.zoom, 1.8));
    chrome.showInfo({ type: 'space', id });
  }

  function fillInfo(id: string, cardEl: HTMLElement): boolean {
    const sp = SPACES.find(s => s.id === id);
    if (!sp) return false;
    const L = lang();
    clear(cardEl);
    const s: GameState = session ? st() : ({ props: {}, players: [], rules: { groups: {} } } as unknown as GameState);
    cardEl.append(h('button', { class: 'x', 'aria-label': t(L, 'close'), onclick: () => chrome.showInfo(null) }, '×'));
    cardEl.append(spaceCard(id, session ? s : null, L, session?.seats ?? []));
    const a = targetMap[id];
    if (a && !busy) cardEl.append(h('button', { class: 'btn primary', 'data-act': 'info-act', onclick: () => { chrome.showInfo(null); act(a); } }, a.type === 'ride' ? t(L, 'rideTo', { space: sp[L] }) : a.type === 'free_upgrade' ? t(L, 'upgradeCost') : t(L, 'buy', { c: money(L, a.type === 'market_compel' ? ((st().pending as { compel?: { space: string; price: number }[] }).compel?.find(c => c.space === id)?.price ?? 0) : sp.price ?? 0) })));
    if (sp.sources?.length) cardEl.append(h('details', { class: 'sources' }, h('summary', null, t(L, 'sources')), h('ul', null, sp.sources.map(u => h('li', null, h('a', { href: u, target: '_blank', rel: 'noopener' }, u.replace(/^https?:\/\//, '').slice(0, 44)))))));
    map.setHighlight(sp.landmark ? [sp.landmark] : []);
    layer.setActive(id);
    return true;
  }

  // ---- prompt ------------------------------------------------------------------------------
  function showPromptView(v: PromptView | null, cls = ''): void {
    if (!v) { promptEl.classList.add('hidden'); return; }
    promptEl.className = 'card prompt ' + cls;
    const acts = v.actions.length ? h('div', { class: 'p-actions' }, v.actions) : null;
    promptEl.replaceChildren(h('h2', { class: 'p-title' }, v.title), h('div', { class: 'p-body' }, v.body.filter(Boolean) as HTMLElement[]), ...(acts ? [acts] : []));
  }
  function focusDefault(): void {
    const b = promptEl.querySelector<HTMLElement>('[data-default]') ?? promptEl.querySelector<HTMLElement>('.btn.primary');
    const a = document.activeElement;
    if (b && (!a || a === document.body || a === map.canvas || promptEl.contains(a) || !a.isConnected)) b.focus({ preventScroll: true });
  }

  function renderPrompt(): void {
    const L = lang();
    layer.setTargets([]);
    if (!session || closeSetup) { promptEl.classList.add('hidden'); return; }
    if (revealView) { showPromptView(revealView.view, 'reveal'); focusDefault(); return; }
    const s = st();
    if (s.result) { promptEl.classList.add('hidden'); return; }
    if (outChoice === 'ask') {
      const me = session.seats.findIndex(x => !x.bot);
      promptEl.style.setProperty('--seat', seatColor(me));
      showPromptView({
        title: t(L, 'outTitle'), body: [h('p', null, t(L, 'outText', { name: name(me) }))],
        actions: [
          h('button', { class: 'btn', 'data-act': 'out-new', onclick: () => openSetupDialog('setup') }, t(L, 'newGame')),
          h('button', { class: 'btn', 'data-act': 'out-watch', onclick: () => { outChoice = 'watch'; quick = true; renderPrompt(); next(); } }, t(L, 'watchRest')),
          h('button', { class: 'btn primary', 'data-act': 'out-skip', 'data-default': '1', onclick: skipToResult }, t(L, 'skipResult')),
        ],
      }, 'out');
      focusDefault();
      return;
    }
    const p = s.pending;
    const humanSeat = p ? p.seats.find(q => !session!.isBot(q)) : undefined;
    if (busy || !p || humanSeat === undefined) {
      const who = busy ? view?.current ?? s.current : p ? p.seats[0] : s.current;
      const arr = arrival && arrival.seat === who ? spaceCard(arrival.space, s, L, session.seats, { compact: true, lore: false, happened: arrival.lines }) : null;
      const lines = !arr && recent.length ? h('ul', { class: 'recent' }, recent.slice(-3).map(l => h('li', null, l))) : null;
      showPromptView({ title: session.isBot(who) && !busy ? t(L, 'thinking', { name: name(who) }) : t(L, 'turnOf', { name: name(who) }), body: [h('div', { class: 'p-who' }, chip({ state: s, seats: session.seats }, who, 22)), arr, lines], actions: busy && !still() ? [h('button', { class: 'btn ghost small', 'data-act': 'skip', onclick: () => { skipAnim = true; } }, t(L, 'skipAnim'))] : [] }, 'passive');
      promptEl.style.setProperty('--seat', seatColor(who));
      return;
    }
    const key = `${p.kind}:${humanSeat}:${s.turn}:${'stage' in p ? p.stage : ''}`;
    if (key !== promptKey) { promptKey = key; pui.sub = 'main'; pui.trade = null; pui.marketTab = 'buy'; }
    promptEl.style.setProperty('--seat', seatColor(humanSeat));
    if (isSecret(p.kind) && session.humans().length > 1 && unlocked !== humanSeat) {
      showPromptView({
        title: t(L, 'handoff', { name: name(humanSeat) }),
        body: [h('div', { class: 'handoff-tok', html: tokenSvg(session.seats[humanSeat].token, seatColor(humanSeat), 64) }), h('p', null, t(L, 'handoffSub'))],
        actions: [h('button', { class: 'btn primary', 'data-act': 'handoff', 'data-default': '1', onclick: () => { unlocked = humanSeat; renderPrompt(); } }, t(L, 'iAm', { name: name(humanSeat) }))],
      }, 'handoff');
      focusDefault();
      return;
    }
    const ctx: PromptCtx = {
      lang: L, state: viewFor(s, humanSeat) as unknown as GameState, seat: humanSeat, seats: session.seats, ui: pui,
      act, rerender: renderPrompt, arrival: arrival && arrival.seat === humanSeat ? arrival.space : null, recent, happened: arrival && arrival.seat === humanSeat ? arrival.lines : [],
      targets: m => { targetMap = m; }, showSpace,
    };
    const v = buildPrompt(ctx);
    layer.setTargets(Object.keys(targetMap));
    const head = h('div', { class: 'p-who' }, chip({ state: s, seats: session.seats }, humanSeat, 26));
    showPromptView(v, 'kind-' + p.kind + (v.secret ? ' secret' : ''));
    promptEl.prepend(head);
    focusDefault();
  }

  function renderAll(): void {
    const L = lang();
    const finId = (session ? finishOf(st().rules)?.space : boardFinish()?.space) ?? null;
    layer.finishId = finId;
    layer.setLabels(Object.fromEntries(SPACES.map(s => [s.id, s.kind === 'start' ? `${t(L, 'startLabel')} · ${s[L]}` : s.id === finId ? `${t(L, 'finishLabel')} · ${s[L]}` : s[L]])));
    layout(); renderPlayers(); renderDrawer(); renderPrompt();
    if (session?.state.result && modalRoot.querySelector('.scoring')) showScoring();
  }

  // ---- reveals -----------------------------------------------------------------------------
  /** Show a result card and wait for "Continue" (or a timer when nobody at the table is human). */
  function reveal(v: Omit<PromptView, 'actions'>, autoMs: number | null): Promise<void> {
    if (quick && autoMs !== null) return Promise.resolve();
    return new Promise(res => {
      let timer = 0;
      const done = () => { clearTimeout(timer); if (revealView?.done === done) revealView = null; res(); };
      const actions = autoMs === null ? [h('button', { class: 'btn primary', 'data-default': '1', 'data-act': 'continue', onclick: done }, t(lang(), 'cont'))] : [];
      revealView = { view: { ...v, actions }, done };
      if (autoMs !== null) timer = window.setTimeout(done, autoMs);
      renderPrompt();
    });
  }
  const needClick = () => (session!.humans().length > 0 ? null : 2200);

  // ---- event playback ----------------------------------------------------------------------
  function animate(dur: number, fn: (u: number) => void): Promise<void> {
    if (dur <= 0 || still()) { fn(1); return Promise.resolve(); }
    return new Promise(res => {
      const t0 = performance.now();
      const step = (now: number) => {
        const u = skipAnim ? 1 : Math.min(1, (now - t0) / dur);
        fn(u);
        if (u < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }

  function say(ev: GameEvent): void {
    const line = narrate(ev, st(), lang());
    // an arrival event is shown as a block on the space card, not repeated among the recent lines
    const ty = (ev as { type: string }).type;
    if (line && ty !== 'arrival') { recent.push(line); if (recent.length > 8) recent.shift(); }
    // what happened at the stop just reached: everything narrated after the landing, except the
    // landing line itself and the event text (both already on the card)
    if (line && arrival && ty !== 'arrival' && ty !== 'landed' && ty !== 'arrived' && ty !== 'turn_started' && ty !== 'round_started') { arrival.lines.push(line); if (busy && !revealView) renderPrompt(); }
  }

  async function walk(ev: Extract<GameEvent, { type: 'moved' }>, passFx: Map<number, GameEvent[]>): Promise<void> {
    const seat = ev.seat, v = view!;
    const finish = async () => { for (const order of ev.path) for (const e of passFx.get(order) ?? []) await applyEvent(e); v.players[seat].pos = ev.to; layout(); };
    if (!ev.path.length) return;
    const dest = marks[ev.to];
    if (still() || ev.via === 'ride') {
      await finish();
      if (follow || ev.via === 'ride') focus(dest.x, dest.y, playZoom(), 800);
      await wait(ev.via === 'ride' ? 700 : 150);
      return;
    }
    walking.add(seat);
    layout();
    const tok = layer.tokens.find(k => k.seat === seat)!;
    follow = true;
    focus(tok.x, tok.y, playZoom(), 420);
    await wait(380);
    const speed = ev.path.length > 12 ? 12 / ev.path.length : 1;
    let cur = ev.from;
    for (const next of ev.path) {
      const raw = ev.backward ? legs[next].slice().reverse() : legs[cur];
      const pts: [number, number][] = [[tok.x, tok.y], ...raw.slice(1)];
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1] || 1;
      let seg = 1;
      await animate((230 + Math.min(total, 900) * 0.4) * speed, u => {
        const d = u * total;
        while (seg < pts.length - 1 && cum[seg] < d) seg++;
        const a = pts[seg - 1], b = pts[seg], f = cum[seg] > cum[seg - 1] ? (d - cum[seg - 1]) / (cum[seg] - cum[seg - 1]) : 1;
        tok.x = a[0] + (b[0] - a[0]) * f; tok.y = a[1] + (b[1] - a[1]) * f;
        if (follow) {
          const cam = map.camera, narrow = cam.w < 720;
          const c0 = cam.screenToPlane(cam.w / 2, cam.h / 2, 0), c1 = cam.screenToPlane(narrow ? cam.w / 2 : cam.w * 0.52, narrow ? cam.h * 0.34 : cam.h * 0.44, 0);
          const tx = tok.x + c0[0] - c1[0], ty = tok.y + c0[1] - c1[1];
          map.flyTo(cam.cx + (tx - cam.cx) * 0.14, cam.cy + (ty - cam.cy) * 0.14, undefined, 0);
        }
      });
      cur = next; v.players[seat].pos = next;
      const fx = passFx.get(next);
      if (fx) { for (const e of fx) await applyEvent(e); await wait(420); }
    }
    walking.delete(seat);
    skipAnim = false;
    layout();
  }

  async function applyEvent(ev: GameEvent): Promise<void> {
    const v = view!, L = lang();
    say(ev);
    switch (ev.type) {
      case 'round_started': v.round = ev.round; renderPlayers(); break;
      // leave a computer's arrival card up long enough to read before the next turn starts
      case 'turn_ended': if (session!.isBot(ev.seat) && arrival && arrival.seat === ev.seat) await wait(1300); break;
      case 'turn_started': {
        v.current = ev.seat; arrival = null; unlocked = null; follow = true;
        layout(); renderPlayers(); renderPrompt();
        const [x, y] = tokenAt(ev.seat);
        focus(x, y, playZoom(), 650);
        await wait(session!.isBot(ev.seat) ? 350 : 200);
        break;
      }
      case 'rolled': {
        renderPrompt();
        await dice.roll(ev.dice, still() ? 0 : 760, `${ev.dice.join(' + ')} = ${ev.total}`);
        await wait(still() ? 250 : 420);
        dice.hideSoon(1800);
        break;
      }
      case 'passed': {
        const m = layer.space(ev.space)!;
        if (space(ev.space).kind === 'start') layer.ring(m.x, m.y, '#ffd66b'); else { layer.glint(m.x, m.y); const lm = space(ev.space).landmark; if (lm) { map.setHighlight([lm === 'propylaea' ? 'parthenon' : lm]); setTimeout(() => map.setHighlight([]), 1500); } }
        break;
      }
      case 'landed':
      case 'arrived': {
        if (ev.type === 'landed' && ev.ignored) break;
        arrival = { seat: ev.seat, space: ev.space, lines: [] };
        const m = layer.space(ev.space)!;
        layer.ring(m.x, m.y, seatColor(ev.seat));
        layout();
        if (follow) focus(m.x, m.y, playZoom(), 500);
        renderPrompt();
        await wait(session!.isBot(ev.seat) ? 900 : 250);
        break;
      }
      case 'money': {
        if (!ev.amount) break;
        if (ev.from !== 'bank') { v.players[ev.from].cash -= ev.amount; const [x, y] = tokenAt(ev.from); layer.float(x, y, '−' + money(L, ev.amount), '#b3261e'); flashCash(ev.from, false); }
        if (ev.to !== 'bank') { v.players[ev.to].cash += ev.amount; const [x, y] = tokenAt(ev.to); layer.float(x, y, '+' + money(L, ev.amount), '#2e7d32'); flashCash(ev.to, true); }
        renderPlayers();
        await wait(380);
        break;
      }
      case 'kleos': {
        v.players[ev.seat].kleos = ev.total;
        const [x, y] = tokenAt(ev.seat);
        if (ev.delta > 0) { layer.glint(x, y); layer.float(x, y, t(L, 'glintKleos', { k: ev.delta }), '#b7791f'); } else if (ev.delta < 0) layer.float(x, y, `−${-ev.delta} ${t(L, 'kleos')}`, '#5b5648');
        renderPlayers();
        await wait(520);
        break;
      }
      case 'bought': { v.props[ev.space] = { ...v.props[ev.space], owner: ev.seat }; const m = layer.space(ev.space)!; layer.ring(m.x, m.y, seatColor(ev.seat)); renderPlayers(); await wait(300); break; }
      case 'upgraded': v.props[ev.space] = { ...v.props[ev.space], level: ev.level }; { const m = layer.space(ev.space)!; layer.ring(m.x, m.y, '#fffdf6'); } break;
      case 'upgrade_sold': v.props[ev.space] = { ...v.props[ev.space], level: ev.level }; break;
      case 'pledged': v.props[ev.space] = { ...v.props[ev.space], pledged: true }; break;
      case 'unpledged': v.props[ev.space] = { ...v.props[ev.space], pledged: false }; break;
      case 'property_transferred': v.props[ev.space] = ev.to === null ? { owner: null, level: 0, pledged: false } : { ...v.props[ev.space], owner: ev.to }; renderPlayers(); break;
      case 'held': v.players[ev.seat].hold = ev.total; layout(); renderPlayers(); await wait(300); break;
      case 'hold_served': v.players[ev.seat].hold = ev.remaining; layout(); renderPlayers(); break;
      case 'exile_ended': v.players[ev.seat].exiled = false; layout(); renderPlayers(); break;
      case 'ostracised': v.players[ev.seat].exiled = true; v.players[ev.seat].hold = Math.max(v.players[ev.seat].hold, ev.turns); layout(); renderPlayers(); break;
      case 'bankrupt': v.players[ev.seat].bankrupt = true; layout(); renderPlayers(); await wait(600); break;
      case 'card_drawn': {
        const c = cardById(ev.card);
        if (!c) break;
        const d = deckById(ev.deck);
        await reveal({
          title: t(L, 'cardTitle', { deck: d ? d[L] : ev.deck }),
          body: [h('div', { class: 'playcard deck-' + ev.deck }, h('div', { class: 'who' }, chip({ state: st(), seats: session!.seats }, ev.seat, 20)), h('div', { class: 'name' }, c.card.title[L]), h('p', { class: 'cardtext' }, c.card.text[L]), h('p', { class: 'lore' }, pick(c.card.lore, L)))],
        }, session!.isBot(ev.seat) ? 2600 : null);
        break;
      }
      case 'decree_proposed': renderPrompt(); await wait(session!.isBot(ev.seat) ? 700 : 0); break;
      case 'vote_result': {
        const rows = h('div', { class: 'ballots' }, Object.entries(ev.ballots).map(([q, yes]) => h('div', { class: 'ballot ' + (yes ? 'yes' : 'no') }, chip({ state: st(), seats: session!.seats }, Number(q), 20), h('b', null, t(L, yes ? 'yes' : 'no')))));
        await reveal({ title: t(L, 'voteResult'), body: [h('p', { class: 'quote' }, decreeName(st(), ev.decree, L)), rows, h('p', { class: 'outcome ' + (ev.passed ? 'good' : 'bad') }, t(L, ev.passed ? 'passed' : 'failed', { y: ev.yes, n: ev.no }))] }, needClick());
        break;
      }
      case 'trial_dice':
        await reveal({ title: t(L, 'verdictTitle'), body: [h('p', null, t(L, 'trialDice', { prosecutor: name(ev.prosecutor), defendant: name(ev.defendant), a: ev.prosecutorRoll, b: ev.defendantRoll }))] }, needClick());
        break;
      case 'verdict': {
        const pend = { fine: 0, penalty: 0 };
        const e = space('areopagus').effect as { fine?: number; penalty?: number } | null;
        if (e) { pend.fine = e.fine ?? 0; pend.penalty = e.penalty ?? 0; }
        const rows = h('div', { class: 'ballots' }, Object.entries(ev.ballots).map(([q, g]) => h('div', { class: 'ballot ' + (g ? 'no' : 'yes') }, chip({ state: st(), seats: session!.seats }, Number(q), 20), h('b', null, t(L, g ? 'guilty' : 'innocent')))));
        const vars = { defendant: name(ev.defendant), prosecutor: name(ev.prosecutor), g: ev.guiltyVotes, i: ev.innocentVotes, fine: money(L, pend.fine), penalty: money(L, pend.penalty) };
        await reveal({ title: t(L, 'verdictTitle'), body: [rows, h('p', { class: 'outcome ' + (ev.guilty ? 'bad' : 'good') }, t(L, ev.guilty ? 'verdictGuilty' : 'verdictInnocent', vars)), !ev.guilty && ev.guiltyVotes === ev.innocentVotes && ev.guiltyVotes > 0 ? h('p', { class: 'muted small' }, t(L, 'tieAcquits')) : null] }, needClick());
        break;
      }
      case 'ostracism_result': {
        const rows = h('div', { class: 'ballots' }, Object.entries(ev.ballots).map(([q, n]) => h('div', { class: 'ballot ostrakon' }, n === null ? t(L, 'votedAbstain', { voter: name(Number(q)) }) : [chip({ state: st(), seats: session!.seats }, Number(q), 18), ' → ', chip({ state: st(), seats: session!.seats }, n, 18)])));
        const turns = (space('kerameikos').effect as { turns?: number } | null)?.turns ?? 2;
        await reveal({ title: t(L, 'ostraTitle'), body: [rows, h('p', { class: 'outcome ' + (ev.exiled === null ? 'good' : 'bad') }, ev.exiled === null ? t(L, 'ostraNone') : t(L, 'ostraExiled', { name: name(ev.exiled), n: turns }))] }, needClick());
        break;
      }
      case 'race_rolls': {
        const rows = h('div', { class: 'ballots' }, ev.rolls.map(r => h('div', { class: 'ballot' }, chip({ state: st(), seats: session!.seats }, r.seat, 20), h('b', null, r.bonus ? `${r.roll} + ${r.bonus} = ${r.total}` : String(r.total)))));
        raceHeats.push(h('div', null, h('div', { class: 'kicker' }, t(L, 'raceHeat', { n: ev.heat })), rows));
        break;
      }
      case 'race_result': {
        const heats = raceHeats.splice(0);
        const out = ev.winners.length === 1 ? t(L, 'raceWin', { name: name(ev.winners[0]), prize: money(L, ev.prize), k: ev.kleos }) : t(L, 'raceTie', { names: ev.winners.map(name).join(', '), prize: money(L, ev.prize) });
        await reveal({ title: t(L, 'raceTitle'), body: [...heats, h('p', { class: 'outcome good' }, out)] }, needClick());
        break;
      }
      default: {
        // finish-and-arrival contract (ENGINE_NOTES.md §4): handled by type name so this builds
        // against engines with and without those events
        const e = ev as unknown as { type: string; seat?: number; space?: string; place?: number; kleos?: number; by?: number; circuits?: number; required?: number; finalApproach?: boolean };
        if (e.type === 'arrival' && e.space !== undefined && e.seat !== undefined) {
          if (!arrival || arrival.space !== e.space || arrival.seat !== e.seat) arrival = { seat: e.seat, space: e.space, lines: [] };
          renderPrompt();
          await wait(session!.isBot(e.seat) ? 1500 : 300);
        } else if (e.type === 'circuit_completed' && e.seat !== undefined) {
          const [x, y] = tokenAt(e.seat);
          layer.float(x, y, e.finalApproach ? t(L, 'finishLabel') + ' →' : t(L, 'lapShort', { n: (e.circuits ?? 0) + 1, N: e.required ?? 0 }), '#1f5f8b');
          renderPlayers();
          await wait(450);
        } else if (e.type === 'finished' && e.seat !== undefined) {
          v.players[e.seat].finished = e.place ?? 1;
          const [x, y] = tokenAt(e.seat);
          layer.glint(x, y); layout(); renderPlayers();
          const fin = finishOf(st().rules);
          await reveal({ title: fin?.title?.[L] || t(L, 'finishLabel'), body: [h('div', { class: 'who' }, chip({ state: st(), seats: session!.seats }, e.seat, 26)), fin?.text?.[L] ? h('p', null, fin.text[L]) : null, h('p', { class: 'outcome good' }, t(L, 'finishedText', { name: name(e.seat), n: e.place ?? 1, k: e.kleos ?? 0 }))] }, session!.isBot(e.seat) && session!.humans().length ? 3600 : needClick());
        } else if (e.type === 'finale_started' && e.by !== undefined) {
          renderPlayers();
          await reveal({ title: t(L, 'finaleTitle'), body: [h('p', { class: 'outcome' }, t(L, 'finaleText', { name: name(e.by) }))] }, needClick());
        }
        break;
      }
    }
  }
  const raceHeats: HTMLElement[] = [];

  async function play(events: GameEvent[]): Promise<void> {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'moved') {
        // pass effects follow in the event list; hand them to the walk so they fire as the token goes by
        const passFx = new Map<number, GameEvent[]>();
        let j = i + 1, cur: GameEvent[] | null = null;
        for (; j < events.length; j++) {
          const e = events[j];
          if (e.type === 'passed') { cur = [e]; passFx.set(st().rules.index[e.space], cur); }
          else if (cur && (e.type === 'money' || e.type === 'kleos')) cur.push(e);
          else break;
        }
        await walk(ev, passFx);
        i = j - 1;
        continue;
      }
      await applyEvent(ev);
    }
  }

  // ---- acting ------------------------------------------------------------------------------
  async function run(events: GameEvent[]): Promise<void> {
    busy = true; skipAnim = false;
    renderPrompt();
    try { await play(events); } finally {
      syncView(); busy = false; walking.clear(); skipAnim = false;
    }
    renderAll();
    next();
  }

  function act(a: Action): void {
    if (!session || busy) return;
    clearTimeout(botTimer);
    let events: GameEvent[];
    try { events = session.apply(a); } catch (e) {
      if (e instanceof IllegalActionError) { console.warn('illegal action refused by the engine:', e.message, a); renderPrompt(); return; }
      throw e;
    }
    if (!session.isBot(a.seat)) recent = [];
    if (unlocked === a.seat) unlocked = null;
    chrome.showInfo(null);
    void run(events);
  }

  function next(): void {
    if (!session) return;
    const s = st();
    if (s.result) { showScoring(); return; }
    const p = s.pending;
    if (!p) return;
    // the only person at the table is bankrupt: ask before the computers play on alone
    if (session.seats.some(x => !x.bot) && session.humans().length === 0 && outChoice !== 'watch') { outChoice = 'ask'; renderPrompt(); return; }
    const bot = p.seats.find(q => session!.isBot(q));
    if (bot === undefined) return;
    clearTimeout(botTimer);
    botTimer = window.setTimeout(() => {
      if (!session || busy || session.state !== s) return;
      let a: Action;
      try { a = session.botAction(bot); } catch { a = defaultAction(s, bot)!; }
      act(a);
    }, quick ? 0 : p.kind === 'manage' && p.stage === 'before_roll' ? 650 : 480);
  }

  /** Let the computers finish the game without playback, then show the result. */
  function skipToResult(): void {
    if (!session || busy) return;
    clearTimeout(botTimer);
    for (let guard = 0; guard < 50000 && !session.state.result; guard++) {
      const p = session.state.pending;
      if (!p) break;
      const seat = p.seats[0];
      let a: Action;
      try { a = session.botAction(seat); } catch { a = defaultAction(session.state, seat)!; }
      try { session.apply(a); } catch { session.apply(defaultAction(session.state, seat)!); }
    }
    outChoice = null; arrival = null; recent = [];
    syncView(); renderAll();
    if (session.state.result) showScoring();
  }

  // ---- scoring -----------------------------------------------------------------------------
  function showScoring(): void {
    const s = st(), r = s.result!, L = lang();
    modalRoot.querySelector('.scoring-back')?.remove();
    const winners = r.winners.map(name);
    const table = h('table', { class: 'scoretable' }, h('thead', null, h('tr', null, [t(L, 'rank'), '', t(L, 'cash'), t(L, 'propsValue'), t(L, 'upgradesValue'), t(L, 'kleosValue', { v: s.rules.settings.kleos_value }), t(L, 'total')].map(x => h('th', { scope: 'col' }, x)))));
    const tb = h('tbody');
    for (const e of r.ranking) {
      const mine = propertiesOf(s, e.seat);
      const pv = mine.reduce((a, id) => a + (space(id).price ?? 0) - (s.props[id].pledged ? pledgeValue(s, id) : 0), 0);
      const uv = mine.reduce((a, id) => a + s.props[id].level * upgradeCost(s, id), 0);
      tb.append(h('tr', { class: r.winners.includes(e.seat) ? 'win' : e.bankrupt ? 'out' : '' },
        h('td', null, String(e.rank)), h('th', { scope: 'row' }, chip({ state: s, seats: session!.seats }, e.seat, 22), r.winners.includes(e.seat) ? h('span', { class: 'laurel', 'aria-hidden': 'true' }, ' ❦') : null),
        ...(e.bankrupt ? [h('td', { colspan: 5, class: 'muted' }, t(L, 'bankrupt'))] : [h('td', null, money(L, e.cash)), h('td', null, `${money(L, pv)} (${mine.length})`), h('td', null, money(L, uv)), h('td', null, `${e.kleos} × ${s.rules.settings.kleos_value} = ${money(L, e.kleos * s.rules.settings.kleos_value)}`), h('td', { class: 'tot' }, money(L, e.score))])));
    }
    table.append(tb);
    const back = h('div', { class: 'modal-back scoring-back' });
    const dlg = h('div', { class: 'modal card scoring', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'score-title' },
      h('div', { class: 'kicker' }, t(L, 'gameOver') + ' · ' + ((r.reason as string) === 'finish' ? t(L, 'endFinish') : r.reason === 'rounds' ? t(L, 'endRounds', { n: r.round }) : t(L, 'endLast'))),
      h('h1', { id: 'score-title', class: 'setup-title small' }, winners.length === 1 ? t(L, 'winner', { name: winners[0] }) : t(L, 'winners', { names: winners.join(', ') })),
      h('div', { class: 'tablewrap' }, table),
      h('div', { class: 'setup-actions' }, h('button', { class: 'btn ghost', 'data-act': 'score-close', onclick: () => back.remove() }, t(L, 'viewMap')), h('button', { class: 'btn primary', 'data-act': 'again', onclick: () => { back.remove(); openSetupDialog('setup'); } }, t(L, 'playAgain'))));
    back.append(dlg); modalRoot.append(back);
    (dlg.querySelector('.primary') as HTMLElement).focus();
    map.home();
  }

  // ---- session lifecycle -------------------------------------------------------------------
  function begin(sn: Session, fresh: boolean): void {
    clearTimeout(botTimer);
    modalRoot.querySelector('.scoring-back')?.remove();
    session = sn; busy = false; arrival = null; recent = []; unlocked = null; revealView = null; promptKey = ''; outChoice = null; quick = opts.fast;
    walking.clear(); layer.tokens = [];
    syncView();
    if (drawerTab === null && map.camera.w >= 1180) drawerTab = 'log';
    renderAll();
    const m = marks[st().players[st().current].pos];
    focus(m.x, m.y, playZoom(), fresh ? 1400 : 600);
    next();
  }
  function openSetupDialog(step: 'welcome' | 'setup'): void {
    closeSetup?.();
    const close = openSetup(modalRoot, {
      lang, setLang: l => chrome.setLanguage(l),
      seed: () => opts.seed ?? `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      onStart: (cfg: SetupConfig) => { closeSetup = null; begin(Session.start({ ...cfg, circuits: opts.circuits }), true); },
      onResume: () => { closeSetup = null; const sn = Session.load(); if (sn) begin(sn, false); else openSetupDialog('setup'); },
      onExplore: () => { closeSetup = null; renderAll(); },
      rules: () => session?.state.rules ?? null,
    }, step);
    closeSetup = () => { close(); closeSetup = null; };
    renderPrompt();
  }

  map.on('click', (e: { pick: PickResult }) => { if (!e.pick) layer.setActive(null); });
  window.addEventListener('keydown', e => { if (e.key === 'Escape') { chrome.showInfo(null); if (drawerTab && map.camera.w < 900) toggleDrawer(drawerTab); } });

  // test and sandbox hooks (the engine's debugApplyEffect: scenarios, tutorials; never used in normal play)
  (window as unknown as { peripatos: unknown }).peripatos = {
    get session() { return session; },
    get state() { return session?.state ?? null; },
    get busy() { return busy; },
    /** True when the UI is waiting for a person (a prompt or a result card with Continue). */
    get idle() { return !busy || !!revealView; },
    marks, legs, layer,
    sandbox(effect: Effect, seat?: Seat) { if (!session || busy) throw new Error('not at a prompt'); const res = debugApplyEffect(session.state, effect, seat); const evs = session.commit(res); return run(evs); },
  };

  mounted = true;
  renderAll();
  if (!opts.explore) openSetupDialog('welcome');
}
