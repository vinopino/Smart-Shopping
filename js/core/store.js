// Zentraler App-Zustand: lokal persistiert (IndexedDB), optional mit Supabase synchronisiert
import * as db from './db.js';
import { DEFAULT_SETTINGS, CATEGORY_HINTS } from './config.js';
import { uid, norm } from './util.js';

const KEY = 'state-v1';
const listeners = new Set();
let syncAdapter = null; // wird von sync/supabase.js gesetzt

export const state = {
  settings: { ...DEFAULT_SETTINGS },
  profile: { id: uid(), name: '' },
  lists: [],
  activeListId: null,
  items: [],
  favorites: [],
  favOffers: [],
  recurring: [],
  history: [],
  prices: [],
  manualOffers: [],
  notifications: [],
  family: null,
};

export async function load() {
  const saved = await db.get(KEY);
  if (saved) {
    Object.assign(state, saved);
    state.settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
  }
  if (!state.lists.length) {
    const l = { id: uid(), name: 'Wocheneinkauf', familyId: null, createdAt: new Date().toISOString() };
    state.lists.push(l);
    state.activeListId = l.id;
  }
  if (!state.lists.find((l) => l.id === state.activeListId)) state.activeListId = state.lists[0].id;
  await save();
}

let saveT;
export function save() {
  clearTimeout(saveT);
  return new Promise((res) => { saveT = setTimeout(async () => { await db.set(KEY, JSON.parse(JSON.stringify(state))); res(); }, 60); });
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit(reason = 'change') { save(); listeners.forEach((fn) => fn(reason)); }
export function setSyncAdapter(a) { syncAdapter = a; }
export const getSync = () => syncAdapter;

// ---------- Einstellungen ----------
export function updateSettings(patch) { Object.assign(state.settings, patch); if (patch.userName != null) state.profile.name = patch.userName; emit('settings'); }

// ---------- Listen ----------
export const activeList = () => state.lists.find((l) => l.id === state.activeListId);
export const itemsOf = (listId = state.activeListId) => state.items.filter((i) => i.listId === listId);
export const openItems = (listId) => itemsOf(listId).filter((i) => !i.done);

export function createList(name, familyId = null) {
  const l = { id: uid(), name: name || 'Neue Liste', familyId, createdAt: new Date().toISOString() };
  state.lists.push(l); state.activeListId = l.id; emit('lists');
  syncAdapter?.pushList?.(l);
  return l;
}
export function renameList(id, name) {
  const l = state.lists.find((x) => x.id === id); if (!l) return;
  l.name = name; emit('lists'); syncAdapter?.pushList?.(l);
}
export function deleteList(id) {
  if (state.lists.length <= 1) return false;
  const l = state.lists.find((x) => x.id === id);
  state.lists = state.lists.filter((x) => x.id !== id);
  state.items = state.items.filter((i) => i.listId !== id);
  if (state.activeListId === id) state.activeListId = state.lists[0].id;
  emit('lists'); if (l) syncAdapter?.deleteList?.(l);
  return true;
}
export function setActiveList(id) { state.activeListId = id; emit('lists'); }

// ---------- Artikel ----------
export function guessCategory(name) {
  const n = ' ' + norm(name) + ' ';
  for (const [cat, words] of Object.entries(CATEGORY_HINTS)) if (words.some((w) => n.includes(norm(w)))) return cat;
  return 'sonstiges';
}

export function addItem(data, listId = state.activeListId) {
  const existing = itemsOf(listId).find((i) => !i.done && norm(i.name) === norm(data.name) && (i.marketId || null) === (data.marketId || null));
  if (existing && !data.forceNew) {
    existing.qty = (Number(existing.qty) || 1) + (Number(data.qty) || 1);
    existing.updatedAt = new Date().toISOString();
    emit('items'); syncAdapter?.pushItem?.(existing);
    return existing;
  }
  const item = {
    id: uid(), listId,
    name: data.name.trim(),
    qty: Number(data.qty) || 1,
    unit: data.unit || 'Stück',
    category: data.category || guessCategory(data.name),
    marketId: data.marketId || null,
    note: data.note || '',
    price: data.price ?? null,           // bekannter Preis (aus echtem Angebot oder eigener Erfassung)
    priceSource: data.priceSource || null,
    offerRef: data.offerRef || null,      // { key, validTo, oldPrice, source }
    done: false,
    addedBy: state.profile.name || 'Ich',
    addedById: state.profile.id,
    addedAt: new Date().toISOString(),
    doneBy: null, doneAt: null,
    updatedAt: new Date().toISOString(),
  };
  state.items.push(item);
  emit('items'); syncAdapter?.pushItem?.(item);
  return item;
}

export function updateItem(id, patch) {
  const it = state.items.find((i) => i.id === id); if (!it) return;
  Object.assign(it, patch, { updatedAt: new Date().toISOString() });
  emit('items'); syncAdapter?.pushItem?.(it);
}

export function toggleItem(id, paidPrice) {
  const it = state.items.find((i) => i.id === id); if (!it) return;
  it.done = !it.done;
  it.doneBy = it.done ? (state.profile.name || 'Ich') : null;
  it.doneAt = it.done ? new Date().toISOString() : null;
  if (it.done && paidPrice != null) { it.price = paidPrice; it.priceSource = 'Eigener Kauf'; }
  it.updatedAt = new Date().toISOString();
  emit('items'); syncAdapter?.pushItem?.(it);
}

export function removeItem(id) {
  const it = state.items.find((i) => i.id === id);
  state.items = state.items.filter((i) => i.id !== id);
  emit('items'); if (it) syncAdapter?.deleteItem?.(it);
}

// Einkauf abschließen: erledigte Artikel → Verlauf + Preisbeobachtungen
export function finishShopping(listId = state.activeListId) {
  const done = itemsOf(listId).filter((i) => i.done);
  if (!done.length) return null;
  const entry = {
    id: uid(), date: new Date().toISOString(), listName: activeList()?.name,
    items: done.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, price: i.price, marketId: i.marketId, category: i.category, doneBy: i.doneBy })),
  };
  entry.total = entry.items.reduce((s, i) => s + (i.price != null ? i.price * (unitMultiplier(i)) : 0), 0);
  state.history.unshift(entry);
  for (const i of done) {
    if (i.price != null && i.marketId) recordPrice({ name: i.name, marketId: i.marketId, price: i.price, source: i.priceSource || 'Eigener Kauf' }, false);
    const rec = state.recurring.find((r) => norm(r.name) === norm(i.name));
    if (rec) rec.lastBought = entry.date;
  }
  state.items = state.items.filter((i) => !(i.listId === listId && i.done));
  emit('items');
  done.forEach((i) => syncAdapter?.deleteItem?.(i));
  return entry;
}

// Preis bezieht sich auf eine Packung/Stück; bei kg/Liter-Angaben mit Menge multiplizieren
export const unitMultiplier = (i) => Number(i.qty) || 1;

// ---------- Preise (nur echte Beobachtungen des Nutzers) ----------
export function recordPrice({ name, marketId, price, unitPrice = null, baseUnit = null, source = 'Eigene Erfassung' }, doEmit = true) {
  state.prices.unshift({ id: uid(), name, key: norm(name), marketId, price, unitPrice, baseUnit, source, date: new Date().toISOString() });
  state.prices = state.prices.slice(0, 2000);
  if (doEmit) emit('prices');
}

// ---------- Favoriten ----------
export function toggleFavorite(data) {
  const ex = state.favorites.find((f) => norm(f.name) === norm(data.name));
  if (ex) state.favorites = state.favorites.filter((f) => f !== ex);
  else state.favorites.push({ id: uid(), name: data.name, qty: data.qty || 1, unit: data.unit || 'Stück', category: data.category || guessCategory(data.name), marketId: data.marketId || null });
  emit('favorites'); syncAdapter?.pushFavorites?.();
  return !ex;
}
export const isFavorite = (name) => state.favorites.some((f) => norm(f.name) === norm(name));

export function toggleFavOffer(key) {
  state.favOffers = state.favOffers.includes(key) ? state.favOffers.filter((k) => k !== key) : [...state.favOffers, key];
  emit('favOffers');
}

// ---------- Wiederkehrend ----------
export function addRecurring(r) { state.recurring.push({ id: uid(), qty: 1, unit: 'Stück', intervalDays: 7, lastAdded: null, lastBought: null, ...r }); emit('recurring'); }
export function removeRecurring(id) { state.recurring = state.recurring.filter((r) => r.id !== id); emit('recurring'); }
export function dueRecurring() {
  const now = Date.now();
  return state.recurring.filter((r) => {
    const ref = Math.max(r.lastAdded ? Date.parse(r.lastAdded) : 0, r.lastBought ? Date.parse(r.lastBought) : 0);
    const onList = openItems().some((i) => norm(i.name) === norm(r.name));
    return !onList && (!ref || now - ref >= r.intervalDays * 86400000);
  });
}
export function addRecurringToList(ids) {
  for (const r of state.recurring.filter((x) => ids.includes(x.id))) {
    addItem({ name: r.name, qty: r.qty, unit: r.unit, category: r.category });
    r.lastAdded = new Date().toISOString();
  }
  emit('recurring');
}

// ---------- Benachrichtigungen ----------
export function notify(type, text, { system = true, dedupeKey = null } = {}) {
  if (dedupeKey && state.notifications.some((n) => n.dedupeKey === dedupeKey)) return;
  state.notifications.unshift({ id: uid(), type, text, date: new Date().toISOString(), read: false, dedupeKey });
  state.notifications = state.notifications.slice(0, 100);
  emit('notifications');
  if (system && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    navigator.serviceWorker?.ready.then((reg) => reg.showNotification('SMART SHOPPING', { body: text, icon: 'icons/icon-192.png', tag: dedupeKey || undefined })).catch(() => {});
  }
}
export const unreadCount = () => state.notifications.filter((n) => !n.read).length;
export function markAllRead() { state.notifications.forEach((n) => (n.read = true)); emit('notifications'); }

// ---------- Eigene Angebotserfassung (vom Nutzer aus echtem Prospekt übernommen) ----------
export function addManualOffer(o) {
  state.manualOffers.unshift({ ...o, id: uid(), createdAt: new Date().toISOString() });
  recordPrice({ name: o.name, marketId: o.marketId, price: o.price, unitPrice: o.unitPrice, baseUnit: o.baseUnit, source: 'Prospekt (selbst erfasst)' }, false);
  emit('offers');
}
export function replaceImportedOffers(marketId, offers) {
  state.manualOffers = state.manualOffers.filter((o) => !(o.imported && o.marketId === marketId))
    .concat(offers.map((o) => ({ ...o, id: uid(), imported: true, createdAt: new Date().toISOString() })));
  emit('offers');
}
export function removeManualOffer(id) { state.manualOffers = state.manualOffers.filter((o) => o.id !== id); emit('offers'); }

// Für Remote-Sync: Änderungen von anderen Geräten einspielen (ohne Rück-Push)
export function applyRemote(kind, rec, deleted = false) {
  if (kind === 'item') {
    const idx = state.items.findIndex((i) => i.id === rec.id);
    if (deleted) { if (idx >= 0) state.items.splice(idx, 1); }
    else if (idx >= 0) { if (!state.items[idx].updatedAt || rec.updatedAt >= state.items[idx].updatedAt) state.items[idx] = rec; }
    else state.items.push(rec);
  } else if (kind === 'list') {
    const idx = state.lists.findIndex((l) => l.id === rec.id);
    if (deleted) { if (idx >= 0) state.lists.splice(idx, 1); state.items = state.items.filter((i) => i.listId !== rec.id); }
    else if (idx >= 0) state.lists[idx] = { ...state.lists[idx], ...rec };
    else state.lists.push(rec);
    if (!state.lists.find((l) => l.id === state.activeListId) && state.lists[0]) state.activeListId = state.lists[0].id;
  }
  emit('remote');
}
