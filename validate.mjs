// The rules for recipes and designs. The validate functions return a list of problems, in Swedish.
import { LIMITS } from './recipe.mjs';

export const CATEGORIES = ['Kött', 'Kyckling', 'Fisk', 'Vegetariskt', 'Soppa', 'Efterrätt', 'Övrigt'];

const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max;
const isCount = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;

const RULES = {
  title: [(v) => isText(v, LIMITS.title), `Namnet ska vara 1–${LIMITS.title} tecken`],
  url: [isHttps, 'Länken ska börja med https://'],
  category: [(v) => CATEGORIES.includes(v), `Välj en kategori: ${CATEGORIES.join(', ')}`],
  image: [isHttps, 'Bildens länk ska börja med https://'],
  minutes: [(v) => isCount(v, 2880), 'Tiden ska vara ett helt antal minuter'],
  servings: [(v) => isCount(v, 100), 'Portioner ska vara ett helt antal från 1 till 100'],
  ingredients: [(v) => Array.isArray(v) && v.length > 0 && v.length <= LIMITS.lines && v.every((line) => isText(line, LIMITS.line)),
    `Ingredienserna ska vara högst ${LIMITS.lines} rader med högst ${LIMITS.line} tecken var`],
};
const REQUIRED = ['title', 'url', 'category'];

// A starter recipe is only a name, a link and a category. This repo never contains other people's recipes.
export const validateStarter = (recipe) => validate(recipe, REQUIRED);
export const validateRecipe = (recipe) => validate(recipe, Object.keys(RULES));

export const themeName = (css) => css.match(/^\/\* Namn: (.{1,30}) \*\//)?.[1];

const COLOURS = ['paper', 'ink', 'soft-ink', 'wash', 'line', 'accent', 'on-accent', 'accent-wash'];
// Text and the background it is written on. 4.5 is the limit for easy reading in the accessibility rules, WCAG AA.
const TEXT_ON = [['ink', 'paper'], ['ink', 'wash'], ['ink', 'accent-wash'], ['soft-ink', 'paper'], ['soft-ink', 'wash'],
  ['soft-ink', 'accent-wash'], ['accent', 'paper'], ['accent', 'wash'], ['on-accent', 'accent']];

export function validateTheme(css) {
  const colours = Object.fromEntries(COLOURS.map((name) => [name, css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, 'i'))?.[1]]));
  const missing = COLOURS.filter((name) => !colours[name]);
  return [
    ...(themeName(css) ? [] : ['Första raden ska vara designens namn: /* Namn: Mitt tema */']),
    ...missing.map((name) => `--${name} ska vara en färg med sex tecken, till exempel #1b2a2f`),
    ...['font', 'radius'].filter((name) => !css.includes(`--${name}:`)).map((name) => `--${name} saknas`),
    ...(/@import|https?:|\/\/[a-z]/i.test(css) ? ['Designen får inte hämta något från internet. Lägg typsnitt i fonts/'] : []),
    ...(missing.length ? [] : TEXT_ON.filter(([text, back]) => contrast(colours[text], colours[back]) < 4.5)
      .map(([text, back]) => `--${text} syns för dåligt mot --${back}. Kontrasten är ${contrast(colours[text], colours[back]).toFixed(1)}, minst 4.5 behövs`)),
  ];
}

function contrast(one, other) {
  const [light, dark] = [one, other].map((hex) => {
    const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function validate(recipe, allowed) {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return ['Receptet ska vara ett objekt inom { }'];
  return [
    ...Object.keys(recipe).filter((key) => !allowed.includes(key)).map((key) => `Fältet "${key}" ska inte vara med`),
    ...allowed.filter((key) => REQUIRED.includes(key) || recipe[key] !== undefined)
      .filter((key) => !RULES[key][0](recipe[key])).map((key) => RULES[key][1]),
  ];
}

function isHttps(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
