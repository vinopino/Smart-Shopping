import { state, openItems, activeList, addRecurringToList } from '../core/store.js';
import { MARKETS } from '../core/config.js';
import { esc, euro, daysLeft } from '../core/util.js';
import { icon, offerCard, noSourceBanner, marketBadge } from '../ui/components.js';
import { offerState, offersFor, hasLiveSource, currentOffers } from '../offers/service.js';
import { listEstimate, unitPriceOf } from '../offers/pricing.js';
import { matchingOffers, frequentSuggestions, dueRecurring } from '../core/smart.js';

const greeting = () => { const h = new Date().getHours(); return h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : h < 22 ? 'Guten Abend' : 'Gute Nacht'; };

export function render(root) {
  const s = state.settings;
  const items = openItems();
  const est = listEstimate(items);
  const offers = currentOffers();
  const top = [...offers].filter((o) => o.discountPct).sort((a, b) => b.discountPct - a.discountPct).slice(0, 12);
  const today = offers.filter((o) => daysLeft(o.validTo) <= 1 || (o.validFrom && new Date(o.validFrom).toDateString() === new Date().toDateString())).slice(0, 12);
  const cheap = offers.map((o) => ({ o, u: unitPriceOf(o) })).filter((x) => x.u && x.u.base !== 'Stück')
    .sort((a, b) => a.u.value - b.u.value).slice(0, 12).map((x) => x.o);
  const matches = matchingOffers(8);
  const potential = matches.reduce((sum, m) => sum + (m.offer.oldPrice ? m.offer.oldPrice - m.offer.price : 0), 0);
  const due = dueRecurring();
  const freq = frequentSuggestions(6);
  const budget = Number(s.weeklyBudget) || 0;
  const ratio = budget ? est.total / budget : 0;

  const strip = (title, list, more = '#/offers') => list.length ? `
    <div class="sec"><h2>${title}</h2><a href="${more}">Alle</a></div>
    <div class="hscroll">${list.map((o) => offerCard(o, { compact: true })).join('')}</div>` : '';

  root.innerHTML = `
  <section class="hello">
    <h1>${greeting()}${s.userName ? ', ' + esc(s.userName) : ''}</h1>
    <p>${items.length ? `Du hast ${items.length} Artikel auf „${esc(activeList()?.name)}“.` : 'Was steht diese Woche auf deiner Liste?'}</p>
    <button class="region-chip" data-nav="#/more/settings">${icon('pin')}${esc(s.regionLabel || 'Hamburg')}${s.plz ? ' · ' + esc(s.plz) : ' · PLZ festlegen'}</button>
  </section>

  <form class="search" id="dashSearch" role="search">
    ${icon('search')}<input name="q" type="search" placeholder="Produkt suchen & Preise vergleichen" enterkeyhint="search" aria-label="Produkt suchen">
  </form>

  <div class="dash-grid">
    <div>
      <a class="hero-list" href="#/list" style="text-decoration:none">
        <div class="k">${icon('list')} Einkaufsliste · ${esc(activeList()?.name || '')}</div>
        <div class="row">
          <div><div class="big">${items.length}</div><div class="k">offene Artikel</div></div>
          <span class="btn sm">Zur Liste ${icon('chevron')}</span>
        </div>
      </a>
      <div class="stats">
        <div class="stat"><div class="k">Geschätzte Kosten</div><div class="v">${est.known ? euro(est.total) : '–'}</div><div class="s">${est.unknown ? `${est.unknown} ohne Preisdaten` : est.known ? 'alle Preise bekannt' : 'noch keine Preise'}</div></div>
        <div class="stat"><div class="k">Ersparnis auf Liste</div><div class="v save">${euro(est.savings)}</div><div class="s">durch übernommene Angebote</div></div>
        <div class="stat"><div class="k">Mögliche Ersparnis</div><div class="v deal">${potential ? euro(potential) : '–'}</div><div class="s">${matches.length} passende Angebote</div></div>
        <div class="stat"><div class="k">Wochenbudget</div><div class="v">${budget ? euro(budget) : '–'}</div>
          ${budget ? `<div class="bar ${ratio > 1 ? 'over' : ratio > .85 ? 'near' : ''}"><span style="width:${Math.min(100, ratio * 100)}%"></span></div>` : '<div class="s"><a href="#/more/budget">Budget festlegen</a></div>'}</div>
      </div>
      ${budget && ratio > 1 ? `<div class="banner danger small">${icon('wallet')}<p><strong>Budget überschritten</strong>Die bekannten Kosten liegen ${euro(est.total - budget)} über deinem Wochenbudget.</p></div>` : ''}
      ${due.length ? `<div class="card" style="margin-top:12px"><div class="sec" style="margin:0 0 8px"><h2 style="font-size:17px">${icon('repeat')} Wieder fällig</h2><button class="link" data-add-due="${due.map((d) => d.id).join(',')}">Alle hinzufügen</button></div>
        <div class="chips">${due.map((d) => `<button class="chip" data-add-due="${d.id}">${icon('plus')}${esc(d.name)}</button>`).join('')}</div></div>` : ''}
      ${freq.length ? `<div class="card" style="margin-top:12px"><h2 style="font-size:17px;margin-bottom:8px">${icon('spark')} Häufig gekauft</h2>
        <div class="chips">${freq.map((f) => `<button class="chip" data-quick="${esc(f.name)}" data-unit="${esc(f.unit)}" data-market="${esc(f.marketId || '')}">${icon('plus')}${esc(f.name)}</button>`).join('')}</div></div>` : ''}
    </div>
    <div>
      ${!hasLiveSource() && !offerState.loading ? noSourceBanner(offerState.status) : ''}
      ${offerState.loading && !offers.length ? '<div class="hscroll" style="margin-top:12px"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>' : ''}
      ${matches.length ? `<div class="sec"><h2>Passend zu deiner Liste</h2></div><div class="hscroll">${matches.map((m) => offerCard(m.offer, { compact: true })).join('')}</div>` : ''}
    </div>
  </div>

  ${strip('Top-Angebote', top)}
  ${strip('Angebote des Tages', today)}
  ${strip('Besonders günstig', cheap)}

  <div class="sec"><h2>Supermärkte</h2><a href="#/offers">Alle Angebote</a></div>
  <div class="markets">
    ${MARKETS.map((m) => `<a class="mtile" href="#/offers/${m.id}" style="text-decoration:none;color:inherit">${marketBadge(m.id, 'lg')}<span class="cnt">${offersFor(m.id).length ? offersFor(m.id).length + (offersFor(m.id).length === 1 ? ' Angebot' : ' Angebote') : 'Angebote ansehen'}</span></a>`).join('')}
  </div>
  `;

  root.querySelector('#dashSearch').addEventListener('submit', (e) => {
    e.preventDefault(); const q = e.target.q.value.trim(); if (q) location.hash = '#/compare?q=' + encodeURIComponent(q);
  });
  root.addEventListener('click', (e) => {
    const d = e.target.closest('[data-add-due]');
    if (d) addRecurringToList(d.dataset.addDue.split(','));
  });
}
