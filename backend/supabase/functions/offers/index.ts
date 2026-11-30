// Supabase Edge Function "offers" – liefert aktuell gültige Angebote an die App.
// API-Schlüssel lizenzierter Prospektdaten-Anbieter liegen NUR hier als Secrets.
//
// Deploy:  supabase functions deploy offers --no-verify-jwt
// Secrets: supabase secrets set OFFER_PROVIDER=generic PROVIDER_URL=... PROVIDER_API_KEY=...
//
// Quellen (in dieser Reihenfolge, Ergebnisse werden zusammengeführt):
//  1. Tabelle public.offers  – befüllt durch Import-Job / Admin aus lizenzierten Daten
//  2. Live-Adapter           – optional, wenn OFFER_PROVIDER gesetzt ist
// Ohne konfigurierte Quelle wird eine leere Liste mit Hinweis geliefert – niemals Beispieldaten.

import { createClient } from 'npm:@supabase/supabase-js@2';

const MARKETS = ['aldi', 'lidl', 'edeka', 'rewe', 'netto', 'kaufland'];
const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

type Offer = {
  id: string; marketId: string; name: string; brand?: string; image?: string | null;
  price: number; oldPrice?: number | null; unitPrice?: number | null; baseUnit?: string | null;
  quantityText?: string; category?: string; validFrom?: string | null; validTo: string;
  region?: string; regional?: boolean; storeName?: string; url?: string | null; requiresApp?: boolean;
  sourceName: string; fetchedAt: string;
};

const today = () => new Date().toISOString().slice(0, 10);

// ---------- Adapter-Schnittstelle für lizenzierte Anbieter ----------
interface ProviderAdapter { name: string; fetch(plz: string, markets: string[]): Promise<Offer[]>; }

// Generischer JSON-Adapter: für Anbieter, die eine JSON-Liste liefern.
// Feldnamen per PROVIDER_FIELD_MAP (JSON) anpassbar, z. B. {"name":"title","price":"price.current"}
const genericAdapter: ProviderAdapter = {
  name: Deno.env.get('PROVIDER_NAME') ?? 'Lizenzierter Anbieter',
  async fetch(plz, markets) {
    const base = Deno.env.get('PROVIDER_URL');
    const key = Deno.env.get('PROVIDER_API_KEY');
    if (!base || !key) throw new Error('PROVIDER_URL / PROVIDER_API_KEY fehlen');
    const url = new URL(base);
    url.searchParams.set('zip', plz);
    url.searchParams.set('retailers', markets.join(','));
    const res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Anbieter antwortet mit HTTP ${res.status}`);
    const data = await res.json();
    const map: Record<string, string> = JSON.parse(Deno.env.get('PROVIDER_FIELD_MAP') ?? '{}');
    const pick = (o: any, k: string) => (map[k] ?? k).split('.').reduce((v: any, p: string) => v?.[p], o);
    const list: any[] = Array.isArray(data) ? data : data.offers ?? data.items ?? [];
    const now = new Date().toISOString();
    return list.map((o) => ({
      id: String(pick(o, 'id')),
      marketId: String(pick(o, 'marketId') ?? pick(o, 'retailer') ?? '').toLowerCase(),
      name: pick(o, 'name'), brand: pick(o, 'brand'), image: pick(o, 'image'),
      price: Number(pick(o, 'price')), oldPrice: pick(o, 'oldPrice') != null ? Number(pick(o, 'oldPrice')) : null,
      unitPrice: pick(o, 'unitPrice') != null ? Number(pick(o, 'unitPrice')) : null, baseUnit: pick(o, 'baseUnit'),
      quantityText: pick(o, 'quantityText'), category: pick(o, 'category'),
      validFrom: pick(o, 'validFrom'), validTo: pick(o, 'validTo'),
      region: pick(o, 'region') ?? `PLZ ${plz}`, regional: true, storeName: pick(o, 'storeName'), url: pick(o, 'url'),
      sourceName: genericAdapter.name, fetchedAt: now,
    })).filter((o) => o.name && o.price > 0 && o.validTo && MARKETS.includes(o.marketId));
  },
};

const ADAPTERS: Record<string, ProviderAdapter> = { generic: genericAdapter };

// ---------- Handler ----------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const plz = (url.searchParams.get('plz') ?? '').replace(/\D/g, '').slice(0, 5);
  const markets = (url.searchParams.get('markets') ?? MARKETS.join(',')).split(',').filter((m) => MARKETS.includes(m));
  const offers: Offer[] = []; const providers: string[] = []; const errors: string[] = [];

  // 1) Tabelle public.offers
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data, error } = await sb.from('offers').select('*').gte('valid_to', today()).in('market_id', markets).limit(3000);
    if (error) throw error;
    const prefix2 = plz.slice(0, 2);
    for (const r of data ?? []) {
      const regional = !!(plz && r.plz_prefixes?.some((p: string) => plz.startsWith(p)));
      if (r.plz_prefixes?.length && plz && !regional) continue; // regionales Angebot einer anderen Region
      offers.push({
        id: r.id, marketId: r.market_id, name: r.name, brand: r.brand, image: r.image_url, price: Number(r.price),
        oldPrice: r.old_price, unitPrice: r.unit_price, baseUnit: r.base_unit, quantityText: r.quantity_text, category: r.category,
        validFrom: r.valid_from, validTo: r.valid_to, region: r.region ?? (regional ? `PLZ ${prefix2}…` : 'bundesweit'),
        regional, storeName: r.store_name, url: r.url, requiresApp: r.requires_app, sourceName: r.provider, fetchedAt: r.fetched_at,
      });
      if (!providers.includes(r.provider)) providers.push(r.provider);
    }
  } catch (e) { errors.push('Datenbank: ' + (e as Error).message); }

  // 2) Live-Adapter
  const adapterId = Deno.env.get('OFFER_PROVIDER');
  if (adapterId && ADAPTERS[adapterId]) {
    try { const live = await ADAPTERS[adapterId].fetch(plz, markets); offers.push(...live.filter((o) => o.validTo >= today())); providers.push(ADAPTERS[adapterId].name); }
    catch (e) { errors.push(ADAPTERS[adapterId].name + ': ' + (e as Error).message); }
  }

  const note = !providers.length
    ? 'Kein lizenzierter Angebotsanbieter konfiguriert – es werden keine Angebote ausgeliefert.'
    : errors.length ? errors.join(' · ') : '';
  return new Response(JSON.stringify({ offers, providers, fetchedAt: new Date().toISOString(), note }), {
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
  });
});
