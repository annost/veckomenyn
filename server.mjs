// The small helper program behind the page. It only answers this computer.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { fetchRecipe } from './recipe.mjs';
import { createStore, readThemes } from './store.mjs';
import { CATEGORIES } from './validate.mjs';

const PORT = 4646;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' };
const PAGES = { '/': 'index.html', '/style.css': 'style.css', '/app.js': 'app.js', '/shopping.js': 'shopping.js', '/plan.js': 'plan.js' };
const DESIGN_FILE = /^\/(themes\/[a-z0-9-]+\.css|fonts\/[a-z0-9-]+\.woff2)$/;
const root = fileURLToPath(new URL('./', import.meta.url));
const themes = `${root}themes`;

export function createApp(store) {
  const actions = {
    'GET /api/book': () => ({ categories: CATEGORIES, recipes: store.book(), menu: store.menu(), themes: readThemes(themes) }),
    'POST /api/fetch': async ({ url }) => {
      if (!URL.canParse(url) || new URL(url).protocol !== 'https:') throw new Error('Länken ska börja med https://');
      return fetchRecipe(url);
    },
    'POST /api/recipes': (recipe) => ({ id: store.addRecipe(recipe) }),
    'DELETE /api/recipes': ({ id }) => store.removeRecipe(id),
    'PUT /api/menu': (menu) => store.saveMenu(menu),
  };

  return createServer(async (request, response) => {
    const send = (status, type, body) => {
      response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(body);
    };
    const json = (status, value) => send(status, 'application/json', JSON.stringify(value ?? {}));

    // Other websites in the same browser must not be able to read or change the recipe book.
    const { host, origin } = request.headers;
    const isLocal = /^(localhost|127\.0\.0\.1):\d+$/.test(host || '');
    if (!isLocal || (origin && origin !== `http://${host}`)) return json(403, { error: 'Bara den här datorn får använda Veckomenyn.' });

    const page = PAGES[request.url] || request.url.match(DESIGN_FILE)?.[1];
    if (request.method === 'GET' && page && existsSync(root + page)) {
      const file = readFileSync(root + page);
      return send(200, TYPES[page.split('.').pop()], page === 'index.html' ? withTheme(String(file), store.menu().theme) : file);
    }
    const action = actions[`${request.method} ${request.url}`];
    if (!action) return json(404, { error: 'Finns inte.' });
    try {
      let body = '';
      request.setEncoding('utf8');
      for await (const part of request) {
        body += part;
        if (body.length > 500000) return json(413, { error: 'För mycket text.' });
      }
      return json(200, await action(body ? JSON.parse(body) : {}));
    } catch (error) {
      return json(400, { error: error.message });
    }
  });
}

// The chosen design is in the page from the start, so a dark design never flashes white.
function withTheme(html, chosen) {
  const isThere = readThemes(themes).some(({ id }) => id === chosen);
  return isThere ? html.replace('themes/ljus.css', `themes/${chosen}.css`) : html;
}

function openBrowser(address) {
  const [command, ...args] = { darwin: ['open'], win32: ['cmd', '/c', 'start', ''] }[process.platform] || ['xdg-open'];
  spawn(command, [...args, address], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const address = `http://localhost:${PORT}`;
  const store = createStore(root);
  const show = () => { if (!process.argv.includes('--no-open')) openBrowser(address); };
  createApp(store).on('error', (error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.log(`Något körs redan på ${address}, troligen Veckomenyn. Öppnar sidan.`);
    show();
  }).listen(PORT, 'localhost', () => {
    console.log(`Veckomenyn körs på ${address}\nLåt fönstret vara öppet. Avsluta med Ctrl+C.`);
    show();
    store.fetchStarters();
  });
}
