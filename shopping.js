// Turns ingredient lines into one shopping list. No page code here, so it can be tested alone.
// A classic script (not a module), because browsers block modules when a page is opened as a file.
globalThis.Shopping = (() => {
  const VOLUME = { krm: 1, tsk: 5, msk: 15, cl: 10, dl: 100, l: 1000, liter: 1000, ml: 1, nypa: 0.5, nypor: 0.5 };
  const WEIGHT = { g: 1, gram: 1, kg: 1000 };
  // Every form a recipe may use, and the one we show.
  const COUNTED = {
    st: 'count', port: 'port', fp: 'förp', klyfta: 'klyftor', klyftor: 'klyftor', burk: 'burk', burkar: 'burk', förp: 'förp', förpackning: 'förp',
    paket: 'paket', kruka: 'kruka', krukor: 'kruka', knippe: 'knippe', knippa: 'knippe', påse: 'påse', påsar: 'påse',
    skiva: 'skivor', skivor: 'skivor', tärning: 'tärningar', tärningar: 'tärningar', kvist: 'kvistar', kvistar: 'kvistar',
  };
  // Different words for the same thing in the shop. Add more when the list shows doubles.
  const SAME = {
    'gula lökar': 'gul lök', rödlökar: 'rödlök', purjolökar: 'purjolök', paprikor: 'paprika', äggulor: 'äggula',
    lime: 'lime', 'rivet skal och pressad saft av 1 lime': 'lime',
  };
  const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
  const NUMBER = '(?:\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔]?|[½¼¾⅓⅔])';
  const LINE = new RegExp(`^(?:ca\\.?\\s+)?(${NUMBER})(?:\\s*[-–]\\s*(${NUMBER}))?\\s*(.*)$`, 'i');

  function toNumber(text) {
    if (text.includes('/')) {
      const [top, bottom] = text.split('/').map(Number);
      return top / bottom;
    }
    const digits = text.match(/\d+(?:[.,]\d+)?/);
    const fraction = text.match(/[½¼¾⅓⅔]/);
    return (digits ? Number(digits[0].replace(',', '.')) : 0) + (fraction ? FRACTIONS[fraction[0]] : 0);
  }

  // "1 ½ dl mjölk, kall" -> { name: 'mjölk', kind: 'volume', amount: 150 }
  function parse(line) {
    const text = line.trim().replace(/\s+/g, ' ');
    const match = text.match(LINE);
    if (!match) return { name: cleanName(text), kind: 'none', amount: 0 };
    const amount = toNumber(match[2] || match[1]); // "2-3" counts as 3, so nothing runs out
    const [first, ...others] = match[3].split(' ');
    const unit = first.toLowerCase().replace(/\.$/, '');
    const rest = others.join(' ');
    if (rest && Object.hasOwn(VOLUME, unit)) return { name: cleanName(rest), kind: 'volume', amount: amount * VOLUME[unit] };
    if (rest && Object.hasOwn(WEIGHT, unit)) return { name: cleanName(rest), kind: 'weight', amount: amount * WEIGHT[unit] };
    const kind = rest && Object.hasOwn(COUNTED, unit) ? COUNTED[unit] : 'count';
    const name = cleanName(kind === 'count' && unit !== 'st' ? match[3] : rest || match[3]);
    if (/^vitlöksklyft(a|or)$/i.test(name)) return { name: 'vitlök', kind: 'klyftor', amount };
    return { name, kind, amount };
  }

  // Preparation ("hackad", "till stekning") does not matter in the shop.
  function cleanName(text) {
    const short = text.replace(/\([^)]*\)/g, '').split(',')[0].replace(/\s+(till|att)\s.*$/i, '')
      .replace(/^(finhackad|hackad|pressad|nymald|nymalen|tinade|skalade)\s+/i, '').replace(/\s+/g, ' ').trim();
    return SAME[short.toLowerCase()] || short || text;
  }

  function show(value) {
    const whole = Math.floor(value + 1e-6);
    const part = Object.entries({ '¼': 0.25, '½': 0.5, '¾': 0.75 }).find(([, size]) => Math.abs(value - whole - size) < 1e-6);
    if (part) return whole ? `${whole} ${part[0]}` : part[0];
    return String(Math.round(value * 100) / 100).replace('.', ',');
  }

  // The shopping list rounds up, so nothing runs out. A recipe rounds to the nearest measure.
  function format(kind, amount, round = Math.ceil) {
    const to = (value, step) => show(Math.max(1, round(value / step - (round === Math.ceil ? 1e-6 : 0))) * step);
    if (kind === 'volume') {
      if (amount >= 1000) return `${to(amount / 1000, 0.1)} l`;
      if (amount >= 100 || amount === 50) return `${to(amount / 100, 0.25)} dl`;
      if (amount >= 15) return `${to(amount / 15, 0.5)} msk`;
      if (amount >= 5) return `${to(amount / 5, 0.5)} tsk`;
      return `${to(amount, 0.5)} krm`;
    }
    if (kind === 'weight') return amount >= 1000 ? `${to(amount / 1000, 0.1)} kg` : `${to(amount, amount < 20 ? 1 : 5)} g`;
    if (kind === 'count') return `${to(amount, 0.5)} st`;
    const singular = { klyftor: 'klyfta', skivor: 'skiva', tärningar: 'tärning', kvistar: 'kvist' };
    return `${to(amount, 0.5)} ${amount <= 1 ? singular[kind] || kind : kind}`;
  }

  // One ingredient line, recalculated for another number of portions.
  function scaleLine(line, factor) {
    const match = line.trim().match(LINE);
    if (!match || factor === 1) return line;
    const { kind, amount } = parse(line);
    const [first, ...others] = match[3].split(' ');
    const startsWithUnit = others.length > 0 && [VOLUME, WEIGHT, COUNTED].some((units) => Object.hasOwn(units, first.toLowerCase().replace(/\.$/, '')));
    return startsWithUnit
      ? `${format(kind, amount * factor, Math.round)} ${others.join(' ')}`
      : `${format('count', amount * factor, Math.round).replace(' st', '')} ${match[3]}`; // "3 ägg", not "3 st ägg"
  }

  // dishes: [{ title, ingredients, factor }] -> { buy, pantry }, each a sorted list of { name, amount, dishes }
  function build(dishes) {
    const items = new Map();
    for (const { title, ingredients, factor } of dishes) {
      for (const line of ingredients) {
        const { name, kind, amount } = parse(line);
        const key = name.toLowerCase();
        if (/(^|\s)vatten(\s|$)/.test(key)) continue;
        if (!items.has(key)) items.set(key, { key, name, sums: new Map(), dishes: new Set() });
        const item = items.get(key);
        if (kind !== 'none') item.sums.set(kind, (item.sums.get(kind) || 0) + amount * factor);
        item.dishes.add(title);
      }
    }
    const list = [...items.values()].sort((a, b) => a.key.localeCompare(b.key, 'sv'));
    const result = { buy: [], pantry: [] };
    for (const item of list) {
      const amount = [...item.sums].map(([kind, sum]) => format(kind, sum)).join(' + ');
      result[isPantry(item) ? 'pantry' : 'buy'].push({ key: item.key, name: item.name, amount, dishes: [...item.dishes] });
    }
    return result;
  }

  // Spices, oil and the like: no amount given, or at most a spoonful or two.
  function isPantry({ key, sums }) {
    if (key === 'salt' || key.endsWith('peppar')) return true;
    if (key.includes('färsk')) return false;
    return [...sums].every(([kind, sum]) => kind === 'volume' && sum <= 30);
  }

  return { parse, format, scaleLine, build };
})();
