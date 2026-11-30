import * as S from '../core/store.js';
import { MARKETS, marketById, categoryById, CATEGORIES } from '../core/config.js';
import { esc, euro, haptic, relTime } from '../core/util.js';
import { icon, marketBadge, empty, toast, openSheet, closeSheet } from '../ui/components.js';
import { openItemSheet, openPricePrompt } from '../ui/forms.js';
import { bestKnownPrice, listEstimate, compare } from '../offers/pricing.js';
import { cheaperAlternative } from '../core/smart.js';

const rerender = () => window.dispatchEvent(new Event('ss:rerender'));
let groupBy = 'market';
let showDone = true;

export function render(root) {
  const list = S.activeList();
  const all = S.itemsOf();
  const open = all.filter((i) => !i.done);
  const done = all.filter((i) => i.done);
  const est = listEstimate(open);
  const budget = Number(S.state.settings.weeklyBudget) || 0;
  const shared = !!list.familyId;

  const itemRow = (i) => {
    const p = bestKnownPrice(i);
    const alt = !i.done ? cheaperAlternative(i) : null;
    const cat = categoryById(i.category);
    return `<div class="item ${i.done ? 'done' : ''}" data-id="${i.id}">
      <button class="cb" data-toggle="${i.id}" aria-label="${i.done ? 'Nicht gekauft' : 'Abhaken'}">${icon('check')}</button>
      <div class="main" data-edit="${i.id}">
        <div class="iname">${groupBy === 'market' ? `<span class="catdot">${cat.icon}</span> ` : ''}${esc(i.name)}</div>
        <div class="imeta">
          <span>${esc(String(i.qty).replace('.', ','))} ${esc(i.unit)}</span>
          ${groupBy === 'category' && i.marketId ? marketBadge(i.marketId, 'sm') : ''}
          ${i.note ? `<span>· ${esc(i.note)}</span>` : ''}
          ${shared || S.state.family ? `<span class="who">· ${i.done && i.doneBy ? `✓ ${esc(i.doneBy)}` : `+ ${esc(i.addedBy || '')}`} ${relTime(i.done ? i.doneAt : i.addedAt)}</span>` : ''}
        </div>
        ${alt ? `<div class="hintline">${icon('spark')}${alt.entry.kind === 'offer' ? 'Im Angebot' : 'Günstiger'} bei ${esc(alt.market.name)}: ${euro(alt.entry.price)}${alt.saving ? ` (−${euro(alt.saving)})` : ''} <button data-move="${i.id}" data-to="${alt.market.id}">zuordnen</button></div>` : ''}
      </div>
      <div class="iprice">
        ${p ? `<div class="p">${euro(p.price * (Number(i.qty) || 1))}</div>${i.offerRef ? '<div class="tagdeal">ANGEBOT</div>' : `<div class="small muted">${Number(i.qty) > 1 ? euro(p.price) + ' / ' + esc(i.unit) : ''}</div>`}` : `<button class="small muted" data-price="${i.id}">Preis?</button>`}
      </div>
    </div>`;
  };

  const groups = [];
  if (groupBy === 'market') {
    for (const m of MARKETS) { const it = open.filter((i) => i.marketId === m.id); if (it.length) groups.push({ head: marketBadge(m.id), items: it }); }
    const un = open.filter((i) => !i.marketId || !marketById(i.marketId));
    if (un.length) groups.push({ head: '<span class="mbadge none">Nicht zugeordnet</span>', items: un });
  } else {
    for (const c of CATEGORIES) { const it = open.filter((i) => i.category === c.id); if (it.length) groups.push({ head: `<strong>${c.icon} ${c.name}</strong>`, items: it }); }
  }

  root.innerHTML = `
    <h1 class="page-title">Einkaufsliste</h1>
    <div class="list-switch">
      <select id="lsel" aria-label="Liste wählen">${S.state.lists.map((l) => `<option value="${l.id}" ${l.id === list.id ? 'selected' : ''}>${esc(l.name)}${l.familyId ? ' 👪' : ''}</option>`).join('')}</select>
      <button class="icon-btn" id="lmenu" aria-label="Listen verwalten">${icon('more')}</button>
    </div>
    <form class="quickadd" id="qa" autocomplete="off">
      <input name="n" placeholder="Schnell hinzufügen, z. B. „2 Milch“" enterkeyhint="done" aria-label="Artikel hinzufügen">
      <button class="btn" type="submit" aria-label="Hinzufügen">${icon('plus')}</button>
    </form>
    ${S.state.favorites.length ? `<div class="chips scroll" style="margin-bottom:12px">${S.state.favorites.map((f) => `<button class="chip" data-fav="${f.id}">${icon('star')}${esc(f.name)}</button>`).join('')}</div>` : ''}
    <div class="summary">
      <div class="stat"><div class="k">Offen</div><div class="v">${open.length}</div></div>
      <div class="stat"><div class="k">Geschätzt</div><div class="v">${est.known ? euro(est.total) : '–'}</div>${est.unknown && est.known ? `<div class="s">+${est.unknown} ohne Preis</div>` : ''}</div>
      <div class="stat"><div class="k">Gespart</div><div class="v" style="color:var(--save)">${euro(est.savings)}</div></div>
    </div>
    ${budget && est.total > budget ? `<div class="banner danger small">${icon('wallet')}<p><strong>Achtung: Budget überschritten</strong>${euro(est.total)} von ${euro(budget)} Wochenbudget.</p></div>` : ''}
    <div class="toolbar">
      <div class="seg" style="flex:1;min-width:190px;max-width:300px"><button class="${groupBy === 'market' ? 'on' : ''}" data-group="market">Märkte</button><button class="${groupBy === 'category' ? 'on' : ''}" data-group="category">Kategorien</button></div>
      <button class="btn sm ghost" data-nav="#/route">${icon('route')}Route</button>
      <button class="btn sm ghost" data-act="add-item">${icon('plus')}Details</button>
    </div>
    ${!open.length && !done.length ? empty('cart', 'Deine Liste ist leer', 'Füge Produkte über das Eingabefeld hinzu oder übernimm sie direkt aus den Angeboten.', '<a class="btn" href="#/offers">Angebote ansehen</a>') : ''}
    <div class="list-grid">
      ${groups.map((g) => {
        const sub = g.items.reduce((s, i) => { const p = bestKnownPrice(i); return s + (p ? p.price * (Number(i.qty) || 1) : 0); }, 0);
        return `<section class="group"><div class="group-h">${g.head}<span class="meta">${g.items.length} Artikel</span>${sub ? `<span class="sub">${euro(sub)}</span>` : ''}</div>
        <div class="items">${g.items.map(itemRow).join('')}</div></section>`;
      }).join('')}
    </div>
    ${done.length ? `<div class="done-head"><button class="link sec" style="margin:0" id="tdone"><h2 style="font-size:17px">Erledigt (${done.length}) ${showDone ? '▾' : '▸'}</h2></button>
      <button class="btn sm save" id="finish">${icon('check')}Einkauf abschließen</button></div>
      ${showDone ? `<div class="items" style="margin-top:10px">${done.map(itemRow).join('')}</div>` : ''}` : ''}
  `;

  // Schnell hinzufügen: "2 Milch", "Milch 2", "500 g Hack"
  root.querySelector('#qa').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = e.target.n.value.trim(); if (!raw) return;
    let qty = 1, unit = 'Stück', name = raw;
    const m1 = raw.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|liter|ml|x|stk|stück|packung|pck|fl|flaschen?)?\s+(.+)$/i);
    const m2 = raw.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|l|liter|ml|stk|stück)?$/i);
    const mapU = (u) => ({ kg: 'kg', g: 'g', l: 'Liter', liter: 'Liter', ml: 'ml', packung: 'Packung', pck: 'Packung', fl: 'Flasche', flasche: 'Flasche', flaschen: 'Flasche' }[String(u || '').toLowerCase()] || 'Stück');
    if (m1) { qty = parseFloat(m1[1].replace(',', '.')); unit = mapU(m1[2]); name = m1[3]; }
    else if (m2) { name = m2[1]; qty = parseFloat(m2[2].replace(',', '.')); unit = mapU(m2[3]); }
    const fav = S.state.favorites.find((f) => f.name.toLowerCase() === name.toLowerCase());
    const it = S.addItem({ name, qty, unit: fav && unit === 'Stück' ? fav.unit : unit, category: fav?.category, marketId: fav?.marketId });
    haptic();
    const c = compare(name);
    if (!it.marketId && c.cheapest?.entry?.kind === 'offer') toast(`Im Angebot bei ${c.cheapest.market.name}: ${euro(c.cheapest.entry.price)}`, { action: 'Zuordnen', onAction: () => assign(it.id, c.cheapest.market.id), ms: 5000 });
    e.target.n.value = '';
  });
  root.querySelector('#lsel').addEventListener('change', (e) => S.setActiveList(e.target.value));
  root.querySelector('#lmenu').addEventListener('click', () => listMenu(list));
  root.querySelector('#tdone')?.addEventListener('click', () => { showDone = !showDone; rerender(); });
  root.querySelector('#finish')?.addEventListener('click', () => {
    const h = S.finishShopping();
    if (h) toast(`Einkauf gespeichert${h.total ? ' · ' + euro(h.total) : ''}`, { action: 'Verlauf', onAction: () => (location.hash = '#/more/history') });
  });
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]');
    if (t) {
      const it = S.state.items.find((x) => x.id === t.dataset.toggle);
      S.toggleItem(it.id); haptic();
      if (it.done && it.price == null) toast(`„${it.name}“ abgehakt`, { action: 'Preis erfassen', onAction: () => openPricePrompt(it), ms: 4000 });
      return;
    }
    const ed = e.target.closest('[data-edit]');
    if (ed && !e.target.closest('[data-move]')) return openItemSheet({ item: S.state.items.find((x) => x.id === ed.dataset.edit) });
    const mv = e.target.closest('[data-move]');
    if (mv) return assign(mv.dataset.move, mv.dataset.to);
    const pr = e.target.closest('[data-price]');
    if (pr) return openPricePrompt(S.state.items.find((x) => x.id === pr.dataset.price));
    const g = e.target.closest('[data-group]');
    if (g) { groupBy = g.dataset.group; rerender(); return; }
    const fv = e.target.closest('[data-fav]');
    if (fv) { const f = S.state.favorites.find((x) => x.id === fv.dataset.fav); S.addItem({ name: f.name, qty: f.qty, unit: f.unit, category: f.category, marketId: f.marketId }); haptic(); toast(`„${f.name}“ hinzugefügt`); }
  });
}

function assign(itemId, marketId) {
  const it = S.state.items.find((x) => x.id === itemId); if (!it) return;
  const r = compare(it.name).rows.find((x) => x.market.id === marketId)?.entry;
  S.updateItem(itemId, {
    marketId, price: r?.price ?? null, priceSource: r?.source ?? null,
    offerRef: r?.kind === 'offer' ? { key: r.offer.key, validTo: r.offer.validTo, oldPrice: r.offer.oldPrice, source: r.offer.sourceName } : null,
  });
  toast(`${it.name} → ${marketById(marketId).name}`);
}

function listMenu(list) {
  openSheet(`
    <div class="form">
      <label class="field"><span>Name der Liste</span><input id="lname" value="${esc(list.name)}"></label>
      <button class="btn" id="lren">Umbenennen</button>
      <hr style="border:0;border-top:1px solid var(--line);width:100%">
      <label class="field"><span>Neue Liste</span><input id="lnew" placeholder="z. B. Grillabend, Drogerie"></label>
      <button class="btn ghost" id="lcreate">${icon('plus')}Liste anlegen</button>
      ${S.state.family ? `<button class="btn ghost" id="lshare">${icon('users')}${list.familyId ? 'Mit Familie geteilt ✓' : 'Mit Familie „' + esc(S.state.family.name) + '“ teilen'}</button>` : `<p class="small muted">Tipp: Unter „Familie“ kannst du Listen mit anderen teilen.</p>`}
      <button class="btn ghost danger" id="ldel">${icon('trash')}Liste löschen</button>
    </div>`, {
    title: 'Listen verwalten',
    onMount(root) {
      root.querySelector('#lren').onclick = () => { const v = root.querySelector('#lname').value.trim(); if (v) { S.renameList(list.id, v); closeSheet(); toast('Umbenannt'); } };
      root.querySelector('#lcreate').onclick = () => { const v = root.querySelector('#lnew').value.trim(); S.createList(v || 'Neue Liste', null); closeSheet(); toast('Liste angelegt'); };
      root.querySelector('#lshare')?.addEventListener('click', async () => {
        if (list.familyId) return;
        try { await S.getSync()?.shareList(list); closeSheet(); toast('Liste wird mit der Familie geteilt'); }
        catch (e) { toast('Teilen fehlgeschlagen: ' + e.message); }
      });
      root.querySelector('#ldel').onclick = () => {
        if (!confirmDelete()) return;
        if (S.deleteList(list.id)) { closeSheet(); toast('Liste gelöscht'); } else toast('Die letzte Liste kann nicht gelöscht werden');
      };
    },
  });
}
const confirmDelete = () => window.confirm('Liste mit allen Artikeln löschen?');
