import * as S from '../core/store.js';
import { esc, euro, fmtDate, fmtDateTime, haptic } from '../core/util.js';
import { icon, marketBadge, empty, toast, validityText } from '../ui/components.js';
import { compare } from '../offers/pricing.js';
import { hasLiveSource } from '../offers/service.js';
import { openRecordPriceSheet } from '../ui/forms.js';

let lastQ = '';

export function render(root, params, query) {
  const q = query.get('q') ?? lastQ;
  lastQ = q;
  const recent = [...new Set(S.openItems().map((i) => i.name))].slice(0, 10);

  root.innerHTML = `
    <h1 class="page-title">Preisvergleich</h1>
    <form class="search" id="cf" role="search">${icon('search')}<input name="q" type="search" value="${esc(q)}" placeholder="z. B. Butter, Kaffee, Bananen" enterkeyhint="search"></form>
    ${recent.length ? `<div class="chips scroll" style="margin-top:10px">${recent.map((n) => `<button class="chip" data-q="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
    <div id="cres"></div>`;

  const res = root.querySelector('#cres');
  const draw = (term) => {
    if (!term) {
      res.innerHTML = empty('scale', 'Was möchtest du vergleichen?', 'Gib ein Produkt ein. Verglichen werden nur echte Daten: aktuelle Angebote aus den verbundenen Quellen und Preise, die du oder deine Familie selbst erfasst haben.');
      return;
    }
    const c = compare(term);
    const live = hasLiveSource();
    res.innerHTML = `
      ${!live ? `<div class="banner warn small">${icon('info')}<p>Keine Live-Angebotsquelle verbunden – der Vergleich nutzt nur selbst erfasste Preise und Angebote.</p></div>` : ''}
      <div class="small muted" style="margin-top:12px">${c.priced} von 6 Märkten mit Preisdaten${c.unitComparable ? ' · verglichen nach Grundpreis' : c.priced > 1 ? ' · verglichen nach Packungspreis (Grundpreise nicht vollständig)' : ''}</div>
      <div class="cmp">
        ${c.rows.sort((a, b) => (a.entry ? 0 : 1) - (b.entry ? 0 : 1) || (a.entry?.price ?? 0) - (b.entry?.price ?? 0)).map((r) => {
          const e = r.entry;
          if (!e) return `<div class="cmp-row nodata">${marketBadge(r.market.id)}<div><div class="pname">Keine Preisdaten</div><div class="psrc">Kein aktuelles Angebot und kein erfasster Preis</div></div>
            <button class="btn sm ghost" data-cap="${r.market.id}">Erfassen</button></div>`;
          return `<div class="cmp-row ${r.cheapest && c.priced > 1 ? 'best' : ''}">
            ${marketBadge(r.market.id)}
            <div style="min-width:0">
              <div class="pname">${esc(e.label)}</div>
              <div class="psrc">${e.kind === 'offer' ? `<span class="offerflag">ANGEBOT</span> ${esc(validityText(e.offer))}` : `Preis vom ${fmtDate(e.date, { day: '2-digit', month: '2-digit', year: '2-digit' })}`}</div>
              <div class="psrc">${esc(e.source || '')}${e.kind === 'offer' && e.date ? ' · ' + fmtDateTime(e.date) : ''}</div>
            </div>
            <div class="pr">
              ${r.cheapest && c.priced > 1 ? '<span class="bestflag">GÜNSTIGSTER</span>' : ''}
              <div class="price">${euro(e.price)}</div>
              ${e.unit ? `<div class="diff">${euro(e.unit.value)} / ${esc(e.unit.base)}</div>` : ''}
              ${r.diff > 0.004 ? `<div class="diff">+${euro(r.diff)}${c.unitComparable ? ' / ' + esc(e.unit.base) : ''}</div>` : ''}
              <button class="btn sm" style="margin-top:6px" data-addm="${r.market.id}">${icon('plus')}Liste</button>
            </div>
          </div>`;
        }).join('')}
      </div>`;
  };

  root.querySelector('#cf').addEventListener('submit', (e) => { e.preventDefault(); const v = e.target.q.value.trim(); history.replaceState(null, '', '#/compare?q=' + encodeURIComponent(v)); lastQ = v; draw(v); });
  root.addEventListener('click', (e) => {
    const qb = e.target.closest('[data-q]');
    if (qb) { root.querySelector('#cf').q.value = qb.dataset.q; lastQ = qb.dataset.q; draw(qb.dataset.q); return; }
    const ad = e.target.closest('[data-addm]');
    if (ad) {
      const r = compare(lastQ).rows.find((x) => x.market.id === ad.dataset.addm);
      const ent = r.entry;
      const existing = S.openItems().find((i) => i.name.toLowerCase() === lastQ.toLowerCase());
      const patch = { marketId: r.market.id, price: ent.price, priceSource: ent.source, offerRef: ent.kind === 'offer' ? { key: ent.offer.key, validTo: ent.offer.validTo, oldPrice: ent.offer.oldPrice, source: ent.offer.sourceName } : null };
      if (existing) { S.updateItem(existing.id, patch); toast(`„${existing.name}“ → ${r.market.name}`); }
      else { S.addItem({ name: ent.kind === 'offer' ? ent.offer.name : lastQ, qty: 1, unit: 'Packung', ...patch }); toast('Zur Liste hinzugefügt'); }
      haptic(); return;
    }
    const cp = e.target.closest('[data-cap]');
    if (cp) openRecordPriceSheet({ marketId: cp.dataset.cap, name: lastQ });
  });
  draw(q);
}
