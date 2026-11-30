// EDEKA-Adapter: liest die öffentliche Angebotsseite eines Marktes (edeka.de/maerkte/<id>/angebote/)
// Nur für private Nutzung. Der Parser arbeitet strukturtolerant (Überschriften, Anker, Bilder, Texte),
// damit kleine Layout-Änderungen nicht sofort alles brechen.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', euro: '€', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', ndash: '–', mdash: '—', hellip: '…' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); }
  return ENT[e] ?? m;
});
const clean = (s) => decode(s).replace(/\s+/g, ' ').trim();
const attr = (a, n) => { const m = a.match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i')); return m ? decode(m[2] ?? m[3] ?? '') : null; };

// HTML → flache Ereignisliste
export function tokenize(html) {
  html = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const ev = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>|([^<]+)/g;
  let m, heading = null;
  while ((m = re.exec(html))) {
    if (m[4] != null) {
      const t = clean(m[4]); if (!t) continue;
      if (heading) heading.text += (heading.text ? ' ' : '') + t; else ev.push({ type: 'text', text: t });
      continue;
    }
    const [, close, tagRaw, attrs] = m; const tag = tagRaw.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      if (!close) heading = { type: 'h', level: +tag[1], text: '', href: null, id: attr(attrs, 'id') };
      else if (heading) { ev.push(heading); heading = null; }
      continue;
    }
    if (close) { if (/^(li|article|div|p|br|section)$/.test(tag) && !heading) ev.push({ type: 'br' }); continue; }
    const id = attr(attrs, 'id');
    if (id && /^angebot-/.test(id)) ev.push({ type: 'anchor', uuid: id.slice(8) });
    if (tag === 'a') { const href = attr(attrs, 'href') || ''; const mm = href.match(/#angebot-([\w-]+)/); if (mm) { if (heading) heading.href = mm[1]; else ev.push({ type: 'anchor', uuid: mm[1] }); } }
    if (tag === 'img' || tag === 'source') {
      const src = attr(attrs, 'src') || attr(attrs, 'data-src') || (attr(attrs, 'srcset') || '').split(/[ ,]/)[0];
      if (src && /offer-images|angebot/i.test(src)) ev.push({ type: 'img', src, alt: clean(attr(attrs, 'alt') || '') });
    }
    if (tag === 'br') ev.push({ type: 'br' });
  }
  return ev;
}

const CAT_MAP = [
  [/obst|gemüse/i, 'obst'], [/molkerei|käse|milch|eier/i, 'milch'], [/fleisch|wurst|fisch|geflügel/i, 'fleisch'],
  [/getränk|bier|wein|spirituos|sekt|kaffee|tee/i, 'getraenke'], [/süß|snack|knabber/i, 'suess'], [/tiefkühl|tk\b/i, 'tk'],
  [/drogerie|körperpflege|kosmetik|baby/i, 'drogerie'], [/haushalt|reinigung|wasch/i, 'haushalt'], [/brot|back/i, 'brot'],
];
const mapCat = (c) => (CAT_MAP.find(([r]) => r.test(c || '')) || [null, ''])[1];

const num = (s) => { if (s == null) return null; const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return isNaN(n) ? null : n; };
const deDate = (d) => { const m = d.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };

function parseDetails(o, lines, page) {
  const txt = lines.join('\n');
  // Preis: bevorzugt ausgeschriebene Varianten (Screenreader-Texte), sonst erste Preiszahl
  const app = txt.match(/App[ -]?Preis(?: von)?:?\s*(\d+[.,]\d{2})/i) || txt.match(/(\d+[.,]\d{2})\s*(?:€\s*)?(?:mit\s+)?App\b/i);
  const fixed = txt.match(/(?:Rabattierter Preis|Festpreis|Aktionspreis|Preis)(?: von)?:?\s*(\d+[.,]\d{2})/i);
  const all = [...txt.matchAll(/(?<![\d.,%-])(\d{1,3}[.,]\d{2})(?![\d%])(?!\s*(?:€\s*)?(?:mit\s+)?App\b)/gi)].map((x) => num(x[1]));
  const appPrice = num(app?.[1]);
  let price = num(fixed?.[1]);
  if (price == null || price === appPrice) price = all.find((p) => p !== appPrice && p > 0) ?? null;
  if (price == null && appPrice) { price = appPrice; o.requiresApp = true; }
  else if (appPrice && appPrice < price) o.appPrice = appPrice;
  o.price = price;
  const disc = txt.match(/[-−–]\s?(\d{1,2})\s?%/);
  if (disc) o.discountPct = +disc[1];
  const up = txt.match(/Grundpreis:?\s*(?:mit App\s*)?1\s*(kg|l|liter|stück|st\.?)\s*=\s*(\d+[.,]\d{2})/i);
  if (up) { o.unitPrice = num(up[2]); o.baseUnit = /^l/i.test(up[1]) ? 'l' : /^k/i.test(up[1]) ? 'kg' : 'Stück'; }
  const qty = lines.find((l) => /^(je\s+)?(ca\.\s*)?\d+([.,]\d+)?(\s*[x×\/-]\s*\d+([.,]\d+)?)*\s*-?\s*(g|kg|ml|l|liter|stück|st\.|stk|rollen|wl|tabs|blatt)\b/i.test(l) && l.length < 60);
  if (qty) o.quantityText = qty;
  const ab = txt.match(/\bab\s+(\d{1,2})\.(\d{1,2})\./i);
  if (ab && page.validFrom) { const y = page.validFrom.slice(0, 4); o.validFrom = `${y}-${ab[2].padStart(2, '0')}-${ab[1].padStart(2, '0')}`; }
  const low = txt.match(/Niedrigster (?:Gesamt)?preis der letzten 30 Tage:?\s*(\d+[.,]\d{2})/i);
  if (low) o.lowest30 = num(low[1]);
}

export function parseEdekaOffers(html, { marketId, storeName = '', region = '' } = {}) {
  const ev = tokenize(html);
  const plain = ev.filter((e) => e.text).map((e) => e.text).join(' ');
  const vm = plain.match(/Gültig vo[mn]\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+bis\s+(?:zum\s+)?(\d{1,2}\.\d{1,2}\.\d{4})/i);
  const page = { validFrom: vm ? deDate(vm[1]) : null, validTo: vm ? deDate(vm[2]) : null };

  const byId = new Map();
  let cat = '', cur = null, lastImg = null, lines = [];
  const flush = () => {
    if (!cur) return;
    const ex = byId.get(cur.uuid) || { uuid: cur.uuid, name: cur.name, category: cur.category, image: null, lines: [] };
    if (!ex.image && cur.image) ex.image = cur.image;
    if (!ex.category && cur.category) ex.category = cur.category;
    ex.lines.push(...lines);
    byId.set(cur.uuid, ex); cur = null; lines = [];
  };
  for (const e of ev) {
    if (e.type === 'h') {
      const uuid = e.href || e.id?.replace(/^angebot-/, '') || null;
      if (uuid && (e.href || /^angebot-/.test(e.id || ''))) {
        flush();
        cur = { uuid, name: e.text.replace(/^Angebot:\s*/i, '').trim(), category: cat, image: lastImg?.src || null };
        lastImg = null;
      } else if (e.level <= 3 && e.text && !/angebot/i.test(e.text.slice(0, 9))) { flush(); cat = e.text; }
      else if (cur) lines.push(e.text);
      continue;
    }
    if (e.type === 'img') {
      if (cur && !cur.image) cur.image = e.src; else lastImg = e;
      continue;
    }
    if (e.type === 'text' && cur) {
      if (/^(Dialog schließen|Mehr laden|Zur Einkaufsliste|Details|Merken)$/i.test(e.text)) continue;
      lines.push(e.text);
    }
  }
  flush();

  const out = [];
  for (const o of byId.values()) {
    if (!o.name) continue;
    // Bild bevorzugt über die Angebots-ID zuordnen
    const rec = { id: o.uuid, marketId: 'edeka', name: o.name, image: o.image, category: mapCat(o.category) || '', sourceCategory: o.category };
    parseDetails(rec, o.lines, page);
    if (!(rec.price > 0)) continue;
    out.push({
      ...rec,
      validFrom: rec.validFrom || page.validFrom, validTo: page.validTo,
      storeName, region, regional: true, url: `https://www.edeka.de/maerkte/${marketId}/angebote/#angebot-${o.uuid}`,
    });
  }
  return { offers: out, page, stats: { events: ev.length, candidates: byId.size, parsed: out.length } };
}

export async function fetchEdeka(marketId) {
  if (!/^\d{4,8}$/.test(String(marketId))) throw new Error('Ungültige EDEKA-Markt-ID');
  const headers = { 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'de-DE,de;q=0.9', 'User-Agent': 'Mozilla/5.0 (compatible; SmartShopping-Privat/1.0)' };
  const [offRes, mktRes] = await Promise.all([
    fetch(`https://www.edeka.de/maerkte/${marketId}/angebote/`, { headers }),
    fetch(`https://www.edeka.de/maerkte/${marketId}/`, { headers }).catch(() => null),
  ]);
  if (!offRes.ok) throw new Error(`EDEKA antwortet mit HTTP ${offRes.status}`);
  const html = await offRes.text();
  let storeName = '', region = '';
  if (mktRes?.ok) {
    const mh = await mktRes.text();
    const t = mh.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
    storeName = clean(t).replace(/\s*[|–-]\s*EDEKA.*$/i, '').trim();
    const plz = mh.match(/\b(2\d{4})\s+(Hamburg[\w\s-]*|[A-ZÄÖÜ][\wäöüß-]+)/);
    if (plz) region = `${plz[1]} ${plz[2].trim()}`;
  }
  return { ...parseEdekaOffers(html, { marketId, storeName, region }), html };
}
