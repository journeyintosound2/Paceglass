// Run with: npm test
// The cases here are the ways a log used to be lost: signing in after using Paceglass without
// an account, a download failing on a new device, and two devices saving over each other.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addEntry, clearDay, createState, dayTotal, isAlcoholFree, markAlcoholFree, migrate, removeEntry,
  setDayTotal, setNote, updateSettings,
} from '../js/store.js';
import { mergeStates, sameContent, syncOnce } from '../js/sync.js';

const at = (iso) => new Date(iso);

function cloudLog(days = 60) {
  const s = createState(at('2026-08-01T10:00:00'));
  updateSettings(s, { onboarded: true, baselinePerWeek: 30, weeklyLimit: 12 }, at('2026-08-01T10:00:00'));
  for (let i = 0; i < days; i++) {
    const key = `2026-${i < 31 ? '08' : '09'}-${String((i % 31) + 1).padStart(2, '0')}`;
    setDayTotal(s, key, (i % 4) + 1);
    s.days[key].m = at('2026-09-30T10:00:00').getTime();
  }
  s.savedAt = at('2026-09-30T10:00:00').getTime();
  return s;
}

function fakeBackend(initial = null) {
  const b = {
    doc: initial ? { stateJson: JSON.stringify(initial), clientUpdatedAt: initial.savedAt } : null,
    failLoad: false, failSave: false, loads: 0, saves: 0,
    async loadUserData() { b.loads++; if (b.failLoad) throw Object.assign(new Error('offline'), { code: 'unavailable' }); return b.doc; },
    async saveUserData(_id, stateJson, clientUpdatedAt) { if (b.failSave) throw new Error('offline'); b.saves++; b.doc = { stateJson, clientUpdatedAt }; },
  };
  return b;
}

test('signing in after guest use keeps the whole cloud log', () => {
  const cloud = cloudLog(60);
  const guest = createState();
  updateSettings(guest, { onboarded: true, baselinePerWeek: 20 });
  addEntry(guest, '2026-10-12', { label: 'Schooner', std: 1.6 });
  guest.savedAt = Date.now(); // much newer than the cloud copy
  const merged = mergeStates(cloud, guest, { settings: 'a' });
  assert.equal(Object.keys(merged.days).length, 61);
  assert.equal(dayTotal(merged.days['2026-10-12']), 1.6);
  assert.equal(merged.settings.weeklyLimit, 12); // the account's settings stay
});

test('a failed download never uploads, so it cannot wipe the account', async () => {
  const backend = fakeBackend(cloudLog(60));
  backend.failLoad = true;
  const empty = createState();
  updateSettings(empty, { onboarded: true });
  await assert.rejects(syncOnce({ backend, memberId: 'm', local: empty, parse: migrate, timeoutMs: 200 }));
  assert.equal(backend.saves, 0);
  // Once the connection is back, the cloud days are still there and get merged in.
  backend.failLoad = false;
  const r = await syncOnce({ backend, memberId: 'm', local: empty, parse: migrate, timeoutMs: 200 });
  assert.equal(Object.keys(r.state.days).length, 60);
  assert.equal(r.changedLocal, true);
});

test('a download that hangs is treated as a failure', async () => {
  const backend = { loadUserData: () => new Promise(() => {}), saveUserData: async () => { throw new Error('should not save'); } };
  await assert.rejects(syncOnce({ backend, memberId: 'm', local: createState(), parse: migrate, timeoutMs: 30 }), /timeout/);
});

test('a new device with nothing on it takes the account copy as is', async () => {
  const backend = fakeBackend(cloudLog(10));
  const r = await syncOnce({ backend, memberId: 'm', local: null, parse: migrate });
  assert.equal(Object.keys(r.state.days).length, 10);
  assert.equal(r.pushed, false);
  assert.equal(backend.saves, 0);
});

test('a first sync with an empty account uploads the device copy', async () => {
  const backend = fakeBackend(null);
  const local = createState();
  addEntry(local, '2026-10-12', { label: 'Can', std: 1.4 });
  const r = await syncOnce({ backend, memberId: 'm', local, parse: migrate });
  assert.equal(r.pushed, true);
  assert.equal(dayTotal(migrate(JSON.parse(backend.doc.stateJson)).days['2026-10-12']), 1.4);
});

test('two devices adding drinks on the same day both keep their drinks', () => {
  const base = createState();
  addEntry(base, '2026-10-12', { label: 'Wine', std: 1.5 }, at('2026-10-12T18:00:00'));
  const phone = JSON.parse(JSON.stringify(base));
  const laptop = JSON.parse(JSON.stringify(base));
  addEntry(phone, '2026-10-12', { label: 'Schooner', std: 1.6 }, at('2026-10-12T19:00:00'));
  addEntry(laptop, '2026-10-12', { label: 'Nip', std: 0.9 }, at('2026-10-12T20:00:00'));
  const merged = mergeStates(phone, laptop);
  assert.equal(merged.days['2026-10-12'].entries.length, 3);
  assert.equal(dayTotal(merged.days['2026-10-12']), 4);
  assert.ok(sameContent(merged, mergeStates(laptop, phone)), 'merge gives the same answer either way round');
  assert.ok(sameContent(merged, mergeStates(merged, phone)), 'merging again changes nothing');
});

test('a removed drink stays removed, and a cleared day stays cleared', () => {
  const phone = createState();
  const e = addEntry(phone, '2026-10-12', { label: 'Wine', std: 1.5 });
  setDayTotal(phone, '2026-10-10', 5);
  phone.days['2026-10-10'].m = 1000;
  const laptop = JSON.parse(JSON.stringify(phone));
  removeEntry(phone, '2026-10-12', e.id);
  clearDay(phone, '2026-10-10', new Date(2000));
  const merged = mergeStates(phone, laptop);
  assert.equal(merged.days['2026-10-12'].entries.length, 0);
  assert.equal(merged.days['2026-10-10'], undefined);
  // But a day changed on the other device after it was cleared comes back.
  setNote(laptop, '2026-10-10', 'Actually this was a party');
  laptop.days['2026-10-10'].m = 3000;
  assert.equal(dayTotal(mergeStates(phone, laptop).days['2026-10-10']), 5);
});

test('marking a day alcohol-free on one device beats older drinks on another', () => {
  const phone = createState();
  addEntry(phone, '2026-10-12', { label: 'Wine', std: 1.5 });
  phone.days['2026-10-12'].m = 1000;
  const laptop = JSON.parse(JSON.stringify(phone));
  markAlcoholFree(laptop, '2026-10-12');
  laptop.days['2026-10-12'].m = 2000;
  const merged = mergeStates(phone, laptop);
  assert.equal(isAlcoholFree(merged.days['2026-10-12']), true);
});

test('the newest settings win, and milestone lists are combined', () => {
  const a = createState(); const b = createState();
  updateSettings(a, { weeklyLimit: 8, milestonesSeen: ['af-streak-1'] }, new Date(1000));
  updateSettings(b, { weeklyLimit: 6, milestonesSeen: ['logging-7'] }, new Date(2000));
  const m = mergeStates(a, b);
  assert.equal(m.settings.weeklyLimit, 6);
  assert.deepEqual(m.settings.milestonesSeen.sort(), ['af-streak-1', 'logging-7']);
});

test('syncing when nothing changed downloads but does not upload', async () => {
  const cloud = cloudLog(5);
  const backend = fakeBackend(cloud);
  const r = await syncOnce({ backend, memberId: 'm', local: migrate(JSON.parse(JSON.stringify(cloud))), parse: migrate });
  assert.equal(r.pushed, false);
  assert.equal(r.changedLocal, false);
});
