// Netlify Function: /api/offers?plz=22159&edeka=213207
// Holt Angebote serverseitig (kein CORS-Problem im Browser) und cached sie im Netlify-CDN,
// damit die Händlerseiten nur selten abgerufen werden.
import { fetchEdeka } from './lib/edeka.mjs';

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=900',
    'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=3600, stale-while-revalidate=21600',
    ...extra,
  },
});

export default async (req) => {
  const url = new URL(req.url);
  const edekaId = url.searchParams.get('edeka');
  const debug = url.searchParams.get('debug') === '1';
  const offers = []; const providers = []; const errors = []; const dbg = {};
  const today = new Date().toISOString().slice(0, 10);

  if (edekaId) {
    try {
      const r = await fetchEdeka(edekaId);
      const valid = r.offers.filter((o) => !o.validTo || o.validTo >= today);
      offers.push(...valid.map((o) => ({ ...o, sourceName: `edeka.de · ${r.offers[0]?.storeName || 'Markt ' + edekaId}` })));
      providers.push('EDEKA (edeka.de)');
      if (!r.offers.length) errors.push('EDEKA: Seite geladen, aber keine Angebote erkannt (Layout geändert?)');
      if (debug) dbg.edeka = { stats: r.stats, page: r.page, sample: r.offers.slice(0, 5), htmlLength: r.html.length, textPreview: r.html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 3000) };
    } catch (e) { errors.push('EDEKA: ' + e.message); }
  }

  const body = {
    offers, providers, fetchedAt: new Date().toISOString(),
    note: errors.join(' · ') || (!providers.length ? 'Keine Märkte konfiguriert (EDEKA-Markt-ID fehlt).' : ''),
  };
  if (debug) body.debug = dbg;
  // Fehler nicht lange cachen
  return json(body, 200, errors.length || debug ? { 'Netlify-CDN-Cache-Control': 'public, s-maxage=120', 'Cache-Control': 'no-store' } : {});
};

export const config = { path: '/api/offers' };
