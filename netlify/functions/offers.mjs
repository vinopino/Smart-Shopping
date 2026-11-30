// Netlify Function /api/offers
//  GET  → liefert die zuletzt übernommenen, noch gültigen Angebote (für alle Geräte & Familienmitglieder)
//  POST → speichert Angebote, die per Lesezeichen aus der selbst geöffneten Händlerseite übernommen wurden
// Speicher: Netlify Blobs (kostenlos, keine Einrichtung nötig). Es werden KEINE Händlerseiten vom Server abgerufen.

const MARKETS = ['aldi', 'lidl', 'edeka', 'rewe', 'netto', 'kaufland'];
const MAX_BODY = 600_000;
const MAX_OFFERS = 800;

const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
const today = () => new Date().toISOString().slice(0, 10);

let storeImpl = null; // im Test austauschbar
export const _setStore = (s) => { storeImpl = s; };
async function store() {
  if (storeImpl) return storeImpl;
  const { getStore } = await import('@netlify/blobs');
  storeImpl = getStore({ name: 'smart-shopping-offers', consistency: 'strong' });
  return storeImpl;
}

const str = (v, max) => (v == null ? null : String(v).slice(0, max).trim() || null);
const numOk = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n > lo && n < hi ? n : null; };
const dateOk = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// Strenge Prüfung jedes Datensatzes – nichts wird ergänzt
function sanitize(o, marketId) {
  const price = numOk(o.price, 0, 1000);
  const name = str(o.name, 140);
  const validTo = dateOk(o.validTo);
  if (!price || !name || !validTo) return null;
  const image = typeof o.image === 'string' && /^https:\/\/offer-images\.api\.edeka\/[\w\-./?=&%]+$/.test(o.image) ? o.image : null;
  return {
    id: str(o.id, 80) || name, marketId, name, price,
    appPrice: numOk(o.appPrice, 0, price) , discountPct: numOk(o.discountPct, 0, 100),
    unitPrice: numOk(o.unitPrice, 0, 10000), baseUnit: ['kg', 'l', 'Stück'].includes(o.baseUnit) ? o.baseUnit : null,
    quantityText: str(o.quantityText, 60), category: str(o.category, 20), image,
    validFrom: dateOk(o.validFrom), validTo, url: str(o.url, 300),
  };
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response('', { headers });
  const s = await store();

  if (req.method === 'POST') {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: 'Zu viele Daten' }, 413);
    let body; try { body = JSON.parse(raw); } catch { return json({ error: 'Ungültige Daten' }, 400); }
    const marketId = String(body.marketId || '').toLowerCase();
    if (!MARKETS.includes(marketId)) return json({ error: 'Unbekannter Markt' }, 400);
    const offers = (Array.isArray(body.offers) ? body.offers : []).slice(0, MAX_OFFERS).map((o) => sanitize(o, marketId)).filter(Boolean);
    if (!offers.length) return json({ error: 'Keine gültigen Angebote' }, 400);
    const rec = { marketId, storeId: str(body.storeId, 12), storeName: str(body.storeName, 80), importedAt: new Date().toISOString(), importedBy: str(body.importedBy, 40), offers };
    await s.setJSON(`market-${marketId}`, rec);
    return json({ ok: true, saved: offers.length, importedAt: rec.importedAt });
  }

  // GET
  const out = []; const providers = []; const t = today();
  for (const m of MARKETS) {
    const rec = await s.get(`market-${m}`, { type: 'json' }).catch(() => null);
    if (!rec?.offers?.length) continue;
    const valid = rec.offers.filter((o) => o.validTo >= t);
    if (!valid.length) continue;
    const label = `${m === 'edeka' ? 'edeka.de' : m} · ${rec.storeName || 'Markt ' + (rec.storeId || '')}`.trim();
    providers.push(label);
    for (const o of valid) out.push({ ...o, sourceName: `${label} · übernommen${rec.importedBy ? ' von ' + rec.importedBy : ''}`, fetchedAt: rec.importedAt, storeName: rec.storeName, regional: true, region: rec.storeName || '' });
  }
  return json({
    offers: out, providers, fetchedAt: new Date().toISOString(),
    note: providers.length ? '' : 'Noch keine Angebote übernommen. Öffne die Angebotsseite deines Marktes in Safari und tippe auf das Lesezeichen „SMART Import“.',
  });
};

export const config = { path: '/api/offers' };
