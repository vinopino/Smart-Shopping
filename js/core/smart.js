// Intelligente Vorschläge – ausschließlich aus eigenen Daten und echten Angeboten
import { state, openItems, dueRecurring } from './store.js';
import { norm } from './util.js';
import { searchOffers } from '../offers/service.js';
import { compare } from '../offers/pricing.js';

// Häufig gekaufte Produkte, die aktuell nicht auf der Liste stehen
export function frequentSuggestions(limit = 8) {
  const count = new Map();
  for (const h of state.history.slice(0, 40)) for (const i of h.items) {
    const k = norm(i.name);
    const c = count.get(k) || { name: i.name, unit: i.unit, category: i.category, marketId: i.marketId, n: 0 };
    c.n++; count.set(k, c);
  }
  const onList = new Set(openItems().map((i) => norm(i.name)));
  return [...count.values()].filter((c) => c.n >= 2 && !onList.has(norm(c.name))).sort((a, b) => b.n - a.n).slice(0, limit);
}

// Aktuelle Angebote passend zu Listenartikeln und Favoriten
export function matchingOffers(limit = 10) {
  const names = [...new Set([...openItems().map((i) => i.name), ...state.favorites.map((f) => f.name)])];
  const seen = new Set(); const out = [];
  for (const n of names) for (const o of searchOffers(n, 2)) if (!seen.has(o.key)) { seen.add(o.key); out.push({ forName: n, offer: o }); }
  return out.slice(0, limit);
}

// Günstigere Alternative: Artikel ist Markt A zugeordnet, aber bei Markt B gibt es echte Daten, die günstiger sind
export function cheaperAlternative(item) {
  const c = compare(item.name);
  if (!c.cheapest?.entry) return null;
  const mine = item.marketId ? c.rows.find((r) => r.market.id === item.marketId) : null;
  if (c.cheapest.market.id === item.marketId) return null;
  if (mine?.entry && mine.entry.price - c.cheapest.entry.price < 0.05) return null;
  if (!item.marketId && c.cheapest.entry.kind !== 'offer') return null;
  return { market: c.cheapest.market, entry: c.cheapest.entry, saving: mine?.entry ? mine.entry.price - c.cheapest.entry.price : null };
}

export { dueRecurring };
