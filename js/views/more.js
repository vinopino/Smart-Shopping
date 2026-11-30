import * as S from '../core/store.js';
import { MARKETS, CATEGORIES, UNITS, marketById, categoryById, APP_VERSION } from '../core/config.js';
import { esc, euro, fmtDate, fmtDateTime, relTime, parseNum } from '../core/util.js';
import { icon, marketBadge, empty, toast, marketOptions } from '../ui/components.js';
import { offerState, loadOffers } from '../offers/service.js';
import { initSync, sync } from '../sync/supabase.js';
import { listEstimate } from '../offers/pricing.js';

const back = (title) => `<h1 class="page-title"><a class="icon-btn back" href="#/more" aria-label="Zurück">${icon('back')}</a>${title}</h1>`;
const menuItem = (href, ic, t, sub = '') => `<a href="${href}"><span class="mic">${icon(ic)}</span><span class="t">${t}${sub ? `<small>${sub}</small>` : ''}</span>${icon('chevron', 'chev')}</a>`;

export function render(root, params) {
  const page = params[0] || '';
  const fn = PAGES[page] || index;
  fn(root);
}

function index(root) {
  const be = offerState.status.find((s) => s.id === 'backend');
  root.innerHTML = `
    <h1 class="page-title">Mehr</h1>
    <div class="menu">
      ${menuItem('#/compare', 'scale', 'Preisvergleich', 'Produkt über alle Märkte vergleichen')}
      ${menuItem('#/route', 'route', 'Einkaufsroute', 'Märkte, Kosten & Karte')}
      ${menuItem('#/more/budget', 'wallet', 'Einkaufsbudget', S.state.settings.weeklyBudget ? euro(S.state.settings.weeklyBudget) + ' pro Woche' : 'Nicht festgelegt')}
      ${menuItem('#/more/history', 'clock', 'Einkaufsverlauf', S.state.history.length + ' Einkäufe')}
      ${menuItem('#/more/favorites', 'star', 'Favoriten', S.state.favorites.length + ' Produkte')}
      ${menuItem('#/more/recurring', 'repeat', 'Wiederkehrende Produkte', S.state.recurring.length + ' eingerichtet')}
      ${menuItem('#/more/notifications', 'bell', 'Benachrichtigungen', S.unreadCount() + ' ungelesen')}
    </div>
    <div class="sec"><h2>Einstellungen</h2></div>
    <div class="menu">
      ${menuItem('#/more/settings', 'settings', 'Profil & Region', `${esc(S.state.settings.regionLabel || 'Hamburg')}${S.state.settings.plz ? ' · ' + esc(S.state.settings.plz) : ''}`)}
      ${menuItem('#/more/sources', 'link', 'Datenquellen & Backend', be?.state === 'ok' ? 'Live-Angebote verbunden' : 'Keine Live-Angebotsquelle')}
      ${menuItem('#/more/about', 'info', 'Über & Datenschutz', 'Version ' + APP_VERSION)}
    </div>`;
}

function budget(root) {
  const s = S.state.settings;
  const est = listEstimate(S.openItems());
  const weekAgo = Date.now() - 7 * 86400000;
  const spent = S.state.history.filter((h) => Date.parse(h.date) >= weekAgo).reduce((a, h) => a + (h.total || 0), 0);
  const b = Number(s.weeklyBudget) || 0;
  const used = spent + est.total;
  root.innerHTML = `${back('Einkaufsbudget')}
    <div class="card form">
      <label class="field"><span>Persönliches Wochenbudget (€)</span><input id="bud" inputmode="decimal" value="${b ? String(b).replace('.', ',') : ''}" placeholder="z. B. 120"></label>
      <button class="btn" id="bsave">Speichern</button>
    </div>
    ${b ? `<div class="card" style="margin-top:12px">
      <div class="kv"><span>Bereits ausgegeben (7 Tage)</span><strong>${euro(spent)}</strong></div>
      <div class="kv"><span>Offene Liste (bekannte Preise)</span><strong>${euro(est.total)}</strong></div>
      <div class="kv"><span>Verbleibend</span><strong style="color:${b - used < 0 ? 'var(--danger)' : 'var(--save)'}">${euro(b - used)}</strong></div>
      <div class="bar ${used > b ? 'over' : used > b * .85 ? 'near' : ''}"><span style="width:${Math.min(100, (used / b) * 100)}%"></span></div>
      ${est.unknown ? `<p class="small muted" style="margin-top:8px">${est.unknown} Artikel ohne Preisdaten sind nicht eingerechnet.</p>` : ''}
    </div>
    ${used > b ? `<div class="banner danger">${icon('wallet')}<p><strong>Budget überschritten</strong>Du liegst ${euro(used - b)} über deinem Wochenbudget.</p></div>` : ''}` : ''}`;
  root.querySelector('#bsave').onclick = () => { S.updateSettings({ weeklyBudget: parseNum(root.querySelector('#bud').value) || 0 }); toast('Budget gespeichert'); };
}

function history(root) {
  const h = S.state.history;
  // Frühere Preise je Produkt
  const byProd = new Map();
  for (const p of S.state.prices) { const a = byProd.get(p.key) || []; a.push(p); byProd.set(p.key, a); }
  const prodRows = [...byProd.values()].filter((a) => a.length).slice(0, 30);
  root.innerHTML = `${back('Einkaufsverlauf')}
    ${!h.length ? empty('clock', 'Noch keine Einkäufe', 'Hake Artikel ab und tippe auf „Einkauf abschließen“ – dann erscheinen sie hier mit Preisen.') : `
    <div class="menu">${h.slice(0, 50).map((e) => `<details class="mi" style="display:block"><summary style="display:flex;justify-content:space-between;gap:10px;cursor:pointer;list-style:none">
      <span><strong>${fmtDate(e.date, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</strong><br><small class="muted">${e.items.length} Artikel · ${esc(e.listName || '')}</small></span><strong>${e.total ? euro(e.total) : ''}</strong></summary>
      <div style="margin-top:8px">${e.items.map((i) => `<div class="kv small"><span>${i.marketId ? marketBadge(i.marketId, 'sm') + ' ' : ''}${esc(i.name)} · ${esc(String(i.qty))} ${esc(i.unit)}</span><span>${i.price != null ? euro(i.price) : '–'}</span></div>`).join('')}
      <button class="btn sm ghost" data-reuse="${e.id}" style="margin-top:8px">${icon('repeat')}Erneut auf die Liste</button></div></details>`).join('')}</div>`}
    ${prodRows.length ? `<div class="sec"><h2>Frühere Preise</h2></div><div class="menu">${prodRows.map((a) => `<div class="mi" style="display:block"><strong>${esc(a[0].name)}</strong>
      <div class="chips" style="margin-top:6px">${a.slice(0, 6).map((p) => `<span class="chip">${marketBadge(p.marketId, 'sm')} ${euro(p.price)} · ${fmtDate(p.date)}</span>`).join('')}</div></div>`).join('')}</div>` : ''}`;
  root.addEventListener('click', (ev) => {
    const r = ev.target.closest('[data-reuse]'); if (!r) return;
    const e = S.state.history.find((x) => x.id === r.dataset.reuse);
    e.items.forEach((i) => S.addItem({ name: i.name, qty: i.qty, unit: i.unit, category: i.category, marketId: i.marketId }));
    toast(`${e.items.length} Artikel hinzugefügt`);
  });
}

function favorites(root) {
  root.innerHTML = `${back('Favoriten')}
    <form class="quickadd" id="fadd"><input name="n" placeholder="Favorit hinzufügen, z. B. Hafermilch"><button class="btn">${icon('plus')}</button></form>
    ${!S.state.favorites.length ? empty('star', 'Noch keine Favoriten', 'Speichere häufig gekaufte Produkte, um sie mit einem Tipp zur Liste hinzuzufügen.') :
    `<div class="items">${S.state.favorites.map((f) => `<div class="item"><span class="catdot" style="font-size:22px">${categoryById(f.category).icon}</span>
      <div class="main"><div class="iname">${esc(f.name)}</div><div class="imeta">${esc(String(f.qty))} ${esc(f.unit)} ${f.marketId ? '· ' + marketBadge(f.marketId, 'sm') : ''}</div></div>
      <button class="btn sm" data-add="${f.id}">${icon('plus')}Liste</button><button class="icon-btn" data-rm="${f.id}" aria-label="Entfernen" style="box-shadow:none">${icon('trash')}</button></div>`).join('')}</div>`}
    ${S.state.family ? '<p class="small muted" style="margin-top:10px">Favoriten werden mit deiner Familie geteilt.</p>' : ''}`;
  root.querySelector('#fadd').addEventListener('submit', (e) => { e.preventDefault(); const n = e.target.n.value.trim(); if (n) { S.toggleFavorite({ name: n }); } });
  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-add]'); const r = e.target.closest('[data-rm]');
    if (a) { const f = S.state.favorites.find((x) => x.id === a.dataset.add); S.addItem({ name: f.name, qty: f.qty, unit: f.unit, category: f.category, marketId: f.marketId }); toast(`„${f.name}“ hinzugefügt`); }
    if (r) { const f = S.state.favorites.find((x) => x.id === r.dataset.rm); S.toggleFavorite(f); }
  });
}

function recurring(root) {
  const due = new Set(S.dueRecurring().map((r) => r.id));
  root.innerHTML = `${back('Wiederkehrende Produkte')}
    <div class="card form">
      <div class="row2"><label class="field"><span>Produkt</span><input id="rn" placeholder="z. B. Milch"></label>
      <label class="field"><span>Alle … Tage</span><select id="ri">${[3, 5, 7, 10, 14, 21, 28].map((d) => `<option value="${d}" ${d === 7 ? 'selected' : ''}>${d} Tage</option>`).join('')}</select></label></div>
      <div class="row2"><label class="field"><span>Menge</span><input id="rq" inputmode="decimal" value="1"></label>
      <label class="field"><span>Einheit</span><select id="ru">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select></label></div>
      <button class="btn" id="radd">${icon('plus')}Hinzufügen</button>
    </div>
    ${S.state.recurring.length ? `<div class="items" style="margin-top:12px">${S.state.recurring.map((r) => `<div class="item"><span class="catdot" style="font-size:22px">${categoryById(r.category || S.guessCategory(r.name)).icon}</span>
      <div class="main"><div class="iname">${esc(r.name)}</div><div class="imeta">${esc(String(r.qty))} ${esc(r.unit)} · alle ${r.intervalDays} Tage${r.lastBought ? ' · zuletzt gekauft ' + relTime(r.lastBought) : ''}${due.has(r.id) ? ' · <strong style="color:var(--deal)">fällig</strong>' : ''}</div></div>
      ${due.has(r.id) ? `<button class="btn sm" data-due="${r.id}">${icon('plus')}Liste</button>` : ''}<button class="icon-btn" data-rm="${r.id}" style="box-shadow:none" aria-label="Entfernen">${icon('trash')}</button></div>`).join('')}</div>
      ${due.size ? `<button class="btn save block" id="alld" style="margin-top:12px">Alle fälligen hinzufügen (${due.size})</button>` : ''}` : empty('repeat', 'Nichts eingerichtet', 'Lege Produkte wie Milch, Brot oder Kaffee an. Wenn sie fällig sind, erinnert dich die App.')}`;
  root.querySelector('#radd').onclick = () => {
    const n = root.querySelector('#rn').value.trim(); if (!n) return;
    S.addRecurring({ name: n, intervalDays: +root.querySelector('#ri').value, qty: parseNum(root.querySelector('#rq').value) || 1, unit: root.querySelector('#ru').value, category: S.guessCategory(n), lastAdded: new Date().toISOString() });
    toast('Wiederkehrendes Produkt angelegt');
  };
  root.addEventListener('click', (e) => {
    const d = e.target.closest('[data-due]'); const r = e.target.closest('[data-rm]');
    if (d) S.addRecurringToList([d.dataset.due]);
    if (r) S.removeRecurring(r.dataset.rm);
    if (e.target.closest('#alld')) S.addRecurringToList([...due]);
  });
}

function notifications(root) {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const s = S.state.settings;
  root.innerHTML = `${back('Benachrichtigungen')}
    <div class="card">
      <label class="toggle kv"><span>Neue Angebote für Lieblingsprodukte</span><input type="checkbox" data-k="notifyFavorites" ${s.notifyFavorites ? 'checked' : ''}></label>
      <label class="toggle kv"><span>Ablauf markierter Angebote</span><input type="checkbox" data-k="notifyExpiry" ${s.notifyExpiry ? 'checked' : ''}></label>
      <label class="toggle kv"><span>Änderungen an gemeinsamen Listen</span><input type="checkbox" data-k="notifyList" ${s.notifyList ? 'checked' : ''}></label>
      ${perm === 'default' ? `<button class="btn ghost block" id="perm" style="margin-top:10px">${icon('bell')}Mitteilungen auf diesem Gerät erlauben</button>` : ''}
      ${perm === 'unsupported' ? '<p class="small muted" style="margin-top:8px">Systemmitteilungen: Auf dem iPhone die App zuerst zum Home-Bildschirm hinzufügen.</p>' : ''}
    </div>
    <div class="sec"><h2>Verlauf</h2>${S.state.notifications.length ? '<button class="link" id="rall">Alle gelesen</button>' : ''}</div>
    ${S.state.notifications.length ? `<div class="menu">${S.state.notifications.map((n) => `<div class="notif ${n.read ? '' : 'unread'}">${icon(n.type === 'offer' ? 'tag' : n.type === 'expiry' ? 'clock' : 'users')}<div><div>${esc(n.text)}</div><div class="d">${relTime(n.date)}</div></div></div>`).join('')}</div>` : empty('bell', 'Keine Benachrichtigungen', 'Hier erscheinen Hinweise zu Angeboten und Änderungen deiner Familie.')}`;
  root.querySelectorAll('[data-k]').forEach((c) => c.addEventListener('change', () => S.updateSettings({ [c.dataset.k]: c.checked })));
  root.querySelector('#perm')?.addEventListener('click', async () => { await Notification.requestPermission(); S.emit('ui'); });
  root.querySelector('#rall')?.addEventListener('click', () => S.markAllRead());
  setTimeout(() => { if (S.unreadCount()) S.markAllRead(); }, 2500);
}

function settings(root) {
  const s = S.state.settings;
  root.innerHTML = `${back('Profil & Region')}
    <form class="card form" id="sf">
      <label class="field"><span>Dein Name (für die Familie sichtbar)</span><input name="userName" value="${esc(s.userName)}" placeholder="z. B. Anna"></label>
      <div class="row2">
        <label class="field"><span>Postleitzahl</span><input name="plz" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" value="${esc(s.plz)}" placeholder="20095"></label>
        <label class="field"><span>Region</span><input name="regionLabel" value="${esc(s.regionLabel)}" placeholder="Hamburg"></label>
      </div>
      <p class="small muted">Die PLZ wird an die Angebotsquelle übermittelt, damit regionale Angebote aus deiner Umgebung bevorzugt werden.</p>
      <button class="btn">Speichern</button>
    </form>
    <div class="sec"><h2>Daten</h2></div>
    <div class="menu">
      <button class="mi" id="exp"><span class="mic">${icon('share')}</span><span class="t">Daten exportieren<small>Listen, Favoriten, Verlauf als JSON</small></span></button>
      <label class="mi" style="cursor:pointer"><span class="mic">${icon('refresh')}</span><span class="t">Daten importieren<small>Aus einer Exportdatei</small></span><input type="file" id="imp" accept="application/json" hidden></label>
      <button class="mi" id="wipe" style="color:var(--danger)"><span class="mic">${icon('trash')}</span><span class="t">Alle lokalen Daten löschen</span></button>
    </div>`;
  root.querySelector('#sf').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target;
    const plz = f.plz.value.trim();
    if (plz && !/^\d{5}$/.test(plz)) return toast('Bitte eine 5-stellige PLZ eingeben');
    const changed = plz !== s.plz;
    S.updateSettings({ userName: f.userName.value.trim(), plz, regionLabel: f.regionLabel.value.trim() || 'Hamburg' });
    toast('Gespeichert'); if (changed) loadOffers({ force: true });
  });
  root.querySelector('#exp').onclick = () => {
    const blob = new Blob([JSON.stringify(S.state, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `smart-shopping-${new Date().toISOString().slice(0, 10)}.json` }); a.click();
  };
  root.querySelector('#imp').onchange = async (e) => {
    try { const d = JSON.parse(await e.target.files[0].text()); for (const k of ['lists', 'items', 'favorites', 'recurring', 'history', 'prices', 'manualOffers']) if (Array.isArray(d[k])) S.state[k] = d[k]; if (d.lists?.[0]) S.state.activeListId = d.lists[0].id; S.emit('import'); toast('Daten importiert'); }
    catch { toast('Datei konnte nicht gelesen werden'); }
  };
  root.querySelector('#wipe').onclick = async () => {
    if (!confirm('Wirklich alle lokalen Daten auf diesem Gerät löschen?')) return;
    indexedDB.deleteDatabase('smart-shopping'); localStorage.clear(); location.reload();
  };
}

function sources(root) {
  const s = S.state.settings;
  const st = offerState.status;
  root.innerHTML = `${back('Datenquellen & Backend')}
    <div class="banner info">${icon('info')}<p><strong>Woher kommen die Angebote?</strong>Du öffnest die Angebotsseite deines Marktes in Safari und tippst auf das Lesezeichen „SMART Import“. Die App übernimmt die Angebote und speichert sie auf Netlify – damit sind sie auf allen Geräten und für die Familie sichtbar. EDEKA blockiert automatische Server-Abrufe; das respektieren wir. Preise werden nie erfunden.</p>
    <a class="btn block" href="lesezeichen.html" style="margin-bottom:12px">${icon('link')}Lesezeichen einrichten</a></div>
    <div class="card">${st.map((x) => `<div class="kv"><span><strong>${esc(x.name)}</strong><br><small class="muted">${esc(x.message || '')}${x.fetchedAt ? ' · Stand ' + fmtDateTime(x.fetchedAt) : ''}</small></span>
      <span class="spill ${x.state === 'ok' ? 'ok' : x.state === 'cache' ? 'cache' : x.state === 'error' ? 'err' : 'off'}">${x.state === 'ok' ? x.count + ' aktiv' : x.state === 'off' ? 'nicht verbunden' : x.state === 'cache' ? 'Cache' : 'Fehler'}</span></div>`).join('')}</div>

    <div class="sec"><h2>Verbindungen</h2><span class="spill ${sync.status === 'online' ? 'ok' : sync.status === 'error' ? 'err' : 'off'}">${esc(sync.status)}</span></div>
    <form class="card form" id="sbf">
      <label class="field"><span>Projekt-URL</span><input name="supabaseUrl" value="${esc(s.supabaseUrl)}" placeholder="https://xxxx.supabase.co" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <label class="field"><span>Öffentlicher Schlüssel (anon / publishable)</span><input name="supabaseAnonKey" value="${esc(s.supabaseAnonKey)}" placeholder="eyJhbGciOi… oder sb_publishable_…" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <p class="small muted">Nur den öffentlichen Schlüssel eintragen – niemals den „service_role“/Secret-Key. Geheime Anbieter-API-Schlüssel liegen ausschließlich als Secret in der Edge Function.</p>
      <label class="field"><span>EDEKA-Markt-ID</span><input name="edekaMarketId" inputmode="numeric" value="${esc(s.edekaMarketId || '')}" placeholder="z. B. 213207"></label>
      <p class="small muted">Steht in der Adresse deines Marktes: edeka.de/maerkte/<strong>213207</strong>/</p>
      <label class="field"><span>Eigener Angebots-Endpunkt (optional)</span><input name="offerEndpoint" value="${esc(s.offerEndpoint)}" placeholder="Standard: /api/offers (Netlify)" autocapitalize="off" spellcheck="false"></label>
      <button class="btn">Speichern & verbinden</button>
    </form>
    <div class="sec"><h2>Selbst erfasste Angebote</h2><button class="link" data-act="capture-offer">+ Erfassen</button></div>
    ${S.state.manualOffers.length ? `<div class="items">${S.state.manualOffers.map((o) => `<div class="item">${marketBadge(o.marketId, 'sm')}<div class="main"><div class="iname">${esc(o.name)}</div><div class="imeta">${euro(o.price)} · bis ${fmtDate(o.validTo)}${new Date(o.validTo) < new Date(new Date().toDateString()) ? ' · abgelaufen' : ''}</div></div><button class="icon-btn" data-rmo="${o.id}" style="box-shadow:none" aria-label="Löschen">${icon('trash')}</button></div>`).join('')}</div>` : '<p class="small muted">Noch keine. Erfasse Angebote aus einem aktuellen Prospekt – sie stehen dann im Vergleich und auf den Angebotsseiten zur Verfügung.</p>'}`;
  root.querySelector('#sbf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    const url = f.supabaseUrl.value.trim().replace(/\/$/, '');
    if (url && !/^https:\/\/.+/.test(url)) return toast('Die URL muss mit https:// beginnen');
    if (f.edekaMarketId.value && !/^\d{4,8}$/.test(f.edekaMarketId.value.trim())) return toast('Die EDEKA-Markt-ID besteht nur aus Ziffern');
    if (/service_role|sb_secret_/.test(f.supabaseAnonKey.value)) return toast('Bitte NICHT den geheimen Schlüssel verwenden!');
    S.updateSettings({ supabaseUrl: url, supabaseAnonKey: f.supabaseAnonKey.value.trim(), offerEndpoint: f.offerEndpoint.value.trim(), edekaMarketId: f.edekaMarketId.value.replace(/\D/g, '') });
    toast('Gespeichert – verbinde …');
    await initSync(); await loadOffers({ force: true });
  });
  root.addEventListener('click', (e) => { const r = e.target.closest('[data-rmo]'); if (r) S.removeManualOffer(r.dataset.rmo); });
}

function about(root) {
  root.innerHTML = `${back('Über & Datenschutz')}
    <div class="card">
      <h2 style="font-size:20px">SMART SHOPPING ${APP_VERSION}</h2>
      <p class="muted" style="margin-top:6px">Intelligente Familien-Einkaufsliste mit Angeboten und Preisvergleich für Hamburg.</p>
      <div class="kv"><span>Datenspeicherung</span><span class="small">lokal auf dem Gerät (IndexedDB)</span></div>
      <div class="kv"><span>Familien-Sync</span><span class="small">Supabase (EU-Region empfohlen)</span></div>
      <div class="kv"><span>Karte & Filialen</span><span class="small">© OpenStreetMap-Mitwirkende</span></div>
      <div class="kv"><span>Tracking / Werbung</span><span class="small">keine</span></div>
    </div>
    <div class="card" style="margin-top:12px"><p class="small">Ohne Familienkonto verlassen deine Listen das Gerät nicht. Mit Konto werden Listen, Favoriten und Namen der Mitglieder in deinem Supabase-Projekt gespeichert; Zugriff haben nur Mitglieder deiner Familiengruppe (Row Level Security). Die PLZ wird nur an die konfigurierte Angebotsquelle übermittelt. Für die Routenplanung wird dein Standort nur nach Zustimmung und nur lokal sowie zur Filialsuche (OpenStreetMap) verwendet.</p></div>`;
}

const PAGES = { budget, history, favorites, recurring, notifications, settings, sources, about };
export { MARKETS, CATEGORIES, marketById, marketOptions };
