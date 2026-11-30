// Angebots-Service: lädt alle Quellen, filtert Abgelaufenes, bevorzugt Regionales, cached offline
import * as db from '../core/db.js';
import { state, subscribe, notify, emit } from '../core/store.js';
import { SOURCES } from './sources.js';
import { isActive, norm, matchScore, daysLeft, endOfDay } from '../core/util.js';

const CACHE_KEY = 'offers-cache-v1';
const MAX_AGE_MIN = 60;

export const offerState = {
  offers: [],          // nur aktuell gültige
  status: [],          // je Quelle: { id, name, state: 'ok'|'off'|'error'|'cache', message, fetchedAt, count }
  loading: false,
  lastLoad: null,
};

const listeners = new Set();
export const onOffers = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const fire = () => listeners.forEach((f) => f());

function prepare(list) {
  const now = new Date();
  return list
    .filter((o) => !o.validTo || endOfDay(o.validTo) >= now)  // Abgelaufene verschwinden automatisch
    .map((o) => ({ ...o, upcoming: !isActive(o, now) }))      // gültig ab einem späteren Tag
    .sort((a, b) => (b.regional - a.regional) || ((b.discountPct || 0) - (a.discountPct || 0)));
}

export function hasLiveSource() {
  return offerState.status.some((s) => s.id === 'backend' && (s.state === 'ok' || s.state === 'cache') && s.count > 0);
}

export async function loadOffers({ force = false } = {}) {
  const cache = await db.get(CACHE_KEY);
  if (!force && cache && cache.plz === state.settings.plz && Date.now() - Date.parse(cache.at) < MAX_AGE_MIN * 60000) {
    offerState.offers = prepare([...cache.backend, ...(await SOURCES[1].fetch()).offers]);
    offerState.status = cache.status;
    offerState.lastLoad = cache.at;
    fire(); checkFavorites(); return;
  }
  offerState.loading = true; fire();
  const status = []; let all = []; let backendOffers = [];
  for (const src of SOURCES) {
    if (!src.isConfigured(state.settings)) {
      status.push({ id: src.id, name: src.name, state: 'off', message: 'Keine Live-Datenquelle eingerichtet', count: 0 });
      continue;
    }
    try {
      const r = await src.fetch({ plz: state.settings.plz, settings: state.settings });
      status.push({ id: src.id, name: src.name, state: 'ok', message: r.note || '', fetchedAt: r.fetchedAt, count: r.offers.length });
      all = all.concat(r.offers);
      if (src.id === 'backend') backendOffers = r.offers;
    } catch (e) {
      // Offline/Fehler: letzten Stand aus dem Cache verwenden – klar gekennzeichnet
      if (e.code === 'NOBACKEND' && !cache?.backend?.length) {
        status.push({ id: src.id, name: src.name, state: 'off', message: e.message, count: 0 });
      } else if (src.id === 'backend' && cache?.backend?.length) {
        backendOffers = cache.backend; all = all.concat(cache.backend);
        status.push({ id: src.id, name: src.name, state: 'cache', message: `Nicht erreichbar (${e.message}). Zwischengespeicherter Stand.`, fetchedAt: cache.at, count: cache.backend.length });
      } else {
        status.push({ id: src.id, name: src.name, state: 'error', message: e.name === 'AbortError' ? 'Zeitüberschreitung' : e.message, count: 0 });
      }
    }
  }
  offerState.offers = prepare(all);
  offerState.status = status;
  offerState.loading = false;
  offerState.lastLoad = new Date().toISOString();
  const okBackend = status.find((s) => s.id === 'backend' && s.state === 'ok');
  if (okBackend) await db.set(CACHE_KEY, { at: offerState.lastLoad, plz: state.settings.plz, backend: backendOffers, status });
  fire(); checkFavorites();
}

// Manuelle Angebote ändern sich lokal → ohne Netz neu zusammenführen
subscribe((r) => { if (r === 'offers') refreshManual(); });
async function refreshManual() {
  const manual = (await SOURCES[1].fetch()).offers;
  offerState.offers = prepare([...offerState.offers.filter((o) => o.sourceId !== 'manual'), ...manual]);
  const st = offerState.status.find((s) => s.id === 'manual');
  if (st) { st.count = manual.length; st.fetchedAt = manual[0]?.fetchedAt; }
  fire();
}

export const currentOffers = () => offerState.offers.filter((o) => !o.upcoming);
export const offersFor = (marketId) => offerState.offers.filter((o) => o.marketId === marketId);

export function searchOffers(q, limit = 50) {
  if (!q) return [];
  return currentOffers()
    .map((o) => ({ o, s: matchScore(q, `${o.name} ${o.brand}`) }))
    .filter((x) => x.s >= 0.5)
    .sort((a, b) => b.s - a.s || a.o.price - b.o.price)
    .slice(0, limit).map((x) => x.o);
}

// Benachrichtigungen: neue Angebote für Lieblingsprodukte & bald ablaufende markierte Angebote
function checkFavorites() {
  const s = state.settings;
  if (s.notifyFavorites) {
    for (const f of state.favorites) {
      const hits = searchOffers(f.name, 3);
      if (hits[0]) notify('offer', `Angebot für „${f.name}“: ${hits[0].name} bei ${hits[0].marketId.toUpperCase()} für ${hits[0].price.toFixed(2).replace('.', ',')} €`, { dedupeKey: 'fav:' + hits[0].key });
    }
  }
  if (s.notifyExpiry) {
    for (const k of state.favOffers) {
      const o = offerState.offers.find((x) => x.key === k);
      const d = o && daysLeft(o.validTo);
      if (o && d != null && d <= 1) notify('expiry', `„${o.name}“ läuft ${d <= 0 ? 'heute' : 'morgen'} ab.`, { dedupeKey: 'exp:' + k });
    }
  }
}

export const offerByKey = (k) => offerState.offers.find((o) => o.key === k);
export const sameProduct = (a, b) => norm(a) === norm(b);
