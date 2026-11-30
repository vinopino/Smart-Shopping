import { state } from '../core/store.js';
import { MARKETS, CATEGORIES, marketById } from '../core/config.js';
import { esc, fmtDateTime, matchScore } from '../core/util.js';
import { icon, offerCard, noSourceBanner, marketBadge, empty } from '../ui/components.js';
import { offerState, loadOffers } from '../offers/service.js';
import { unitPriceOf } from '../offers/pricing.js';

// Filterzustand bleibt beim Wechsel zwischen Märkten erhalten
const f = { cat: '', sort: 'discount', onlyCurrent: true, onlyRegion: false, onlyFav: false, q: '' };

export function render(root, params) {
  const marketId = params[0] && marketById(params[0]) ? params[0] : '';
  const m = marketById(marketId);
  const st = offerState.status;

  root.innerHTML = `
    <h1 class="page-title">${m ? `<a class="icon-btn back" href="#/offers" aria-label="Zurück">${icon('back')}</a>${marketBadge(m.id, 'lg')} Angebote` : 'Aktuelle Angebote'}</h1>
    <div class="chips scroll" role="tablist">
      <a class="chip ${!m ? 'on' : ''}" href="#/offers">Alle Märkte</a>
      ${MARKETS.map((x) => `<a class="chip ${x.id === marketId ? 'on' : ''}" href="#/offers/${x.id}">${esc(x.name)}</a>`).join('')}
    </div>
    <div class="search" style="margin-top:12px">${icon('search')}<input id="oq" type="search" placeholder="In Angeboten suchen" value="${esc(f.q)}"></div>
    <div class="chips scroll" style="margin-top:12px">
      <button class="chip ${!f.cat ? 'on' : ''}" data-cat="">Alle</button>
      ${CATEGORIES.map((c) => `<button class="chip ${f.cat === c.id ? 'on' : ''}" data-cat="${c.id}">${c.icon} ${c.name}</button>`).join('')}
    </div>
    <div class="toolbar">
      <select id="osort" aria-label="Sortierung">
        <option value="discount" ${f.sort === 'discount' ? 'selected' : ''}>Höchster Rabatt</option>
        <option value="price" ${f.sort === 'price' ? 'selected' : ''}>Preis aufsteigend</option>
        <option value="unit" ${f.sort === 'unit' ? 'selected' : ''}>Grundpreis aufsteigend</option>
        <option value="ending" ${f.sort === 'ending' ? 'selected' : ''}>Läuft bald ab</option>
      </select>
      <label class="toggle"><input type="checkbox" id="ocur" ${f.onlyCurrent ? 'checked' : ''}>Nur aktuell gültig</label>
      <label class="toggle"><input type="checkbox" id="oreg" ${f.onlyRegion ? 'checked' : ''}>Nur meine Region</label>
      <label class="toggle"><input type="checkbox" id="ofav" ${f.onlyFav ? 'checked' : ''}>Lieblingsangebote</label>
    </div>
    <div id="srcline" class="small muted" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"></div>
    ${!marketId || marketId === 'edeka' ? `<div class="card small" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
      <span style="flex:1;min-width:200px">EDEKA-Angebote aktualisieren: Seite öffnen, dann Lesezeichen „SMART Import“ antippen.</span>
      <a class="btn sm" href="https://www.edeka.de/maerkte/${esc(state.settings.edekaMarketId || '213207')}/angebote/" target="_blank" rel="noopener">${icon('refresh')}EDEKA-Seite öffnen</a>
      <a class="btn sm ghost" href="lesezeichen.html">Lesezeichen einrichten</a></div>` : ''}
    <div id="obanner"></div>
    <div id="ores"></div>
    <div style="margin-top:18px;display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn ghost" data-act="capture-offer" data-market="${marketId}">${icon('plus')}Angebot aus Prospekt erfassen</button>
      <button class="btn ghost" id="oreload">${icon('refresh', offerState.loading ? 'spin' : '')}Aktualisieren</button>
    </div>`;

  const res = root.querySelector('#ores');
  const draw = () => {
    let list = offerState.offers.filter((o) => (!marketId || o.marketId === marketId));
    if (f.onlyCurrent) list = list.filter((o) => !o.upcoming);
    if (f.cat) list = list.filter((o) => o.category === f.cat);
    if (f.onlyRegion) list = list.filter((o) => o.regional);
    if (f.onlyFav) list = list.filter((o) => state.favOffers.includes(o.key));
    if (f.q) list = list.filter((o) => matchScore(f.q, o.name + ' ' + o.brand) >= 0.5);
    const up = (o) => unitPriceOf(o)?.value ?? Infinity;
    const sorters = {
      discount: (a, b) => (b.regional - a.regional) || (b.discountPct || 0) - (a.discountPct || 0),
      price: (a, b) => a.price - b.price,
      unit: (a, b) => up(a) - up(b),
      ending: (a, b) => (a.validTo || '9') .localeCompare(b.validTo || '9'),
    };
    list.sort(sorters[f.sort]);

    if (offerState.loading && !offerState.offers.length) { res.innerHTML = '<div class="ogrid">' + '<div class="skel"></div>'.repeat(6) + '</div>'; return; }
    if (!list.length) {
      res.innerHTML = offerState.offers.length
        ? empty('tag', 'Keine passenden Angebote', 'Passe die Filter an oder wähle einen anderen Markt.')
        : empty('tag', 'Keine Angebote verfügbar', 'Sobald eine Datenquelle verbunden ist oder du ein Angebot aus einem Prospekt erfasst, erscheint es hier.');
      return;
    }
    res.innerHTML = `<div class="small muted" style="margin-bottom:8px">${list.length} Angebote</div><div class="ogrid">${list.map((o) => offerCard(o)).join('')}</div>`;
  };

  root.querySelector('#obanner').innerHTML = noSourceBanner(st);
  root.querySelector('#srcline').innerHTML = st.map((s) => `<span class="spill ${s.state === 'ok' ? 'ok' : s.state === 'cache' ? 'cache' : s.state === 'error' ? 'err' : 'off'}">${esc(s.name)}${s.count ? ' · ' + s.count : ''}</span>`).join('') +
    (offerState.lastLoad ? `<span>Stand: ${fmtDateTime(offerState.lastLoad)}</span>` : '');

  root.querySelector('#oq').addEventListener('input', (e) => { f.q = e.target.value; draw(); });
  root.querySelector('#osort').addEventListener('change', (e) => { f.sort = e.target.value; draw(); });
  root.querySelector('#ocur').addEventListener('change', (e) => { f.onlyCurrent = e.target.checked; draw(); });
  root.querySelector('#oreg').addEventListener('change', (e) => { f.onlyRegion = e.target.checked; draw(); });
  root.querySelector('#ofav').addEventListener('change', (e) => { f.onlyFav = e.target.checked; draw(); });
  root.querySelector('#oreload').addEventListener('click', () => loadOffers({ force: true }));
  root.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    f.cat = b.dataset.cat; root.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x === b)); draw();
  }));
  draw();
}
