// Kleine Helfer ohne Abhängigkeiten
export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const euroFmt = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n == null || isNaN(n) ? '–' : euroFmt.format(n));

export const pct = (n) => (n == null || isNaN(n) ? '' : `−${Math.round(n)} %`);

export const fmtDate = (iso, opts = { day: '2-digit', month: '2-digit' }) => {
  if (!iso) return '–';
  const d = new Date(iso);
  return isNaN(d) ? '–' : d.toLocaleDateString('de-DE', opts);
};
export const fmtDateTime = (iso) => {
  if (!iso) return '–';
  const d = new Date(iso);
  return isNaN(d) ? '–' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
export const relTime = (iso) => {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  return `vor ${Math.floor(s / 86400)} Tg.`;
};

export const todayISO = () => new Date().toISOString().slice(0, 10);
export const endOfDay = (iso) => { const d = new Date(iso); d.setHours(23, 59, 59, 999); return d; };
export const isActive = (o, now = new Date()) =>
  (!o.validFrom || new Date(o.validFrom) <= endOfDay(now.toISOString())) && (!o.validTo || endOfDay(o.validTo) >= now);
export const daysLeft = (iso) => (iso ? Math.ceil((endOfDay(iso) - new Date()) / 86400000) : null);

export const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/ß/g, 'ss').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Einfache Ähnlichkeit für Produktsuche (Token-Überlappung)
export function matchScore(query, text) {
  const q = norm(query).split(' ').filter(Boolean);
  const t = norm(text);
  if (!q.length) return 0;
  let hit = 0;
  for (const w of q) if (t.includes(w)) hit += w.length > 3 ? 2 : 1;
  return hit / (q.length * 2);
}

export const debounce = (fn, ms = 200) => {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

export function haptic() { try { navigator.vibrate?.(8); } catch {} }

export const parseNum = (v) => {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
};
