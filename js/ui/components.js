// Wiederverwendbare UI-Bausteine (Template-Strings + Event-Delegation)
import { esc, euro, pct, fmtDate, daysLeft, fmtDateTime } from '../core/util.js';
import { marketById, categoryById } from '../core/config.js';
import { state } from '../core/store.js';
import { unitPriceOf } from '../offers/pricing.js';

// Schlanke Linien-Icons (eigene Zeichnung)
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
  scale: '<path d="M12 3v18M5 21h14"/><path d="M5 7h14"/><path d="m5 7-3 7a3 3 0 0 0 6 0L5 7ZM19 7l-3 7a3 3 0 0 0 6 0l-3-7Z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z"/><path d="M10 21h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-9-9.5C2 7 4.5 4 7.5 4c2 0 3.5 1.2 4.5 2.7C13 5.2 14.5 4 16.5 4 19.5 4 22 7 21 10.5 19.5 15.4 12 20 12 20Z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1L3.2 9.4l6.1-.8L12 3Z"/>',
  map: '<path d="M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5L9 4Z"/><path d="M9 4v13.5M15 6.5V20"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14.5h2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  repeat: '<path d="M4 12a7 7 0 0 1 12-5l2 2M20 12a7 7 0 0 1-12 5l-2-2"/><path d="M18 4v5h-5M6 20v-5h5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
  cart: '<path d="M3 4h2l2.5 11h10.5l2-8H6.5"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
  leaf: '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19 13 11"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6h14v-6"/>',
};
export const icon = (n, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

export const marketBadge = (id, size = '') => {
  const m = marketById(id);
  if (!m) return `<span class="mbadge ${size} none">?</span>`;
  return `<span class="mbadge ${size}" style="--mc:${m.color}" title="${esc(m.name)}">${esc(m.name)}</span>`;
};

export function validityText(o) {
  const d = daysLeft(o.validTo);
  if (!o.validTo) return 'Gültigkeit lt. Quelle';
  const range = o.validFrom ? `${fmtDate(o.validFrom)}–${fmtDate(o.validTo)}` : `bis ${fmtDate(o.validTo)}`;
  if (d <= 0) return `Nur noch heute · ${range}`;
  if (d === 1) return `Bis morgen · ${range}`;
  return range;
}

export function offerCard(o, { compact = false } = {}) {
  const cat = categoryById(o.category);
  const fav = state.favOffers.includes(o.key);
  const up = unitPriceOf(o);
  return `
  <article class="ocard ${compact ? 'compact' : ''}" data-offer="${esc(o.key)}">
    <div class="ocard-img">
      ${o.image ? `<img src="${esc(o.image)}" alt="${esc(o.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:'${cat.icon}'}))">` : `<span class="ph">${cat.icon}</span>`}
      ${o.discountPct ? `<span class="disc">${pct(o.discountPct)}</span>` : ''}
      <button class="fav-btn ${fav ? 'on' : ''}" data-act="fav-offer" data-key="${esc(o.key)}" aria-label="Als Lieblingsangebot markieren">${icon('heart')}</button>
      <span class="ocard-market">${marketBadge(o.marketId, 'sm')}</span>
    </div>
    <div class="ocard-body">
      ${o.brand ? `<div class="brand">${esc(o.brand)}</div>` : ''}
      <h3 class="oname">${esc(o.name)}</h3>
      ${o.quantityText ? `<div class="qty">${esc(o.quantityText)}</div>` : ''}
      <div class="price-row">
        <span class="price">${euro(o.price)}</span>
        ${o.oldPrice ? `<span class="old">${euro(o.oldPrice)}</span>` : ''}
      </div>
      ${o.appPrice ? `<div class="unitp" style="color:var(--deal);font-weight:700">mit App ${euro(o.appPrice)}</div>` : ''}
      <div class="unitp">${up ? `${euro(up.value)} / ${up.base}` : '&nbsp;'}</div>
      <div class="valid">${icon('clock')}${esc(validityText(o))}</div>
      ${o.requiresApp ? '<div class="note-app">Nur mit Kunden-App/-Karte</div>' : ''}
      <button class="btn add" data-act="add-offer" data-key="${esc(o.key)}">${icon('plus')}<span>Zur Einkaufsliste</span></button>
      <div class="src" title="Quelle">${esc(o.sourceName)}${o.fetchedAt ? ' · ' + fmtDateTime(o.fetchedAt) : ''}${o.region ? ' · ' + esc(o.region) : ''}</div>
    </div>
  </article>`;
}

// Hinweis-Karte, wenn keine Live-Quelle verfügbar ist (Transparenz statt Fake-Daten)
export function noSourceBanner(status = []) {
  const be = status.find((s) => s.id === 'backend');
  const msg = !be || be.state === 'off'
    ? (be?.message?.includes('Netlify') ? esc(be.message) : 'Es ist noch keine Live-Datenquelle für Prospektangebote verbunden. Deshalb werden keine Angebote angezeigt – wir erfinden keine Preise.')
    : be.state === 'error' ? `Die Angebotsquelle ist gerade nicht erreichbar: ${esc(be.message)}`
    : be.state === 'ok' && !be.count ? (be.message ? esc(be.message) : 'Die Angebotsquelle hat für deine Region aktuell keine gültigen Angebote geliefert.') : '';
  if (!msg) return '';
  return `<div class="banner warn">${icon('info')}<div><strong>Keine Live-Angebote</strong><p>${msg}</p>
    <div class="banner-actions"><button class="btn sm" data-nav="#/more/sources">Datenquelle einrichten</button><button class="btn sm ghost" data-act="capture-offer">Angebot aus Prospekt erfassen</button></div></div></div>`;
}

export const empty = (ic, title, text, action = '') =>
  `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3><p>${text}</p>${action}</div>`;

// ---------- Bottom Sheet ----------
let sheetEl;
export function openSheet(html, { onMount, title = '' } = {}) {
  closeSheet();
  sheetEl = document.createElement('div');
  sheetEl.className = 'sheet-wrap';
  sheetEl.innerHTML = `<div class="sheet-bg" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      ${title ? `<div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Schließen">${icon('close')}</button></div>` : ''}
      <div class="sheet-body">${html}</div>
    </div>`;
  document.body.appendChild(sheetEl);
  requestAnimationFrame(() => sheetEl.classList.add('open'));
  sheetEl.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
  onMount?.(sheetEl.querySelector('.sheet-body'));
  return sheetEl;
}
export function closeSheet() {
  if (!sheetEl) return;
  const el = sheetEl; sheetEl = null;
  el.classList.remove('open');
  setTimeout(() => el.remove(), 250);
}

// ---------- Toast ----------
export function toast(text, { action, onAction, ms = 2600 } = {}) {
  let host = document.querySelector('.toasts');
  if (!host) { host = document.createElement('div'); host.className = 'toasts'; document.body.appendChild(host); }
  host.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { onAction?.(); t.remove(); };
  host.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms);
}

export const marketOptions = (sel, withNone = true) =>
  (withNone ? `<option value="">Nicht zugeordnet</option>` : '') +
  ['aldi', 'lidl', 'edeka', 'rewe', 'netto', 'kaufland'].map((id) => `<option value="${id}" ${sel === id ? 'selected' : ''}>${marketById(id).name}</option>`).join('');
