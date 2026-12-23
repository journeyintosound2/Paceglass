// Data model and persistence. Everything lives on the device in localStorage, and in the
// person's account as well when they're signed in (see js/sync.js for how copies are merged).
//
// state = {
//   version: 2,
//   savedAt: ms,              when this copy was last saved
//   settingsAt: ms,           when settings last changed (the newer settings win in a merge)
//   settings: { ... see defaultSettings },
//   days: { "YYYY-MM-DD": Day },
//   cleared: { "YYYY-MM-DD": ms }   days that were cleared, so a merge doesn't bring them back
// }
// Day = {
//   entries: [Entry], manual: number, note: string,
//   af: boolean,              the person said this day was alcohol-free
//   m: ms,                    when the day last changed
//   x: [entry ids],           drinks that were removed, so a merge doesn't bring them back
//   mood?: 1..5, crave?: 0..3 the daily check-in
//   cap?: number              "tonight I'll have no more than"
//   rode?: number             cravings ridden out with the timer
// }
// Entry = { id, t: ISO timestamp, label, std, presetId? }
//
// A day's total is the sum of its entries plus `manual`, the amount added or removed by hand
// in the calendar. A day only counts as alcohol-free when the person says so (`af`). A day with
// just a note or a check-in, or with no record at all, is "not filled in".

import { todayKey } from './dates.js';
import { roundStd } from './drinks.js';

export const STORAGE_KEY = 'paceglass:v1';
export const SCHEMA_VERSION = 2;

export function defaultSettings(now = new Date()) {
  return {
    goalMode: 'cutback', // 'cutback' | 'break' | 'stop'
    weeklyLimit: 10, // NHMRC guideline: no more than 10 a week
    dailyLimit: 4, // and no more than 4 on any one day
    afDaysPerWeek: 3,
    baselinePerWeek: 20, // what a typical week looked like before starting
    costPerDrink: 7, // AUD per standard drink, for "money not spent"
    startDate: todayKey(now),
    weekStartsOn: 1,
    reasons: '', // the user's own "why", shown back to them during cravings
    plan: null, // step-down plan, see js/plan.js
    breakDays: 30, // length of a "take a break"
    breakStart: null, // YYYY-MM-DD the break started
    reminderTime: '20:00',
    milestonesSeen: [],
    readsDone: [],
    onboarded: false,
  };
}

export function createState(now = new Date()) {
  return { version: SCHEMA_VERSION, settings: defaultSettings(now), days: {}, cleared: {} };
}

// ---------- persistence ----------

function safeStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** Storage key for one signed-in person, so two people sharing a device never see each other's log. */
export function userStorageKey(uid) {
  return `${STORAGE_KEY}:${uid}`;
}

export function hasStoredState(storage, key = STORAGE_KEY) {
  try {
    return Boolean(safeStorage(storage)?.getItem(key));
  } catch {
    return false;
  }
}

export function load(storage, now = new Date(), key = STORAGE_KEY) {
  const s = safeStorage(storage);
  try {
    const raw = s?.getItem(key);
    if (!raw) return createState(now);
    return migrate(JSON.parse(raw), now);
  } catch {
    return createState(now);
  }
}

/** Save locally. `touch` stamps savedAt. */
export function save(state, storage, key = STORAGE_KEY, { touch = true } = {}) {
  const s = safeStorage(storage);
  if (touch) state.savedAt = Date.now();
  try {
    s?.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function removeStored(storage, key) {
  try {
    safeStorage(storage)?.removeItem(key);
  } catch { /* ignore */ }
}

/** Kept for older callers: which of two whole copies was saved most recently. */
export function newerCopy(localSavedAt, remoteSavedAt) {
  const l = Number(localSavedAt) || 0;
  const r = Number(remoteSavedAt) || 0;
  if (l === r) return 'same';
  return l > r ? 'local' : 'remote';
}

export function hasAnyData(state) {
  return Boolean(state && (Object.keys(state.days || {}).length || state.settings?.onboarded));
}

const int = (v, lo, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};

export function migrate(data, now = new Date()) {
  if (!data || typeof data !== 'object' || typeof data.days !== 'object' || !data.days) {
    throw new Error('This file is not a Paceglass backup.');
  }
  const fromV1 = !(Number(data.version) >= 2);
  const state = createState(now);
  state.settings = { ...state.settings, ...(data.settings || {}) };
  if (!Array.isArray(state.settings.milestonesSeen)) state.settings.milestonesSeen = [];
  if (!Array.isArray(state.settings.readsDone)) state.settings.readsDone = [];
  if (Number.isFinite(Number(data.savedAt))) state.savedAt = Number(data.savedAt);
  if (Number.isFinite(Number(data.settingsAt))) state.settingsAt = Number(data.settingsAt);
  if (data.cleared && typeof data.cleared === 'object') {
    for (const [k, v] of Object.entries(data.cleared)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(Number(v))) state.cleared[k] = Number(v);
    }
  }
  for (const [key, day] of Object.entries(data.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !day) continue;
    const d = {
      entries: Array.isArray(day.entries)
        ? day.entries
            .filter((e) => e && Number.isFinite(Number(e.std)))
            .map((e) => ({ ...e, std: roundStd(Number(e.std)) }))
        : [],
      manual: Number.isFinite(Number(day.manual)) ? roundStd(Number(day.manual)) : 0,
      note: typeof day.note === 'string' ? day.note : '',
      af: false,
    };
    // Before version 2 every saved day with a total of zero counted as alcohol-free.
    d.af = fromV1 ? dayTotal(d) === 0 : day.af === true;
    if (Number.isFinite(Number(day.m))) d.m = Number(day.m);
    if (Array.isArray(day.x) && day.x.length) d.x = day.x.filter((id) => typeof id === 'string').slice(-300);
    const mood = int(day.mood, 1, 5); if (mood) d.mood = mood;
    const crave = int(day.crave, 0, 3); if (crave !== undefined) d.crave = crave;
    const rode = int(day.rode, 1, 999); if (rode) d.rode = rode;
    if (Number.isFinite(Number(day.cap)) && Number(day.cap) > 0) d.cap = roundStd(Number(day.cap));
    state.days[key] = d;
  }
  return state;
}

export function exportJSON(state) {
  return JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
}

export function importJSON(text, now = new Date()) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Paceglass backup.');
  }
  return migrate(data, now);
}

// ---------- reading ----------

export function getDay(state, key) {
  return state.days[key] || null;
}

export function sumEntries(day) {
  return day ? day.entries.reduce((n, e) => n + e.std, 0) : 0;
}

export function dayTotal(day) {
  if (!day) return 0;
  return Math.max(0, roundStd(sumEntries(day) + (day.manual || 0)));
}

/** Filled in: either drinks were recorded, or the person marked the day alcohol-free. */
export function isLogged(day) {
  return !!day && (dayTotal(day) > 0 || day.af === true);
}

export function isAlcoholFree(day) {
  return !!day && day.af === true && dayTotal(day) === 0;
}

/** Nothing worth keeping: no drinks, not marked alcohol-free, no note, check-in or plan. */
export function isEmptyDay(day) {
  return !day || (!day.entries.length && !day.manual && !day.af && !day.note
    && day.mood == null && day.crave == null && day.cap == null && !day.rode);
}

// ---------- writing (mutate and return state) ----------

function touchDay(day, now = new Date()) {
  day.m = now.getTime();
  return day;
}

function ensureDay(state, key, now = new Date()) {
  if (!state.days[key]) state.days[key] = { entries: [], manual: 0, note: '', af: false };
  return touchDay(state.days[key], now);
}

let idCounter = 0;
function newId(now) {
  idCounter = (idCounter + 1) % 1000;
  const rand = Math.floor(Math.random() * 1296).toString(36);
  return `${now.getTime().toString(36)}${idCounter.toString(36)}${rand}`;
}

export function addEntry(state, key, { label, std, presetId }, now = new Date()) {
  const day = ensureDay(state, key);
  const entry = { id: newId(now), t: now.toISOString(), label, std: roundStd(std) };
  if (presetId) entry.presetId = presetId;
  day.entries.push(entry);
  day.af = false;
  return entry;
}

export function removeEntry(state, key, id) {
  const day = state.days[key];
  if (!day) return null;
  const i = day.entries.findIndex((e) => e.id === id);
  if (i === -1) return null;
  const [removed] = day.entries.splice(i, 1);
  day.x = [...(day.x || []), id].slice(-300);
  touchDay(day);
  return removed;
}

/** Put back a drink that was just removed (the Undo button). */
export function restoreEntry(state, key, entry) {
  const day = ensureDay(state, key);
  if (day.x) day.x = day.x.filter((id) => id !== entry.id);
  if (!day.entries.some((e) => e.id === entry.id)) day.entries.push(entry);
  day.entries.sort((a, b) => a.t.localeCompare(b.t));
  day.af = false;
  return day;
}

/** Set a day's total from the calendar. Logged drinks are kept; the difference goes in `manual`. */
export function setDayTotal(state, key, total) {
  const day = ensureDay(state, key);
  const t = Math.max(0, roundStd(Number(total) || 0));
  day.manual = roundStd(t - sumEntries(day));
  day.af = t === 0; // typing 0 is saying "none that day"
  return day;
}

export function markAlcoholFree(state, key) {
  const day = ensureDay(state, key);
  if (day.entries.length) day.x = [...(day.x || []), ...day.entries.map((e) => e.id)].slice(-300);
  day.entries = [];
  day.manual = 0;
  day.af = true;
  return day;
}

export function setNote(state, key, note) {
  ensureDay(state, key).note = String(note || '').slice(0, 500);
}

/** The daily check-in. mood 1..5, crave 0..3; pass null to clear one. */
export function setCheckin(state, key, { mood, crave } = {}) {
  const day = ensureDay(state, key);
  if (mood !== undefined) { if (mood == null) delete day.mood; else day.mood = Math.max(1, Math.min(5, Math.round(mood))); }
  if (crave !== undefined) { if (crave == null) delete day.crave; else day.crave = Math.max(0, Math.min(3, Math.round(crave))); }
  return day;
}

/** "Tonight I'll have no more than n." Pass 0 or null to clear. */
export function setCap(state, key, cap) {
  const day = ensureDay(state, key);
  const n = roundStd(Number(cap) || 0);
  if (n > 0) day.cap = n; else delete day.cap;
  return day;
}

export function addCravingRidden(state, key) {
  const day = ensureDay(state, key);
  day.rode = (day.rode || 0) + 1;
  return day;
}

export function clearDay(state, key, now = new Date()) {
  delete state.days[key];
  state.cleared = { ...(state.cleared || {}), [key]: now.getTime() };
}

/** Drop a day that has nothing left in it (for example after undoing its only drink). */
export function pruneDay(state, key) {
  if (state.days[key] && isEmptyDay(state.days[key])) clearDay(state, key);
}

export function updateSettings(state, patch, now = new Date()) {
  state.settings = { ...state.settings, ...patch };
  state.settingsAt = now.getTime();
  return state.settings;
}

/**
 * Start again from nothing. Every day is recorded as cleared, so when this copy is merged
 * with the account's copy the old days don't come back.
 */
export function wipedState(state, now = new Date()) {
  const fresh = createState(now);
  const t = now.getTime();
  fresh.cleared = { ...(state.cleared || {}) };
  for (const k of Object.keys(state.days || {})) fresh.cleared[k] = t;
  fresh.settingsAt = t;
  return fresh;
}

/**
 * Replace the current log with a restored backup. The backup's days are stamped as just
 * changed and days missing from it are recorded as cleared, so a later merge with the
 * account's copy keeps the backup rather than quietly undoing the restore.
 */
export function replacedState(current, imported, now = new Date()) {
  const t = now.getTime();
  const next = imported;
  next.cleared = { ...(current.cleared || {}), ...(imported.cleared || {}) };
  for (const k of Object.keys(current.days || {})) if (!next.days[k]) next.cleared[k] = t;
  for (const k of Object.keys(next.days)) { next.days[k].m = t; delete next.cleared[k]; }
  next.settingsAt = t;
  return next;
}
