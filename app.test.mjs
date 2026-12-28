import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRecipe } from './recipe.mjs';
import { createApp } from './server.mjs';
import { createStore, readStarters } from './store.mjs';

const soup = { title: 'Mormors ärtsoppa', url: 'https://example.com/soppa', category: 'Soppa', ingredients: ['500 g ärtor'] };

function newStore(fetcher) {
  const root = mkdtempSync(join(tmpdir(), 'veckomenyn-'));
  mkdirSync(join(root, 'starter'));
  writeFileSync(join(root, 'starter/pizza.json'), JSON.stringify({ title: 'Pizza', url: 'https://www.arla.se/recept/pizza/', category: 'Övrigt' }));
  return createStore(root, fetcher);
}

test('every file in starter/ is correct, and no link is there twice', () => {
  const urls = readStarters(fileURLToPath(new URL('./starter', import.meta.url))).map((recipe) => recipe.url);
  assert.deepEqual(urls.filter((url, index) => urls.indexOf(url) !== index), []);
});

test('reads recipe data and skips subheadings', () => {
  const data = { '@graph': [{ '@type': 'Recipe', name: 'Fisk &amp; sås', totalTime: 'PT1H10M', recipeYield: '4 portioner', image: ['https://example.com/a.jpg'], recipeIngredient: ['400 g torsk', 'Sås', '2 dl grädde'] }] };
  assert.deepEqual(readRecipe(`<script type="application/ld+json">${JSON.stringify(data)}</script>`),
    { title: 'Fisk & sås', image: 'https://example.com/a.jpg', minutes: 70, servings: 4, ingredients: ['400 g torsk', '2 dl grädde'] });
});

test('without recipe data, reads title and picture', () => assert.deepEqual(
  readRecipe('<meta property="og:title" content="Tacofisk - Recept - Coop"><meta property="og:image" content="https://example.com/b.jpg">'),
  { title: 'Tacofisk', image: 'https://example.com/b.jpg' }));

test('adds and removes own recipes', () => {
  const store = newStore();
  const id = store.addRecipe(soup);
  assert.equal(id, 'my:mormors-artsoppa');
  assert.equal(store.addRecipe(soup), 'my:mormors-artsoppa-2');
  assert.equal(store.book().length, 3);
  store.removeRecipe(id);
  assert.equal(store.book().length, 2);
  assert.throws(() => store.removeRecipe('my:../../starter/pizza'));
  assert.throws(() => store.addRecipe({ ...soup, url: 'http://example.com' }));
});

test('fetches starter details once, and marks the ones that fail', async () => {
  const store = newStore(async () => ({ title: 'Annat namn', servings: 4 }));
  assert.equal(store.book()[0].status, 'loading');
  await store.fetchStarters();
  assert.deepEqual([store.book()[0].status, store.book()[0].title, store.book()[0].servings], ['ready', 'Pizza', 4]);
  const broken = newStore(async () => { throw new Error('no'); });
  await broken.fetchStarters();
  assert.equal(broken.book()[0].status, 'failed');
});

test('an old page cannot write over the menu', () => {
  const store = newStore();
  assert.throws(() => store.saveMenu({ week: [] }), /Ladda om/);
  store.saveMenu({ days: {} });
  assert.deepEqual(store.menu(), { days: {} });
});

test('shows the chosen design from the start, and only design files', async () => {
  const store = newStore();
  const app = createApp(store);
  await new Promise((done) => { app.listen(0, 'localhost', done); });
  const get = (path) => fetch(`http://localhost:${app.address().port}${path}`);
  assert.match(await (await get('/')).text(), /themes\/ljus\.css/);
  store.saveMenu({ days: {}, theme: 'morkt' });
  assert.match(await (await get('/')).text(), /themes\/morkt\.css/);
  store.saveMenu({ days: {}, theme: '../x' });
  assert.match(await (await get('/')).text(), /themes\/ljus\.css/);
  assert.equal((await get('/themes/morkt.css')).status, 200);
  assert.equal((await get('/themes/finns-inte.css')).status, 404);
  assert.equal((await get('/themes/..%2fmy-data%2fmenu.json')).status, 404);
  app.close();
});

test('only answers this computer', async () => {
  const app = createApp(newStore());
  await new Promise((done) => { app.listen(0, 'localhost', done); });
  const { port } = app.address();
  const status = (headers) => new Promise((done, fail) => {
    request({ host: 'localhost', port, path: '/api/book', headers }, (response) => { response.resume(); done(response.statusCode); }).on('error', fail).end();
  });
  assert.equal(await status({}), 200);
  assert.equal(await status({ Host: `evil.example:${port}` }), 403);
  assert.equal(await status({ Origin: 'https://evil.example' }), 403);
  app.close();
});
