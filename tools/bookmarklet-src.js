// Quelle des Lesezeichens „SMART Import“ (wird mit esbuild zu lesezeichen.html gebündelt).
// Läuft auf der Seite, die der Nutzer selbst in Safari geöffnet hat, liest die Angebote aus
// und öffnet SMART SHOPPING mit den Daten. Es werden keine weiteren Anfragen an den Händler gestellt.
import { parseEdekaOffers } from '../netlify/functions/lib/edeka.mjs';

const APP = '__APP_URL__';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function overlay(text) {
  let el = document.getElementById('ss-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ss-overlay';
    el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:24px;z-index:2147483647;background:#1E3A2B;color:#fff;font:600 16px -apple-system,sans-serif;padding:16px 18px;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.35);text-align:center';
    document.body.appendChild(el);
  }
  el.textContent = text;
  return el;
}

(async () => {
  if (!/(^|\.)edeka\.de$/.test(location.hostname) || !/angebote/.test(location.pathname)) {
    alert('SMART SHOPPING: Bitte zuerst die Angebotsseite deines EDEKA-Marktes öffnen (edeka.de/maerkte/…/angebote/).');
    return;
  }
  overlay('SMART SHOPPING: lade alle Angebote …');
  // Alle Angebote sichtbar machen („Mehr laden“ wie ein Nutzer antippen)
  for (let i = 0; i < 40; i++) {
    const btn = [...document.querySelectorAll('button')].find((b) => /mehr laden|mehr anzeigen|weitere angebote/i.test(b.textContent || '') && b.offsetParent !== null && !b.disabled);
    if (!btn) break;
    btn.click();
    await sleep(900);
  }
  const marketId = (location.pathname.match(/maerkte\/(\d+)/) || [])[1] || '';
  const h1 = document.querySelector('h1');
  const storeName = (document.title.match(/EDEKA[^|–-]*/) || [h1 ? h1.textContent : ''])[0].replace(/\s+/g, ' ').replace(/^Angebote\s*/i, '').trim().slice(0, 60);
  const r = parseEdekaOffers(document.documentElement.outerHTML, { marketId, storeName });
  if (!r.offers.length) {
    overlay('SMART SHOPPING: Keine Angebote erkannt. Bitte etwas nach unten scrollen und erneut versuchen.');
    return;
  }
  const IMG = 'https://offer-images.api.edeka/';
  const payload = {
    v: 1, mk: 'edeka', id: marketId, s: storeName, f: r.page.validFrom, t: r.page.validTo,
    o: r.offers.map((o) => [o.id, o.name, o.price, o.appPrice || 0, o.discountPct || 0, o.quantityText || '', o.unitPrice || 0, o.baseUnit || '', o.category || '', o.validFrom || '', o.image && o.image.startsWith(IMG) ? o.image.slice(IMG.length) : '']),
  };
  overlay(`SMART SHOPPING: ${r.offers.length} Angebote gefunden – öffne App …`);
  location.href = APP + '#/import?d=' + encodeURIComponent(JSON.stringify(payload));
})();
