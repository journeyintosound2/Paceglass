// Merging two copies of a log, and one round of syncing with the person's account.
//
// Copies are merged day by day rather than "newest whole copy wins", so signing in after using
// Paceglass without an account, or using two devices, never replaces one log with the other:
//   - a day that exists in only one copy is kept
//   - when both copies have a day, drinks are combined (minus any that were removed), and the
//     rest of the day (note, check-in, alcohol-free mark) comes from whichever changed last
//   - a cleared day stays cleared unless the other copy changed it afterwards
//   - settings come from whichever copy changed them last
//
// Pure functions plus one async helper that takes its backend as an argument, so all of it can
// be tested in Node without Firebase.

const clone = (x) => JSON.parse(JSON.stringify(x));

function dayStamp(day, state) {
  return Number(day?.m) || Number(state?.savedAt) || 0;
}

function mergeDay(a, b, aStamp, bStamp) {
  const aNewer = aStamp >= bStamp;
  const newer = clone(aNewer ? a : b);
  const older = aNewer ? b : a;
  const removed = new Set([...(a.x || []), ...(b.x || [])]);
  // A total typed in by hand describes the whole day, so that copy's drinks stand as they are.
  // Otherwise combine the drinks from both copies.
  if (!newer.manual) {
    const byId = new Map();
    for (const e of older.entries || []) byId.set(e.id, e);
    for (const e of newer.entries || []) byId.set(e.id, e);
    newer.entries = [...byId.values()];
  }
  newer.entries = (newer.entries || []).filter((e) => !removed.has(e.id)).sort((p, q) => String(p.t).localeCompare(String(q.t)));
  if (removed.size) newer.x = [...removed].slice(-300);
  if (newer.entries.length || newer.manual > 0) newer.af = false;
  newer.rode = Math.max(a.rode || 0, b.rode || 0) || undefined;
  if (newer.rode === undefined) delete newer.rode;
  newer.m = Math.max(aStamp, bStamp);
  return newer;
}

/**
 * Merge two copies into a new one. Neither input is changed.
 * @param {object} a
 * @param {object} b
 * @param {object} [o]
 * @param {'newer'|'a'|'b'} [o.settings='newer'] whose settings to keep
 */
export function mergeStates(a, b, { settings = 'newer' } = {}) {
  if (!a) return clone(b);
  if (!b) return clone(a);
  const out = { version: Math.max(a.version || 1, b.version || 1), days: {}, cleared: {} };

  const aSet = Number(a.settingsAt) || Number(a.savedAt) || 0;
  const bSet = Number(b.settingsAt) || Number(b.savedAt) || 0;
  const useA = settings === 'a' || (settings === 'newer' && aSet >= bSet);
  out.settings = clone(useA ? a.settings : b.settings);
  out.settingsAt = useA ? aSet : bSet;
  // Things that only ever grow are combined, so a milestone isn't celebrated twice.
  for (const k of ['milestonesSeen', 'readsDone']) {
    out.settings[k] = [...new Set([...(a.settings?.[k] || []), ...(b.settings?.[k] || [])])];
  }

  for (const src of [a.cleared || {}, b.cleared || {}]) {
    for (const [k, t] of Object.entries(src)) out.cleared[k] = Math.max(out.cleared[k] || 0, Number(t) || 0);
  }

  const keys = new Set([...Object.keys(a.days || {}), ...Object.keys(b.days || {})]);
  for (const k of keys) {
    const clearedAt = out.cleared[k] || 0;
    let da = a.days?.[k], db = b.days?.[k];
    const sa = dayStamp(da, a), sb = dayStamp(db, b);
    if (da && clearedAt && sa <= clearedAt) da = null;
    if (db && clearedAt && sb <= clearedAt) db = null;
    if (da && db) out.days[k] = mergeDay(da, db, sa, sb);
    else if (da || db) {
      out.days[k] = clone(da || db);
      out.days[k].m = da ? sa : sb;
    }
    if (out.days[k]) delete out.cleared[k];
  }
  out.savedAt = Math.max(Number(a.savedAt) || 0, Number(b.savedAt) || 0);
  return out;
}

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Whether two copies hold the same log and settings, ignoring when they were saved. */
export function sameContent(a, b) {
  if (!a || !b) return false;
  const strip = (s) => ({
    settings: s.settings,
    days: Object.fromEntries(Object.entries(s.days || {}).map(([k, d]) => { const { m, ...rest } = d; return [k, rest]; })),
    cleared: Object.keys(s.cleared || {}).sort(),
  });
  return canonical(strip(a)) === canonical(strip(b));
}

export function withTimeout(promise, ms, code = 'timeout') {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * One round of syncing: download the account's copy, merge it with this device's, and upload
 * the result if the account's copy is missing anything.
 *
 * Nothing is ever uploaded unless the download worked first. A failed download throws, and the
 * caller keeps the device copy and tries again later, so a bad connection can't make an
 * account look empty and then overwrite it.
 *
 * `settings` says whose settings to keep when both copies have them: 'newer' (the default),
 * or 'b' for the account's, used when the device copy was made without signing in.
 *
 * `local` may be null (a device with nothing on it yet): then the account's copy is used as is.
 *
 * @returns {Promise<{ state: object, changedLocal: boolean, pushed: boolean, hadRemote: boolean }>}
 */
export async function syncOnce({ backend, memberId, local, parse, timeoutMs = 15000, settings = 'newer' }) {
  const r = await withTimeout(backend.loadUserData(memberId), timeoutMs);
  let remote = null;
  if (r && r.stateJson) {
    remote = parse(JSON.parse(r.stateJson));
    if (!remote.savedAt) remote.savedAt = Number(r.clientUpdatedAt) || 0;
  }
  if (!remote && !local) return { state: null, changedLocal: false, pushed: false, hadRemote: false };
  const merged = remote ? (local ? mergeStates(local, remote, { settings }) : remote) : clone(local);
  let pushed = false;
  if (!remote || !sameContent(merged, remote)) {
    if (!merged.savedAt) merged.savedAt = Date.now();
    await withTimeout(backend.saveUserData(memberId, JSON.stringify(merged), merged.savedAt), timeoutMs);
    pushed = true;
  }
  return { state: merged, changedLocal: !local || !sameContent(merged, local), pushed, hadRemote: Boolean(remote) };
}
