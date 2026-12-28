const { MEALS } = Plan;
const cards = new Map(); // the recipe book: id -> recipe
const $ = (id) => document.getElementById(id);

// days: the planned dishes by date, see plan.js. from, to: the days shown. portions: for dishes without their own number.
// have: ticked shopping items. removed: items taken off the list. theme: the chosen design.
// own: items the user typed. hidden: starter recipes the user has removed from the book.
let state = cleanState({});
let undoAction = null;
let dragged = null; // { id, meal, from } while a recipe is being dragged. from = { day, index } or null, day is a date
let fetched = {}; // what the add dialog got from the recipe page
let lastSave = Promise.resolve();
let toastTimer;

/* State */

function cleanState(saved) {
  return {
    ...Plan.read(saved, Plan.today(), (id) => cards.has(id)),
    theme: saved.theme || 'ljus',
    portions: Number.isInteger(saved.portions) ? saved.portions : 4,
    have: saved.have || [],
    removed: saved.removed || [],
    own: saved.own || [],
    hidden: saved.hidden || [],
  };
}

async function api(method, path, body) {
  const response = await fetch(`/api/${path}`, { method, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('Veckomenyn är inte igång. Kör npm start i terminalen och ladda om sidan.'); });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function update(changes) {
  state = { ...state, ...changes };
  const saved = state;
  lastSave = lastSave.then(() => api('PUT', 'menu', saved)).catch((error) => toast(`Inte sparat. ${error.message}`));
  render();
}

function updateWithUndo(changes, message) {
  const before = Object.fromEntries(Object.keys(changes).map((key) => [key, state[key]]));
  update(changes);
  toast(message, () => update(before));
}

// Forget ticks and removals for items that no recipe needs any more, so they come back next time.
function dayChanges(days) {
  const coming = Plan.upcoming(days, Plan.today()).flatMap(([, dishes]) => dishes.filter((dish) => !dish.shopped));
  const needed = new Set(allItems(coming).map((item) => item.key));
  const keep = (key) => needed.has(key) || key.startsWith('eget:');
  return { days, have: state.have.filter(keep), removed: state.removed.filter(keep) };
}

const setDays = (days, message) => updateWithUndo(dayChanges(days), message);
const dishesOn = (day) => state.days[day] || [];
const shownDays = () => Plan.range(state);
const shownDishes = () => shownDays().flatMap(dishesOn);
const pickedDishes = () => Plan.picked(state.days, Plan.today());

function place(id, meal, day, from = null) {
  const { pick, ...dish } = from ? dishesOn(from.day)[from.index] : { id };
  const days = from ? withoutDish(from) : { ...state.days };
  days[day] = [...(days[day] || []), { ...dish, meal }].sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal));
  setDays(days, `${cards.get(id).title}: ${Plan.dayName(day)}, ${meal.toLowerCase()}.`);
}

const changeDish = ({ day, index }, change) => ({ ...state.days, [day]: dishesOn(day).map((dish, i) => (i === index ? { ...dish, ...change } : dish)) });
const withoutDish = ({ day, index }) => ({ ...state.days, [day]: dishesOn(day).filter((_, i) => i !== index) });
const removeDish = (from) => setDays(withoutDish(from), `${cards.get(dishesOn(from.day)[from.index].id).title} är borttagen.`);

// A dish with the usual number of portions follows the number at the top of the page.
const portionsFor = (dish) => dish.portions || state.portions;
const setPortions = (from, portions) => update({ days: changeDish(from, { portions: portions === state.portions ? undefined : portions }) });

const defaultMeal = (card) => (card.category === 'Efterrätt' ? 'Efterrätt' : 'Middag');
const factorFor = (dish) => {
  const { servings } = cards.get(dish.id);
  return servings ? portionsFor(dish) / servings : 1;
};

function buildList(dishes) {
  return Shopping.build(dishes.map((dish) => ({ ...cards.get(dish.id), factor: factorFor(dish) })).filter((dish) => dish.ingredients));
}

function allItems(dishes) {
  const { buy, pantry } = buildList(dishes);
  return [...buy, ...pantry];
}

// Your own items stay until they are ticked.
function markShopped() {
  const count = pickedDishes().length;
  updateWithUndo({
    days: Plan.markShopped(state.days, Plan.today(), state.portions),
    own: state.own.filter((name) => !state.have.includes(`eget:${name}`)),
    have: [],
    removed: [],
  }, count === 1 ? '1 rätt är markerad som handlad.' : `${count} rätter är markerade som handlade.`);
}

function shoppingList() {
  const { buy, pantry } = buildList(pickedDishes());
  const isLeft = (item) => !state.removed.includes(item.key);
  return {
    buy: buy.filter(isLeft),
    pantry: pantry.filter(isLeft),
    own: state.own.map((name) => ({ key: `eget:${name}`, name, amount: '', dishes: [] })),
  };
}

// Recipe items are hidden, because the list is worked out from the recipes. The user's own items are deleted.
function removeItems(items) {
  const keys = items.map((item) => item.key);
  updateWithUndo({
    removed: [...state.removed, ...keys.filter((key) => !key.startsWith('eget:'))],
    own: state.own.filter((name) => !keys.includes(`eget:${name}`)),
    have: state.have.filter((key) => !keys.includes(key)),
  }, items.length === 1 ? `${items[0].name} är borttagen.` : `${items.length} varor är borttagna.`);
}

function tickedItems() {
  const { buy, pantry, own } = shoppingList();
  return [...buy, ...pantry, ...own].filter((item) => state.have.includes(item.key));
}

/* Small helpers */

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function button(text, label, onClick) {
  const node = el('button', { type: 'button', className: 'link', textContent: text });
  node.setAttribute('aria-label', label);
  node.addEventListener('click', onClick);
  return node;
}

function duration(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} tim${rest ? ` ${rest} min` : ''}`;
}

const facts = (card) => [card.source, card.minutes && duration(card.minutes)].filter(Boolean).join(', ');

function recipeLink(card) {
  return el('a', {
    href: card.url, target: '_blank', rel: 'noopener', draggable: false,
    textContent: card.title, title: `Öppna receptet hos ${card.source}`,
  });
}

// The picture is shown straight from the recipe site. If it is missing, show the site's name instead.
function picture(card) {
  const fallback = () => el('div', { className: 'picture', textContent: card.status === 'loading' ? 'Hämtar …' : card.source });
  if (!card.image) return fallback();
  const image = el('img', { className: 'picture', src: card.image, alt: '', loading: 'lazy', draggable: false });
  image.addEventListener('error', () => image.replaceWith(fallback()));
  return image;
}

function makeDraggable(node, id, meal, from) {
  node.draggable = true;
  node.addEventListener('dragstart', (event) => {
    dragged = { id, meal, from };
    event.dataTransfer.setData('text/plain', cards.get(id).title);
    event.dataTransfer.effectAllowed = 'move';
    node.classList.add('dragging');
  });
  node.addEventListener('dragend', () => {
    dragged = null;
    node.classList.remove('dragging');
  });
}

function toast(message, undo = null) {
  undoAction = undo;
  clearTimeout(toastTimer);
  $('toast-text').textContent = message;
  $('undo').hidden = !undo;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 7000);
}

/* Planning view */

function recipeCard(card) {
  const node = el('article', { className: 'recipe' }, picture(card),
    el('h3', {}, recipeLink(card)),
    el('p', { textContent: facts(card) }),
    el('p', { textContent: card.category }),
    el('div', { className: 'row' },
      button('Välj dag', `Välj dag: ${card.title}`, () => openPicker(card, defaultMeal(card))),
      button('Ta bort', `Ta bort ur receptboken: ${card.title}`, () => removeRecipe(card))));
  makeDraggable(node, card.id, defaultMeal(card), null);
  return el('li', {}, node);
}

function renderRecipes() {
  const visible = [...cards.values()].filter((card) => !state.hidden.includes(card.id));
  $('recipes').replaceChildren(...(visible.length ? visible.map(recipeCard)
    : [el('li', { textContent: 'Receptboken är tom. Lägg till ditt första recept.' })]));
  $('restore-starters').hidden = !state.hidden.length;
  $('restore-starters').textContent = `Ta tillbaka borttagna startrecept (${state.hidden.length})`;
}

function portionButtons(dish, from) {
  const { title } = cards.get(dish.id);
  const count = portionsFor(dish);
  const step = (text, label, change, disabled) => {
    const node = el('button', { type: 'button', textContent: text, disabled });
    node.setAttribute('aria-label', `${label}: ${title}`);
    node.addEventListener('click', () => setPortions(from, count + change));
    return node;
  };
  return el('div', { className: 'portions' }, step('−', 'Färre portioner', -1, count <= 1),
    el('span', { textContent: `${count} port` }), step('+', 'Fler portioner', 1, count >= 20));
}

function menuEntry(dish, day, index) {
  const card = cards.get(dish.id);
  const from = { day, index };
  const node = el('article', { className: 'entry' }, picture(card),
    el('div', {}, el('p', {}, dish.meal, ...(dish.shopped ? [', ', el('span', { className: 'bought', textContent: 'handlat' })] : [])),
      el('h4', {}, recipeLink(card)), el('p', { textContent: facts(card) }), portionButtons(dish, from)),
    el('div', { className: 'actions' },
      button('Ändra', `Ändra: ${card.title}`, () => openPicker(card, dish.meal, from)),
      button('Ta bort', `Ta bort: ${card.title}`, () => removeDish(from))));
  makeDraggable(node, dish.id, dish.meal, from);
  return node;
}

const capital = (text) => text[0].toUpperCase() + text.slice(1);

function renderMenu() {
  // Only when it differs: setting the value interrupts someone who is typing a date.
  for (const end of ['from', 'to']) if ($(end).value !== state[end]) $(end).value = state[end];
  $('week').replaceChildren(...shownDays().map((day) => {
    const dishes = dishesOn(day);
    const item = el('li', {}, el('h3', { textContent: capital(Plan.dayName(day)) + (day === Plan.today() ? ', i dag' : '') }),
      el('div', { className: 'entries' }, ...(dishes.length
        ? dishes.map((dish, index) => menuEntry(dish, day, index))
        : [el('p', { className: 'empty', textContent: 'Inget planerat' })])));
    item.addEventListener('dragover', (event) => {
      if (!dragged) return;
      event.preventDefault();
      item.classList.add('over');
    });
    item.addEventListener('dragleave', (event) => {
      if (!item.contains(event.relatedTarget)) item.classList.remove('over');
    });
    item.addEventListener('drop', (event) => {
      event.preventDefault();
      item.classList.remove('over');
      if (dragged && dragged.from?.day !== day) place(dragged.id, dragged.meal, day, dragged.from);
    });
    return item;
  }));
  $('clear').disabled = !shownDishes().length;
}

// While a year is typed, the field holds dates like 0002-01-01. Wait for a real one.
function changePeriod(end) {
  const value = $(end).value;
  if (Plan.isDay(value) && value !== state[end]) update(Plan.changePeriod(state, { [end]: value }));
}

function openPicker(card, meal, from = null) {
  $('picker-title').textContent = card.title;
  $('picker-meals').replaceChildren($('picker-meals').firstElementChild, ...MEALS.map((name) =>
    el('label', {}, el('input', { type: 'radio', name: 'meal', value: name, checked: name === meal }), ` ${name}`)));
  $('picker-days').replaceChildren(...shownDays().map((day) => {
    const planned = dishesOn(day).map((dish) => cards.get(dish.id).title).join(', ');
    const choice = el('button', { type: 'button' }, el('strong', { textContent: capital(Plan.dayName(day)) }), el('span', { textContent: planned }));
    choice.addEventListener('click', () => {
      $('picker').close();
      place(card.id, $('picker-meals').querySelector(':checked').value, day, from);
    });
    return choice;
  }));
  $('picker').showModal();
}

/* Recipe book */

async function loadBook() {
  const book = await api('GET', 'book');
  cards.clear();
  for (const recipe of book.recipes) cards.set(recipe.id, recipe);
  return book;
}

// Starter recipes are fetched from the recipe sites the first time. Show them as they arrive.
async function followFetching(before = '') {
  if (![...cards.values()].some((card) => card.status === 'loading')) return;
  await new Promise((done) => { setTimeout(done, 2000); });
  if (dragged) return followFetching(before);
  try {
    await loadBook();
  } catch {
    return; // The helper program has stopped. The next change says so.
  }
  const now = [...cards.values()].map((card) => card.status).join();
  if (now !== before) render();
  return followFetching(now);
}

// A removed recipe also leaves the menu. Own recipes are deleted, starter recipes are only hidden.
async function removeRecipe(card) {
  const { days, have, removed, hidden } = state;
  const changes = dayChanges(Plan.mapDishes(days, (dish) => (dish.id === card.id ? null : dish)));
  const message = `${card.title} är borttaget ur receptboken.`;
  if (!card.own) return updateWithUndo({ ...changes, hidden: [...hidden, card.id] }, message);
  try {
    await api('DELETE', 'recipes', { id: card.id });
  } catch (error) {
    return toast(error.message);
  }
  cards.delete(card.id);
  update(changes);
  toast(message, async () => {
    try {
      const id = await saveRecipe(card);
      update({ have, removed, days: Plan.mapDishes(days, (dish) => (dish.id === card.id ? { ...dish, id } : dish)) });
    } catch (error) {
      toast(error.message);
    }
  });
}

async function saveRecipe({ title, url, category, image, minutes, servings, ingredients }) {
  const { id } = await api('POST', 'recipes', { title, url, category, image, minutes, servings, ingredients });
  await loadBook();
  return id;
}

function showAddMessage(text) {
  $('add-message').textContent = text;
  $('add-message').hidden = !text;
}

function openAddDialog() {
  $('add-form').reset();
  fetched = {};
  showAddMessage('');
  $('add-fields').hidden = true;
  $('add-dialog').showModal();
}

async function fetchIntoForm() {
  const fields = $('add-form').elements;
  const url = fields.url.value.trim();
  const known = [...cards.values()].find((card) => card.url === url);
  if (known && state.hidden.includes(known.id)) {
    $('add-dialog').close();
    return updateWithUndo({ hidden: state.hidden.filter((id) => id !== known.id) }, `${known.title} är tillbaka i receptboken.`);
  }
  if (known) return showAddMessage(`${known.title} finns redan i din receptbok.`);
  if (!url.startsWith('https://')) return showAddMessage('Klistra in hela länken. Den ska börja med https://');

  $('fetch').disabled = true;
  showAddMessage('Hämtar …');
  try {
    fetched = await api('POST', 'fetch', { url });
    showAddMessage(fetched.ingredients ? 'Kontrollera att allt stämmer och välj kategori.'
      : 'Ingredienserna gick inte att hämta. Klistra in dem själv, en per rad.');
  } catch (error) {
    fetched = {};
    showAddMessage(error.message);
  }
  $('fetch').disabled = false;
  fields.title.value = fetched.title || '';
  fields.servings.value = fetched.servings || '';
  fields.minutes.value = fetched.minutes || '';
  fields.ingredients.value = (fetched.ingredients || []).join('\n');
  $('add-fields').hidden = false;
  fields.title.focus();
}

async function submitRecipe(event) {
  event.preventDefault();
  if ($('add-fields').hidden) return fetchIntoForm();
  const fields = $('add-form').elements;
  const lines = fields.ingredients.value.split('\n').map((line) => line.trim()).filter(Boolean);
  try {
    await saveRecipe({
      title: fields.title.value.trim(), url: fields.url.value.trim(), category: fields.category.value, image: fetched.image,
      minutes: Number(fields.minutes.value) || undefined, servings: Number(fields.servings.value) || undefined,
      ingredients: lines.length ? lines : undefined,
    });
  } catch (error) {
    return showAddMessage(error.message);
  }
  $('add-dialog').close();
  render();
  toast(`${fields.title.value.trim()} finns nu i din receptbok.`);
}

/* Shopping view */

function shoppingItem(item) {
  const box = el('input', { type: 'checkbox', checked: state.have.includes(item.key) });
  box.addEventListener('change', () => {
    update({ have: box.checked ? [...state.have, item.key] : state.have.filter((key) => key !== item.key) });
  });
  return el('li', {}, el('label', {}, box, el('span', {}, el('strong', { textContent: item.name }), ` ${item.amount}`),
    el('small', { textContent: item.dishes.join(', ') })),
  button('Ta bort', `Ta bort: ${item.name}`, () => removeItems([item])));
}

function listNotes() {
  const unique = [...new Set(pickedDishes().map((dish) => cards.get(dish.id)))];
  const notes = [];
  for (const card of unique) {
    if (card.status === 'loading') notes.push([card, ' hämtas fortfarande. Ingredienserna kommer strax.']);
    else if (!card.ingredients) notes.push([card, ' saknar ingredienser här. Öppna receptet och lägg till dem under Eget.']);
    else if (!card.servings) notes.push([card, ' anger inte antal portioner, så mängderna är som i receptet.']);
  }
  return notes;
}

function checkbox(checked, onChange) {
  const box = el('input', { type: 'checkbox', checked });
  box.addEventListener('change', () => onChange(box.checked));
  return box;
}

const pickDishes = (pick, matches = () => true) => update({
  days: Plan.mapDishes(state.days, (dish, day) => (matches(day) && !dish.shopped ? { ...dish, pick } : dish)),
});

function pickDay([day, dishes]) {
  const left = dishes.filter((dish) => !dish.shopped);
  const name = capital(Plan.dayName(day));
  let heading = el('strong', { textContent: name });
  if (left.length > 1) {
    const count = left.filter(Plan.isPicked).length;
    const box = checkbox(count === left.length, (checked) => pickDishes(checked, (other) => other === day));
    box.indeterminate = count > 0 && count < left.length;
    heading = el('label', {}, box, heading);
  }
  return el('li', {}, heading, el('div', {}, ...dishes.map((dish, index) => {
    const { title } = cards.get(dish.id);
    if (dish.shopped) {
      return el('p', {}, `${title}, handlat `, button('Handla igen', `Handla igen: ${title}`,
        () => update({ days: changeDish({ day, index }, { shopped: undefined, pick: undefined }) })));
    }
    const box = checkbox(Plan.isPicked(dish), (pick) => update({ days: changeDish({ day, index }, { pick }) }));
    return el('label', {}, box, el('span', {}, `${title} `, el('small', { textContent: `${portionsFor(dish)} port` })));
  })));
}

function shopIntro(coming, picked) {
  if (!coming.length) return 'Planera minst en rätt från i dag och framåt, så fylls listan på här.';
  if (picked.length) return 'Ta bort det du redan har, en vara i taget eller flera förkryssade på en gång.';
  return coming.every((dish) => dish.shopped) ? 'Allt du har planerat är handlat.' : 'Välj minst en rätt att handla för, så fylls listan på här.';
}

function renderShopping() {
  const list = shoppingList();
  const coming = Plan.upcoming(state.days, Plan.today()).filter(([, dishes]) => dishes.length);
  const picked = pickedDishes();
  $('picks').hidden = !coming.length;
  $('pick-days').replaceChildren(...coming.map(pickDay));
  $('shopped').disabled = !picked.length;
  $('shop-intro').textContent = shopIntro(coming.flatMap(([, dishes]) => dishes), picked);
  $('notes').replaceChildren(...listNotes().map(([card, text]) => el('p', {}, recipeLink(card), text)));
  const fill = (id, items, emptyText) => $(id).replaceChildren(...(items.length
    ? items.map(shoppingItem) : [el('li', { textContent: emptyText })]));
  fill('buy', list.buy, 'Inget än');
  fill('pantry', list.pantry, 'Inget än');
  fill('own', list.own, 'Till exempel frukt, kaffe eller blöjor');
  const ticked = tickedItems().length;
  $('remove-ticked').disabled = !ticked;
  $('remove-ticked').textContent = ticked ? `Ta bort förkryssade (${ticked})` : 'Ta bort förkryssade';
  const removed = allItems(picked).filter((item) => state.removed.includes(item.key));
  $('removed').hidden = !removed.length;
  $('removed-text').textContent = `Borttaget från listan: ${removed.map((item) => item.name).join(', ')}.`;
}

async function copyList() {
  const { buy, pantry, own } = shoppingList();
  const lines = [...buy, ...pantry, ...own].filter((item) => !state.have.includes(item.key))
    .map((item) => `${item.name} ${item.amount}`.trim());
  if (!lines.length) return toast('Listan är tom.');
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    toast('Listan är kopierad. Klistra in den i en anteckning eller ett sms.');
  } catch {
    toast('Webbläsaren tillät inte kopiering. Använd Skriv ut i stället.');
  }
}

/* Print */

function printPages({ menu, list, dishes }) {
  const pages = [];
  if (menu) {
    pages.push(el('section', {}, el('h1', { textContent: `Meny ${Plan.periodName(state)}` }), el('dl', {}, ...shownDays().flatMap((day) => [
      el('dt', { textContent: capital(Plan.dayName(day)) }),
      el('dd', {}, ...(dishesOn(day).length ? dishesOn(day).map((dish) => {
        const card = cards.get(dish.id);
        return el('p', {}, el('strong', { textContent: card.title }), ` ${dish.meal.toLowerCase()}, ${portionsFor(dish)} portioner, ${facts(card)}`);
      }) : [el('p', { textContent: ' ' })])),
    ]))));
  }
  if (list) {
    const items = shoppingList();
    const group = (title, all) => {
      const left = all.filter((item) => !state.have.includes(item.key));
      return left.length ? [el('h2', { textContent: title }),
        el('ul', {}, ...left.map((item) => el('li', {}, `${item.name} ${item.amount}`)))] : [];
    };
    const missing = listNotes().filter(([card]) => !card.ingredients).map(([card]) => card.title);
    pages.push(el('section', {}, el('h1', { textContent: 'Inköpslista' }),
      ...(missing.length ? [el('p', { textContent: `Ingredienser saknas för: ${missing.join(', ')}` })] : []),
      ...group('Att handla', items.buy), ...group('Kolla att du har hemma', items.pantry), ...group('Eget', items.own)));
  }
  if (dishes) {
    // The same dish twice is printed once, unless the portions differ.
    const unique = new Map(shownDishes().map((dish) => [`${dish.id} ${portionsFor(dish)}`, dish]));
    pages.push(el('section', {}, el('h1', { textContent: 'Ingredienser per rätt' }), ...[...unique.values()].map((dish) => {
      const card = cards.get(dish.id);
      return el('article', {}, el('h2', { textContent: card.title }),
        el('p', { textContent: `${card.servings ? `${portionsFor(dish)} portioner. ` : ''}Gör så här: ${card.url}` }),
        el('ul', {}, ...(card.ingredients || ['Se receptet']).map((line) => el('li', { textContent: Shopping.scaleLine(line, factorFor(dish)) }))));
    })));
  }
  $('paper').replaceChildren(...pages);
  if (pages.length) window.print();
}

/* Start */

function showView(view) {
  $('plan').hidden = view !== 'plan';
  $('shop').hidden = view !== 'shop';
  for (const tab of document.querySelectorAll('[data-view]')) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

function render() {
  $('portions').textContent = `Oftast ${state.portions} portioner`;
  $('theme').value = state.theme;
  $('fewer').disabled = state.portions <= 1;
  $('more').disabled = state.portions >= 20;
  renderRecipes();
  renderMenu();
  renderShopping();
}

for (const tab of document.querySelectorAll('[data-view]')) tab.addEventListener('click', () => showView(tab.dataset.view));
for (const close of document.querySelectorAll('[data-close]')) close.addEventListener('click', () => close.closest('dialog').close());
$('fewer').addEventListener('click', () => update({ portions: state.portions - 1 }));
$('more').addEventListener('click', () => update({ portions: state.portions + 1 }));
for (const end of ['from', 'to']) {
  $(end).addEventListener('change', () => changePeriod(end));
  $(end).addEventListener('blur', () => { $(end).value = state[end]; });
}
$('earlier').addEventListener('click', () => update(Plan.movePeriod(state, -1)));
$('later').addEventListener('click', () => update(Plan.movePeriod(state, 1)));
$('from-today').addEventListener('click', () => update({ from: Plan.today(), to: Plan.addDays(Plan.today(), shownDays().length - 1) }));
$('clear').addEventListener('click', () => {
  const shown = shownDays();
  setDays(Plan.mapDishes(state.days, (dish, day) => (shown.includes(day) ? null : dish)), `${Plan.periodName(state)} är rensat.`);
});
$('theme').addEventListener('change', () => {
  $('theme-file').href = `themes/${$('theme').value}.css`;
  update({ theme: $('theme').value });
});
$('pick-all').addEventListener('click', () => pickDishes(true));
$('pick-none').addEventListener('click', () => pickDishes(false));
$('shopped').addEventListener('click', markShopped);
$('undo').addEventListener('click', () => {
  $('toast').hidden = true;
  undoAction();
});
$('add').addEventListener('click', openAddDialog);
$('fetch').addEventListener('click', fetchIntoForm);
$('add-form').addEventListener('submit', submitRecipe);
$('restore-starters').addEventListener('click', () => updateWithUndo({ hidden: [] }, 'Startrecepten är tillbaka i receptboken.'));
$('copy').addEventListener('click', copyList);
$('remove-ticked').addEventListener('click', () => removeItems(tickedItems()));
$('restore').addEventListener('click', () => updateWithUndo({ removed: [] }, 'Varorna är tillbaka på listan.'));
$('own-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('own-text').value.trim();
  if (name && !state.own.includes(name)) update({ own: [...state.own, name] });
  $('own-text').value = '';
});
$('print').addEventListener('click', () => {
  if (!shownDishes().length && !pickedDishes().length && !state.own.length) return toast('Planera minst en rätt först.');
  $('print-period').textContent = `Menyn för ${Plan.periodName(state)}`;
  $('print-dialog').showModal();
});
$('print-form').addEventListener('submit', () => {
  const choice = Object.fromEntries([...$('print-form').querySelectorAll('input')].map((input) => [input.name, input.checked]));
  setTimeout(() => printPages(choice)); // let the dialog close first
});

async function start() {
  showView('plan');
  try {
    const book = await loadBook();
    $('add-form').elements.category.append(...book.categories.map((name) => el('option', { value: name, textContent: name })));
    $('theme').append(...book.themes.map(({ id, name }) => el('option', { value: id, textContent: name })));
    state = cleanState(book.menu);
    if (!book.themes.some(({ id }) => id === state.theme)) state.theme = 'ljus';
    render();
    followFetching();
  } catch (error) {
    $('recipes').replaceChildren(el('li', { textContent: error.message }));
  }
}

start();
