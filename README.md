# Veckomenyn

Din egen receptbok på din egen dator. Planera maten dag för dag, få en färdig inköpslista och skriv ut.

Det här är ett övningsrepo. Här får du göra din första pull request, även om du aldrig har kodat.

## Starta

Du behöver [Node](https://nodejs.org) 22 eller senare, inget annat. Hämta repot till din dator och kör sedan det här i mappen:

```bash
npm start
```

Sidan öppnas på http://localhost:4646. Låt terminalfönstret vara öppet medan du använder den, och avsluta med Ctrl+C.

Första gången hämtas startrecepten från receptsajterna. Det tar ungefär en minut.

## Planera och handla

- **Planera** visar de dagar du väljer, högst 31 åt gången. Maten sparas på sitt datum, så inget försvinner när du byter dagar.
- **Portioner** högst upp gäller nya rätter. Det du redan har planerat ändrar du på varje rätt, till exempel när ni är åtta på lördag.
- **Inköpslista** gäller de rätter du kryssar i. Tryck på **Markera som handlat** när du är klar, så kommer de rätterna inte med nästa gång.
- **Design** byter utseende på sidan.

## Dina egna recept

Tryck på **+ Lägg till recept** och klistra in länken.

| Sajt | Vad som hämtas |
|---|---|
| Arla, Köket, Hemköp | Namn, foto och ingredienser, oftast även tid och portioner |
| Coop | Namn och foto. Ingredienserna klistrar du in själv |
| ICA | Inget, sajten tillåter inte hämtning. Du fyller i själv |

Andra sajter fungerar om de delar receptdata på samma sätt som för sökmotorer.

Säger Arla "The request is blocked" när du öppnar ett recept? Det är ett fel på deras sajt som kan komma när du har tittat på två recept. Ta bort kakorna för arla.se eller öppna länken i ett inkognitofönster.

Dina recept och din meny sparas i mappen `my-data/`. Den står i `.gitignore`, så den följer aldrig med till GitHub. Vill du ha en säkerhetskopia kopierar du mappen.

## Din första PR: lägg till ett startrecept

Du kan göra allt direkt på GitHub, utan att installera något. Skapa en fil i `starter/`, till exempel `starter/fisktacos.json`. Använd bara a–z, 0–9 och bindestreck i filnamnet.

```json
{
  "title": "Fisktacos",
  "url": "https://www.arla.se/recept/fisktacos/",
  "category": "Fisk"
}
```

Kategorin är Kött, Kyckling, Fisk, Vegetariskt, Soppa, Efterrätt eller Övrigt. Välj en sajt som går att hämta från, alltså inte ICA eller Coop. GitHub kontrollerar filen när du skickar in den. Har du repot på din dator kan du köra `npm test` först.

Är det ditt första bidrag här väntar kontrollen tills någon har godkänt den. Det är normalt, du har inte gjort något fel.

**Bara namn, länk och kategori.** Repot är publikt, och ingredienser, foton och instruktioner tillhör receptsajterna. De hämtas i stället till var och ens egen dator.

## Bygg en egen design

En design är en enda fil i `themes/`. Kopiera `themes/ljus.css`, ge filen ett eget namn med bara a–z, 0–9 och bindestreck, och byt namnet på första raden:

```css
/* Namn: Sjuttiotal */
```

Ändra sedan färger, typsnitt och hörn. Ladda om sidan och välj designen i menyn **Design**. `npm test` säger till om en färg saknas eller om texten blir svår att läsa mot sin bakgrund.

Vill du ha ett annat typsnitt lägger du filen (`.woff2`) och licensen i `fonts/`. Välj ett med fri licens, till exempel SIL Open Font License.

## Idéer att bygga

| Svårighet | Idé |
|---|---|
| Alltid öppen | Lägg till ett startrecept |
| Alltid öppen | Bygg en egen design |
| Lätt | Visa samma vara på en rad i inköpslistan |
| Lagom | Filtrera receptboken på kategori |
| Lagom | Slumpa fram en meny |
| Lagom | Byta kategori på ett recept |
| Lagom | Sätta betyg på recept |
| Svårare | Sortera inköpslistan efter butikens avdelningar |
| Svårare | Använda en gammal meny igen |

Egna idéer är lika välkomna. Skriv en issue med mallen **Egen idé** och berätta vad du vill bygga.

## Filer

- `starter/`: startrecepten, ett per fil
- `server.mjs`: hjälpprogrammet som visar sidan. Svarar bara den egna datorn
- `recipe.mjs`: läser ett recept från en länk
- `store.mjs`: läser och sparar filer
- `validate.mjs`: reglerna för recept och designer, och kategorierna
- `shopping.js`: räknar ihop inköpslistan
- `plan.js`: räknar med datum, och håller reda på vad som är handlat
- `themes/`: designerna, en per fil
- `index.html`, `style.css`, `app.js`: sidan
- `fonts/`: Figtree, SIL Open Font License

## Licens

Koden har [MIT-licens](LICENSE): använd, ändra och dela den som du vill. Typsnittet Figtree har en egen licens i `fonts/figtree-OFL.txt`. Recepten tillhör receptsajterna.
