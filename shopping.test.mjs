import test from 'node:test';
import assert from 'node:assert/strict';
import './shopping.js';

const { parse, format, scaleLine, build } = globalThis.Shopping;

for (const [line, name, kind, amount] of [
  ['500 g blandfärs', 'blandfärs', 'weight', 500],
  ['½ dl ströbröd', 'ströbröd', 'volume', 50],
  ['1 ½ dl mjölk, kall', 'mjölk', 'volume', 150],
  ['1½ dl mjölk', 'mjölk', 'volume', 150],
  ['1/2 tsk salt', 'salt', 'volume', 2.5],
  ['2-3 morötter', 'morötter', 'count', 3],
  ['1 gul lök (stor)', 'gul lök', 'count', 1],
  ['8 klyftor vitlök', 'vitlök', 'klyftor', 8],
  ['2 msk olivolja (plus lite extra)', 'olivolja', 'volume', 30],
  ['3 vitlöksklyftor, finrivna', 'vitlök', 'klyftor', 3],
  ['1 finhackad vitlöksklyfta', 'vitlök', 'klyftor', 1],
  ['5 st vitlöksklyfta', 'vitlök', 'klyftor', 5],
  ['2 st citroner', 'citroner', 'count', 2],
  ['2 gula lökar', 'gul lök', 'count', 2],
  ['salt', 'salt', 'none', 0],
  ['1 lime', 'lime', 'count', 1],
]) {
  test(`parses "${line}"`, () => assert.deepEqual(parse(line), { name, kind, amount }));
}

test('formats sensible units', () => {
  assert.equal(format('volume', 300), '3 dl');
  assert.equal(format('volume', 1500), '1 ½ l');
  assert.equal(format('weight', 1200), '1,2 kg');
  assert.equal(format('count', 0.5), '½ st');
  assert.equal(format('count', 1), '1 st');
  assert.equal(format('tärningar', 1), '1 tärning');
  assert.equal(format('tärningar', 3), '3 tärningar');
});
test('scales a line', () => {
  assert.equal(scaleLine('500 g blandfärs', 0.5), '250 g blandfärs');
  assert.equal(scaleLine('2 ägg', 1.5), '3 ägg');
  assert.equal(scaleLine('salt', 2), 'salt');
  assert.equal(scaleLine('2 vitlöksklyftor', 2), '4 vitlöksklyftor');
  assert.equal(scaleLine('2 msk ättiksprit 12%', 2), '4 msk ättiksprit 12%');
  assert.equal(scaleLine('5 dl vispgrädde', 0.5), '2 ½ dl vispgrädde');
  assert.equal(scaleLine('2 tärningar buljong', 0.5), '1 tärning buljong');
});
test('writes "st" for things you count, also next to another unit', () => {
  const { buy } = build([{ title: 'A', factor: 1, ingredients: ['1 citron', '2 gula lökar', '1 vitlök', '2 vitlöksklyftor'] }]);
  assert.deepEqual(buy.map((i) => `${i.name} ${i.amount}`), ['citron 1 st', 'gul lök 2 st', 'vitlök 1 st + 2 klyftor']);
});
test('adds up the same ingredient, separates pantry and skips water', () => {
  const list = build([
    { title: 'A', factor: 1, ingredients: ['1 dl mjölk', '1 tsk salt', '1 dl ljummet vatten max 37°'] },
    { title: 'B', factor: 2, ingredients: ['1 dl Mjölk', 'salt', 'färsk persilja'] },
  ]);
  assert.deepEqual(list.buy.map((i) => [i.name, i.amount, i.dishes]), [['färsk persilja', '', ['B']], ['mjölk', '3 dl', ['A', 'B']]]);
  assert.deepEqual(list.pantry.map((i) => [i.name, i.amount]), [['salt', '1 tsk']]);
});
