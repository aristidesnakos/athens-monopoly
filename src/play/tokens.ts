// The six player tokens: original silhouettes rooted in Athens, defined once as SVG path data
// in a 32 × 32 box so the same drawing serves the DOM (inline SVG) and the map canvas (Path2D).
export interface TokenDef {
  id: string;
  en: string;
  el: string;
  /** Filled with the even-odd rule. */
  d: string;
}

export const TOKENS: TokenDef[] = [
  {
    id: 'owl', en: 'Owl', el: 'Γλαύκα',
    // Athena's little owl, frontal as on the tetradrachm: ear tufts, round eyes, folded wings
    d: 'M8 5 L12 8.2 Q16 6.6 20 8.2 L24 5 L24.6 12 Q27 15.5 27 20 Q27 28 16 28 Q5 28 5 20 Q5 15.5 7.4 12 Z '
      + 'M11.6 10.4 a3.6 3.6 0 1 0 0.01 0 Z M20.4 10.4 a3.6 3.6 0 1 0 0.01 0 Z '
      + 'M16 15.2 L17.6 18.6 L16 20.4 L14.4 18.6 Z '
      + 'M11.6 12.6 a1.4 1.4 0 1 1 -0.01 0 Z M20.4 12.6 a1.4 1.4 0 1 1 -0.01 0 Z '
      + 'M11 22 l1.2 1.6 l1.2 -1.6 Z M14.8 23.4 l1.2 1.6 l1.2 -1.6 Z M18.6 22 l1.2 1.6 l1.2 -1.6 Z',
  },
  {
    id: 'amphora', en: 'Amphora', el: 'Αμφορέας',
    // a Panathenaic prize amphora: flared lip, narrow neck, two handles, belly tapering to a small foot
    d: 'M11.5 3 H20.5 V5 H19 V8.4 Q25.5 11.5 25.5 17.5 Q25.5 23.5 18.6 27 V28 H21 V30 H11 V28 H13.4 V27 Q6.5 23.5 6.5 17.5 Q6.5 11.5 13 8.4 V5 H11.5 Z '
      + 'M12.6 6.2 Q7 6.4 7.2 11.6 L9.2 10.4 Q9.2 8.2 12.6 8 Z M19.4 6.2 Q25 6.4 24.8 11.6 L22.8 10.4 Q22.8 8.2 19.4 8 Z '
      + 'M9.4 15 H22.6 V16.6 H9.4 Z',
  },
  {
    id: 'trireme', en: 'Trireme', el: 'Τριήρης',
    // a trireme under sail: curved stern, bronze ram at the bow, one square sail, a bank of oars
    d: 'M2 18 Q3 13.4 6.4 12.6 L6 15.6 Q6.6 18 9 18 H27 L31 16.6 L30.4 19 L27.6 20 Q25 24.6 19 24.6 H10 Q4 24.6 2 18 Z '
      + 'M15.2 4 H16.8 V17 H15.2 Z M8.6 5.4 Q16 3.4 23.4 5.4 Q22.2 9.8 23.4 14.2 Q16 12.6 8.6 14.2 Q9.8 9.8 8.6 5.4 Z '
      + 'M9 25.6 l-1.6 4 h1.4 l1.6 -4 Z M13 25.6 l-1.6 4 h1.4 l1.6 -4 Z M17 25.6 l-1.6 4 h1.4 l1.6 -4 Z M21 25.6 l-1.6 4 h1.4 l1.6 -4 Z '
      + 'M25.4 17.4 a1 1 0 1 0 0.01 0 Z',
  },
  {
    id: 'lyre', en: 'Lyre', el: 'Λύρα',
    // a tortoise-shell lyre: two horn arms, a crossbar, strings, the round sound box
    d: 'M6.4 3 Q4 9.6 7.4 14.6 Q9 17 9.4 19.4 A7.2 7.2 0 1 0 22.6 19.4 Q23 17 24.6 14.6 Q28 9.6 25.6 3 L23.4 3.6 Q25.4 9 22.8 13.2 Q21.4 15.4 20.9 17.2 H11.1 Q10.6 15.4 9.2 13.2 Q6.6 9 8.6 3.6 Z '
      + 'M5 7.4 H27 V9.4 H5 Z '
      + 'M12.2 9.4 h1.1 v8 h-1.1 Z M15.45 9.4 h1.1 v8 h-1.1 Z M18.7 9.4 h1.1 v8 h-1.1 Z '
      + 'M12.4 21 h7.2 v1.5 h-7.2 Z',
  },
  {
    id: 'olive', en: 'Olive branch', el: 'Κλαδί ελιάς',
    // a sprig of Athena's olive: one curved stem, paired leaves, two olives
    d: 'M5 28.4 Q14 22 20.6 12.4 Q23.4 8 26.4 3.6 L28 4.6 Q25 9 22.2 13.4 Q15.4 23.4 6.2 30 Z '
      + 'M21.6 11 Q21.4 5 16.4 2.4 Q15.6 8.4 21.6 11 Z M23.4 12.6 Q29.4 13.6 31 8.4 Q25 7.4 23.4 12.6 Z '
      + 'M17 17.6 Q16 11.6 10.6 9.6 Q10.4 15.8 17 17.6 Z M19 19.4 Q25 21 27.4 16 Q21.4 14 19 19.4 Z '
      + 'M12 23.4 Q10 17.8 4.6 16.8 Q5.4 22.8 12 23.4 Z M14 25 Q19.6 27.6 23 23 Q17.4 20.4 14 25 Z '
      + 'M26.6 21.6 a2.5 3 0 1 0 0.01 0 Z M8.4 9.6 a2.5 3 0 1 0 0.01 0 Z',
  },
  {
    id: 'helmet', en: 'Corinthian helmet', el: 'Κορινθιακό κράνος',
    // a Corinthian helmet in profile: horsehair crest, almond eye opening, nose guard, cheek piece
    d: 'M4 10 Q4.6 2.6 14 2.4 Q23.6 2.2 27 8 L24.6 9.2 Q21.6 5 14 5.2 Q7.4 5.4 6.8 10.6 Z '
      + 'M8.6 13.4 Q9 6.8 16 6.8 Q24.4 6.8 26.2 14.6 Q27.2 19 25.8 23 L27.8 29.4 H19.4 L20.2 23.2 L21.6 23 L21.6 17 L20.2 17 L19 20.6 Q14.4 20.2 12.6 23.6 L12.2 29.4 H7 Q6.4 24 8.4 19.6 Q8.2 16.4 8.6 13.4 Z '
      + 'M22.6 13 Q24.4 13.2 24.8 15.4 Q22.4 16.2 20.6 15 Q21 13.2 22.6 13 Z',
  },
];

export const TOKEN_BY_ID = new Map(TOKENS.map(t => [t.id, t]));

/** Player colours, chosen to stay apart from each other and to carry white glyphs. */
export const SEAT_COLORS = ['#c0452c', '#1f6fb2', '#5d7f1e', '#7d4fa3', '#b7791f', '#0e7c7b'];

export function tokenSvg(id: string, color: string, size = 28, title?: string): string {
  const t = TOKEN_BY_ID.get(id) ?? TOKENS[0];
  return `<svg class="tok" width="${size}" height="${size}" viewBox="0 0 40 40" ${title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"'}>`
    + `<circle cx="20" cy="20" r="19" fill="${color}" stroke="#fffdf6" stroke-width="2"/>`
    + `<path transform="translate(4 4)" fill="#fffdf6" fill-rule="evenodd" d="${t.d}"/></svg>`;
}

const paths = new Map<string, Path2D>();
/** Draw a token disc centred at (x, y) with radius r. */
export function drawToken(ctx: CanvasRenderingContext2D, id: string, color: string, x: number, y: number, r: number): void {
  let p = paths.get(id);
  if (!p) paths.set(id, p = new Path2D((TOKEN_BY_ID.get(id) ?? TOKENS[0]).d));
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.14); ctx.strokeStyle = '#fffdf6'; ctx.stroke();
  const s = (r * 1.6) / 32;
  ctx.save(); ctx.translate(x - 16 * s, y - 16 * s); ctx.scale(s, s);
  ctx.fillStyle = '#fffdf6'; ctx.fill(p, 'evenodd');
  ctx.restore();
}
