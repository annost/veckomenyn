// Reads one recipe page. Uses the structured recipe data that sites publish for search engines.
// The method text ("Gör så här") is never read. The picture is only linked, not downloaded.
export const LIMITS = { title: 100, line: 200, lines: 80 };

const SOURCES = { 'arla.se': 'Arla', 'koket.se': 'Köket', 'hemkop.se': 'Hemköp', 'ica.se': 'ICA', 'coop.se': 'Coop' };

// Subheadings that some sites mix in with the ingredients.
const HEADING = /^(sås|servering|till servering|topping|sallad|garnering|tillbehör|fyllning|deg|knäckigt skal|\p{L}*dressing):?$/iu;

export function sourceOf(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return SOURCES[host] || host;
}

export async function fetchRecipe(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!response) throw new Error('Sidan gick inte att nå. Kontrollera länken och din uppkoppling.');
  if (response.status === 404) throw new Error('Sidan finns inte. Kontrollera länken.');
  if (!response.ok) throw new Error('Sajten tillåter inte hämtning. Fyll i receptet själv.');
  return readRecipe(await response.text());
}

// Returns the fields that could be found. Without recipe data, that is only the title and picture.
export function readRecipe(html) {
  const recipe = findRecipe(html);
  if (!recipe) {
    return clean({ title: meta(html, 'og:title')?.split(/\s+[-|–]\s+/)[0], image: meta(html, 'og:image') });
  }
  const image = [recipe.image].flat()[0];
  return clean({
    title: recipe.name,
    image: typeof image === 'string' ? image : image?.url,
    minutes: toMinutes(recipe.totalTime),
    servings: Number(String([recipe.recipeYield].flat()[0] ?? '').match(/\d+/)?.[0]),
    ingredients: [recipe.recipeIngredient || []].flat(),
  });
}

function clean({ title, image, minutes, servings, ingredients = [] }) {
  const lines = ingredients.map((line) => withoutBrand(decode(line)).slice(0, LIMITS.line))
    .filter((line) => line && !HEADING.test(line)).slice(0, LIMITS.lines);
  return {
    title: decode(title || '').slice(0, LIMITS.title),
    ...(/^https:\/\//.test(image || '') && { image: resize(decode(image)) }),
    ...(minutes >= 1 && minutes <= 2880 && { minutes }),
    ...(servings >= 1 && servings <= 100 && { servings }),
    ...(lines.length && { ingredients: lines }),
  };
}

function findRecipe(html) {
  for (const [, json] of html.matchAll(/<script[^>]*ld(?:\+|&#x2B;)json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const nodes = [JSON.parse(json)].flat().flatMap((node) => node?.['@graph'] || node);
      const found = nodes.find((node) => [node?.['@type']].flat().includes('Recipe'));
      if (found) return found;
    } catch {
      // Not valid JSON. Try the next block.
    }
  }
  return null;
}

function meta(html, property) {
  const tag = (html.match(/<meta[^>]*>/gi) || []).find((t) => t.includes(`"${property}"`));
  return tag?.match(/content="([^"]*)"/i)?.[1];
}

function toMinutes(duration) {
  const match = String(duration).match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return undefined;
  const [days, hours, minutes] = match.slice(1).map((n) => Number(n) || 0);
  return days * 1440 + hours * 60 + minutes;
}

// Some sites give a very large or very small picture. Ask for one that fits a card.
function resize(address) {
  if (address.startsWith('https://images.arla.com/')) {
    const sized = new URL(address);
    sized.searchParams.set('width', '600');
    sized.searchParams.set('height', '400');
    return sized.href;
  }
  if (address.startsWith('https://res.cloudinary.com/hemkop-eu/')) return address.replace('h_220', 'h_400').replace('w_240', 'w_600');
  return address;
}

function decode(text) {
  const named = { amp: '&', quot: '"', apos: "'", nbsp: ' ' };
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(amp|quot|apos|nbsp);/g, (_, name) => named[name])
    .replace(/\s+/g, ' ').trim();
}

function withoutBrand(line) {
  return line.replace(/\s+från Arla®?/g, '').replace(/Arla(?: Ko| Köket)?®?\s+(?:Eko(?:logisk)?\s+)?/g, '').replace(/®/g, '');
}
