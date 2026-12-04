// Static facts about each landmark id: footprint radius, height, how much generic fabric to
// clear around it, and (where the long axis alone is ambiguous) the compass bearing its front faces.
export interface LandmarkMeta { en: string; el: string; tier: number; r: number; h: number; clear: number; flood: boolean; front?: number; prio: number; orient?: 'downhill' | 'gradient' | 'open-origin'; ancient?: boolean }

const m = (en: string, el: string, tier: number, r: number, h: number, clear: number, flood: boolean, prio: number, front?: number): LandmarkMeta =>
  ({ en, el, tier, r, h, clear, flood, front, prio });

export const LANDMARK_META: Record<string, LandmarkMeta> = {
  parthenon: m('Parthenon', 'Παρθενώνας', 1, 40, 20, 38, true, 10),
  erechtheion: m('Erechtheion', 'Ερέχθειο', 2, 16, 12, 16, true, 6, 200),
  propylaea: m('Propylaea', 'Προπύλαια', 2, 22, 14, 22, true, 5, 257),
  athena_nike: m('Temple of Athena Nike', 'Ναός Αθηνάς Νίκης', 2, 7, 8, 7, true, 3),
  herodes_atticus: m('Odeon of Herodes Atticus', 'Ωδείο Ηρώδου του Αττικού', 1, 46, 28, 44, true, 7),
  theatre_dionysus: m('Theatre of Dionysus', 'Θέατρο του Διονύσου', 1, 50, 14, 48, true, 6),
  acropolis_museum: m('Acropolis Museum', 'Μουσείο Ακρόπολης', 2, 60, 24, 55, false, 6),
  hephaestus: m('Temple of Hephaestus', 'Ναός του Ηφαίστου', 1, 22, 13, 22, true, 7),
  stoa_attalos: m('Stoa of Attalos', 'Στοά του Αττάλου', 1, 60, 13, 30, true, 6, 258),
  areopagus: m('Areopagus', 'Άρειος Πάγος', 2, 20, 6, 0, false, 4),
  pnyx: m('Pnyx', 'Πνύκα', 2, 45, 6, 30, false, 4),
  philopappos_monument: m('Philopappos Monument', 'Μνημείο Φιλοπάππου', 1, 10, 14, 12, true, 7, 20),
  socrates_prison: m('Prison of Socrates', 'Φυλακή του Σωκράτη', 1, 16, 9, 22, false, 7, 20),
  tower_of_winds: m('Tower of the Winds', 'Αέρηδες', 1, 8, 14, 9, true, 6),
  roman_agora: m('Roman Agora', 'Ρωμαϊκή Αγορά', 2, 55, 9, 40, false, 4, 265),
  hadrians_library: m("Hadrian's Library", 'Βιβλιοθήκη του Αδριανού', 2, 50, 12, 40, false, 4, 265),
  monastiraki_sq: m('Monastiraki Square', 'Πλατεία Μοναστηρακίου', 2, 30, 14, 28, false, 5),
  kerameikos: m('Kerameikos', 'Κεραμεικός', 2, 40, 6, 0, false, 4),
  technopolis: m('Technopolis', 'Τεχνόπολις', 2, 70, 34, 70, false, 5),
  omonia_sq: m('Omonia Square', 'Πλατεία Ομονοίας', 2, 45, 10, 45, false, 5),
  polytechnic: m('Polytechnic', 'Πολυτεχνείο', 2, 70, 16, 60, false, 4, 280),
  national_arch_museum: m('National Archaeological Museum', 'Εθνικό Αρχαιολογικό Μουσείο', 2, 80, 16, 70, false, 6, 280),
  academy: m('Academy of Athens', 'Ακαδημία Αθηνών', 1, 42, 22, 40, true, 6, 222),
  university: m('University of Athens', 'Πανεπιστήμιο Αθηνών', 1, 44, 16, 42, true, 5, 222),
  national_library: m('National Library', 'Εθνική Βιβλιοθήκη', 1, 40, 18, 38, true, 5, 222),
  syntagma_sq: m('Syntagma Square', 'Πλατεία Συντάγματος', 1, 60, 6, 60, false, 9),
  parliament: m('Hellenic Parliament', 'Βουλή των Ελλήνων', 1, 60, 24, 62, true, 8, 275),
  national_garden: m('National Garden', 'Εθνικός Κήπος', 2, 30, 8, 0, false, 5),
  zappeion: m('Zappeion', 'Ζάππειο', 1, 60, 16, 58, true, 6, 350),
  hadrians_arch: m("Hadrian's Arch", 'Πύλη του Αδριανού', 1, 9, 18, 10, true, 6),
  olympieion: m('Temple of Olympian Zeus', 'Ναός του Ολυμπίου Διός', 1, 62, 20, 60, true, 8),
  panathenaic_stadium: m('Panathenaic Stadium', 'Παναθηναϊκό Στάδιο', 1, 135, 22, 125, true, 8),
  lycabettus_chapel: m('Chapel of St George', 'Άγιος Γεώργιος Λυκαβηττού', 1, 14, 14, 14, true, 8),
  lycabettus_funicular: m('Lycabettus Funicular', 'Τελεφερίκ Λυκαβηττού', 2, 10, 7, 10, false, 3),
  mitropoli: m('Metropolitan Cathedral', 'Μητρόπολη Αθηνών', 2, 30, 24, 32, false, 5, 265),
  kapnikarea: m('Kapnikarea', 'Καπνικαρέα', 2, 10, 11, 11, false, 4),
  lysicrates: m('Lysicrates Monument', 'Μνημείο Λυσικράτους', 2, 5, 10, 7, true, 3),
};

for (const id of ['parthenon', 'erechtheion', 'propylaea', 'athena_nike', 'herodes_atticus', 'theatre_dionysus', 'hephaestus', 'stoa_attalos', 'pnyx', 'philopappos_monument', 'socrates_prison', 'tower_of_winds', 'roman_agora', 'hadrians_library', 'kerameikos', 'hadrians_arch', 'olympieion', 'panathenaic_stadium', 'lycabettus_chapel', 'lysicrates']) LANDMARK_META[id].ancient = true;
LANDMARK_META.herodes_atticus.orient = 'downhill';
LANDMARK_META.theatre_dionysus.orient = 'downhill';
LANDMARK_META.pnyx.orient = 'downhill';
LANDMARK_META.socrates_prison.orient = 'gradient';
LANDMARK_META.panathenaic_stadium.orient = 'open-origin';

export function landmarkMeta(id: string): LandmarkMeta {
  return LANDMARK_META[id] ?? { en: id.replace(/_/g, ' '), el: id.replace(/_/g, ' '), tier: 3, r: 12, h: 10, clear: 0, flood: false, prio: 1 };
}
