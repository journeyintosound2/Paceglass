// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { addDays, daysBetween, monthGrid, startOfWeek, todayKey } from '../js/dates.js';
import { PRESETS, standardDrinks } from '../js/drinks.js';
import {
  addEntry, createState, dayTotal, exportJSON, importJSON, isAlcoholFree, isLogged,
  markAlcoholFree, removeEntry, setCheckin, setDayTotal, setNote,
} from '../js/store.js';
import {
  breakProgress, currentAfStreak, drinksAvoided, hoursAlcoholFree, loggingStreak, longestAfStreak,
  milestones, monthSummary, savings, weekSummary, weekdayPattern,
} from '../js/stats.js';
import { needsWithdrawalCaution, phaseForHours, planStageFor, todayMessage, withdrawalCaution } from '../js/insights.js';
import { buildPlan } from '../js/plan.js';
import { formatReminderTime, parseTime, reminderICS } from '../js/reminders.js';

const NOW = new Date(2026, 9, 12, 19, 30); // Mon 12 Oct 2026, 7:30pm local
const TODAY = '2026-10-12';

function fresh(settings = {}) {
  const s = createState(NOW);
  s.settings = { ...s.settings, startDate: '2026-10-01', ...settings };
  return s;
}

test('standard drinks match the Australian formula', () => {
  assert.equal(standardDrinks(375, 4.8), 1.4);
  assert.equal(standardDrinks(150, 13), 1.5);
  assert.equal(standardDrinks(700, 40), 22.1);
  assert.equal(standardDrinks(0, 5), 0);
  assert.equal(standardDrinks(375, -1), 0);
  assert.equal(PRESETS.find((p) => p.id === 'schooner').std, 1.6);
});

test('date helpers', () => {
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(daysBetween('2026-10-01', '2026-10-12'), 11);
  assert.equal(startOfWeek(TODAY, 1), '2026-10-12');
  assert.equal(startOfWeek('2026-10-18', 1), '2026-10-12');
  const grid = monthGrid(2026, 9, 1);
  assert.equal(grid[0][3], '2026-10-01'); // 1 Oct 2026 is a Thursday
  assert.ok(grid.every((w) => w.length === 7));
});

test('tap as you go adds up and undo removes', () => {
  const s = fresh();
  const a = addEntry(s, TODAY, { label: 'Schooner', std: 1.6 }, NOW);
  addEntry(s, TODAY, { label: 'Wine', std: 1.5 }, NOW);
  assert.equal(dayTotal(s.days[TODAY]), 3.1);
  removeEntry(s, TODAY, a.id);
  assert.equal(dayTotal(s.days[TODAY]), 1.5);
});

test('setting a total by hand keeps logged drinks', () => {
  const s = fresh();
  addEntry(s, TODAY, { label: 'Can', std: 1.4 }, NOW);
  setDayTotal(s, TODAY, 4);
  assert.equal(dayTotal(s.days[TODAY]), 4);
  assert.equal(s.days[TODAY].entries.length, 1);
  setDayTotal(s, TODAY, 0);
  assert.equal(dayTotal(s.days[TODAY]), 0);
  assert.ok(isAlcoholFree(s.days[TODAY]));
});

test('alcohol-free streak counts back from yesterday until today is logged', () => {
  const s = fresh();
  for (let i = 1; i <= 4; i++) markAlcoholFree(s, addDays(TODAY, -i));
  setDayTotal(s, addDays(TODAY, -5), 3);
  assert.equal(currentAfStreak(s, TODAY), 4);
  markAlcoholFree(s, TODAY);
  assert.equal(currentAfStreak(s, TODAY), 5);
  setDayTotal(s, TODAY, 2);
  assert.equal(currentAfStreak(s, TODAY), 0);
  assert.equal(longestAfStreak(s), 4);
});

test('weekly and monthly summaries ignore unlogged and future days', () => {
  const s = fresh();
  setDayTotal(s, '2026-10-05', 3);
  setDayTotal(s, '2026-10-06', 6);
  markAlcoholFree(s, '2026-10-07');
  setDayTotal(s, '2026-10-20', 9); // future
  const w = weekSummary(s, '2026-10-07', TODAY);
  assert.equal(w.total, 9);
  assert.equal(w.afDays, 1);
  assert.equal(w.overDays, 1);
  assert.equal(monthSummary(s, 2026, 9, TODAY).total, 9);
});

test('drinks avoided and savings compare against baseline on logged days', () => {
  const s = fresh({ baselinePerWeek: 21, costPerDrink: 10 });
  markAlcoholFree(s, '2026-10-02');
  setDayTotal(s, '2026-10-03', 1);
  setDayTotal(s, '2026-09-20', 10); // before start date, ignored
  assert.deepEqual(drinksAvoided(s, TODAY), { drinks: 5, days: 2 });
  const sv = savings(s, TODAY);
  assert.equal(sv.dollars, 50);
  assert.equal(sv.kilojoules, 1450);
});

test('phases line up with hours alcohol-free', () => {
  assert.equal(phaseForHours(0).id, 'day1');
  assert.equal(phaseForHours(30).id, 'days2-3');
  assert.equal(phaseForHours(24 * 10).id, 'week2');
  assert.equal(phaseForHours(24 * 200).id, 'months3plus');
});

test('today message reflects limits', () => {
  const s = fresh({ dailyLimit: 4 });
  addEntry(s, TODAY, { label: 'x', std: 2 }, NOW);
  assert.equal(todayMessage(s, TODAY, NOW).tone, 'calm');
  addEntry(s, TODAY, { label: 'x', std: 2 }, NOW);
  assert.equal(todayMessage(s, TODAY, NOW).tone, 'limit');
  addEntry(s, TODAY, { label: 'x', std: 1 }, NOW);
  assert.match(todayMessage(s, TODAY, NOW).text, /past today.s limit/);
});

test('withdrawal caution depends on how much someone drinks, not which goal they chose', () => {
  const s = fresh({ goalMode: 'stop', baselinePerWeek: 42, startDate: TODAY });
  assert.equal(withdrawalCaution(s, NOW), 'stopping');
  // Cutting back from 42 to 10 in one go, with no plan: warned too.
  s.settings.goalMode = 'cutback';
  assert.equal(withdrawalCaution(s, NOW), 'cutting');
  // A modest cut from 42 to 30 isn't a sudden drop.
  s.settings.weeklyLimit = 30;
  assert.equal(needsWithdrawalCaution(s, NOW), false);
  // A light drinker is never warned.
  const light = fresh({ goalMode: 'stop', baselinePerWeek: 12 });
  assert.equal(needsWithdrawalCaution(light, NOW), false);
});

test('a heavy drinker over their weekly limit is never told to have an alcohol-free day', () => {
  const s = fresh({ baselinePerWeek: 70, weeklyLimit: 10, dailyLimit: 4 });
  setDayTotal(s, addDays(TODAY, -1), 9);
  addEntry(s, TODAY, { label: 'x', std: 2 }, NOW);
  s.settings.weeklyLimit = 1;
  const msg = todayMessage(s, TODAY, NOW);
  assert.doesNotMatch(msg.text, /alcohol-free day or two/);
  assert.match(msg.text, /steady/);
  const light = fresh({ baselinePerWeek: 14, weeklyLimit: 1, dailyLimit: 4 });
  addEntry(light, TODAY, { label: 'x', std: 2 }, NOW);
  assert.match(todayMessage(light, TODAY, NOW).text, /alcohol-free day or two/);
});

test('days that were never filled in do not count as alcohol-free time', () => {
  const s = fresh({ goalMode: 'stop', baselinePerWeek: 42 });
  setDayTotal(s, addDays(TODAY, -23), 8);
  // 22 blank days since: Paceglass doesn't know what happened, so no stretch is claimed.
  assert.equal(hoursAlcoholFree(s, NOW), 0);
  assert.equal(withdrawalCaution(s, NOW), 'stopping');
  // Three days marked alcohol-free: the stretch runs from the start of the first of them.
  for (let i = 1; i <= 3; i++) markAlcoholFree(s, addDays(TODAY, -i));
  const h = hoursAlcoholFree(s, NOW);
  assert.ok(h > 3 * 24 && h < 4 * 24, String(h));
  // A drink the day before those three: the stretch starts at that drink.
  addEntry(s, addDays(TODAY, -4), { label: 'x', std: 1 }, new Date(2026, 9, 8, 21, 0));
  assert.ok(hoursAlcoholFree(s, NOW) > 3 * 24 + 20);
});

test('only saying so makes a day alcohol-free', () => {
  const s = fresh();
  setNote(s, TODAY, 'Rough day');
  assert.equal(isLogged(s.days[TODAY]), false);
  assert.equal(isAlcoholFree(s.days[TODAY]), false);
  const e = addEntry(s, addDays(TODAY, -1), { label: 'x', std: 1 }, NOW);
  removeEntry(s, addDays(TODAY, -1), e.id);
  assert.equal(isAlcoholFree(s.days[addDays(TODAY, -1)]), false);
  assert.equal(currentAfStreak(s, TODAY), 0);
  setCheckin(s, addDays(TODAY, -2), { mood: 4, crave: 1 });
  assert.equal(isLogged(s.days[addDays(TODAY, -2)]), false);
  markAlcoholFree(s, addDays(TODAY, -2));
  assert.equal(s.days[addDays(TODAY, -2)].mood, 4);
  assert.equal(isAlcoholFree(s.days[addDays(TODAY, -2)]), true);
});

test('version 1 logs keep their alcohol-free days when opened', () => {
  const v1 = { version: 1, settings: {}, days: {
    '2026-10-01': { entries: [], manual: 0, note: '', logged: true },
    '2026-10-02': { entries: [{ id: 'a', t: '2026-10-02T09:00:00.000Z', label: 'x', std: 2 }], manual: 0, note: '', logged: true },
  } };
  const s = importJSON(JSON.stringify(v1), NOW);
  assert.equal(isAlcoholFree(s.days['2026-10-01']), true);
  assert.equal(dayTotal(s.days['2026-10-02']), 2);
  assert.equal(s.version, 2);
});

test('a day runs from 4 am to 4 am', () => {
  assert.equal(todayKey(new Date(2026, 9, 13, 0, 30)), '2026-10-12');
  assert.equal(todayKey(new Date(2026, 9, 13, 3, 59)), '2026-10-12');
  assert.equal(todayKey(new Date(2026, 9, 13, 4, 0)), '2026-10-13');
  assert.equal(todayKey(NOW), TODAY);
});

test('plan target message does not call a target above the guideline low risk', () => {
  const high = buildPlan({ currentPerWeek: 70, targetPerWeek: 25, pace: 'steady', startDate: TODAY });
  const stage = planStageFor(high, high.steps.length - 1);
  assert.doesNotMatch(stage.gains.join(' '), /risk of harm from alcohol is low/);
  const low = buildPlan({ currentPerWeek: 30, targetPerWeek: 10, pace: 'steady', startDate: TODAY });
  assert.match(planStageFor(low, low.steps.length - 1).gains.join(' '), /is low/);
});

test('milestones cover more than alcohol-free streaks', () => {
  const s = fresh({ startDate: '2026-09-01' });
  for (let i = 1; i <= 8; i++) markAlcoholFree(s, addDays(TODAY, -i));
  const m = milestones(s, TODAY);
  const ids = m.reached.map((x) => x.id);
  assert.ok(ids.includes('af-streak-7'));
  assert.ok(ids.includes('logging-7'));
  assert.ok(ids.includes('af-total-5'));
  assert.equal(m.next.find((x) => x.group === 'af-streak').target, 14);
  assert.equal(loggingStreak(s, TODAY), 8);
});

test('weekday pattern and break progress', () => {
  const s = fresh({ goalMode: 'break', breakDays: 30, breakStart: addDays(TODAY, -9) });
  setDayTotal(s, addDays(TODAY, -7), 6); // the Monday before
  markAlcoholFree(s, addDays(TODAY, -1));
  const monday = weekdayPattern(s, TODAY)[1];
  assert.equal(monday.average, 6);
  const b = breakProgress(s, TODAY);
  assert.equal(b.day, 10);
  assert.equal(b.daysLeft, 20);
  assert.equal(b.afDays, 1);
  assert.equal(b.drinkDays, 1);
  assert.equal(b.done, false);
});

test('reminder calendar file repeats daily at the chosen time', () => {
  const ics = reminderICS({ time: '20:30', url: 'https://example.com/app/', now: new Date(2026, 9, 12, 9, 0) });
  assert.match(ics, /DTSTART:20261012T203000\r\n/);
  assert.match(ics, /RRULE:FREQ=DAILY/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(formatReminderTime('20:30'), '8:30 pm');
  assert.equal(formatReminderTime('07:05'), '7:05 am');
  assert.equal(parseTime('25:00'), null);
});

test('backup round-trips and rejects junk', () => {
  const s = fresh();
  addEntry(s, TODAY, { label: 'Can', std: 1.4 }, NOW);
  const back = importJSON(exportJSON(s), NOW);
  assert.equal(dayTotal(back.days[TODAY]), 1.4);
  assert.throws(() => importJSON('not json'), /not a Paceglass backup/);
  assert.throws(() => importJSON('{"hello":1}'), /not a Paceglass backup/);
});

// ---- My drinks

import { DRINK_ICON_IDS, defaultDrinks, guessIcon, moveItem } from '../js/drinks.js';

test('every default drink has one of the five icons', () => {
  for (const d of defaultDrinks()) assert.ok(DRINK_ICON_IDS.includes(d.icon), d.label);
  const byId = Object.fromEntries(defaultDrinks().map((d) => [d.id, d.icon]));
  assert.equal(byId.schooner, 'beer');
  assert.equal(byId.wine, 'wine-red');
  assert.equal(byId.sparkling, 'wine-white');
  assert.equal(byId.spirit, 'spirit');
  assert.equal(byId.premix, 'can');
});

test('drinks saved before icons existed get a sensible one', () => {
  assert.equal(guessIcon({ label: 'Pinot Noir', abv: 13 }), 'wine-red');
  assert.equal(guessIcon({ label: 'Sav Blanc', abv: 12 }), 'wine-white');
  assert.equal(guessIcon({ label: 'Gin and tonic', abv: 5 }), 'spirit');
  assert.equal(guessIcon({ label: 'Hard seltzer', abv: 4.5 }), 'can');
  assert.equal(guessIcon({ label: 'Craft IPA', abv: 6.5 }), 'beer');
  assert.equal(guessIcon({ label: 'Mystery', abv: 40 }), 'spirit');
  const list = defaultDrinks([{ id: 'custom-1', label: 'Shiraz', abv: 14, volumeMl: 150, std: 1.7 }]);
  assert.equal(list.at(-1).icon, 'wine-red');
});

test('moving a drink keeps everything else in order', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 1, 9), ['a', 'c', 'b']);
  assert.deepEqual(moveItem(['a', 'b'], 5, 0), ['a', 'b']);
});
