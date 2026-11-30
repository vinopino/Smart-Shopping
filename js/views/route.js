// Einkaufsroute: benötigte Märkte, Kosten, Ersparnis + Karte mit echten Filialstandorten (OpenStreetMap)
import * as S from '../core/store.js';
import { MARKETS, marketById } from '../core/config.js';
import { esc, euro } from '../core/util.js';
import { icon, marketBadge, empty, toast } from '../ui/components.js';
import { listEstimate } from '../offers/pricing.js';

let geo = null;      // { lat, lon, label }
let stores = null;   // gefundene Filialen
let leafletP = null;

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletP) return leafletP;
  leafletP = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.onload = () => res(window.L); s.onerror = () => { leafletP = null; rej(new Error('Karte konnte nicht geladen werden')); };
    document.head.appendChild(s);
  });
  return leafletP;
}

const dist = (a, b) => {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLon = (b.lon - a.lon) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

async function locate() {
  const viaGps = () => new Promise((res, rej) => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, label: 'Aktueller Standort' }), rej, { timeout: 8000, maximumAge: 300000 })
    : rej(new Error('Kein GPS')));
  const viaPlz = async () => {
    const plz = S.state.settings.plz || '20095';
    const r = await fetch(`https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(plz)}&country=de&format=json&limit=1`, { headers: { Accept: 'application/json' } });
    const j = await r.json(); if (!j[0]) throw new Error('PLZ nicht gefunden');
    return { lat: +j[0].lat, lon: +j[0].lon, label: 'PLZ ' + plz };
  };
  try { return await viaGps(); } catch { return viaPlz(); }
}

async function findStores(center, radius = 3500) {
  const q = `[out:json][timeout:25];(nwr["shop"="supermarket"](around:${radius},${center.lat},${center.lon}););out center tags;`;
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!r.ok) throw new Error('Filialsuche nicht erreichbar');
  const j = await r.json();
  const out = [];
  for (const el of j.elements || []) {
    const name = `${el.tags?.brand || ''} ${el.tags?.name || ''}`.toLowerCase();
    const m = MARKETS.find((mk) => mk.osm.some((n) => name.includes(n.toLowerCase())));
    if (!m) continue;
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon; if (lat == null) continue;
    const addr = [el.tags['addr:street'], el.tags['addr:housenumber']].filter(Boolean).join(' ');
    out.push({ marketId: m.id, lat, lon, name: el.tags.name || m.name, addr, hours: el.tags.opening_hours || '' });
  }
  return out;
}

// Nächstgelegene Filiale je benötigtem Markt, Reihenfolge per Nearest-Neighbor
function planRoute(start, needed) {
  const picks = needed.map((id) => {
    const c = (stores || []).filter((s) => s.marketId === id).sort((a, b) => dist(start, a) - dist(start, b))[0];
    return c ? { ...c, km: dist(start, c) } : null;
  }).filter(Boolean);
  const route = []; let cur = start; const rest = [...picks];
  while (rest.length) { rest.sort((a, b) => dist(cur, a) - dist(cur, b)); const n = rest.shift(); n.leg = dist(cur, n); route.push(n); cur = n; }
  return route;
}

export function render(root) {
  const open = S.openItems();
  const byMarket = MARKETS.map((m) => ({ m, items: open.filter((i) => i.marketId === m.id) })).filter((g) => g.items.length);
  const unassigned = open.filter((i) => !i.marketId);
  const est = listEstimate(open);
  const needed = byMarket.map((g) => g.m.id);

  root.innerHTML = `
    <h1 class="page-title"><a class="icon-btn back" href="#/list" aria-label="Zurück">${icon('back')}</a>Einkaufsroute</h1>
    ${!open.length ? empty('route', 'Keine offenen Artikel', 'Füge Artikel zur Liste hinzu und ordne sie Märkten zu, um deinen Einkauf zu planen.', '<a class="btn" href="#/list">Zur Liste</a>') : `
    <div class="stats">
      <div class="stat"><div class="k">Benötigte Märkte</div><div class="v">${byMarket.length}</div><div class="s">${unassigned.length ? `${unassigned.length} Artikel nicht zugeordnet` : 'alle Artikel zugeordnet'}</div></div>
      <div class="stat"><div class="k">Geschätzte Kosten</div><div class="v">${est.known ? euro(est.total) : '–'}</div><div class="s">${est.unknown ? `${est.unknown} ohne Preis` : ''}</div></div>
      <div class="stat"><div class="k">Ersparnis durch Angebote</div><div class="v save">${euro(est.savings)}</div></div>
      <div class="stat"><div class="k">Artikel</div><div class="v">${open.length}</div></div>
    </div>
    <div class="sec"><h2>Was du wo kaufst</h2></div>
    <div class="menu">
      ${byMarket.map((g) => { const e = listEstimate(g.items); return `<div class="mi" style="align-items:flex-start">${marketBadge(g.m.id)}<span class="t">${g.items.map((i) => esc(i.name)).join(', ')}<small>${g.items.length} Artikel${e.known ? ' · ' + euro(e.total) : ''}${e.savings ? ' · spart ' + euro(e.savings) : ''}</small></span></div>`; }).join('')}
      ${unassigned.length ? `<a class="mi" href="#/list"><span class="mbadge none">?</span><span class="t">${unassigned.map((i) => esc(i.name)).join(', ')}<small>Noch keinem Markt zugeordnet</small></span>${icon('chevron', 'chev')}</a>` : ''}
    </div>
    <div class="sec"><h2>Route & Karte</h2></div>
    <div id="rinfo"></div>
    <button class="btn block" id="rload" ${needed.length ? '' : 'disabled'}>${icon('map')}Filialen in der Nähe finden</button>
    <div class="map hidden" id="map"></div>
    <div id="rstops"></div>
    <p class="small muted" style="margin-top:10px">Filialstandorte: © OpenStreetMap-Mitwirkende (Overpass API). Öffnungszeiten ohne Gewähr.</p>`}`;

  const btn = root.querySelector('#rload'); if (!btn) return;
  const show = async () => {
    btn.disabled = true; btn.innerHTML = `${icon('refresh', 'spin')}Suche Filialen …`;
    try {
      if (!geo) geo = await locate();
      if (!stores) stores = await findStores(geo);
      const route = planRoute(geo, needed);
      const L = await loadLeaflet();
      const mapEl = root.querySelector('#map'); mapEl.classList.remove('hidden');
      const map = L.map(mapEl, { zoomControl: false }).setView([geo.lat, geo.lon], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      L.circleMarker([geo.lat, geo.lon], { radius: 8, color: '#1E3A2B', fillColor: '#2E9E62', fillOpacity: 1 }).addTo(map).bindPopup(geo.label);
      for (const s of stores.filter((x) => needed.includes(x.marketId))) {
        const isStop = route.some((r) => r.lat === s.lat && r.lon === s.lon);
        L.circleMarker([s.lat, s.lon], { radius: isStop ? 9 : 5, color: marketById(s.marketId).color, fillOpacity: isStop ? 1 : .4 }).addTo(map).bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.addr)}${s.hours ? '<br>' + esc(s.hours) : ''}`);
      }
      const pts = [[geo.lat, geo.lon], ...route.map((r) => [r.lat, r.lon])];
      if (route.length) { L.polyline(pts, { color: '#1E3A2B', weight: 3, dashArray: '6 6' }).addTo(map); map.fitBounds(pts, { padding: [30, 30] }); }
      const missing = needed.filter((id) => !route.some((r) => r.marketId === id));
      const total = route.reduce((s, r) => s + r.leg, 0);
      const gm = route.length ? `https://www.google.com/maps/dir/?api=1&origin=${geo.lat},${geo.lon}&destination=${route.at(-1).lat},${route.at(-1).lon}&travelmode=driving${route.length > 1 ? '&waypoints=' + route.slice(0, -1).map((r) => `${r.lat},${r.lon}`).join('|') : ''}` : '';
      root.querySelector('#rinfo').innerHTML = `<p class="small muted" style="margin-bottom:8px">Start: ${esc(geo.label)} · ${route.length} Stopps · ca. ${total.toFixed(1).replace('.', ',')} km Luftlinie</p>`;
      root.querySelector('#rstops').innerHTML = `
        <div class="menu" style="margin-top:12px">${route.map((r, i) => `<a class="mi" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${r.lat},${r.lon}&q=${encodeURIComponent(r.name)}"><span class="stop"><span class="n">${i + 1}</span></span><span class="t">${esc(r.name)}<small>${esc(r.addr || '')}${r.addr ? ' · ' : ''}${r.leg.toFixed(1).replace('.', ',')} km${r.hours ? ' · ' + esc(r.hours) : ''}</small></span>${marketBadge(r.marketId, 'sm')}</a>`).join('')}</div>
        ${missing.length ? `<div class="banner warn small">${icon('info')}<p>Im Umkreis von 3,5 km keine Filiale gefunden für: ${missing.map((id) => marketById(id).name).join(', ')}.</p></div>` : ''}
        ${gm ? `<a class="btn block" style="margin-top:12px" target="_blank" rel="noopener" href="${gm}">${icon('route')}Gesamte Route in Google Maps öffnen</a>` : ''}`;
      btn.classList.add('hidden');
    } catch (e) {
      toast(e.message || 'Route konnte nicht erstellt werden');
      btn.disabled = false; btn.innerHTML = `${icon('map')}Erneut versuchen`;
    }
  };
  btn.addEventListener('click', show);
  if (geo && stores) show();
}
