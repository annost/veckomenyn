// Reads and writes the files. Everything personal is in my-data/, which Git ignores.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchRecipe, sourceOf } from './recipe.mjs';
import { themeName, validateRecipe, validateStarter } from './validate.mjs';

const PAUSE = { 'www.hemkop.se': 10000 }; // Hemköp's robots.txt asks for 10 seconds between visits
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

export function readStarters(folder) {
  return jsonFiles(folder).map((file) => {
    const id = file.replace(/\.json$/, '');
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`starter/${file}: filnamnet får bara ha a–z, 0–9 och bindestreck`);
    const recipe = readJson(join(folder, file));
    const problems = validateStarter(recipe);
    if (problems.length) throw new Error(`starter/${file}: ${problems.join('. ')}`);
    return { id, ...recipe };
  });
}

// A design is one file in themes/. Its first line says the name: /* Namn: Mörkt */
export function readThemes(folder) {
  return readdirSync(folder).filter((file) => /^[a-z0-9-]+\.css$/.test(file)).map((file) => {
    const id = file.replace(/\.css$/, '');
    return { id, name: themeName(readFileSync(join(folder, file), 'utf8')) || id };
  }).sort((a, b) => (b.id === 'ljus') - (a.id === 'ljus') || a.name.localeCompare(b.name, 'sv'));
}

export function createStore(root, fetcher = fetchRecipe) {
  const data = join(root, 'my-data');
  const own = join(data, 'recipes');
  const cache = join(data, 'cache');
  const menuFile = join(data, 'menu.json');
  const starters = readStarters(join(root, 'starter'));
  const failed = new Set();
  mkdirSync(own, { recursive: true });
  mkdirSync(cache, { recursive: true });

  // Details of a starter recipe, if this computer has fetched them.
  function details({ id, url }) {
    const file = join(cache, `${id}.json`);
    if (!existsSync(file)) return null;
    const saved = readJson(file);
    return saved.url === url ? saved : null;
  }

  function book() {
    const all = [
      ...starters.map((starter) => {
        const found = details(starter);
        return { ...found, ...starter, own: false, status: found ? 'ready' : failed.has(starter.id) ? 'failed' : 'loading' };
      }),
      ...jsonFiles(own).map((file) => ({ ...readJson(join(own, file)), id: `my:${file.replace(/\.json$/, '')}`, own: true, status: 'ready' })),
    ];
    return all.map((recipe) => ({ ...recipe, source: sourceOf(recipe.url) })).sort((a, b) => a.title.localeCompare(b.title, 'sv'));
  }

  // One site at a time in order, different sites side by side.
  async function fetchStarters() {
    const sites = Map.groupBy(starters.filter((starter) => !details(starter)), (starter) => new URL(starter.url).host);
    await Promise.all([...sites].map(async ([host, list]) => {
      for (const [index, { id, url }] of list.entries()) {
        if (index) await wait(PAUSE[host] || 500);
        try {
          writeJson(join(cache, `${id}.json`), { ...await fetcher(url), url });
        } catch {
          failed.add(id);
        }
      }
    }));
  }

  function addRecipe(recipe) {
    const problems = validateRecipe(recipe);
    if (problems.length) throw new Error(`${problems.join('. ')}.`);
    const base = recipe.title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recept';
    let name = base;
    for (let n = 2; existsSync(join(own, `${name}.json`)); n += 1) name = `${base}-${n}`;
    writeJson(join(own, `${name}.json`), recipe);
    return `my:${name}`;
  }

  function removeRecipe(id) {
    if (!/^my:[a-z0-9-]+$/.test(id)) throw new Error('Receptet finns inte.');
    rmSync(join(own, `${id.slice(3)}.json`), { force: true });
  }

  return {
    book, fetchStarters, addRecipe, removeRecipe,
    menu: () => (existsSync(menuFile) ? readJson(menuFile) : {}),
    saveMenu: (menu) => {
      // A tab from before an update must not write over the menu in its old form.
      if (!menu.days) throw new Error('Sidan är från en äldre version. Ladda om den.');
      writeJson(menuFile, menu);
    },
  };
}

const jsonFiles = (folder) => readdirSync(folder).filter((file) => file.endsWith('.json')).sort();

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} går inte att läsa: ${error.message}`);
  }
}

// Write to a temporary file first, so a crash never leaves half a file.
function writeJson(file, value) {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
