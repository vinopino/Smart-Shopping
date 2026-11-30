// Übernahme von Angeboten, die das Lesezeichen „SMART Import“ von der selbst geöffneten Händlerseite gelesen hat
import * as S from '../core/store.js';
import { esc, euro, fmtDate } from '../core/util.js';
import { icon, marketBadge, toast } from '../ui/components.js';
import { loadOffers } from '../offers/service.js';

const IMG = 'https://offer-images.api.edeka/';

function decode(query) {
  try {
    const p = JSON.parse(query.get('d') || '');
    if (p?.v !== 1 || !Array.isArray(p.o)) return null;
    const offers = p.o.map(([id, name, price, appPrice, disc, qty, up, bu, cat, vf, img]) => ({
      id, name, price, appPrice: appPrice || null, discountPct: disc || null, quantityText: qty || '', unitPrice: up || null,
      baseUnit: bu || null, category: cat || '', validFrom: vf || p.f || null, validTo: p.t, image: img ? IMG + img : null,
      url: p.id ? `https://www.edeka.de/maerkte/${p.id}/angebote/#angebot-${id}` : null,
    }));
    return { marketId: p.mk, storeId: p.id, storeName: p.s, validFrom: p.f, validTo: p.t, offers };
  } catch { return null; }
}

export function render(root, params, query) {
  const data = decode(query);
  if (!data || !data.offers.length) {
    root.innerHTML = `<h1 class="page-title">Angebote übernehmen</h1><div class="banner warn">${icon('info')}<p><strong>Keine Daten gefunden</strong>Öffne die Angebotsseite deines Marktes in Safari und tippe auf das Lesezeichen „SMART Import“.</p></div><a class="btn" href="lesezeichen.html">Lesezeichen einrichten</a>`;
    return;
  }
  const noDate = !data.validTo;
  root.innerHTML = `
    <h1 class="page-title">Angebote übernehmen</h1>
    <div class="card">
      <div style="display:flex;gap:12px;align-items:center">${marketBadge(data.marketId, 'lg')}<div><strong>${esc(data.storeName || 'Markt ' + data.storeId)}</strong><div class="small muted">${data.validTo ? `gültig ${fmtDate(data.validFrom)} – ${fmtDate(data.validTo)}` : 'Gültigkeit nicht erkannt'}</div></div></div>
      <div class="price" style="margin-top:12px">${data.offers.length} Angebote</div>
      <div class="small muted">erkannt auf der von dir geöffneten Seite</div>
    </div>
    ${noDate ? `<div class="banner warn small">${icon('info')}<p>Der Gültigkeitszeitraum wurde nicht erkannt. Ohne Ablaufdatum können die Angebote nicht übernommen werden.</p></div>` : ''}
    <div class="items" style="margin-top:12px">${data.offers.slice(0, 8).map((o) => `<div class="item"><div class="main"><div class="iname">${esc(o.name)}</div><div class="imeta">${esc(o.quantityText)}${o.discountPct ? ` · −${o.discountPct} %` : ''}${o.appPrice ? ` · App ${euro(o.appPrice)}` : ''}</div></div><div class="iprice"><div class="p">${euro(o.price)}</div></div></div>`).join('')}
      ${data.offers.length > 8 ? `<div class="item muted small">… und ${data.offers.length - 8} weitere</div>` : ''}</div>
    <div class="form-actions" style="margin-top:16px"><a class="btn ghost" href="#/">Abbrechen</a><button class="btn save grow" id="imp" ${noDate ? 'disabled' : ''}>${icon('check')}Übernehmen</button></div>
    <p class="small muted" style="margin-top:10px">Die vorherigen Angebote dieses Marktes werden ersetzt. Abgelaufene Angebote verschwinden automatisch.</p>`;

  root.querySelector('#imp')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Speichere …';
    const body = { ...data, importedBy: S.state.settings.userName || '' };
    try {
      const res = await fetch(new URL('api/offers', location.href.split('#')[0]), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'HTTP ' + res.status);
      toast(`${j.saved} Angebote gespeichert – für alle Geräte`);
    } catch (err) {
      // Ohne Backend: nur auf diesem Gerät speichern
      S.replaceImportedOffers(data.marketId, data.offers.map((o) => ({ ...o, marketId: data.marketId, region: data.storeName, capturedBy: 'edeka.de' })));
      toast('Nur auf diesem Gerät gespeichert (' + err.message + ')');
    }
    history.replaceState(null, '', '#/offers/' + data.marketId);
    await loadOffers({ force: true });
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}
