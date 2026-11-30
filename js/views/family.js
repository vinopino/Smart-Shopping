import * as S from '../core/store.js';
import { esc, fmtDate } from '../core/util.js';
import { icon, toast, empty } from '../ui/components.js';
import * as Sync from '../sync/supabase.js';

let pendingEmail = '';

export function render(root, params) {
  const st = Sync.sync;
  const fam = S.state.family;
  const joinToken = params[0] === 'join' ? params[1] : null;
  const pill = { online: 'ok', ready: 'off', off: 'off', error: 'err', offline: 'cache' }[st.status] || 'off';

  let body = '';
  if (st.status === 'off') {
    body = `<div class="card">
      ${empty('users', 'Familienfunktion einrichten', 'Für gemeinsame Listen und Echtzeit-Synchronisierung wird ein kostenloses Supabase-Projekt benötigt. Bis dahin funktioniert die App vollständig lokal auf diesem Gerät.',
      '<a class="btn" href="#/more/sources">Supabase verbinden</a>')}</div>`;
  } else if (!Sync.currentUser()) {
    body = `<div class="card form">
      <h2 style="font-size:19px">Anmelden</h2>
      <p class="small muted">Du erhältst einen 6-stelligen Code per E-Mail. Das funktioniert auch in der auf dem Home-Bildschirm installierten App.</p>
      <label class="field"><span>E-Mail</span><input id="em" type="email" inputmode="email" autocomplete="email" value="${esc(pendingEmail)}" placeholder="name@beispiel.de"></label>
      <button class="btn" id="sendc">Code senden</button>
      <div id="codebox" class="${pendingEmail ? '' : 'hidden'} form">
        <label class="field"><span>Code aus der E-Mail</span><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456"></label>
        <button class="btn save" id="verify">Anmelden</button>
      </div>
      ${joinToken ? '<div class="banner info small">' + icon('link') + '<p>Melde dich an, um der Familie beizutreten.</p></div>' : ''}
    </div>`;
  } else if (!fam) {
    body = `
      ${joinToken ? `<div class="card form"><h2 style="font-size:19px">Einladung annehmen</h2><p class="small muted">Du wurdest in eine Familiengruppe eingeladen.</p><button class="btn save" id="join">${icon('users')}Familie beitreten</button></div>` : ''}
      <div class="card form" style="margin-top:12px">
        <h2 style="font-size:19px">Familie erstellen</h2>
        <label class="field"><span>Name der Familie</span><input id="fname" placeholder="z. B. Familie Müller"></label>
        <button class="btn" id="fcreate">${icon('plus')}Familiengruppe erstellen</button>
        <p class="small muted">Du kannst danach Mitglieder per Einladungslink hinzufügen.</p>
      </div>`;
  } else {
    const shared = S.state.lists.filter((l) => l.familyId === fam.id);
    const unshared = S.state.lists.filter((l) => !l.familyId);
    body = `
      <div class="card">
        <div style="display:flex;align-items:center;gap:12px"><div class="avatar">${esc(fam.name[0] || 'F')}</div>
          <div style="flex:1"><h2 style="font-size:20px">${esc(fam.name)}</h2><div class="small muted">${st.members.length} Mitglied${st.members.length === 1 ? '' : 'er'} · du bist ${fam.role === 'owner' ? 'Ersteller:in' : 'Mitglied'}</div></div></div>
        <div style="margin-top:14px">${st.members.map((m) => `<div class="kv"><span style="display:flex;gap:10px;align-items:center"><span class="avatar sm">${esc((m.display_name || '?')[0])}</span>${esc(m.display_name || 'Mitglied')}${m.user_id === Sync.currentUser().id ? ' (du)' : ''}</span><span class="muted small">seit ${fmtDate(m.joined_at)}</span></div>`).join('')}</div>
        <button class="btn block" id="invite" style="margin-top:12px">${icon('share')}Mitglied einladen</button>
      </div>
      <div class="sec"><h2>Gemeinsame Listen</h2></div>
      <div class="menu">
        ${shared.map((l) => `<a href="#/list" data-open="${l.id}"><span class="mic">${icon('list')}</span><span class="t">${esc(l.name)}<small>${S.openItems(l.id).length} offen</small></span>${icon('chevron', 'chev')}</a>`).join('') || '<div class="mi muted">Noch keine Liste geteilt</div>'}
      </div>
      ${unshared.length ? `<div class="sec"><h2>Liste teilen</h2></div><div class="menu">${unshared.map((l) => `<button class="mi" data-share="${l.id}"><span class="mic">${icon('share')}</span><span class="t">${esc(l.name)}<small>Für alle Familienmitglieder freigeben</small></span></button>`).join('')}</div>` : ''}
      <button class="btn ghost block" id="newshared" style="margin-top:12px">${icon('plus')}Neue gemeinsame Liste</button>
      <button class="btn ghost danger block" id="leave" style="margin-top:10px">Familie verlassen</button>`;
  }

  root.innerHTML = `
    <h1 class="page-title">Familie</h1>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><span class="spill ${pill}">${esc(st.message)}</span>${Sync.currentUser() ? `<span class="small muted">${esc(st.email || '')}</span> <button class="small" id="logout" style="color:var(--forest-3);font-weight:600">Abmelden</button>` : ''}</div>
    ${body}`;

  const $ = (s) => root.querySelector(s);
  const run = async (btn, fn, ok) => { btn.disabled = true; try { await fn(); if (ok) toast(ok); } catch (e) { toast(e.message || 'Fehler'); } finally { btn.disabled = false; } };
  $('#sendc')?.addEventListener('click', (e) => run(e.target, async () => {
    const em = $('#em').value.trim(); if (!em.includes('@')) throw new Error('Bitte gültige E-Mail eingeben');
    await Sync.sendCode(em); pendingEmail = em; $('#codebox').classList.remove('hidden'); $('#code').focus();
  }, 'Code wurde gesendet'));
  $('#verify')?.addEventListener('click', (e) => run(e.target, () => Sync.verifyCode(pendingEmail, $('#code').value.trim()), 'Angemeldet'));
  $('#fcreate')?.addEventListener('click', (e) => run(e.target, () => Sync.createFamily($('#fname').value.trim() || 'Meine Familie'), 'Familie erstellt'));
  $('#join')?.addEventListener('click', (e) => run(e.target, async () => { await Sync.joinFamily(joinToken); location.hash = '#/family'; }, 'Willkommen in der Familie!'));
  $('#logout')?.addEventListener('click', () => Sync.signOut());
  $('#leave')?.addEventListener('click', (e) => { if (confirm('Familie wirklich verlassen? Geteilte Listen bleiben als lokale Kopie erhalten.')) run(e.target, () => Sync.leaveFamily(), 'Familie verlassen'); });
  $('#newshared')?.addEventListener('click', async () => { const n = prompt('Name der gemeinsamen Liste', 'Familieneinkauf'); if (!n) return; const l = S.createList(n, null); try { await Sync.shareList(l); toast('Gemeinsame Liste erstellt'); } catch (er) { toast(er.message); } });
  $('#invite')?.addEventListener('click', (e) => run(e.target, async () => {
    const link = await Sync.createInviteLink();
    if (navigator.share) { try { await navigator.share({ title: 'SMART SHOPPING', text: `Tritt unserer Familie „${fam.name}“ bei SMART SHOPPING bei:`, url: link }); return; } catch (er) { if (er.name === 'AbortError') return; } }
    await navigator.clipboard?.writeText(link); toast('Einladungslink kopiert (7 Tage gültig)');
  }));
  root.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => run(b, () => Sync.shareList(S.state.lists.find((l) => l.id === b.dataset.share)), 'Liste geteilt')));
  root.querySelectorAll('[data-open]').forEach((a) => a.addEventListener('click', () => S.setActiveList(a.dataset.open)));
}
