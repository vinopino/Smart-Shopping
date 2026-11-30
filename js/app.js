// SMART SHOPPING – App-Start, Router, globale Interaktionen
import * as S from './core/store.js';
import { icon, toast, openSheet } from './ui/components.js';
import { addOfferToList, openItemSheet, openCaptureOfferSheet } from './ui/forms.js';
import { loadOffers, onOffers } from './offers/service.js';
import { initSync, sync } from './sync/supabase.js';
import { esc, haptic } from './core/util.js';
import * as Dashboard from './views/dashboard.js';
import * as Offers from './views/offers.js';
import * as List from './views/list.js';
import * as Compare from './views/compare.js';
import * as Family from './views/family.js';
import * as Route from './views/route.js';
import * as More from './views/more.js';
import * as Import from './views/import.js';

const ROUTES = { '': Dashboard, offers: Offers, list: List, compare: Compare, family: Family, join: Family, route: Route, more: More, import: Import };
const TABS = [
  { r: '', ic: 'home', t: 'Start' },
  { r: 'offers', ic: 'tag', t: 'Angebote' },
  { r: 'list', ic: 'list', t: 'Liste', center: true },
  { r: 'family', ic: 'users', t: 'Familie' },
  { r: 'more', ic: 'more', t: 'Mehr' },
];

const app = document.getElementById('app');
let mainEl, current = { name: null };

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || '', params: parts.slice(1), query: new URLSearchParams(qs || '') };
}

function shell() {
  app.innerHTML = `
    <header class="topbar" id="topbar">
      <a class="logo" href="#/" aria-label="SMART SHOPPING Start"><span class="mark">${icon('cart')}</span><span>SMART SHOPPING<small id="regionSmall"></small></span></a>
      <span class="spacer"></span>
      <a class="icon-btn" href="#/compare" aria-label="Suchen">${icon('search')}</a>
      <a class="icon-btn" href="#/more/notifications" aria-label="Benachrichtigungen" id="bell">${icon('bell')}</a>
      <a class="avatar" href="#/family" id="avatar" aria-label="Familienprofil"></a>
    </header>
    <main id="main"></main>
    <nav class="tabbar" id="tabbar" aria-label="Hauptnavigation"></nav>`;
  mainEl = document.getElementById('main');
  window.addEventListener('scroll', () => document.getElementById('topbar').classList.toggle('scrolled', scrollY > 4), { passive: true });
}

function chrome(name) {
  const n = S.unreadCount();
  document.getElementById('bell').innerHTML = icon('bell') + (n ? `<span class="dot">${n > 9 ? '9+' : n}</span>` : '');
  const nm = S.state.family?.name || S.state.settings.userName || '';
  document.getElementById('avatar').textContent = (nm[0] || '☺').toUpperCase();
  document.getElementById('regionSmall').textContent = `${S.state.settings.regionLabel || 'Hamburg'}${S.state.family ? ' · ' + S.state.family.name : ''}`;
  const open = S.openItems().length;
  const active = name === 'join' ? 'family' : name === 'compare' || name === 'route' ? (name === 'route' ? 'list' : 'more') : name;
  document.getElementById('tabbar').innerHTML = TABS.map((t) => `<a class="tab ${t.center ? 'center' : ''} ${active === t.r ? 'on' : ''}" href="#/${t.r}" ${active === t.r ? 'aria-current="page"' : ''}>${icon(t.ic)}<span>${t.t}</span>${t.r === 'list' && open ? `<span class="pill">${open}</span>` : ''}</a>`).join('');
}

function render({ keepScroll = false } = {}) {
  const r = parseHash();
  const mod = ROUTES[r.name] || Dashboard;
  // Fokus & Cursor in Eingabefeldern über Re-Renders erhalten
  const ae = document.activeElement;
  const focus = ae && mainEl.contains(ae) && (ae.id || ae.name) ? { id: ae.id, name: ae.name, val: ae.value, start: ae.selectionStart, end: ae.selectionEnd } : null;
  const y = scrollY;
  const view = document.createElement('div');
  view.className = keepScroll ? '' : 'view';
  try { mod.render(view, r.name === 'join' ? ['join', ...r.params] : r.params, r.query); }
  catch (e) { console.error(e); view.innerHTML = `<div class="banner danger">${icon('info')}<p><strong>Fehler beim Anzeigen</strong>${esc(e.message)}</p></div>`; }
  mainEl.replaceChildren(view);
  chrome(r.name);
  if (focus) {
    const el = focus.id ? view.querySelector('#' + CSS.escape(focus.id)) : view.querySelector(`[name="${CSS.escape(focus.name)}"]`);
    if (el) { el.value = focus.val; el.focus({ preventScroll: true }); try { el.setSelectionRange(focus.start, focus.end); } catch {} }
  }
  if (keepScroll) scrollTo(0, y);
  current = r;
}

let rt;
const softRender = () => { clearTimeout(rt); rt = setTimeout(() => { if (!document.querySelector('.sheet-wrap')) render({ keepScroll: true }); else pending = true; }, 40); };
let pending = false;
// Nach Schließen eines Sheets ausstehende Aktualisierung nachholen
new MutationObserver(() => { if (pending && !document.querySelector('.sheet-wrap')) { pending = false; render({ keepScroll: true }); } }).observe(document.body, { childList: true });

// Globale Klick-Aktionen (Event-Delegation)
document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { location.hash = nav.dataset.nav; return; }
  const a = e.target.closest('[data-act]');
  if (a) {
    const act = a.dataset.act;
    if (act === 'add-offer') { e.preventDefault(); addOfferToList(a.dataset.key); }
    else if (act === 'fav-offer') { e.preventDefault(); S.toggleFavOffer(a.dataset.key); haptic(); }
    else if (act === 'capture-offer') openCaptureOfferSheet({ marketId: a.dataset.market || '' });
    else if (act === 'add-item') openItemSheet();
    return;
  }
  const q = e.target.closest('[data-quick]');
  if (q) { S.addItem({ name: q.dataset.quick, unit: q.dataset.unit || 'Stück', marketId: q.dataset.market || null }); haptic(); toast(`„${q.dataset.quick}“ hinzugefügt`); }
  // Tipp auf Produktname im Angebot → Preisvergleich
  const on = e.target.closest('.ocard .oname');
  if (on) location.hash = '#/compare?q=' + encodeURIComponent(on.textContent.trim().split(' ').slice(0, 3).join(' '));
});

// Einladungslink: #/join/<token>?s=<base64 url|key> → Supabase automatisch konfigurieren
function handleJoinConfig() {
  const r = parseHash();
  if (r.name !== 'join' || !r.query.get('s')) return false;
  try {
    const [url, key] = decodeURIComponent(escape(atob(r.query.get('s')))).split('|');
    if (url && key && (url !== S.state.settings.supabaseUrl || key !== S.state.settings.supabaseAnonKey)) { S.updateSettings({ supabaseUrl: url, supabaseAnonKey: key }); return true; }
  } catch {}
  return false;
}

function firstRunHint() {
  if (S.state.settings.plz || localStorage.getItem('ss:welcomed')) return;
  localStorage.setItem('ss:welcomed', '1');
  openSheet(`
    <div class="form">
      <p>Willkommen bei <strong>SMART SHOPPING</strong> – deiner Familien-Einkaufsliste mit Angeboten und Preisvergleich.</p>
      <label class="field"><span>Dein Name</span><input id="wn" placeholder="z. B. Anna"></label>
      <label class="field"><span>Postleitzahl</span><input id="wp" inputmode="numeric" maxlength="5" placeholder="z. B. 20095"></label>
      <p class="small muted">Für regionale Angebote aus dem Hamburger Raum. Auf dem iPhone: Teilen → „Zum Home-Bildschirm“, um die App zu installieren.</p>
      <button class="btn" id="wgo" data-close>Los geht’s</button>
    </div>`, {
    title: 'Willkommen 👋',
    onMount(root) {
      root.querySelector('#wgo').addEventListener('click', () => {
        const plz = root.querySelector('#wp').value.trim();
        S.updateSettings({ userName: root.querySelector('#wn').value.trim(), plz: /^\d{5}$/.test(plz) ? plz : '' });
        if (plz) loadOffers({ force: true });
      });
    },
  });
}

async function boot() {
  shell();
  await S.load();
  handleJoinConfig();
  render();
  S.subscribe((reason) => { if (reason !== 'sync-silent') softRender(); });
  onOffers(softRender);
  window.addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  window.addEventListener('ss:rerender', () => render({ keepScroll: true }));
  initSync();
  loadOffers();
  // Abgelaufene Angebote automatisch entfernen, wenn die App länger offen ist / wieder aktiv wird
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadOffers(); });
  setInterval(() => loadOffers(), 30 * 60000);
  firstRunHint();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Neue Version verfügbar', { action: 'Neu laden', onAction: () => location.reload(), ms: 10000 }); });
      });
    }).catch(() => {});
  }
}

window.addEventListener('online', () => toast('Wieder online'));
window.addEventListener('offline', () => toast('Offline – Änderungen werden lokal gespeichert'));
boot();
export { sync };
