// Familien-Synchronisierung über Supabase (Auth, Familiengruppen, geteilte Listen, Echtzeit)
// Im Frontend steht nur der öffentliche "anon/publishable"-Schlüssel. Zugriffsschutz erfolgt über Row Level Security.
import * as S from '../core/store.js';
import * as db from '../core/db.js';

const SB_CDN = 'https://esm.sh/@supabase/supabase-js@2.49.4';
let sb = null, user = null, channel = null, booted = false;
let outbox = [];

export const sync = { status: 'off', message: 'Nicht eingerichtet', email: null, members: [] };
const setStatus = (status, message = '') => { sync.status = status; sync.message = message; S.emit('sync'); };

// ---------- Mapping ----------
const toItemRow = (i, familyId) => ({
  id: i.id, list_id: i.listId, family_id: familyId, name: i.name, qty: i.qty, unit: i.unit, category: i.category,
  market_id: i.marketId, note: i.note, price: i.price, price_source: i.priceSource, offer_ref: i.offerRef,
  done: i.done, added_by: i.addedBy, added_by_id: i.addedById, added_at: i.addedAt, done_by: i.doneBy, done_at: i.doneAt, updated_at: i.updatedAt,
});
const fromItemRow = (r) => ({
  id: r.id, listId: r.list_id, name: r.name, qty: Number(r.qty), unit: r.unit, category: r.category, marketId: r.market_id,
  note: r.note || '', price: r.price != null ? Number(r.price) : null, priceSource: r.price_source, offerRef: r.offer_ref,
  done: r.done, addedBy: r.added_by, addedById: r.added_by_id, addedAt: r.added_at, doneBy: r.done_by, doneAt: r.done_at, updatedAt: r.updated_at,
});
const fromListRow = (r) => ({ id: r.id, name: r.name, familyId: r.family_id, createdAt: r.created_at });
const familyIdOfList = (listId) => S.state.lists.find((l) => l.id === listId)?.familyId || null;

// ---------- Boot ----------
export async function initSync() {
  outbox = await db.get('outbox', []);
  const { supabaseUrl: url, supabaseAnonKey: key } = S.state.settings;
  if (!url || !key) { S.setSyncAdapter(localAdapter); return setStatus('off', 'Supabase ist nicht eingerichtet – die App läuft im lokalen Modus.'); }
  try {
    const mod = await import(/* @vite-ignore */ SB_CDN);
    sb = mod.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  } catch {
    S.setSyncAdapter(localAdapter);
    return setStatus('offline', 'Synchronisierung nicht erreichbar (offline?). Änderungen werden lokal gespeichert.');
  }
  S.setSyncAdapter(adapter);
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  if (!booted) {
    booted = true;
    sb.auth.onAuthStateChange((_e, session) => {
      const prev = user?.id; user = session?.user || null;
      if (user?.id !== prev) afterAuth();
    });
    window.addEventListener('online', () => flush().then(pull));
  }
  await afterAuth();
}

async function afterAuth() {
  if (!user) { S.state.family = null; S.emit('family'); return setStatus('ready', 'Bitte anmelden, um die Familienfunktion zu nutzen.'); }
  sync.email = user.email;
  S.state.profile.id = user.id;
  try {
    await loadFamily();
    await flush();
    await pull();
    subscribe();
    setStatus('online', S.state.family ? 'Echtzeit-Synchronisierung aktiv' : 'Angemeldet');
  } catch (e) { setStatus('error', e.message); }
}

// ---------- Auth (E-Mail-Code – funktioniert auch in der installierten iPhone-App) ----------
export async function sendCode(email) {
  if (!sb) throw new Error('Supabase ist nicht eingerichtet');
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
}
export async function verifyCode(email, token) {
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}
export async function signOut() { await sb?.auth.signOut(); user = null; S.state.family = null; S.emit('family'); setStatus('ready', 'Abgemeldet'); }

// ---------- Familie ----------
async function loadFamily() {
  const { data, error } = await sb.from('family_members').select('family_id, role, display_name, families(name)').eq('user_id', user.id).limit(1);
  if (error) throw error;
  const row = data?.[0];
  if (!row) { S.state.family = null; sync.members = []; S.emit('family'); return; }
  S.state.family = { id: row.family_id, name: row.families?.name || 'Familie', role: row.role };
  const mem = await sb.from('family_members').select('user_id, display_name, role, joined_at').eq('family_id', row.family_id).order('joined_at');
  sync.members = mem.data || [];
  S.emit('family');
}

export async function createFamily(name) {
  const { data, error } = await sb.rpc('create_family', { p_name: name, p_display_name: S.state.profile.name || user.email.split('@')[0] });
  if (error) throw error;
  await loadFamily();
  // aktive Liste automatisch teilen
  const l = S.activeList(); if (l && !l.familyId) await shareList(l);
  subscribe(); setStatus('online', 'Echtzeit-Synchronisierung aktiv');
  return data;
}

export async function createInviteLink() {
  const { data, error } = await sb.rpc('create_invite');
  if (error) throw error;
  const cfg = btoa(unescape(encodeURIComponent(S.state.settings.supabaseUrl + '|' + S.state.settings.supabaseAnonKey)));
  return `${location.origin}${location.pathname}#/join/${data}?s=${encodeURIComponent(cfg)}`;
}

export async function joinFamily(token) {
  const { error } = await sb.rpc('join_family', { p_token: token, p_display_name: S.state.profile.name || user.email.split('@')[0] });
  if (error) throw error;
  await loadFamily(); await pull(); subscribe();
  setStatus('online', 'Echtzeit-Synchronisierung aktiv');
}

export async function leaveFamily() {
  const fid = S.state.family?.id; if (!fid) return;
  const { error } = await sb.from('family_members').delete().eq('family_id', fid).eq('user_id', user.id);
  if (error) throw error;
  S.state.lists.forEach((l) => { if (l.familyId === fid) l.familyId = null; });
  S.state.family = null; sync.members = [];
  if (channel) { sb.removeChannel(channel); channel = null; }
  S.emit('family');
}

export async function shareList(list) {
  if (!S.state.family) throw new Error('Keine Familie vorhanden');
  list.familyId = S.state.family.id; S.emit('lists');
  await adapter.pushList(list);
  for (const i of S.itemsOf(list.id)) await adapter.pushItem(i);
}

// ---------- Pull & Realtime ----------
async function pull() {
  const fid = S.state.family?.id; if (!fid || !sb) return;
  const [ls, its, favs] = await Promise.all([
    sb.from('lists').select('*').eq('family_id', fid),
    sb.from('list_items').select('*').eq('family_id', fid),
    sb.from('family_favorites').select('*').eq('family_id', fid),
  ]);
  if (ls.error) throw ls.error;
  const remoteLists = (ls.data || []).map(fromListRow);
  const remoteIds = new Set(remoteLists.map((l) => l.id));
  // geteilte Listen, die remote nicht mehr existieren, lokal entfernen
  S.state.lists = S.state.lists.filter((l) => !l.familyId || remoteIds.has(l.id));
  for (const rl of remoteLists) { const ex = S.state.lists.find((l) => l.id === rl.id); if (ex) Object.assign(ex, rl); else S.state.lists.push(rl); }
  const pending = new Set(outbox.map((o) => o.rec.id));
  S.state.items = S.state.items.filter((i) => !remoteIds.has(i.listId) || pending.has(i.id)).concat((its.data || []).map(fromItemRow).filter((i) => !pending.has(i.id)));
  if (!favs.error && favs.data) {
    const local = new Map(S.state.favorites.map((f) => [f.id, f]));
    for (const r of favs.data) local.set(r.id, { id: r.id, name: r.name, qty: Number(r.qty), unit: r.unit, category: r.category, marketId: r.market_id });
    S.state.favorites = [...local.values()];
  }
  if (!S.state.lists.find((l) => l.id === S.state.activeListId)) S.state.activeListId = S.state.lists[0]?.id;
  S.emit('remote');
}

function subscribe() {
  const fid = S.state.family?.id; if (!fid || !sb) return;
  if (channel) sb.removeChannel(channel);
  channel = sb.channel('family-' + fid)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'list_items', filter: `family_id=eq.${fid}` }, (p) => onItem(p, 'insert'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'list_items', filter: `family_id=eq.${fid}` }, (p) => onItem(p, 'update'))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'list_items' }, (p) => { if (p.old?.id) S.applyRemote('item', { id: p.old.id }, true); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lists', filter: `family_id=eq.${fid}` }, (p) => {
      if (p.eventType === 'DELETE') S.applyRemote('list', { id: p.old.id }, true); else S.applyRemote('list', fromListRow(p.new));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'family_favorites', filter: `family_id=eq.${fid}` }, () => pull())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'family_members', filter: `family_id=eq.${fid}` }, () => loadFamily())
    .subscribe((st) => {
      if (st === 'SUBSCRIBED') setStatus('online', 'Echtzeit-Synchronisierung aktiv');
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setStatus('error', 'Echtzeitverbindung unterbrochen – wird erneut versucht');
    });
}

function onItem(p, kind) {
  const it = fromItemRow(p.new);
  const before = S.state.items.find((i) => i.id === it.id);
  S.applyRemote('item', it);
  const mine = it.addedById === S.state.profile.id && kind === 'insert';
  if (!S.state.settings.notifyList || mine) return;
  if (kind === 'insert' && !before) S.notify('list', `${it.addedBy || 'Jemand'} hat „${it.name}“ zur Liste hinzugefügt`);
  else if (kind === 'update' && before && !before.done && it.done && it.doneBy !== S.state.profile.name) S.notify('list', `${it.doneBy || 'Jemand'} hat „${it.name}“ gekauft`);
}

// ---------- Outbox (offline-fähig) ----------
async function queue(op) {
  outbox = outbox.filter((o) => !(o.rec.id === op.rec.id && o.table === op.table));
  outbox.push(op); await db.set('outbox', outbox);
  return flush();
}
async function flush() {
  if (!sb || !user || !navigator.onLine) return;
  const rest = [];
  for (const op of outbox) {
    try {
      const q = sb.from(op.table);
      const { error } = op.type === 'delete' ? await q.delete().eq('id', op.rec.id) : await q.upsert(op.rec);
      if (error) throw error;
    } catch (e) { rest.push(op); console.warn('Sync fehlgeschlagen', e); }
  }
  outbox = rest; await db.set('outbox', outbox);
  if (rest.length) setStatus('error', `${rest.length} Änderung(en) warten auf Synchronisierung`);
}

const adapter = {
  pushItem(i) { const fid = familyIdOfList(i.listId); if (fid) return queue({ table: 'list_items', type: 'upsert', rec: toItemRow(i, fid) }); },
  deleteItem(i) { if (familyIdOfList(i.listId) || S.state.family) return queue({ table: 'list_items', type: 'delete', rec: { id: i.id } }); },
  pushList(l) { if (l.familyId) return queue({ table: 'lists', type: 'upsert', rec: { id: l.id, family_id: l.familyId, name: l.name } }); },
  deleteList(l) { if (l.familyId) return queue({ table: 'lists', type: 'delete', rec: { id: l.id } }); },
  async pushFavorites() {
    const fid = S.state.family?.id; if (!fid || !sb || !user) return;
    const rows = S.state.favorites.map((f) => ({ id: f.id, family_id: fid, name: f.name, qty: f.qty, unit: f.unit, category: f.category, market_id: f.marketId }));
    const ids = rows.map((r) => r.id);
    let del = sb.from('family_favorites').delete().eq('family_id', fid);
    if (ids.length) del = del.not('id', 'in', `(${ids.join(',')})`);
    await del;
    if (rows.length) await sb.from('family_favorites').upsert(rows);
  },
  shareList,
};
const localAdapter = { shareList: async () => { throw new Error('Familienfunktion ist nicht eingerichtet'); } };

export const isConfigured = () => !!sb;
export const currentUser = () => user;
