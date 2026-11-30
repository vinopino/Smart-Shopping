// Preisvergleich ausschließlich auf Basis echter Daten:
// (1) aktuell gültige Angebote aus Datenquellen, (2) eigene Preisbeobachtungen (Kauf/Prospekt) mit Datum.
// Fehlt beides, wird „keine Daten“ angezeigt – es wird nichts geschätzt oder erfunden.
import { MARKETS } from '../core/config.js';
import { state } from '../core/store.js';
import { currentOffers } from './service.js';
import { matchScore, norm } from '../core/util.js';

// Menge aus Text wie "250 g", "1,5 l", "6 x 1,5 l", "500ml", "10 Stück" → { amount, base }
export function parseQuantity(text) {
  if (!text) return null;
  const t = String(text).toLowerCase().replace(',', '.');
  const m = t.match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(kg|g|l|ml|cl|stück|stk|st)\b/);
  if (!m) return null;
  const mult = m[1] ? parseInt(m[1], 10) : 1;
  let v = parseFloat(m[2]) * mult; const u = m[3];
  if (u === 'g') return { amount: v / 1000, base: 'kg' };
  if (u === 'kg') return { amount: v, base: 'kg' };
  if (u === 'ml') return { amount: v / 1000, base: 'l' };
  if (u === 'cl') return { amount: v / 100, base: 'l' };
  if (u === 'l') return { amount: v, base: 'l' };
  return { amount: v, base: 'Stück' };
}

export function unitPriceOf(o) {
  if (o.unitPrice && o.baseUnit) return { value: o.unitPrice, base: o.baseUnit };
  const q = parseQuantity(o.quantityText);
  if (q && q.amount > 0) return { value: o.price / q.amount, base: q.base };
  return null;
}

const MIN_SCORE = 0.5;

export function compare(query) {
  const rows = MARKETS.map((m) => {
    const offers = currentOffers()
      .filter((o) => o.marketId === m.id)
      .map((o) => ({ o, s: matchScore(query, `${o.name} ${o.brand}`) }))
      .filter((x) => x.s >= MIN_SCORE)
      .sort((a, b) => b.s - a.s || a.o.price - b.o.price);
    const bestOffer = offers[0]?.o || null;
    const obs = state.prices
      .filter((p) => p.marketId === m.id && (p.key === norm(query) || matchScore(query, p.name) >= 0.75))
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0] || null;
    let entry = null;
    if (bestOffer) entry = { kind: 'offer', price: bestOffer.price, unit: unitPriceOf(bestOffer), offer: bestOffer, label: bestOffer.name, source: bestOffer.sourceName, date: bestOffer.fetchedAt, validTo: bestOffer.validTo };
    else if (obs) entry = { kind: 'observed', price: obs.price, unit: obs.unitPrice ? { value: obs.unitPrice, base: obs.baseUnit } : null, label: obs.name, source: obs.source, date: obs.date };
    return { market: m, entry, alternatives: offers.slice(1, 4).map((x) => x.o) };
  });
  const priced = rows.filter((r) => r.entry);
  // Günstigster nach Grundpreis, wenn alle vergleichbaren Einträge einen haben – sonst nach Preis
  const unitComparable = priced.length > 1 && priced.every((r) => r.entry.unit) && new Set(priced.map((r) => r.entry.unit.base)).size === 1;
  const val = (r) => (unitComparable ? r.entry.unit.value : r.entry.price);
  const min = priced.length ? Math.min(...priced.map(val)) : null;
  for (const r of rows) {
    r.cheapest = r.entry && val(r) === min;
    r.diff = r.entry && min != null ? val(r) - min : null;
  }
  return { rows, unitComparable, priced: priced.length, cheapest: rows.find((r) => r.cheapest) || null };
}

// Günstigstes aktuell gültiges Angebot für einen Listenartikel (über alle Märkte)
export function cheapestOfferFor(name) {
  const c = compare(name);
  const offers = c.rows.filter((r) => r.entry?.kind === 'offer').sort((a, b) => a.entry.price - b.entry.price);
  return offers[0]?.entry.offer || null;
}

export function bestKnownPrice(item) {
  if (item.price != null) return { price: item.price, source: item.priceSource };
  if (item.marketId) {
    const c = compare(item.name).rows.find((r) => r.market.id === item.marketId);
    if (c?.entry) return { price: c.entry.price, source: c.entry.source, kind: c.entry.kind };
  }
  return null;
}

// Gesamtschätzung der Liste – nur über Artikel mit echten Preisangaben
export function listEstimate(items) {
  let total = 0, known = 0, savings = 0;
  for (const i of items) {
    const p = bestKnownPrice(i);
    if (p) { total += p.price * (Number(i.qty) || 1); known++; }
    if (i.offerRef?.oldPrice && i.price != null) savings += (i.offerRef.oldPrice - i.price) * (Number(i.qty) || 1);
  }
  return { total, known, unknown: items.length - known, savings };
}
