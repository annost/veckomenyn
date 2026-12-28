// Dates, portions and what to shop for. No page code here, so it can be tested alone.
// A dish is { id, meal, portions } and may have shopped (bought) and pick (false = not on this list).
// Days are saved by date: { '2027-01-01': [dish, dish] }.
globalThis.Plan = (() => {
  const MEALS = ['Lunch', 'Middag', 'Efterrätt'];
  const MAX_DAYS = 31;
  const KEY = /^20\d\d-\d\d-\d\d$/;

  // Noon, so that summer time never moves a date.
  const toDate = (key) => {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day, 12);
  };
  const toKey = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const isDay = (key) => typeof key === 'string' && KEY.test(key) && toKey(toDate(key)) === key;

  function addDays(key, count) {
    const date = toDate(key);
    date.setDate(date.getDate() + count);
    return toKey(date);
  }

  const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / 86400000);
  const range = ({ from, to }) => Array.from({ length: daysBetween(from, to) + 1 }, (_, n) => addDays(from, n));

  // Keeps the period in order when one end is changed, and at most MAX_DAYS long.
  function changePeriod({ from, to }, change) {
    if (change.from) {
      const length = change.from > to ? daysBetween(from, to) : Math.min(daysBetween(change.from, to), MAX_DAYS - 1);
      return { from: change.from, to: addDays(change.from, length) };
    }
    const start = change.to < from ? change.to : from;
    return { from: daysBetween(start, change.to) >= MAX_DAYS ? addDays(change.to, 1 - MAX_DAYS) : start, to: change.to };
  }

  function movePeriod({ from, to }, direction) {
    const step = direction * (daysBetween(from, to) + 1);
    return { from: addDays(from, step), to: addDays(to, step) };
  }

  const write = (key, options) => new Intl.DateTimeFormat('sv-SE', options).format(toDate(key));
  const dayName = (key) => write(key, { weekday: 'long', day: 'numeric', month: 'long' });
  function periodName({ from, to }) {
    const last = write(to, { day: 'numeric', month: 'long' });
    if (from === to) return last;
    return `${from.slice(0, 7) === to.slice(0, 7) ? toDate(from).getDate() : write(from, { day: 'numeric', month: 'long' })}–${last}`;
  }

  // Reads a saved menu. The first version saved seven lists, Monday to Sunday: they become this week's dates.
  function read(saved, today, isKnown) {
    const monday = addDays(today, -((toDate(today).getDay() + 6) % 7));
    const old = Array.isArray(saved.week) && !saved.days;
    const source = old ? Object.fromEntries(saved.week.slice(0, 7).map((dishes, n) => [addDays(monday, n), dishes])) : saved.days || {};
    const days = {};
    for (const [key, dishes] of Object.entries(source)) {
      const known = isDay(key) && Array.isArray(dishes) ? dishes.filter((dish) => isKnown(dish.id) && MEALS.includes(dish.meal))
        .map((dish) => ({ ...dish, portions: dish.portions || saved.portions || 4 })) : [];
      if (known.length) days[key] = known;
    }
    const isCurrent = isDay(saved.from) && isDay(saved.to) && saved.from <= saved.to && saved.to >= today;
    if (isCurrent) return { days, from: saved.from, to: saved.to };
    return old ? { days, from: monday, to: addDays(monday, 6) } : { days, from: today, to: addDays(today, 6) };
  }

  // Changes every dish. The change returns the new dish, or null to take it away.
  function mapDishes(days, change) {
    const result = {};
    for (const [key, dishes] of Object.entries(days)) {
      const kept = dishes.map((dish) => change(dish, key)).filter(Boolean);
      if (kept.length) result[key] = kept;
    }
    return result;
  }

  // Today and later, in date order: [[key, dishes], ...]
  const upcoming = (days, today) => Object.entries(days).filter(([key]) => key >= today).sort(([a], [b]) => a.localeCompare(b));
  const isPicked = (dish) => !dish.shopped && dish.pick !== false;
  const picked = (days, today) => upcoming(days, today).flatMap(([, dishes]) => dishes.filter(isPicked));

  // The picked dishes are bought. The others are picked again for the next list.
  function markShopped(days, today) {
    return mapDishes(days, (dish, key) => {
      const { pick, ...rest } = dish;
      return key >= today && isPicked(dish) ? { ...rest, shopped: true } : rest;
    });
  }

  return { MEALS, isDay, today: () => toKey(new Date()), addDays, range, changePeriod, movePeriod, dayName, periodName, read, mapDishes, upcoming, isPicked, picked, markShopped };
})();
