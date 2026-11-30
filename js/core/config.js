// Zentrale Stammdaten der App – keine Angebots- oder Preisdaten!
export const APP_NAME = 'SMART SHOPPING';
export const APP_VERSION = '1.2.0';

// Supermärkte: neutrale Kürzel-Badges (keine Original-Logos, Markenrechte)
export const MARKETS = [
  { id: 'aldi',     name: 'ALDI',     short: 'AL', color: '#1C4E9A', osm: ['Aldi', 'ALDI', 'Aldi Nord', 'ALDI Nord', 'Aldi Süd'] },
  { id: 'lidl',     name: 'Lidl',     short: 'Li', color: '#0F5AA8', osm: ['Lidl'] },
  { id: 'edeka',    name: 'EDEKA',    short: 'ED', color: '#1E4FA0', osm: ['EDEKA', 'Edeka', 'E center', 'Marktkauf'] },
  { id: 'rewe',     name: 'REWE',     short: 'RE', color: '#C4161C', osm: ['REWE', 'Rewe', 'REWE City'] },
  { id: 'netto',    name: 'Netto',    short: 'Ne', color: '#D8A200', osm: ['Netto', 'Netto Marken-Discount'] },
  { id: 'kaufland', name: 'Kaufland', short: 'Ka', color: '#D0131B', osm: ['Kaufland'] },
];
export const marketById = (id) => MARKETS.find((m) => m.id === id);

export const CATEGORIES = [
  { id: 'obst',      name: 'Obst & Gemüse',     icon: '🥦' },
  { id: 'fleisch',   name: 'Fleisch & Wurst',   icon: '🥩' },
  { id: 'milch',     name: 'Milchprodukte',     icon: '🧀' },
  { id: 'getraenke', name: 'Getränke',          icon: '🧃' },
  { id: 'suess',     name: 'Süßigkeiten',       icon: '🍫' },
  { id: 'tk',        name: 'Tiefkühlprodukte',  icon: '🧊' },
  { id: 'haushalt',  name: 'Haushalt',          icon: '🧽' },
  { id: 'drogerie',  name: 'Drogerie',          icon: '🧴' },
  { id: 'brot',      name: 'Brot & Backwaren',  icon: '🥐' },
  { id: 'sonstiges', name: 'Sonstiges',         icon: '🛒' },
];
export const categoryById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

export const UNITS = ['Stück', 'kg', 'g', 'Liter', 'ml', 'Packung', 'Flasche', 'Dose', 'Bund', 'Netz', 'Kasten'];

// Grobe Kategorie-Erkennung für manuell eingegebene Produkte (rein lokal, keine Preise)
export const CATEGORY_HINTS = {
  obst: ['apfel', 'äpfel', 'banane', 'tomate', 'gurke', 'salat', 'kartoffel', 'zwiebel', 'paprika', 'möhre', 'karotte', 'zitrone', 'orange', 'beere', 'traube', 'obst', 'gemüse', 'pilz', 'brokkoli', 'avocado', 'birne', 'knoblauch'],
  fleisch: ['hähnchen', 'huhn', 'rind', 'schwein', 'hack', 'wurst', 'schinken', 'salami', 'steak', 'fleisch', 'fisch', 'lachs', 'pute', 'bratwurst', 'aufschnitt'],
  milch: ['milch', 'butter', 'käse', 'joghurt', 'quark', 'sahne', 'eier', 'ei ', 'frischkäse', 'mozzarella', 'skyr', 'margarine'],
  getraenke: ['wasser', 'saft', 'cola', 'bier', 'wein', 'limo', 'kaffee', 'tee', 'sprudel', 'schorle', 'energy'],
  suess: ['schokolade', 'chips', 'keks', 'gummi', 'bonbon', 'eis ', 'nutella', 'praline', 'süß', 'riegel'],
  tk: ['tiefkühl', 'pizza', 'pommes', 'tk-', 'tk ', 'spinat tk', 'fischstäbchen'],
  haushalt: ['spül', 'wasch', 'reiniger', 'müllbeutel', 'küchenrolle', 'alufolie', 'schwamm', 'weichspüler', 'tabs'],
  drogerie: ['shampoo', 'duschgel', 'zahnpasta', 'deo', 'toilettenpapier', 'klopapier', 'windel', 'creme', 'seife', 'zahnbürste'],
  brot: ['brot', 'brötchen', 'toast', 'croissant', 'baguette', 'kuchen', 'mehl', 'brezel'],
};

export const DEFAULT_SETTINGS = {
  userName: '',
  plz: '',
  regionLabel: 'Hamburg',
  weeklyBudget: 0,
  offerEndpoint: '',        // eigener Backend-Endpunkt; leer = gleiche Domain (/api/offers, Netlify)
  edekaMarketId: '213207',  // EDEKA Stöver, Traberweg 1, Hamburg-Farmsen
  supabaseUrl: '',
  supabaseAnonKey: '',      // öffentlicher "publishable/anon"-Key – KEIN geheimer API-Schlüssel
  notifyFavorites: true,
  notifyExpiry: true,
  notifyList: true,
};
