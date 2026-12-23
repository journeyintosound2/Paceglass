// Derived numbers: weekly totals, streaks, drinks avoided, money and energy not consumed.
// Pure functions of state so they can be unit tested without a browser.

import { addDays, dayEnd, dayKeyFor, dayStart, daysBetween, fromKey, startOfWeek, toKey } from './dates.js';
import { KJ_PER_STANDARD_DRINK, roundStd } from './drinks.js';
import { dayTotal, isAlcoholFree, isLogged } from './store.js';
import { glassLimitOn } from './limits.js';
import { planPosition } from './plan.js';

export function summariseRange(state, fromKey_, toKey_, todayKey_) {
  let total = 0, afDays = 0, loggedDays = 0, overDays = 0;
  for (let k = fromKey_; daysBetween(k, toKey_) >= 0; k = addDays(k, 1)) {
    if (todayKey_ && daysBetween(k, todayKey_) < 0) break; // ignore future days
    const day = state.days[k];
    if (!isLogged(day)) continue;
    loggedDays++;
    const t = dayTotal(day);
    total += t;
    if (t === 0) afDays++;
    if (t > glassLimitOn(state, k)) overDays++;
  }
  return { total: roundStd(total), afDays, loggedDays, overDays };
}

export function weekSummary(state, anyKeyInWeek, todayKey_) {
  const start = startOfWeek(anyKeyInWeek, state.settings.weekStartsOn);
  const end = addDays(start, 6);
  return { start, end, ...summariseRange(state, start, end, todayKey_) };
}

/** The last n weeks ending with the week containing todayKey_, oldest first. */
export function recentWeeks(state, todayKey_, n = 8) {
  const thisWeek = startOfWeek(todayKey_, state.settings.weekStartsOn);
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(weekSummary(state, addDays(thisWeek, -7 * i), todayKey_));
  return out;
}

export function monthSummary(state, year, month, todayKey_) {
  const first = toKey(new Date(year, month, 1));
  const last = toKey(new Date(year, month + 1, 0));
  return summariseRange(state, first, last, todayKey_);
}

/**
 * Consecutive logged alcohol-free days ending today. If today hasn't been filled in yet
 * (or is alcohol-free so far with nothing logged), the streak counts back from yesterday.
 */
export function currentAfStreak(state, todayKey_) {
  const today = state.days[todayKey_];
  if (today && dayTotal(today) > 0) return 0;
  let k = isAlcoholFree(today) ? todayKey_ : addDays(todayKey_, -1);
  let n = 0;
  while (isAlcoholFree(state.days[k])) {
    n++;
    k = addDays(k, -1);
  }
  return n;
}

export function longestAfStreak(state) {
  const keys = Object.keys(state.days).sort();
  let best = 0, run = 0, prev = null;
  for (const k of keys) {
    if (isAlcoholFree(state.days[k])) {
      run = prev && daysBetween(prev, k) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
    prev = k;
  }
  return best;
}

/** When the last drink on a given day was, as a Date, or null if the day has no drinks. */
export function lastDrinkOn(state, key) {
  const day = state.days[key];
  if (dayTotal(day) <= 0) return null;
  const stamps = day.entries.filter((e) => e.std > 0).map((e) => new Date(e.t).getTime());
  if (stamps.length && (day.manual || 0) >= 0) {
    // Entries logged later for a past day carry the time they were typed in, so keep within the day.
    const end = dayEnd(key).getTime() - 60000;
    return new Date(Math.min(Math.max(...stamps), end));
  }
  // Totals entered by hand have no time: assume the evening of that day.
  const d = fromKey(key); d.setHours(21, 0, 0, 0);
  return d;
}

/** Most recent moment a drink was recorded, as a Date, or null. */
export function lastDrinkTime(state, todayKey_) {
  const keys = Object.keys(state.days).filter((k) => daysBetween(k, todayKey_) >= 0).sort().reverse();
  for (const k of keys) {
    const t = lastDrinkOn(state, k);
    if (t) return t;
  }
  return null;
}

/**
 * When the current alcohol-free stretch began, or null if there isn't one that Paceglass knows of.
 *
 * Only days that were filled in count. Walking back from today, the stretch runs through days
 * marked alcohol-free and starts at the last recorded drink. A day that was never filled in
 * breaks the chain: we don't know what happened on it, so the stretch starts after it.
 */
export function afStretchStart(state, now = new Date()) {
  const t = dayKeyFor(now);
  const todayDrink = lastDrinkOn(state, t);
  if (todayDrink) return new Date(Math.min(todayDrink.getTime(), now.getTime()));
  let k = addDays(t, -1);
  while (isAlcoholFree(state.days[k])) k = addDays(k, -1);
  const drink = lastDrinkOn(state, k);
  if (drink) return drink;
  // k wasn't filled in. The stretch starts with the first known alcohol-free day after it.
  const first = addDays(k, 1);
  if (first === t && !isAlcoholFree(state.days[t])) return null; // nothing known yet
  return dayStart(first);
}

/** Hours alcohol-free in the current stretch, counting only time Paceglass knows about. */
export function hoursAlcoholFree(state, now = new Date()) {
  const from = afStretchStart(state, now);
  return from ? Math.max(0, (now - from) / 3600000) : 0;
}

/**
 * Drinks avoided compared with the user's baseline, counting only days they've filled in
 * since their start date. Negative means more than baseline.
 */
export function drinksAvoided(state, todayKey_) {
  const { startDate, baselinePerWeek } = state.settings;
  const perDay = (Number(baselinePerWeek) || 0) / 7;
  let avoided = 0, days = 0;
  for (const [k, day] of Object.entries(state.days)) {
    if (daysBetween(startDate, k) < 0 || daysBetween(k, todayKey_) < 0) continue;
    if (!isLogged(day)) continue;
    avoided += perDay - dayTotal(day);
    days++;
  }
  return { drinks: roundStd(avoided), days };
}

export function savings(state, todayKey_) {
  const { drinks, days } = drinksAvoided(state, todayKey_);
  const cost = Number(state.settings.costPerDrink) || 0;
  return {
    drinks,
    days,
    dollars: Math.round(drinks * cost),
    kilojoules: Math.round(drinks * KJ_PER_STANDARD_DRINK),
  };
}

/** Days since start date that haven't been filled in (most recent first, excluding today). */
export function missingDays(state, todayKey_, limit = 14) {
  const out = [];
  let k = addDays(todayKey_, -1);
  while (out.length < limit && daysBetween(state.settings.startDate, k) >= 0) {
    if (!isLogged(state.days[k])) out.push(k);
    k = addDays(k, -1);
  }
  return out;
}

/** Highest single-day total in the last n days, used for the withdrawal-safety prompt. */
export function heaviestRecentDay(state, todayKey_, n = 14) {
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, dayTotal(state.days[addDays(todayKey_, -i)]));
  return max;
}

/**
 * Progress through a step-down plan: what was planned and what happened, step by step.
 * status is 'done' | 'current' | 'upcoming'.
 */
export function planProgress(state, todayKey_) {
  const plan = state.settings.plan;
  if (!plan) return null;
  const pos = planPosition(plan, todayKey_);
  const steps = plan.steps.map((step, i) => {
    const end = addDays(step.start, 6);
    const status = daysBetween(end, todayKey_) > 0 ? 'done' : daysBetween(step.start, todayKey_) >= 0 ? 'current' : 'upcoming';
    const actual = status === 'upcoming' ? null : summariseRange(state, step.start, end, todayKey_);
    const met = actual && actual.loggedDays > 0 ? actual.total <= step.weekly : null;
    return { index: i, ...step, end, status, actual, met };
  });
  return { plan, pos, steps };
}

// ---------------------------------------------------------------- patterns, check-ins, milestones

/** Average standard drinks a day over the filled-in days of the last n days (not counting today). */
export function recentDailyAverage(state, todayKey_, n = 14) {
  const r = summariseRange(state, addDays(todayKey_, -n), addDays(todayKey_, -1), todayKey_);
  return { average: r.loggedDays ? r.total / r.loggedDays : 0, loggedDays: r.loggedDays };
}

/** Consecutive filled-in days ending today, or yesterday if today isn't filled in yet. */
export function loggingStreak(state, todayKey_) {
  let k = isLogged(state.days[todayKey_]) ? todayKey_ : addDays(todayKey_, -1);
  let n = 0;
  while (isLogged(state.days[k])) { n++; k = addDays(k, -1); }
  return n;
}

/** Average per weekday over the filled-in days of the last `weeks` weeks. Index 0 = Sunday. */
export function weekdayPattern(state, todayKey_, weeks = 8) {
  const out = Array.from({ length: 7 }, (_, dow) => ({ dow, total: 0, days: 0, afDays: 0, average: 0 }));
  for (let i = 0; i < weeks * 7; i++) {
    const k = addDays(todayKey_, -i);
    const day = state.days[k];
    if (!isLogged(day)) continue;
    const slot = out[fromKey(k).getDay()];
    const t = dayTotal(day);
    slot.total += t; slot.days++;
    if (t === 0) slot.afDays++;
  }
  for (const o of out) { o.total = roundStd(o.total); o.average = o.days ? o.total / o.days : 0; }
  return out;
}

/** What was drunk over the last n days, by name, biggest first. Hand-entered totals are "Other". */
export function drinkBreakdown(state, todayKey_, n = 56) {
  const by = new Map();
  let other = 0;
  for (let i = 0; i < n; i++) {
    const day = state.days[addDays(todayKey_, -i)];
    if (!day) continue;
    for (const e of day.entries) by.set(e.label, (by.get(e.label) || 0) + e.std);
    if (day.manual > 0) other += day.manual;
  }
  const rows = [...by.entries()].map(([label, std]) => ({ label, std: roundStd(std) }));
  if (other > 0) rows.push({ label: 'Entered as a total', std: roundStd(other) });
  rows.sort((a, b) => b.std - a.std);
  const total = roundStd(rows.reduce((x, r) => x + r.std, 0));
  return { rows, total };
}

/**
 * The three-hour window in which most drinks were tapped in over the last n days, or null.
 * Drinks added to a past day afterwards carry a placeholder time, so only drinks logged on the
 * day itself are counted.
 */
export function peakDrinkingWindow(state, todayKey_, n = 56) {
  const hours = new Array(24).fill(0);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const k = addDays(todayKey_, -i);
    for (const e of state.days[k]?.entries || []) {
      const d = new Date(e.t);
      if (dayKeyFor(d) !== k) continue;
      if (d.getHours() === 19 && d.getMinutes() === 0 && d.getSeconds() === 0) continue;
      hours[d.getHours()] += e.std; count++;
    }
  }
  if (count < 8) return null;
  let best = 0, bestSum = -1;
  for (let h = 0; h < 24; h++) {
    const sum = hours[h] + hours[(h + 1) % 24] + hours[(h + 2) % 24];
    if (sum > bestSum) { bestSum = sum; best = h; }
  }
  const all = hours.reduce((a, b) => a + b, 0);
  return { fromHour: best, toHour: (best + 3) % 24, share: all ? bestSum / all : 0, count };
}

/** The last n days of check-ins, oldest first. */
export function checkinSeries(state, todayKey_, n = 14) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = addDays(todayKey_, -i);
    const d = state.days[k];
    out.push({ key: k, mood: d?.mood ?? null, crave: d?.crave ?? null });
  }
  return out;
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * What the check-ins show so far. Mood is compared by what the day before looked like, because
 * that is where alcohol tends to show up: the morning after.
 */
export function checkinInsights(state, todayKey_) {
  const keys = Object.keys(state.days).filter((k) => daysBetween(k, todayKey_) >= 0).sort();
  const afterAf = [], afterDrinking = [], craves = [];
  for (const k of keys) {
    const d = state.days[k];
    if (d.crave != null) craves.push(d.crave);
    if (d.mood == null) continue;
    const prev = state.days[addDays(k, -1)];
    if (isAlcoholFree(prev)) afterAf.push(d.mood);
    else if (dayTotal(prev) > 0) afterDrinking.push(d.mood);
  }
  const moods = keys.map((k) => state.days[k].mood).filter((m) => m != null);
  let craveTrend = null;
  if (craves.length >= 8) {
    const half = Math.min(7, Math.floor(craves.length / 2));
    craveTrend = { early: mean(craves.slice(0, half)), recent: mean(craves.slice(-half)) };
  }
  return {
    count: moods.length,
    moodAverage: mean(moods),
    moodAfterAf: afterAf.length >= 3 ? mean(afterAf) : null,
    moodAfterDrinking: afterDrinking.length >= 3 ? mean(afterDrinking) : null,
    craveTrend,
  };
}

export function totals(state, todayKey_) {
  let afDays = 0, cravingsRidden = 0, loggedDays = 0;
  for (const [k, day] of Object.entries(state.days)) {
    if (daysBetween(k, todayKey_) < 0) continue;
    if (isAlcoholFree(day)) afDays++;
    if (isLogged(day)) loggedDays++;
    cravingsRidden += day.rode || 0;
  }
  return { afDays, cravingsRidden, loggedDays };
}

/** Finished weeks since the start date that stayed within the weekly limit, with most days filled in. */
export function weeksWithinLimit(state, todayKey_) {
  const { weekStartsOn, startDate, goalMode } = state.settings;
  if (goalMode !== 'cutback') return 0;
  let n = 0;
  let start = addDays(startOfWeek(todayKey_, weekStartsOn), -7);
  for (let i = 0; i < 104 && daysBetween(startDate, addDays(start, 6)) >= 0; i++, start = addDays(start, -7)) {
    const w = summariseRange(state, start, addDays(start, 6), todayKey_);
    const limit = weeklyLimitOn(state, start);
    if (w.loggedDays >= 5 && w.total <= limit) n++;
  }
  return n;
}

function weeklyLimitOn(state, key) {
  const plan = state.settings.plan;
  if (plan) {
    const pos = planPosition(plan, key);
    if (pos && pos.status !== 'upcoming') return pos.step.weekly;
  }
  return Number(state.settings.weeklyLimit) || 0;
}

const MILESTONE_SETS = [
  { group: 'af-streak', targets: [1, 3, 7, 14, 30, 60, 90, 180, 365], label: (n) => (n === 1 ? 'An alcohol-free day' : `${n} alcohol-free days in a row`) },
  { group: 'af-total', targets: [5, 10, 25, 50, 100, 200], label: (n) => `${n} alcohol-free days in total` },
  { group: 'logging', targets: [7, 30, 100, 365], label: (n) => `${n} days filled in, in a row` },
  { group: 'weeks', targets: [1, 4, 8, 12, 26], label: (n) => (n === 1 ? 'A week within your limit' : `${n} weeks within your limit`) },
  { group: 'cravings', targets: [1, 5, 20, 50], label: (n) => (n === 1 ? 'Rode out a craving' : `${n} cravings ridden out`) },
];

/**
 * Milestones reached and the next one in each group. Deliberately includes ones that have
 * nothing to do with being alcohol-free (filling in every day, staying within a limit), so
 * progress is visible whatever the goal is.
 */
export function milestones(state, todayKey_) {
  const tot = totals(state, todayKey_);
  const values = {
    'af-streak': longestAfStreak(state),
    'af-total': tot.afDays,
    logging: longestLoggingStreak(state),
    weeks: weeksWithinLimit(state, todayKey_),
    cravings: tot.cravingsRidden,
  };
  const reached = [], next = [];
  for (const set of MILESTONE_SETS) {
    if (set.group === 'weeks' && state.settings.goalMode !== 'cutback') continue;
    const value = values[set.group];
    for (const target of set.targets) {
      const m = { id: `${set.group}-${target}`, group: set.group, target, value, label: set.label(target) };
      if (value >= target) reached.push(m);
      else { next.push(m); break; }
    }
  }
  return { reached, next, values };
}

export function longestLoggingStreak(state) {
  const keys = Object.keys(state.days).filter((k) => isLogged(state.days[k])).sort();
  let best = 0, run = 0, prev = null;
  for (const k of keys) {
    run = prev && daysBetween(prev, k) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

/** Where a "take a break" stands: day number, days left and how the days so far went. */
export function breakProgress(state, todayKey_) {
  const { goalMode, breakDays, breakStart, startDate } = state.settings;
  if (goalMode !== 'break') return null;
  const total = Math.max(1, Math.round(Number(breakDays) || 30));
  const start = breakStart || startDate;
  const elapsed = daysBetween(start, todayKey_);
  if (elapsed < 0) return { start, total, day: 0, daysLeft: total, done: false, upcoming: true, afDays: 0, drinkDays: 0, end: addDays(start, total - 1) };
  const end = addDays(start, total - 1);
  const r = summariseRange(state, start, end, todayKey_);
  return {
    start, end, total,
    day: Math.min(total, elapsed + 1),
    daysLeft: Math.max(0, total - elapsed - 1),
    done: elapsed >= total,
    upcoming: false,
    afDays: r.afDays,
    drinkDays: r.loggedDays - r.afDays,
  };
}

/** Last finished week next to the one before it, for the Monday look-back. */
export function weeklyReview(state, todayKey_) {
  const thisWeek = startOfWeek(todayKey_, state.settings.weekStartsOn);
  const last = weekSummary(state, addDays(thisWeek, -7), todayKey_);
  const before = weekSummary(state, addDays(thisWeek, -14), todayKey_);
  if (last.loggedDays < 3) return null;
  return {
    last, before: before.loggedDays >= 3 ? before : null,
    limit: weeklyLimitOn(state, last.start),
    dayInWeek: daysBetween(thisWeek, todayKey_),
  };
}
