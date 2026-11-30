// Formulare als Bottom-Sheets: Artikel hinzufügen/bearbeiten, Angebot erfassen
import * as S from '../core/store.js';
import { CATEGORIES, UNITS, MARKETS, marketById } from '../core/config.js';
import { esc, euro, parseNum, todayISO, norm, haptic } from '../core/util.js';
import { openSheet, closeSheet, toast, icon, marketOptions } from './components.js';
import { compare } from '../offers/pricing.js';
import { offerByKey } from '../offers/service.js';

export function addOfferToList(key) {
  const o = offerByKey(key); if (!o) return;
  S.addItem({
    name: o.name, qty: 1, unit: 'Packung', category: o.category, marketId: o.marketId,
    price: o.price, priceSource: o.sourceName,
    offerRef: { key: o.key, validTo: o.validTo, oldPrice: o.oldPrice, source: o.sourceName },
  });
  haptic();
  toast(`„${o.name}“ hinzugefügt`);
}

function suggestionsFor(q) {
  const n = norm(q); if (!n) return [];
  const pool = new Map();
  for (const f of S.state.favorites) pool.set(norm(f.name), { name: f.name, unit: f.unit, category: f.category, tag: '★' });
  for (const h of S.state.history.slice(0, 30)) for (const i of h.items) if (!pool.has(norm(i.name))) pool.set(norm(i.name), { name: i.name, unit: i.unit, category: i.category, tag: '↺' });
  return [...pool.values()].filter((p) => norm(p.name).includes(n) && norm(p.name) !== n).slice(0, 6);
}

export function openItemSheet({ item = null, preset = {} } = {}) {
  const it = item || { name: '', qty: 1, unit: 'Stück', category: '', marketId: '', note: '', ...preset };
  openSheet(`
    <form class="form" id="itemForm" autocomplete="off">
      <label class="field"><span>Produkt</span>
        <input name="name" required placeholder="z. B. Milch, Bananen, Kaffee" value="${esc(it.name)}" enterkeyhint="done">
      </label>
      <div class="suggest" id="sugg"></div>
      <div class="row2">
        <div class="field"><span>Menge</span>
          <div class="stepper"><button type="button" data-step="-1" aria-label="weniger">${icon('minus')}</button>
          <input name="qty" inputmode="decimal" value="${esc(it.qty)}"><button type="button" data-step="1" aria-label="mehr">${icon('plus')}</button></div>
        </div>
        <label class="field"><span>Einheit</span><select name="unit">${UNITS.map((u) => `<option ${u === it.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
      </div>
      <div class="field"><span>Kategorie</span><div class="chips scroll" id="catChips">
        ${CATEGORIES.map((c) => `<button type="button" class="chip ${c.id === it.category ? 'on' : ''}" data-cat="${c.id}">${c.icon} ${c.name}</button>`).join('')}
      </div></div>
      <label class="field"><span>Supermarkt</span><select name="marketId">${marketOptions(it.marketId)}</select></label>
      <div id="priceHint" class="price-hint"></div>
      <label class="field"><span>Notiz</span><input name="note" placeholder="z. B. Bio, laktosefrei" value="${esc(it.note || '')}"></label>
      <div class="form-actions">
        ${item ? `<button type="button" class="btn ghost danger" data-del>${icon('trash')}Löschen</button>` : ''}
        <button class="btn primary grow" type="submit">${item ? 'Speichern' : 'Hinzufügen'}</button>
      </div>
    </form>`, {
    title: item ? 'Artikel bearbeiten' : 'Artikel hinzufügen',
    onMount(root) {
      const f = root.querySelector('#itemForm');
      let cat = it.category;
      const nameIn = f.name;
      const renderHint = () => {
        const q = nameIn.value.trim();
        const hint = root.querySelector('#priceHint');
        if (q.length < 3) { hint.innerHTML = ''; return; }
        const c = compare(q);
        if (!c.priced) { hint.innerHTML = `<p class="muted small">Keine Preisdaten für „${esc(q)}“ vorhanden.</p>`; return; }
        hint.innerHTML = `<p class="small muted">Bekannte Preise – tippen zum Zuordnen:</p><div class="chips">${c.rows.filter((r) => r.entry).map((r) =>
          `<button type="button" class="chip price ${r.cheapest ? 'best' : ''}" data-pick="${r.market.id}">${esc(r.market.name)} ${euro(r.entry.price)}${r.entry.kind === 'offer' ? ' 🏷️' : ''}</button>`).join('')}</div>`;
      };
      const renderSugg = () => {
        const s = suggestionsFor(nameIn.value);
        root.querySelector('#sugg').innerHTML = s.map((p) => `<button type="button" class="chip" data-sugg="${esc(p.name)}" data-unit="${esc(p.unit)}" data-c="${esc(p.category)}">${p.tag} ${esc(p.name)}</button>`).join('');
      };
      nameIn.addEventListener('input', () => {
        if (!cat || !item) { const g = S.guessCategory(nameIn.value); if (!it.category) { cat = g; root.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === cat)); } }
        renderSugg(); renderHint();
      });
      root.addEventListener('click', (e) => {
        const st = e.target.closest('[data-step]');
        if (st) { const v = (parseNum(f.qty.value) || 0) + Number(st.dataset.step); f.qty.value = Math.max(0.5, Math.round(v * 10) / 10).toString().replace('.', ','); }
        const c = e.target.closest('[data-cat]');
        if (c) { cat = c.dataset.cat; it.category = cat; root.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b === c)); }
        const sg = e.target.closest('[data-sugg]');
        if (sg) { nameIn.value = sg.dataset.sugg; f.unit.value = sg.dataset.unit || f.unit.value; cat = sg.dataset.c; root.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', b.dataset.cat === cat)); renderSugg(); renderHint(); }
        const pk = e.target.closest('[data-pick]');
        if (pk) { f.marketId.value = pk.dataset.pick; haptic(); }
        if (e.target.closest('[data-del]')) { S.removeItem(item.id); closeSheet(); toast('Artikel gelöscht'); }
      });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = nameIn.value.trim(); if (!name) return;
        const marketId = f.marketId.value || null;
        // Preis nur übernehmen, wenn für diesen Markt ein echter Datensatz existiert
        let price = item?.price ?? null, priceSource = item?.priceSource ?? null, offerRef = item?.offerRef ?? null;
        if (marketId && (!item || item.marketId !== marketId || norm(item.name) !== norm(name))) {
          const r = compare(name).rows.find((x) => x.market.id === marketId)?.entry;
          price = r?.price ?? null; priceSource = r?.source ?? null;
          offerRef = r?.kind === 'offer' ? { key: r.offer.key, validTo: r.offer.validTo, oldPrice: r.offer.oldPrice, source: r.offer.sourceName } : null;
        }
        if (!marketId) { price = null; priceSource = null; offerRef = null; }
        const data = { name, qty: parseNum(f.qty.value) || 1, unit: f.unit.value, category: cat || S.guessCategory(name), marketId, note: f.note.value.trim(), price, priceSource, offerRef };
        if (item) S.updateItem(item.id, data); else S.addItem(data);
        haptic(); closeSheet(); toast(item ? 'Gespeichert' : `„${name}“ hinzugefügt`);
      });
      renderHint();
      if (!item) setTimeout(() => nameIn.focus(), 300);
    },
  });
}

export function openCaptureOfferSheet(preset = {}) {
  const today = todayISO();
  openSheet(`
    <form class="form" id="capForm">
      <div class="banner info small">${icon('info')}<p>Übernimm hier ein <strong>echtes Angebot aus einem aktuellen Prospekt</strong> deines Marktes. Es wird als „Selbst erfasst“ gekennzeichnet und verschwindet nach Ablauf automatisch.</p></div>
      <label class="field"><span>Supermarkt</span><select name="marketId" required>${marketOptions(preset.marketId, false)}</select></label>
      <label class="field"><span>Produkt</span><input name="name" required placeholder="z. B. Deutsche Markenbutter" value="${esc(preset.name || '')}"></label>
      <div class="row2">
        <label class="field"><span>Marke (optional)</span><input name="brand"></label>
        <label class="field"><span>Menge / Inhalt</span><input name="quantityText" placeholder="z. B. 250 g"></label>
      </div>
      <div class="row2">
        <label class="field"><span>Angebotspreis €</span><input name="price" inputmode="decimal" required placeholder="1,29"></label>
        <label class="field"><span>Alter Preis € (opt.)</span><input name="oldPrice" inputmode="decimal" placeholder="1,99"></label>
      </div>
      <div class="row2">
        <label class="field"><span>Gültig ab</span><input type="date" name="validFrom" value="${today}"></label>
        <label class="field"><span>Gültig bis</span><input type="date" name="validTo" required min="${today}"></label>
      </div>
      <label class="field"><span>Kategorie</span><select name="category">${CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join('')}</select></label>
      <label class="field"><span>Filiale / Region</span><input name="region" placeholder="z. B. Hamburg-Eimsbüttel" value="${esc(S.state.settings.regionLabel || '')}"></label>
      <div class="form-actions"><button class="btn primary grow" type="submit">Angebot speichern</button></div>
    </form>`, {
    title: 'Angebot aus Prospekt erfassen',
    onMount(root) {
      const f = root.querySelector('#capForm');
      f.name.addEventListener('input', () => { f.category.value = S.guessCategory(f.name.value); });
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const price = parseNum(f.price.value); const oldPrice = parseNum(f.oldPrice.value);
        if (!(price > 0)) return toast('Bitte einen gültigen Preis eingeben');
        if (f.validTo.value < f.validFrom.value) return toast('„Gültig bis“ liegt vor „Gültig ab“');
        S.addManualOffer({
          marketId: f.marketId.value, name: f.name.value.trim(), brand: f.brand.value.trim(), quantityText: f.quantityText.value.trim(),
          price, oldPrice: oldPrice > price ? oldPrice : null, validFrom: f.validFrom.value, validTo: f.validTo.value,
          category: f.category.value, region: f.region.value.trim(), capturedBy: S.state.profile.name || '',
        });
        closeSheet(); toast('Angebot gespeichert');
      });
    },
  });
}

// Beim Abhaken optional gezahlten Preis erfassen (Grundlage für Verlauf & Preisvergleich)
export function openPricePrompt(item) {
  openSheet(`
    <form class="form" id="ppForm">
      <p class="muted">Was hat <strong>${esc(item.name)}</strong> gekostet? (Preis pro ${esc(item.unit)} – optional, hilft beim Preisvergleich)</p>
      <label class="field"><span>Preis €</span><input name="p" inputmode="decimal" value="${item.price != null ? String(item.price).replace('.', ',') : ''}" placeholder="z. B. 1,19"></label>
      <label class="field"><span>Gekauft bei</span><select name="m">${marketOptions(item.marketId)}</select></label>
      <div class="form-actions"><button class="btn primary grow">Preis speichern</button></div>
    </form>`, {
    title: 'Gezahlten Preis erfassen',
    onMount(root) {
      const f = root.querySelector('#ppForm');
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const p = parseNum(f.p.value);
        S.updateItem(item.id, { marketId: f.m.value || item.marketId, price: p, priceSource: p != null ? 'Eigener Kauf' : null });
        closeSheet(); haptic(); toast('Preis gespeichert');
      });
      setTimeout(() => f.p.focus(), 300);
    },
  });
}

export const marketName = (id) => marketById(id)?.name || 'Nicht zugeordnet';
export { MARKETS };

// Normalpreis erfassen (z. B. vom Regaletikett) – mit Datum, als eigene Beobachtung gekennzeichnet
export function openRecordPriceSheet(preset = {}) {
  openSheet(`
    <form class="form" id="rpForm">
      <p class="small muted">Erfasse einen Preis, den du im Markt oder auf dem Kassenbon gesehen hast. Er wird mit Datum gespeichert und im Vergleich als „Eigene Erfassung“ gekennzeichnet.</p>
      <label class="field"><span>Produkt</span><input name="name" required value="${esc(preset.name || '')}"></label>
      <div class="row2">
        <label class="field"><span>Supermarkt</span><select name="m" required>${marketOptions(preset.marketId, false)}</select></label>
        <label class="field"><span>Preis €</span><input name="p" required inputmode="decimal" placeholder="1,49"></label>
      </div>
      <label class="field"><span>Inhalt (für Grundpreis, optional)</span><input name="q" placeholder="z. B. 250 g oder 1 l"></label>
      <div class="form-actions"><button type="button" class="btn ghost" data-offer>Ist ein Angebot</button><button class="btn primary grow">Preis speichern</button></div>
    </form>`, {
    title: 'Preis erfassen',
    onMount(root) {
      const f = root.querySelector('#rpForm');
      root.querySelector('[data-offer]').onclick = () => openCaptureOfferSheet({ marketId: f.m.value, name: f.name.value });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const p = parseNum(f.p.value); if (!(p > 0)) return toast('Bitte einen gültigen Preis eingeben');
        const { parseQuantity } = await import('../offers/pricing.js');
        const qn = parseQuantity(f.q.value);
        S.recordPrice({ name: f.name.value.trim(), marketId: f.m.value, price: p, unitPrice: qn ? p / qn.amount : null, baseUnit: qn?.base || null, source: 'Eigene Erfassung' });
        closeSheet(); toast('Preis gespeichert');
      });
    },
  });
}
