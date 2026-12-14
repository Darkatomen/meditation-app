// Nastavení a historie se ukládají jen lokálně v telefonu (localStorage).

const SETTINGS_KEY = 'ticho.settings';
const HISTORY_KEY = 'ticho.history';

export const DEFAULTS = {
  minutes: 20,
  prep: 10, // s
  sound: 'bowl',
  volume: 60, // %
  fadeIn: 10, // s
  length: 15, // s
};

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* plné úložiště */ }
}

export function loadHistory() {
  try {
    const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(h) ? h : [];
  } catch {
    return [];
  }
}

function saveHistory(h) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch { /* plné úložiště */ }
}

/** Vloží nebo aktualizuje záznam (podle id). Mutuje předané pole. */
export function upsert(history, rec) {
  const i = history.findIndex((r) => r.id === rec.id);
  if (i >= 0) history[i] = { ...rec };
  else history.push({ ...rec });
  saveHistory(history);
}

export function remove(history, id) {
  const i = history.findIndex((r) => r.id === id);
  if (i >= 0) history.splice(i, 1);
  saveHistory(history);
}

export function clear(history) {
  history.length = 0;
  saveHistory(history);
}

export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function stats(history, now = Date.now()) {
  let totalSec = 0;
  let todaySec = 0;
  let weekSec = 0;
  const days = new Set();
  const today = dayKey(now);
  const weekAgo = now - 7 * 864e5;
  for (const r of history) {
    totalSec += r.actualSec;
    if (dayKey(r.startedAt) === today) todaySec += r.actualSec;
    if (r.startedAt >= weekAgo) weekSec += r.actualSec;
    days.add(dayKey(r.startedAt));
  }
  // série: po sobě jdoucí dny s meditací, končící dnes (nebo včera)
  let streak = 0;
  const d = new Date(now);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return { count: history.length, totalSec, todaySec, weekSec, streak };
}
