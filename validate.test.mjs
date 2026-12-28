import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { validateRecipe, validateStarter, validateTheme } from './validate.mjs';

const good = { title: 'Pizza', url: 'https://example.com/pizza', category: 'Övrigt' };
const full = { ...good, image: 'https://example.com/a.jpg', minutes: 45, servings: 4, ingredients: ['1 ägg'] };

test('accepts a starter recipe', () => assert.deepEqual(validateStarter(good), []));
test('accepts a full recipe', () => assert.deepEqual(validateRecipe(full), []));
test('a starter recipe has no ingredients or picture', () => assert.equal(validateStarter(full).length, 4));

for (const [name, change] of Object.entries({
  'missing title': { title: '' },
  'unknown category': { category: 'Fredag' },
  'script link': { url: 'javascript:alert(1)' },
  'http image': { image: 'http://example.com/a.jpg' },
  'text minutes': { minutes: '45 min' },
  'zero servings': { servings: 0 },
  'empty ingredients': { ingredients: [] },
  'unknown field': { colour: 'red' },
})) {
  test(`rejects ${name}`, () => assert.equal(validateRecipe({ ...good, ...change }).length, 1));
}

const themes = new URL('./themes/', import.meta.url);
const light = readFileSync(new URL('ljus.css', themes), 'utf8');
for (const file of readdirSync(themes)) {
  test(`themes/${file} is correct`, () => {
    assert.match(file, /^[a-z0-9-]+\.css$/, 'Filnamnet får bara ha a–z, 0–9 och bindestreck, och ska sluta på .css');
    assert.deepEqual(validateTheme(readFileSync(new URL(file, themes), 'utf8')), []);
  });
}
test('rejects designs that are hard to read, unfinished or fetch things', () => {
  assert.match(validateTheme(light.replace('#1b2a2f', '#cccccc'))[0], /--ink syns för dåligt/);
  assert.equal(validateTheme(light.replace('--line', '--lnie')).length, 1);
  assert.equal(validateTheme(light.replace('Namn', 'Name')).length, 1);
  assert.equal(validateTheme(`${light}@import "https://example.com/a.css";`).length, 1);
});
