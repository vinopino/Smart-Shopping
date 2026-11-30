// Austauschbare Angebots-Datenquellen.
// Jede Quelle implementiert: { id, name, isConfigured(settings), fetch({plz, markets, settings}) -> {offers, fetchedAt, note} }
// Neue Anbieter (z. B. lizenzierte Prospektdaten-API) werden serverseitig angebunden
// und über den Backend-Endpunkt ausgeliefert – API-Schlüssel bleiben auf dem Server.
import { state } from '../core/store.js';
import { MARKETS } from '../core/config.js';
import { guessCategory } from '../core/store.js';

const marketIds = new Set(MARKETS.map((m) => m.id));

// Normalisiert und validiert ein Angebot. Unvollständige Datensätze werden verworfen – nichts wird ergänzt/erfunden.
export function normalizeOffer(raw, source) {
  const marketId = String(raw.marketId || raw.market || raw.retailer || '').toLowerCase();
  const price = typeof raw.price === 'number' ? raw.price : parseFloat(String(raw.price ?? '').replace(',', '.'));
  const name = String(raw.name || raw.title || '').trim();
  if (!name || !marketIds.has(marketId) || !(price > 0)) return null;
  const oldPrice = raw.oldPrice != null ? parseFloat(String(raw.oldPrice).replace(',', '.')) : null;
  const discountPct = raw.discountPct != null ? Number(raw.discountPct)
    : oldPrice && oldPrice > price ? ((oldPrice - price) / oldPrice) * 100 : null;
  return {
    key: `${source.id}:${raw.id || marketId + ':' + name + ':' + (raw.validTo || '')}`,
    sourceId: source.id,
    sourceName: raw.sourceName || source.name,
    marketId, name,
    brand: raw.brand || '',
    image: raw.image || raw.imageUrl || null,
    price,
    oldPrice: oldPrice && oldPrice > price ? oldPrice : null,
    discountPct: discountPct && discountPct > 0 ? discountPct : null,
    unitPrice: raw.unitPrice != null ? Number(raw.unitPrice) : null,
    baseUnit: raw.baseUnit || null,           // 'kg' | 'l' | 'Stück'
    quantityText: raw.quantityText || raw.quantity || '',
    category: raw.category && raw.category !== 'sonstiges' ? raw.category : guessCategory(name),
    validFrom: raw.validFrom || null,
    validTo: raw.validTo || null,
    region: raw.region || '',
    storeName: raw.storeName || '',
    regional: !!raw.regional,
    fetchedAt: raw.fetchedAt || null,
    url: raw.url || null,
    requiresApp: !!raw.requiresApp,            // z. B. nur mit Kundenkarte/App
    appPrice: raw.appPrice > 0 && raw.appPrice < price ? Number(raw.appPrice) : null,
    lowest30: raw.lowest30 != null ? Number(raw.lowest30) : null,
  };
}

// 1) Backend-Quelle: eigener Endpunkt (Supabase Edge Function / Netlify Function)
export const backendSource = {
  id: 'backend',
  name: 'Angebots-Backend',
  isConfigured: () => true,
  endpoint(s) {
    if (s.offerEndpoint) return s.offerEndpoint;
    // Standard: Netlify-Funktion auf derselben Domain wie die App
    return new URL('api/offers', location.href.split('#')[0]).href;
  },
  async fetch({ plz, settings }) {
    const url = new URL(this.endpoint(settings));
    if (plz) url.searchParams.set('plz', plz);
    url.searchParams.set('markets', MARKETS.map((m) => m.id).join(','));
    if (settings.edekaMarketId) url.searchParams.set('edeka', settings.edekaMarketId);
    const headers = { Accept: 'application/json' };
    if (/\/functions\/v1\//.test(url.href) && settings.supabaseAnonKey) {
      headers.Authorization = `Bearer ${settings.supabaseAnonKey}`;
      headers.apikey = settings.supabaseAnonKey;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url, { headers, signal: ctrl.signal });
      const noBackend = () => Object.assign(new Error('Kein Angebots-Backend gefunden. Die App muss über Netlify laufen (oder einen Endpunkt eintragen).'), { code: 'NOBACKEND' });
      if (res.status === 404 || res.status === 405) throw noBackend();
      if (!res.ok) throw new Error(`Backend antwortet mit HTTP ${res.status}`);
      if (!(res.headers.get('content-type') || '').includes('json')) throw noBackend();
      const json = await res.json();
      return {
        offers: (json.offers || []).map((o) => normalizeOffer({ ...o, fetchedAt: o.fetchedAt || json.fetchedAt }, this)).filter(Boolean),
        fetchedAt: json.fetchedAt || new Date().toISOString(),
        note: json.note || (json.providers ? `Anbieter: ${json.providers.join(', ')}` : ''),
        providers: json.providers || [],
      };
    } finally { clearTimeout(t); }
  },
};

// 2) Selbst erfasste Angebote: der Nutzer übernimmt ein Angebot aus einem echten Prospekt
export const manualSource = {
  id: 'manual',
  name: 'Selbst erfasst (Prospekt)',
  isConfigured: () => true,
  async fetch() {
    return {
      offers: state.manualOffers.map((o) => normalizeOffer({ ...o, sourceName: o.imported ? 'edeka.de (übernommen, nur dieses Gerät)' : 'Selbst erfasst' + (o.capturedBy ? ` von ${o.capturedBy}` : ''), fetchedAt: o.createdAt, regional: true }, this)).filter(Boolean),
      fetchedAt: state.manualOffers[0]?.createdAt || null,
    };
  },
};

export const SOURCES = [backendSource, manualSource];
