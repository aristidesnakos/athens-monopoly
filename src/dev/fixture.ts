// Deterministic stand-in for public/data/city.json, following docs/DATA_CONTRACT.md exactly.
// A procedural central Athens: real hill and landmark positions (approximate), invented streets
// and lots. Used until the geodata pipeline delivers, and by the tests.
import type { Building, BuildingKind, City, Contour, District, Hill, LandmarkDatum, Polygon, Pt, Ring, Road } from '../map/types';
import { mulberry32, noise2 } from '../map/prng';
import { distToSeg, pointInRing } from '../map/geom';

const LAT0 = 37.9755, LON0 = 23.7348;
const M_PER_LAT = 110984;
const M_PER_LON = Math.round(111319.49 * Math.cos((LAT0 * Math.PI) / 180));

function ll(lat: number, lon: number): Pt {
  return [Math.round((lon - LON0) * M_PER_LON), Math.round((LAT0 - lat) * M_PER_LAT)];
}

function ellipseRing(c: Pt, a: number, b: number, angDeg: number, seed: number, wob = 0.12, n = 28): Ring {
  const th = (angDeg * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const k = 1 + wob * (noise2(Math.cos(t) * 1.7 + 5, Math.sin(t) * 1.7 + 5, seed) - 0.5) * 2;
    const ex = Math.cos(t) * a * k, ey = Math.sin(t) * b * k;
    out.push([Math.round(c[0] + ex * cs - ey * sn), Math.round(c[1] + ex * sn + ey * cs)]);
  }
  return out;
}

function rectRing(c: Pt, hl: number, hw: number, angDeg: number): Ring {
  const th = (angDeg * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
  return ([[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]] as Pt[]).map(([a, b]) => [Math.round(c[0] + a * cs - b * sn), Math.round(c[1] + a * sn + b * cs)] as Pt);
}

/** Clip a convex polygon by the half-plane nearer to p than to q. */
function clipBisector(poly: Pt[], p: Pt, q: Pt): Pt[] {
  const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, nx = q[0] - p[0], ny = q[1] - p[1];
  const side = (a: Pt) => (a[0] - mx) * nx + (a[1] - my) * ny;
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sa = side(a), sb = side(b);
    if (sa <= 0) out.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

interface HillDef { id: string; en: string; el: string; lat: number; lon: number; h: number; base: number; a: number; b: number; ang: number; levels: [number, number][] }

const HILLS: HillDef[] = [
  { id: 'acropolis', en: 'Acropolis', el: 'Ακρόπολη', lat: 37.9715, lon: 23.7262, h: 156, base: 90, a: 155, b: 72, ang: -8,
    levels: [[100, 1.75], [112, 1.5], [124, 1.28], [134, 1.12], [142, 1.0]] },
  { id: 'areopagus', en: 'Areopagus', el: 'Άρειος Πάγος', lat: 37.9723, lon: 23.7237, h: 115, base: 90, a: 60, b: 38, ang: 20,
    levels: [[97, 1.0], [105, 0.7], [111, 0.4]] },
  { id: 'lycabettus', en: 'Lycabettus', el: 'Λυκαβηττός', lat: 37.9819, lon: 23.7433, h: 277, base: 135, a: 520, b: 330, ang: 35,
    levels: [[155, 1.0], [185, 0.74], [215, 0.5], [245, 0.28], [266, 0.11]] },
  { id: 'philopappos', en: 'Philopappos Hill', el: 'Λόφος Φιλοπάππου', lat: 37.9675, lon: 23.7210, h: 147, base: 78, a: 340, b: 250, ang: 60,
    levels: [[90, 1.0], [105, 0.74], [120, 0.5], [133, 0.28], [143, 0.1]] },
  { id: 'pnyx', en: 'Pnyx', el: 'Πνύκα', lat: 37.9717, lon: 23.7193, h: 109, base: 78, a: 210, b: 150, ang: 40,
    levels: [[86, 1.0], [95, 0.68], [104, 0.35]] },
  { id: 'nymphs', en: 'Hill of the Nymphs', el: 'Λόφος Νυμφών', lat: 37.9735, lon: 23.7183, h: 104, base: 78, a: 130, b: 100, ang: 0,
    levels: [[85, 1.0], [93, 0.65], [100, 0.3]] },
  { id: 'strefi', en: 'Strefi Hill', el: 'Λόφος Στρέφη', lat: 37.9882, lon: 23.7388, h: 163, base: 112, a: 210, b: 140, ang: 30,
    levels: [[122, 1.0], [136, 0.7], [150, 0.42], [159, 0.16]] },
  { id: 'ardittos', en: 'Ardittos Hill', el: 'Λόφος Αρδηττού', lat: 37.9676, lon: 23.7398, h: 133, base: 85, a: 190, b: 140, ang: -30,
    levels: [[95, 1.0], [108, 0.7], [120, 0.42], [129, 0.16]] },
];

// id -> [lat, lon, rot]
const LANDMARKS: Record<string, [number, number, number]> = {
  parthenon: [37.97152, 23.72665, 77], erechtheion: [37.97204, 23.72648, 77], propylaea: [37.97170, 23.72515, 167],
  athena_nike: [37.97157, 23.72488, 77], herodes_atticus: [37.97085, 23.72455, 68], theatre_dionysus: [37.97035, 23.72775, 80],
  acropolis_museum: [37.96845, 23.72855, 75], hephaestus: [37.97560, 23.72145, 80], stoa_attalos: [37.97515, 23.72430, 168],
  areopagus: [37.97230, 23.72370, 0], pnyx: [37.97170, 23.71930, 40], philopappos_monument: [37.96730, 23.72135, 20],
  socrates_prison: [37.96890, 23.72060, 20], tower_of_winds: [37.97430, 23.72700, 0], roman_agora: [37.97440, 23.72620, 85],
  hadrians_library: [37.97550, 23.72600, 85], monastiraki_sq: [37.97610, 23.72560, 0], kerameikos: [37.97830, 23.71860, 60],
  technopolis: [37.97800, 23.71360, 75], omonia_sq: [37.98410, 23.72800, 0], polytechnic: [37.98770, 23.73170, 100],
  national_arch_museum: [37.98900, 23.73270, 100], academy: [37.97990, 23.73270, 132], university: [37.98055, 23.73320, 132],
  national_library: [37.98115, 23.73375, 132], syntagma_sq: [37.97550, 23.73480, 0], parliament: [37.97530, 23.73690, 5],
  national_garden: [37.97300, 23.73750, 0], zappeion: [37.97130, 23.73660, 80], hadrians_arch: [37.97020, 23.73200, 25],
  olympieion: [37.96930, 23.73310, 75], panathenaic_stadium: [37.96830, 23.74110, 128], lycabettus_chapel: [37.98190, 23.74330, 80],
  lycabettus_funicular: [37.97930, 23.74470, 150], mitropoli: [37.97530, 23.73020, 85], kapnikarea: [37.97630, 23.72890, 85],
  lysicrates: [37.97100, 23.72990, 0],
};

const DISTRICTS: [string, string, string, number, number, number][] = [
  // id, en, el, lat, lon, grid angle
  ['plaka', 'Plaka', 'Πλάκα', 37.9728, 23.7300, 12], ['monastiraki', 'Monastiraki', 'Μοναστηράκι', 37.9765, 23.7255, 5],
  ['psyrri', 'Psyrri', 'Ψυρρή', 37.9785, 23.7235, 20], ['thiseio', 'Thiseio', 'Θησείο', 37.9750, 23.7175, -10],
  ['kerameikos', 'Kerameikos', 'Κεραμεικός', 37.9800, 23.7150, 30], ['gazi', 'Gazi', 'Γκάζι', 37.9775, 23.7095, 15],
  ['omonia', 'Omonia', 'Ομόνοια', 37.9845, 23.7275, 40], ['exarcheia', 'Exarcheia', 'Εξάρχεια', 37.9868, 23.7345, 40],
  ['kolonaki', 'Kolonaki', 'Κολωνάκι', 37.9790, 23.7410, 35], ['syntagma', 'Syntagma', 'Σύνταγμα', 37.9765, 23.7335, 38],
  ['makrygianni', 'Makrygianni', 'Μακρυγιάννη', 37.9680, 23.7290, 8], ['koukaki', 'Koukaki', 'Κουκάκι', 37.9640, 23.7235, 25],
  ['mets', 'Mets', 'Μετς', 37.9655, 23.7355, -20], ['pangrati', 'Pangrati', 'Παγκράτι', 37.9690, 23.7470, 30],
  ['petralona', 'Petralona', 'Πετράλωνα', 37.9685, 23.7120, 10], ['metaxourgeio', 'Metaxourgeio', 'Μεταξουργείο', 37.9860, 23.7195, 25],
  ['neapoli', 'Neapoli', 'Νεάπολη', 37.9860, 23.7430, 35], ['ilisia', 'Ilisia', 'Ιλίσια', 37.9765, 23.7530, 20],
  ['national_garden', 'National Garden', 'Εθνικός Κήπος', 37.9725, 23.7375, 0], ['acropolis', 'Acropolis', 'Ακρόπολη', 37.9712, 23.7245, 0],
  ['victoria', 'Victoria', 'Βικτώρια', 37.9930, 23.7300, 5], ['kypseli', 'Kypseli', 'Κυψέλη', 37.9935, 23.7450, 15],
  ['neos_kosmos', 'Neos Kosmos', 'Νέος Κόσμος', 37.9575, 23.7290, 30], ['kolonos', 'Kolonos', 'Κολωνός', 37.9925, 23.7130, 20],
  ['votanikos', 'Votanikos', 'Βοτανικός', 37.9810, 23.7050, 5], ['kallithea', 'Ano Petralona', 'Άνω Πετράλωνα', 37.9590, 23.7140, 15],
  ['vyronas', 'Vyronas', 'Βύρωνας', 37.9590, 23.7480, 25], ['ambelokipoi', 'Lycabettus', 'Λυκαβηττός', 37.9830, 23.7440, 35],
];

// name en|el, class, [lat, lon]...
const AVENUES: [string, 0 | 1 | 2 | 3 | 4, number[][]][] = [
  ['Panepistimiou|Πανεπιστημίου', 1, [[37.9758, 23.7352], [37.9805, 23.7322], [37.9842, 23.7283]]],
  ['Stadiou|Σταδίου', 1, [[37.9756, 23.7340], [37.9798, 23.7310], [37.9838, 23.7279]]],
  ['Akadimias|Ακαδημίας', 2, [[37.9772, 23.7372], [37.9815, 23.7338], [37.9855, 23.7300]]],
  ['Ermou|Ερμού', 4, [[37.9755, 23.7343], [37.9762, 23.7290], [37.9763, 23.7258]]],
  ['Ermou|Ερμού', 2, [[37.9763, 23.7258], [37.9768, 23.7200], [37.9780, 23.7130], [37.9790, 23.7060]]],
  ['Athinas|Αθηνάς', 2, [[37.9764, 23.7256], [37.9805, 23.7268], [37.9840, 23.7279]]],
  ['Pireos|Πειραιώς', 1, [[37.9840, 23.7275], [37.9800, 23.7190], [37.9775, 23.7120], [37.9740, 23.7030]]],
  ['Agiou Konstantinou|Αγίου Κωνσταντίνου', 1, [[37.9842, 23.7277], [37.9848, 23.7200], [37.9855, 23.7100], [37.9860, 23.7030]]],
  ['Patision|Πατησίων', 1, [[37.9843, 23.7283], [37.9890, 23.7310], [37.9960, 23.7325]]],
  ['Alexandras|Αλεξάνδρας', 1, [[37.9915, 23.7318], [37.9905, 23.7420], [37.9880, 23.7540], [37.9870, 23.7640]]],
  ['Vasilissis Sofias|Βασιλίσσης Σοφίας', 1, [[37.9760, 23.7362], [37.9762, 23.7450], [37.9790, 23.7540], [37.9830, 23.7640]]],
  ['Vasilissis Amalias|Βασιλίσσης Αμαλίας', 1, [[37.9760, 23.7358], [37.9725, 23.7340], [37.9700, 23.7322]]],
  ['Syngrou|Συγγρού', 0, [[37.9695, 23.7318], [37.9640, 23.7275], [37.9575, 23.7225], [37.9520, 23.7180]]],
  ['Vasilissis Olgas|Βασιλίσσης Όλγας', 2, [[37.9700, 23.7322], [37.9698, 23.7365], [37.9695, 23.7402]]],
  ['Vasileos Konstantinou|Βασιλέως Κωνσταντίνου', 1, [[37.9695, 23.7402], [37.9720, 23.7440], [37.9755, 23.7460], [37.9762, 23.7450]]],
  ['Ardittou|Αρδηττού', 1, [[37.9695, 23.7318], [37.9670, 23.7345], [37.9665, 23.7385], [37.9695, 23.7402]]],
  ['Kallirrois|Καλλιρρόης', 1, [[37.9690, 23.7325], [37.9645, 23.7300], [37.9590, 23.7265], [37.9520, 23.7250]]],
  ['Dionysiou Areopagitou|Διονυσίου Αρεοπαγίτου', 4, [[37.9700, 23.7318], [37.9692, 23.7285], [37.9698, 23.7245], [37.9705, 23.7225]]],
  ['Apostolou Pavlou|Αποστόλου Παύλου', 4, [[37.9705, 23.7225], [37.9730, 23.7205], [37.9760, 23.7200], [37.9768, 23.7200]]],
  ['Adrianou|Αδριανού', 4, [[37.9765, 23.7205], [37.9760, 23.7245], [37.9748, 23.7275], [37.9725, 23.7300], [37.9708, 23.7302]]],
  ['Mitropoleos|Μητροπόλεως', 2, [[37.9752, 23.7345], [37.9753, 23.7302], [37.9758, 23.7262]]],
  ['Filellinon|Φιλελλήνων', 2, [[37.9750, 23.7345], [37.9722, 23.7330], [37.9703, 23.7320]]],
  ['Solonos|Σόλωνος', 2, [[37.9782, 23.7392], [37.9825, 23.7352], [37.9862, 23.7312]]],
  ['Ippokratous|Ιπποκράτους', 2, [[37.9806, 23.7330], [37.9850, 23.7380], [37.9895, 23.7440]]],
  ['Charilaou Trikoupi|Χαριλάου Τρικούπη', 2, [[37.9812, 23.7322], [37.9860, 23.7368], [37.9905, 23.7420]]],
  ['Leoforos Athinon|Ιερά Οδός', 1, [[37.9790, 23.7130], [37.9815, 23.7070], [37.9830, 23.7020]]],
  ['Thessalonikis|Θεσσαλονίκης', 2, [[37.9768, 23.7190], [37.9720, 23.7150], [37.9650, 23.7110], [37.9560, 23.7080]]],
  ['Veikou|Βεΐκου', 2, [[37.9685, 23.7275], [37.9650, 23.7240], [37.9610, 23.7200], [37.9560, 23.7150]]],
  ['Ymittou|Υμηττού', 2, [[37.9700, 23.7480], [37.9650, 23.7470], [37.9580, 23.7440]]],
  ['Eratosthenous|Ερατοσθένους', 2, [[37.9690, 23.7420], [37.9680, 23.7470], [37.9670, 23.7560], [37.9665, 23.7640]]],
  ['Acharnon|Αχαρνών', 2, [[37.9860, 23.7262], [37.9910, 23.7268], [37.9960, 23.7272]]],
  ['Liosion|Λιοσίων', 2, [[37.9850, 23.7225], [37.9900, 23.7215], [37.9960, 23.7200]]],
  ['Lenorman|Λένορμαν', 2, [[37.9855, 23.7190], [37.9900, 23.7130], [37.9950, 23.7060]]],
  ['Konstantinoupoleos|Κωνσταντινουπόλεως', 1, [[37.9950, 23.7150], [37.9870, 23.7120], [37.9790, 23.7095], [37.9700, 23.7060], [37.9600, 23.7040]]],
  ['Skoufa|Σκουφά', 3, [[37.9775, 23.7405], [37.9800, 23.7385], [37.9825, 23.7365]]],
  ['Patriarchou Ioakeim|Πατριάρχου Ιωακείμ', 3, [[37.9775, 23.7410], [37.9780, 23.7460], [37.9783, 23.7500]]],
];

export function makeFixture(seed = 1830): City {
  const rnd = mulberry32(seed);
  const sw = ll(37.952, 23.702), ne = ll(37.996, 23.764);
  const bb: [number, number, number, number] = [sw[0], ne[1], ne[0], sw[1]];
  const landRing: Ring = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]];

  // hills
  const hills: Hill[] = HILLS.map((d, i) => {
    const c = ll(d.lat, d.lon);
    const contours: Contour[] = d.levels.map(([z, s], j) => ({ z, ring: ellipseRing(c, d.a * s, d.b * s, d.ang, i * 17 + j, d.id === 'acropolis' ? 0.05 : 0.14) }));
    return { id: d.id, en: d.en, el: d.el, peak: c, h: d.h, base: d.base, contours };
  });
  const hillOuter = hills.map(h => h.contours[0].ring);
  const inHill = (x: number, y: number, k = 0) => hills.some(h => pointInRing(x, y, h.contours[Math.min(k, h.contours.length - 1)].ring));

  // landmarks
  const landmarks: Record<string, LandmarkDatum> = {};
  for (const id in LANDMARKS) {
    const [lat, lon, rot] = LANDMARKS[id];
    landmarks[id] = { p: ll(lat, lon), z: 90, rot };
  }
  const lm = (id: string) => landmarks[id].p;

  // green
  const park: Polygon[] = [
    [rectRing(ll(37.9730, 23.7376), 190, 150, 78)],                      // National Garden
    [rectRing(ll(37.9712, 23.7368), 170, 85, 80)],                       // Zappeion grounds
    [ellipseRing(ll(37.9925, 23.7350), 260, 190, 10, 91, 0.1)],          // Pedion tou Areos
    [hillOuter[2]], [hillOuter[3]], [hillOuter[4]], [hillOuter[5]], [hillOuter[6]], [hillOuter[7]],
    [ellipseRing(ll(37.9825, 23.7140), 90, 60, 20, 92)],
    [ellipseRing(lm('syntagma_sq'), 58, 52, 0, 93, 0.02, 14)],
  ];
  const cem: Polygon[] = [[ellipseRing(ll(37.9628, 23.7372), 230, 170, -15, 94, 0.08)]];
  const arch: Polygon[] = [
    [hillOuter[0]], [hillOuter[1]],
    [ellipseRing(ll(37.9750, 23.7222), 150, 120, 10, 95, 0.08)],         // Ancient Agora
    [rectRing(lm('olympieion'), 120, 85, 75)],
    [ellipseRing(lm('kerameikos'), 130, 80, 60, 96, 0.1)],
    [rectRing(lm('roman_agora'), 62, 50, 85)], [rectRing(lm('hadrians_library'), 60, 45, 85)],
  ];
  const greens = [...park, ...cem, ...arch].map(p => p[0]);
  const inGreen = (x: number, y: number) => greens.some(r => pointInRing(x, y, r));

  // roads
  const roads: Road[] = [];
  const avenueSegs: [number, number, number, number, number][] = [];
  for (const [name, cls, pts] of AVENUES) {
    const line = pts.map(([la, lo]) => ll(la, lo));
    roads.push([cls, line, name]);
    const half = cls === 0 ? 20 : cls === 1 ? 16 : cls === 2 ? 11 : 9;
    for (let i = 1; i < line.length; i++) avenueSegs.push([line[i - 1][0], line[i - 1][1], line[i][0], line[i][1], half]);
  }
  const nearAvenue = (x: number, y: number, pad = 0) => avenueSegs.some(s => distToSeg(x, y, s[0], s[1], s[2], s[3]) < s[4] + pad);

  // districts: Voronoi cells around the seeds
  const seeds = DISTRICTS.map(d => ll(d[3], d[4]));
  const districts: Record<string, District> = {};
  const cells: { id: string; ring: Pt[]; ang: number }[] = [];
  DISTRICTS.forEach((d, i) => {
    let cell: Pt[] = landRing.slice();
    seeds.forEach((s, j) => { if (j !== i && cell.length) cell = clipBisector(cell, seeds[i], s); });
    const ring = cell.map(p => [Math.round(p[0]), Math.round(p[1])] as Pt);
    cells.push({ id: d[0], ring, ang: d[5] });
    if (d[0] !== 'ambelokipoi') districts[d[0]] = { en: d[1], el: d[2], poly: [[ring]], label: seeds[i] };
  });

  const clear: [number, number, number][] = Object.keys(landmarks).map(id => {
    const big: Record<string, number> = { panathenaic_stadium: 150, parliament: 80, syntagma_sq: 70, omonia_sq: 55, monastiraki_sq: 35, technopolis: 90, national_arch_museum: 90, polytechnic: 80, acropolis_museum: 70, academy: 55, university: 60, national_library: 55, mitropoli: 40 };
    return [landmarks[id].p[0], landmarks[id].p[1], big[id] ?? 28];
  });
  const nearLandmark = (x: number, y: number) => clear.some(c => Math.hypot(x - c[0], y - c[1]) < c[2]);

  // local streets and building lots per district
  const buildings: Building[] = [];
  const trees: Pt[] = [];
  const BW = 66, BD = 50, ROAD = 9;
  for (const cell of cells) {
    if (cell.id === 'national_garden' || cell.id === 'acropolis') continue;
    const th = (cell.ang * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
    const toW = (a: number, b: number): Pt => [Math.round(a * cs - b * sn), Math.round(a * sn + b * cs)];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of cell.ring) {
      const a = p[0] * cs + p[1] * sn, b = -p[0] * sn + p[1] * cs;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    a0 = Math.floor(a0 / BW) * BW; b0 = Math.floor(b0 / BD) * BD;
    const ok = (p: Pt) => pointInRing(p[0], p[1], cell.ring) && !inGreen(p[0], p[1]) && !inHill(p[0], p[1], 1);
    // streets
    for (let a = a0; a <= a1; a += BW) {
      let cur: Pt[] = [];
      for (let b = b0; b <= b1 + BD; b += BD) {
        const p = toW(a, b);
        if (ok(p)) cur.push(p); else { if (cur.length > 1) roads.push([3, cur]); cur = []; }
      }
      if (cur.length > 1) roads.push([3, cur]);
    }
    for (let b = b0; b <= b1; b += BD) {
      let cur: Pt[] = [];
      for (let a = a0; a <= a1 + BW; a += BW) {
        const p = toW(a, b);
        if (ok(p)) cur.push(p); else { if (cur.length > 1) roads.push([3, cur]); cur = []; }
      }
      if (cur.length > 1) roads.push([3, cur]);
    }
    // lots
    const old = cell.id === 'plaka' || cell.id === 'monastiraki' || cell.id === 'psyrri' || cell.id === 'thiseio';
    for (let a = a0; a <= a1; a += BW) {
      for (let b = b0; b <= b1; b += BD) {
        const cols = old ? 4 : 3, rows = 2;
        const lw = (BW - ROAD) / cols, ld = (BD - ROAD) / rows;
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
          const la = a + ROAD / 2 + c * lw, lb = b + ROAD / 2 + r * ld;
          const ctr = toW(la + lw / 2, lb + ld / 2);
          if (!ok(ctr) || nearAvenue(ctr[0], ctr[1], 9) || nearLandmark(ctr[0], ctr[1])) continue;
          if (rnd() < 0.05) { if (rnd() < 0.5) trees.push(ctr); continue; }
          const inset = 0.4 + rnd() * 1.2;
          const back = r === 0 ? rnd() * 3 : 0, front = r === 1 ? rnd() * 3 : 0;
          const ring: Ring = [toW(la + inset, lb + inset + front), toW(la + lw - inset, lb + inset + front), toW(la + lw - inset, lb + ld - inset - back), toW(la + inset, lb + ld - inset - back)];
          const slope = inHill(ctr[0], ctr[1], 0);
          let k: BuildingKind = 'res';
          let h: number;
          const u = rnd();
          if (old || slope) { h = 4 + Math.floor(rnd() * 3) * 3.2; if (u < 0.12) k = 'com'; }
          else {
            h = 12 + Math.floor(rnd() * 5) * 3.2;
            if (nearAvenue(ctr[0], ctr[1], 40)) { h += 6; if (u < 0.45) k = 'com'; if (u < 0.05) h += 20 + rnd() * 25; }
            else if (u < 0.08) k = 'com';
          }
          if (u > 0.985) { k = 'church'; h = 9; } else if (u > 0.975) { k = 'civic'; h = 14; }
          buildings.push({ p: ring, h: Math.round(h * 10) / 10, k });
        }
      }
    }
  }
  // Anafiotika: tiny houses on the north-east slope of the Acropolis
  for (let i = 0; i < 60; i++) {
    const c = ll(37.9722 + rnd() * 0.0007, 23.7268 + rnd() * 0.002);
    buildings.push({ p: rectRing(c, 3 + rnd() * 2, 2.5 + rnd() * 1.5, rnd() * 90), h: 3.2 + rnd() * 2.5, k: 'res' });
  }
  // ancient fragments in the Agora
  for (let i = 0; i < 24; i++) {
    const c = ll(37.9742 + rnd() * 0.0018, 23.7210 + rnd() * 0.0025);
    buildings.push({ p: rectRing(c, 4 + rnd() * 9, 2 + rnd() * 4, rnd() * 180), h: 0.8 + rnd() * 1.6, k: 'ancient' });
  }

  // trees: parks, hills, avenues
  for (const ring of [...park.map(p => p[0]), cem[0][0]]) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of ring) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const n = Math.round(((x1 - x0) * (y1 - y0)) / 420);
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
      if (pointInRing(x, y, ring) && !nearLandmark(x, y) && !nearAvenue(x, y, 4) && noise2(x / 60, y / 60, 7) > 0.3) trees.push([Math.round(x), Math.round(y)]);
    }
  }
  for (const [cls, line] of roads) {
    if (cls > 2) continue;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      const len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len;
      const off = cls === 0 ? 17 : cls === 1 ? 13 : 9;
      for (let d = 10; d < len; d += 16) for (const s of [-1, 1]) {
        if (rnd() < 0.35) continue;
        trees.push([Math.round(ax + ((bx - ax) * d) / len + nx * off * s), Math.round(ay + ((by - ay) * d) / len + ny * off * s)]);
      }
    }
  }

  const stations = ([
    ['Syntagma', 'Σύνταγμα', 37.9755, 23.7355, ['M2', 'M3']], ['Monastiraki', 'Μοναστηράκι', 37.9761, 23.7256, ['M1', 'M3']],
    ['Thissio', 'Θησείο', 37.9767, 23.7205, ['M1']], ['Akropoli', 'Ακρόπολη', 37.9688, 23.7296, ['M2']],
    ['Omonia', 'Ομόνοια', 37.9841, 23.7280, ['M1', 'M2']], ['Panepistimio', 'Πανεπιστήμιο', 37.9803, 23.7330, ['M2']],
    ['Evangelismos', 'Ευαγγελισμός', 37.9763, 23.7470, ['M3']], ['Kerameikos', 'Κεραμεικός', 37.9785, 23.7115, ['M3']],
  ] as [string, string, number, number, string[]][]).map(([en, el, la, lo, lines]) => ({ en, el, p: ll(la, lo), lines }));

  const rail: [string, Pt[]][] = [
    ['metro', [ll(37.9730, 23.7150), ll(37.9767, 23.7205), ll(37.9761, 23.7256), ll(37.9790, 23.7272)]],
    ['tram', [ll(37.9750, 23.7353), ll(37.9722, 23.7336), ll(37.9698, 23.7322), ll(37.9655, 23.7290), ll(37.9600, 23.7262)]],
  ];

  return {
    proj: [LAT0, LON0, M_PER_LON, M_PER_LAT], bb,
    generated_at: '2026-12-04T00:00:00Z', attribution: '© OpenStreetMap contributors',
    land: [[landRing]], districts,
    water: [[ellipseRing(ll(37.9728, 23.7372), 16, 10, 20, 99, 0.05, 12)]],
    green: { park, cem, arch }, roads, rail, stations, buildings, trees, hills, landmarks,
  };
}
