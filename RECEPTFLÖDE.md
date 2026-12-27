# Receptflöde – lägga till, ändra och ta bort recept

Det här dokumentet är arbetsflödet för alla receptuppgifter i Mätt & Billigt. Elis ska kunna skriva *"lägg till det här receptet enligt receptflödet"* (med länk eller recepttext), eller motsvarande för att ändra eller ta bort ett recept, och Claude ska då följa det här dokumentet från start till leverans.

Målet är mindre handpåläggning **utan** sämre receptkvalitet eller sämre kostnadsberäkningar. `CLAUDE.md` gäller alltid i första hand: ingen merge till `main`, ingen Production, feature-gren, Elis beslutar i produkt- och designfrågor. Här står bara det som är specifikt för recept.

**Grundregler**
1. Läs först (avsnitt 1 och befintlig kod/data) och gör sedan. Gissa inte hur appen fungerar.
2. Ändra bara det uppgiften gäller. Ingen appkod, inget ingrediensregister, inga priser och ingen design ändras som sidoeffekt. Behöver receptet en sådan ändring: stanna, föreslå den separat och fråga.
3. Hitta aldrig på priser, källor, mått eller bilder, och beskriv aldrig något som verifierat som inte är det.
4. Lös rutinmässiga val själv och redovisa relevanta antaganden. Fråga bara när saknad information påverkar resultatet väsentligt (se 2.3).
5. Skilj alltid på vad kod/skript visar, vad som setts i webbläsaren och vad som setts på Preview/Production.

---

## 1. Så fungerar recepten i appen

Kartlagt i koden 2026-10-29 (60 recept). Där koden ändras senare gäller koden före detta dokument. Uppdatera i så fall dokumentet i samma uppgift.

### 1.1 Datamodell – `src/data/recipes.js`
Alla recept ligger i en enda array `RECIPES`. Ordningen spelar ingen roll för urvalet. Filen är indelad med kommentarsrubriker per omgång och proteintyp (antalen i rubrikerna är inaktuella). Nya recept läggs sist i arrayen, före `]`, under en egen rubrik. Det finns inget fält för källa, prisdatum eller verifieringsstatus.

| Fält | Konvention i befintliga recept | Används av |
|---|---|---|
| `id` | kebab-case, ASCII (å→a, ä→a, ö→o), unikt. **Samma som bildens filnamn.** Ändras aldrig för befintliga recept | Byt rätt, bildväg, React-nycklar |
| `name` | svenskt visningsnamn, unikt | UI, bildval-fallback |
| `description` | en mening, 36–91 tecken | receptkort och receptvy |
| `baseServings` | **4** | all skalning |
| `dietTypes` | veg: `['vegetarisk','blandkost']`. Kött/fisk: `['blandkost','kott-gront','proteinrikt']` (4 st har bara de två första). Ett vegetariskt recept har även `'somrigt'` | **bara `'vegetarisk'` styr urvalet** och valideras. Övriga värden är beskrivande |
| `familyFriendly` | boolean | hårt filter vid kostval "Familjevänligt", +20 poäng |
| `activeTimeMinutes` / `totalTimeMinutes` | heltal, aktiv ≤ total | poäng ("snabb": aktiv ≤ 25 och total ≤ 40), receptkortet, validering |
| `difficulty` | `'enkel'` (58 av 60) eller `'medel'` | används inte i logiken |
| `tags` | t.ex. `snabb`, `billig`, `familjevänlig`, `fryser bra`, `somrig` | **bara `'somrig'` används** (poäng vid kostval "Somrigt") |
| `mainIngredient` | huvudråvara som text | används inte i logiken |
| `proteinType` | `vegetariskt`, `kyckling`, `fisk`, `köttfärs`, `korv`, `nötkött`, `fläsk` | filter "Kött & grönt", variation, validering |
| `carbohydrateType` | `potatis`, `ris`, `pasta`, `couscous`, `bulgur`, `tortilla`, `bröd`, `nudlar`, `pannkaka`, `gnocchi` | variationsregel (max 2 per typ i urvalet) |
| `freezerFriendly` | boolean, **ska stämma med `freezerStorage`** ("Fryses ej…" ⇔ `false`) | receptvy, fryst-tips i planen |
| `servedWith` | kort visningstext, t.ex. "Serveras med ris" | **endast visning** – påverkar inte inköpslista eller pris |
| `fridgeStorage` / `freezerStorage` | t.ex. `'3 dagar'`, `'3 månader'`, `'Fryses ej (gräddsås)'` | receptvy, "Förvaring" |
| `equipmentRequired` | lista | används inte i logiken |
| `ingredients` | `{ name, ingredientId, quantity, unit, category }` och valfritt `priceKey` (se 1.3). `ingredientId` pekar på ingrediensregistret (se 1.8) | allt som rör pris, skalning och inköpslista; `ingredientId` styr "Uteslut ingredienser" |
| `instructions` | lista med steg (5–10 i befintliga recept, minst 2 krävs) | receptvyn "Gör så här" |
| `image` | `/recipe-images/<id>.jpg` | receptkort, receptvy, Byt rätt-miniatyr |

### 1.2 Ingredienser, enheter och kategorier
- **Enheter** (valideras): `g kg ml l dl cl st msk tsk krm`. Vätskor anges i `ml` (grädde, mjölk, kokosmjölk, vatten och buljong visas automatiskt som dl i receptvyn). Fyra recept anger Mjölk i `dl`, vilket också fungerar eftersom inköpslistan räknar om till ml.
- **Kategorier** (valideras, styr inköpslistans sektioner): `meat` (kött, fisk, skaldjur, chark), `dairy` (mejeri och ägg), `vegetables` (grönsaker, frukt, potatis), `canned` (konserver, baljväxter, tomatpuré, kokosmjölk), `pasta` (pasta, ris, spannmål, bröd, mjöl), `pantry` (kryddor, olja, buljong, såser, socker).
- **Styckevaror ska anges i `st`** (kravet valideras): gul lök/rödlök/schalottenlök, vitlök (klyftor), ägg, citron/lime, paprika/morot, buljongtärningar.
- **Namn ska vara identiska med befintliga ingredienser.** Inköpslistan slår ihop rader på normaliserat namn och enhetsfamilj (gemener, brusord som "färsk", "riven", "hackad" tas bort). Använd samma enhet som befintliga recept för samma vara, annars blir det två inköpsrader (se 1.5). Två stavningar ger två rader (t.ex. `Parmesan` och `Parmesanost`). Lista befintliga namn, enheter och kategorier innan du skriver ett nytt recept (se 2.3).
- **Samma ingrediens ska ha samma enhetsfamilj i hela biblioteket** (vikt, volym, antal, skedmått). Annars slår valideringen larm.
- **Skalning** (`ingredientRules.js`, `portionScaling.js`): upp till 6 portioner linjärt, därefter växer *kryddor/olja/soja/senap/ingefära/vitlök/buljong* i halva takten. Räknebara varor (`st`) avrundas bara för de ingredienser som finns i `COUNT_RULES`: gul lök, rödlök, schalottenlök, vitlök, morot, paprika, citron, lime, ägg, zucchini, aubergine, purjolök och buljong. **Alla andra `st`-varor skalas med decimaler** (t.ex. "1,8 st gurka" vid 7 portioner). Idag gäller det Bröd, Äpple, Gurka, Tomat, Hamburgerbröd och Lagerblad. Tortillabröd anges sedan 2026-11-19 som antal bröd (8 st per 4 portioner, alltid hela bröd vid heltal portioner) och köps i hela förpackningar à 8 (se 1.3). **En buljongtärning avrundas alltid till minst 1 hel** (granularitet 1), så en halv tärning går inte att ange; använd då flytande fond i skedmått (som `Kalvfond`). Använd därför för nya recept `g` för sådana varor, eller välj `st` bara när decimaler är acceptabla. Att lägga till en räknebar ingrediens är en appkodsändring och kräver Elis godkännande.
- Receptet skalas i planen till **ca 5–8 portioner per tillagningstillfälle** (idealet är 7; ibland färre). Kontrollera därför alltid mängderna vid 4, 7 och 11 portioner.

### 1.3 Priser – `src/data/referencePrices.js` och `src/utils/referencePricing.js`
- Priserna är **ungefärliga normalpriser**, inte verifierade butikspriser. Appen kallar dem uppskattningar och receptkostnader ska beskrivas så.
- En ingrediens matchas mot en produkt via `aliases` (exakt namn först, sedan delmatchning på hela ord). Flera ingredienser delar produkt: t.ex. `Kycklinglårfilé` och `Kycklingfärs` prissätts som Kycklingfilé (900 g, 100 kr), `Chorizo` som Korv, `Gnocchi` och `Spaghetti` som Pasta, `Parmesan` och `Mozzarella` som Ost, `Lime` som Citron.
- Förpackade varor köps i **hela förpackningar** (uppåt avrundat), lösviktsvaror (potatis, gul lök, morötter m.fl.) per kg, och **skedmått räknas som en hel förpackning** (för lösviktsvaror blir ett skedmått 0,5 kg; ingen nuvarande ingrediens påverkas). Matchar enhetsfamiljerna inte köps en förpackning.
- **Saknas produkten används tyst ett generiskt kategoripris** (t.ex. 25 kr för mejeri, 80 kr för protein, 20 kr för krydda). Raden får `isGenericEstimate: true` i API-svaret men **visas inte** annorlunda i appen. Valideringsskriptet och receptpoängen räknar i stället 10 kr. En saknad prismatchning syns alltså varken i UI eller i `validate:recipes`. **`npm run verify:recipe` (bilaga A) listar dem.**
- **Uttrycklig produktkoppling (`priceKey`).** Namnnormaliseringen tar bort ord som "färsk" och "torkad", så "Färsk basilika" och "Torkad basilika" blir båda `basilika` och skulle prissättas som samma produkt. När två varor har samma normaliserade namn men är olika produkter får ingrediensen därför `priceKey` i `recipes.js`, som pekar på en produkts `key` i `referencePrices.js`. Nyckeln har **alltid företräde** och faller **aldrig** tillbaka på namnmatchning: finns ingen produkt med nyckeln används ett generiskt kategoripris (flaggat som saknat prisunderlag). Inköpsrader med olika `priceKey` slås aldrig ihop, och "Har hemma" skiljer på "färsk" och "torkad" för varor med `priceKey` (en post utan angivelse, t.ex. "basilika", gäller som förut båda). Idag används `priceKey` för `torkad-basilika` (kryddburk, 18 kr), `kycklinglar-med-ben` (hela lår, aldrig Kycklingfilé), `salta-jordnotter` (inte Nötter), `soltorkade-tomater` (inte färska tomater) och `inlagda-rodbetor` (inte färska rödbetor). `farsk-basilika` är reserverad för färsk basilika (ingen produkt och inget recept än, se 4). Valideringen varnar när en `priceKey` i ett recept saknar produkt.
- **Inköpsenhet i inköpslistan (`packageLabel`).** En förpackad produkt i `referencePrices.js` kan ha `packageLabel: { singular, plural }`, t.ex. `{ singular: 'kruka', plural: 'krukor' }`. Inköpslistan visar då antal förpackningar med den enheten, `Färsk basilika – 1 kruka` eller `Färsk basilika – 2 krukor`, i stället för bara namnet eller en vikt (`packageCountName` i `src/utils/shoppingDisplay.js`, används av `ShoppingList.js`). `packageQuantity` och `packageUnit` anger vad en sådan förpackning motsvarar (t.ex. gram per kruka), och receptet anger sin mängd i vanlig enhet (t.ex. gram), så behovet summeras över **hela planen** (alla tillagningar) och avrundas därefter uppåt till hela förpackningar. Kostnaden räknas på exakt samma antal som listan visar. Regeln gäller varje produkt som anger `packageLabel` (kruka, knippe, burk …). Sedan 2026-11-19 används den för `Salladslök` (knippe), `Lagerblad` och `Hel kryddpeppar` (påse), `Soltorkade tomater` och `Inlagda rödbetor` (burk; förpackningsmängden är avrunnen vikt, som inte står på burken), `Grönsallad` (kruka) och `Tortillabröd` ("förpackning (8 st)" / "förpackningar (à 8 st)"). Antal bröd per förpackning står i etiketten och kommer från produktsidan. Etiketten används även när receptets enhet inte matchar förpackningens (t.ex. lagerblad i st mot påse i g), så att listan inte visar decimaler som "5,3 Lagerblad". Generiska rader (produkt saknas) visas som förut, utan påhittad enhet. Valideringen kräver `singular` och `plural` och `purchaseType: 'package'`.
- Produkter i `referencePrices.js` kan ha ett valfritt fält `source: { store, url, retrieved, note }` för verifierade referenspriser. Ett sådant pris är ett referenspris från en viss butik och ett visst datum, inte ett universellt butikspris. De 18 produkter som lades till 2026-11-19 har `source` med ordinarie hyllpris (inte kampanj) från Willys e-handel (butik Willys Kungsbacka Hede), avrundat till hela kronor. Övriga produkter saknar `source` och är äldre uppskattningar.
- Aliasen `biff av nöt` och `grytbitar av nöt` pekar på **Högrev** (140 kr/kg). Högrev är en gryträtt med lång tillagning och **inte** en prisreferens för biff eller filé som steks snabbt. Använd inte de aliasen för sådana recept.
- Idag saknar en enda ingrediens i receptdata referenspris: `Parmesanost` (i `en-riktigt-god-kottfarssas`). Färsk basilika har ingen produkt men används inte av något recept (se avsnitt 4).
- En **receptkostnad per portion** (`estimateRecipeCostPerServing`) används för poäng, budgetbyte och "liknande recept" i Byt rätt. Den är proportionell och skiljer sig från planens förpackningsbaserade totalsumma. Den visas också i Byt rätt som "ca X kr/portion" för varje alternativ. Den är en förenklad förbrukningsuppskattning: andel av förpackningen för vikt-, volym- och styckvaror, 10 % av en förpackning för varje skedmått, 50 % när enheterna inte går att jämföra och 10 kr för okänd vara, delat med 4 portioner. Den är alltså inte inköpskostnaden. Inköpskostnaden (hela förpackningar) är planens totalsumma, och kostnadsskillnaden i Byt rätt räknas på den.

### 1.4 Kostval och urval – `src/utils/selectRecipes.js`
- **Hårda filter:** `Vegetariskt` ⇒ `dietTypes` innehåller `'vegetarisk'`. `Kött & grönt` ⇒ `proteinType !== 'vegetariskt'` (alltså även fisk). `Familjevänligt` ⇒ `familyFriendly: true` (om det finns tillräckligt många). `Blandkost` ⇒ hela biblioteket.
- **Poäng:** bas 50. Bara när motsvarande kostval är valt: "Familjevänligt" ger +20 för `familyFriendly` och +10 för snabba recept (aktiv ≤ 25 och total ≤ 40 min, oavsett `familyFriendly`), "Somrigt" ger +15 för taggen `somrig`, "Proteinrikt" ger +10 för kött/fisk. Dessutom +8 per skafferiträff (max 24) och en bonus för billiga recept när budgeten är under 14 kr/portion.
- **Urval:** slumpas bland recept inom 10 poäng från bästa, med högst 2 av samma `proteinType` och 2 av samma `carbohydrateType` så länge det går. Ett nytt recept dyker alltså upp slumpmässigt i planer, och `proteinType`/`carbohydrateType`/`familyFriendly`/tider/`tags` avgör hur ofta.
- Användaren väljer 5, 7, 10 eller 14 rätter. **Poolen för varje kostval måste vara minst 14** (vegetariskt ger idag 16, vegetariskt + familjevänligt 15), annars blir planen "för få rätter". Ta aldrig bort recept så att en pool understiger det utan att fråga.

### 1.5 Planering, inköpslista och Byt rätt
- **Plan:** portionsbehov = (vuxna + 0,6 × barn) × 2 måltider/dag × dagar × 1,1. Portionerna delas på tillagningstillfällen (idealstorlek 7), och unika recept roterar. Samma recept kan alltså lagas flera gånger.
- **Inköpslista:** alla skalade recept slås ihop per normaliserat namn **och enhetsfamilj**. Bara exakta omräkningar summeras: g/kg, ml/cl/dl/l och skedmått sinsemellan (1 krm = 1 ml, 1 tsk = 5 ml, 1 msk = 15 ml). Mellan familjerna (skedmått ↔ vikt, antal ↔ skedmått, vikt ↔ volym) finns ingen säker omräkning och inga densiteter eller styckevikter hittas på, så mängderna bevaras på **separata rader** (t.ex. en vara som anges både i st och i tsk). Varor med olika `priceKey` slås aldrig ihop. En produkt med `packageLabel` visas som antal förpackningar med sin egen enhet (se 1.3). Testas i `tests/swap/shopping-list-units.test.mjs` och `tests/swap/basil-products.test.mjs` (`npm run test:swap`). Dessutom: skafferivaror ("Har hemma") utesluts, och raderna prissätts. **Skafferimatchningen** (`pantryTermMatches` i `selectRecipes.js`, testas i `tests/swap/pantry-matching.test.mjs`) jämför normaliserade namn på **hela ord** (ord = bokstavsföljder, så skiljetecken som i "Ris, pasta." eller "ris/pasta" stör inte; även singular/plural, t.ex. "tomater" → "Krossade tomater", "lök" → "Gul lök"), aldrig godtyckliga delsträngar. Ord som gör varan till en annan produkt (`PRODUCT_VARIANT_WORDS`, i dag "soltorkade") måste finnas på båda sidor eller ingen: "tomater" tar inte bort Soltorkade tomater, "soltorkade tomater" (eller "soltorkad tomat") tar bara bort dem och inte färska eller krossade tomater (testas i `pantry-matching.test.mjs`). Sammansatta ord matchar bara via uttryckliga alias (`PANTRY_ALIASES`, t.ex. "olja" → Rapsolja/Olivolja, "ost" → Parmesanost/Fetaost, "sallad" → Grönsallad/Romansallad), och några åt andra hållet när användaren skriver en specifik variant av samma vara ("parmesanost" → Parmesan, "strösocker" → Socker, "lättmjölk" → Mjölk, "jasminris" → Ris, "tortilla" → Tortillabröd). Får ett nytt recept en sammansatt ingrediens som användare kan tänkas skriva med ett allmänt ord, lägg till ett motiverat alias. Totalsumman är summan av hela förpackningar, avrundad till hela kronor. Går planen över budget byts upp till 3 dyra recept mot billigare.
- **Byt rätt:** ersätter alla tillfällen av en receptplats. Kostnadsskillnaden bygger om **hela** planen med samma funktioner som själva bytet och är därför konsekvent med själva bytet (testas i `npm run test:swap`). Eftersom förhandsvisning och byte delar kod **bevisar det inte att kostnaden är rätt**: kontrollera även konkreta ingrediensmängder och inköp (se 2.5). **Alternativen är hela det aktiva receptutbudet (`RECIPES`) utom recept som redan ingår i planen** (`selectSwapAlternatives`, testas i `tests/swap/swap-alternatives.test.mjs`). Det som döljer recept är vegetariskt (är planen vegetarisk visas bara vegetariska recept) och planens uteslutningar (samma regel som vid planering, se 1.8; en variant och dess original räknas som samma receptplats). Familjevänligt, skafferi, budget och tid påverkar bara **ordningen** (poängen i `scoreRecipe`, litet avdrag för skillnad i pris och tid mot receptet som byts, och vid "Kött & grönt" kött- och fiskrecept först), aldrig vilka recept som visas. Alla alternativ nås via "Visa andra förslag" (tre åt gången, kostnadsskillnaden räknas bara för de visade). Urvalet när planen först skapas (`selectRecipes`) är oförändrat och filtrerar fortfarande på kostval och familjevänligt. Det finns inget allergifilter i appen. Historiska recept erbjuds aldrig.
- **Sparad plan** (`src/utils/savedPlan.js`, se `TESTRUNDA.md`): planen sparas bara i besökarens webbläsare (localStorage, högst 30 dagar) som receptplatser (id och portioner). Vid inläsning byggs recept, inköpslista och priser om med den receptdata som körs. Ett **ändrat** recept visas därför med nya ingredienser, steg och priser i en gammal sparad plan (avbockningar ligger kvar för rader med samma namn). Ett **borttaget** recept finns kvar i `src/data/historicalRecipes.js` (`HISTORICAL_RECIPES`, skilt från `RECIPES`), så en sparad plan med det återställs med samma tillfällen och avbockningar; det historiska receptet går att byta ut men erbjuds aldrig i nya planer eller som Byt rätt-alternativ (`findPlanRecipe` i `selectRecipes.js`). Hänvisar en plan ändå till ett recept som varken finns i biblioteket eller bland de historiska, visas ett besked ovanför formuläret och den lagrade planen lämnas orörd tills en ny plan skapas (ingen tyst rensning). Analytics skickar inga recept-id.

### 1.6 Bilder
- Varje recept har en egen bild: `public/recipe-images/<id>.jpg`. Kedjan är: receptets egen bild → kategoribild (`pasta.jpg` m.fl.) → neutral textplatshållare med receptnamnet. Trasig bildikon visas aldrig.
- **Kategoribilderna och `fallback.jpg` finns inte i repot** (README:n påstår att de ska finnas). Ett recept utan egen bildfil visar därför receptnamnet på en färgad ruta.
- Valideringen kontrollerar att `image` börjar med `/recipe-images/` och är unik, men **inte att filen finns**. Kontrollera det själv.
- Bildkrav enligt `CLAUDE.md`: liggande JPG, helst 1200–1600 px bred, helst under ca 500 KB, kontrollerad beskärning på mobil (240 px hög ruta, `object-cover`). Godkända bilder från 2026-10 är 1536×1024 (3:2).
- `public/recipe-images/README.md` är **föråldrad** (listar 40 recept och ett äldre format). `CLAUDE.md` gäller före den.

### 1.7 Validering – `npm run validate:recipes`
Kontrollerar: obligatoriska fält, unikt id/namn/bildväg, tider, ≥ 3 ingredienser och ≥ 2 steg, giltiga enheter och kategorier, styckevaror i `st`, vegetariskt utan köttvaror, enhetsfamiljer per ingrediens i hela biblioteket, `ingredientId` mot ingrediensregistret och registrets poster, receptvarianterna (1.8), **exakt antal recept (`EXPECTED_TOTAL = 60`)**, minimiantal (vegetariska 16, kyckling 16, kött/köttfärs 13, fisk 9), minst 80 % familjevänliga och 73 % snabba (sänkt från 75 % av Elis 2026-11-19 när tre snabba recept ersattes av tre långkok/ugnsrätter). Varnar (stoppar inte) för stora portioner av ris, pasta, potatis, protein och linser, samt för kryddmängder vid 18 portioner. Idag (2026-11-19): 0 fel, 4 varningar (vitlök vid 18 portioner i tre recept, och kycklinglår med ben 225 g/portion, där benet ingår i vikten).
Kontrollerar **inte**: att bildfilen finns, att ingredienser och steg stämmer, att tillbehör i `servedWith` finns bland ingredienserna, saknade priser, `st`-decimaler vid skalning eller att kostnaden är rimlig.
Lägger du till eller tar bort ett recept måste du uppdatera `EXPECTED_TOTAL` (det enda i skriptet som ingår i en receptuppgift). Underskrids ett minimiantal: fråga Elis.


### 1.8 Ingrediensregister och receptvarianter – "Uteslut ingredienser"
- **Register:** `src/data/ingredients.js`, en post per ingrediens. Varje receptingrediens pekar dit med `ingredientId`, och namnet måste vara registrets namn (valideras). Prislistans alias och skafferimatchningen används **aldrig** för allergenbedömning.
- **Tre slags uppgifter hålls isär:** dokumenterat innehåll per allergengrupp (`innehaller` / `innehaller-inte`), spårmärkning (`traces`) och saknade uppgifter (`okant`). Okänt är aldrig "innehåller inte". Innehållet bygger antingen på identiteten (råvara eller enkel vara vars namn anger vad den är, `identity(...)`) eller på en namngiven referensprodukts ingrediensförteckning med källa, länk och kontrolldatum (`referenceProduct(...)`). Sammansatta varor utan kontrollerad produkt är `unknownProduct(...)`. Bearbetade varor som namnet beskriver (konserver, ost, smör, pasta, kyckling som ofta säljs i saltlake, vinäger) får `...PROCESSED`: salt och socker räknas som okända tillsatser, så de passerar inte en uteslutning av salt eller socker. Det är samma avvägning som för allergengrupperna: identiteten godtas för övrigt innehåll. En referensprodukts innehåll gäller bara den produkten och visas i receptet och inköpslistan när planen har uteslutningar.
- **Livsmedel** (`FOODS`) som går att söka fram och utesluta, t.ex. tomat (även krossade tomater och tomatpuré). En referensprodukts ingredienser räknas (chili i curry och mango chutney).
- **Regel** (`src/utils/exclusions.js`): ett recept passerar bara om varje ingrediens har dokumenterat att den inte innehåller det valda och ingen dokumenterad spårmärkning gäller gruppen. Samma regel när planen skapas och i Byt rätt. För få recept ger ett besked, aldrig lättade uteslutningar. Laktos erbjuds inte än (underlag saknas).
- **Receptvarianter:** `src/data/recipeVariants.js`. En variant är ett komplett, granskat recept (`variantOf`, `variantLabel`, `designedFor`, `image: null` eftersom originalbilden visar det som tagits bort). Den ingår inte i `RECIPES`, används bara när originalet inte passerar uteslutningarna men varianten gör det, och kombineras aldrig med en annan variant. Kontrollera en variant med `npm run verify:recipe -- <variant-id> 2 1 "2 veckor" 100000 5` (planen skapas med `designedFor`).
- **Nytt eller ändrat recept:** ge varje ingrediens `ingredientId`. Finns ingrediensen inte i registret: lägg till en post. Råvara eller enkel vara: `identity` med de grupper den innehåller. Sammansatt vara: `unknownProduct` (receptet väljs då bort vid alla uteslutningar) tills en referensprodukts ingrediensförteckning är läst och registrerad med källa och datum. Hitta aldrig på innehåll.
- **Källor och saknade uppgifter (lästa 2026-11-20):** se `SOURCES` och `missing` i `src/data/ingredients.js`. Knorrs sidor för hönsbuljong, grönsaksbuljong och köttbuljong nekade åtkomst (403), så buljongerna är okända. Garant Sambal Oelek räknas som okänd (motstridiga uppgifter). Chilipulver saknar säker produktkoppling. Santa Maria Curry bygger på ett Dabas-blad med giltighetstidpunkt 2018-08-01 (beslut för Elis). Kycklingfilé, kycklinglårfilé och kycklingfärs bedöms som färska råvaror utan tillsatser (ingen produkt är kontrollerad); om de i stället ska räknas som okända tills en produkt är kontrollerad är ett beslut för Elis.

---

## 2. Flödet

### 2.1 Underlag
**Gör**
- Läs hela underlaget: ingredienslista, mängder, portioner, alla steg, tider, tips, anmärkningar och tillbehör. Länkar läses med WebFetch (eller motsvarande). Kontrollera att både ingredienser **och** steg kom med.
- Går länken inte att läsa, eller läses den bara delvis (betalvägg, avkortad text, bara bild/video): **be Elis klistra in recepttexten**. Gissa aldrig innehåll.
- Sammanställ källans uppgifter separat: portioner, tid, ingredienser med mått, steg, tillbehör, förvaring.
- Kontrollera dubbletter innan du skriver något: sök i `RECIPES` på id, namn, huvudråvara och rättstyp (`grep` eller `node`). Samma rätt finns redan: rapportera det och föreslå *ändra* i stället för *lägg till*. En variant (annan huvudråvara eller tillagning): lägg till, men säg vilket befintligt recept det liknar.

**Redovisa i rapporten:** en tabell *Källans uppgift → Appens version → Varför* för varje avvikelse (portionsomräkning, utbytta ingredienser, förenklade steg, namnmappning till ingrediensregistret).

### 2.2 Receptkvalitet
Kontrollera och rätta, och redovisa det du ändrat:
- **Portioner:** appens recept ska vara för 4 portioner. Räkna om från källans portionstal. Redovisa omräkningen.
- **Mängder och enheter:** rimliga per portion. Riktvärden från valideringen (per portion): ris ≤ 80 g, pasta/nudlar ≤ 100 g, potatis ≤ 300 g, protein (kött/fisk) ≤ 170 g. Rätt enhet enligt 1.2, hela kryddmått (krm/tsk/msk), inga orimliga kryddmängder.
- **Tillagning:** steg i rätt ordning, tider, temperaturer och stekgrad realistiska och säkra (kyckling genomstekt, fisk, skaldjur, köttfärs). Tiderna `activeTimeMinutes`/`totalTimeMinutes` ska stämma med stegen.
- **Ingredienslista ⇔ steg:** allt som nämns i stegen finns i listan, och allt i listan används i något steg. Kontrollera ingrediens för ingrediens. Kryddor som bara är "smaka av" kan stå i stegen utan egen rad om närliggande recept gör så (36 av 60 listar salt).
- **Tillbehör:** allt som ingår i måltiden (ris, potatis, pasta, couscous, bulgur, bröd, sallad, sås, yoghurt) ska stå som **ingrediens med mått**, annars saknas det i inköpslistan och priset. `servedWith` är bara visningstext och ska stämma med listan. Rent valfria toppings ("gott med …") får stå i `servedWith` men prissätts inte. Säg det i rapporten.
- **Kost och förvaring:** `dietTypes`, `proteinType`, `carbohydrateType`, `familyFriendly` (barnvänligt: inte starkt, inga svåra texturer), `freezerFriendly` och förvaringstider enligt närmaste befintliga motsvarighet (grädde-, fisk- och skaldjursrätter fryses normalt inte). Konservativt vid osäkerhet.
- **Egna ord:** formulera `description` och `instructions` med egna ord. Kopiera aldrig källans text, och ta aldrig dess bilder. Ingredienser och mått är fakta och får följa källan. Mängder får anpassas.
- **Redaktionella receptval:** allt du ändrar som inte kommer från källan eller från Elis (en mängd, ett steg, ett ingrediensnamn) dokumenteras som ett redaktionellt val i receptloggen (avsnitt 4), i commit-meddelandet och i rapporten, med datum, recept, vad som ändrades och varför.
- **Källa:** projektet har inget källfält. Skriv källa (URL, namn, åtkomstdatum) i **commit-meddelandet och rapporten**, och lägg inte till ett nytt fält utan Elis godkännande. Bildlicens dokumenteras i licenstabellen längst ned i `public/recipe-images/README.md` om en bild kommer från en extern källa.

### 2.3 Anpassning till appen
**Gör**
- Använd befintlig datastruktur (1.1). Lägg inga nya fält i recept, utöver valfritt `priceKey` på ingredienser (se 1.3). Varje ingrediens ska ha `ingredientId` (se 1.8).
- **Mappa varje ingrediens till ett befintligt namn.** Lista registret först:
  ```
  node --input-type=module -e "import('./src/data/recipes.js').then(({RECIPES})=>{const m={};for(const r of RECIPES)for(const i of r.ingredients)(m[i.name]??=new Set()).add(i.unit+'/'+i.category);for(const k of Object.keys(m).sort())console.log(k,[...m[k]].join(' '))})"
  ```
  Finns ingrediensen: använd exakt namn, enhet och kategori. Finns den inte: välj enhet och kategori enligt 1.2, och kontrollera priset (nedan).
- **Priser:** kör `npm run verify:recipe` (bilaga A) och se vilka ingredienser som matchar vilken produkt. Hitta aldrig på ett pris, lägg aldrig till en prisrad utan underlag, och markera aldrig något som "verifierat" (det finns ingen sådan markering).
  0. Samma normaliserade namn men olika produkt (färsk/torkad, fryst/färsk): ge ingrediensen `priceKey` (se 1.3) i stället för att förlita dig på ett visst namn. Kontrollera med `npm run verify:recipe` att varje rad får rätt produkt.
  1. Ingrediensen matchar rätt produkt: klart. Redovisa produkter som delas ("`Kycklinglår` prissätts som Kycklingfilé").
  2. Ingrediensen matchar en **likvärdig** produkt via alias: lägg bara till aliaset om det är samma vara. Det är en ändring av `referencePrices.js` och redovisas separat.
  3. Ingrediensen saknar produkt och är **bisak** (krydda, en skvätt): den får falla tillbaka på det generiska kategoripriset. Redovisa den som "generiskt, ej verifierat".
  4. Ingrediensen saknar produkt och är **huvudkomponent** eller påverkar receptets kostnad väsentligt (se nedan): fråga Elis efter pris och underlag. Lägg bara till prisraden om Elis anger priset eller om en produktsida har lästs och verifierats (fyll i `source` med butik, URL och datum, och behandla priset som referenspris). Kan uppgiften inte verifieras: lägg inte in något pris, utan redovisa exakt vad som saknas.
- **Kostval:** sätt `dietTypes`/`proteinType` enligt 1.1. Vegetariska recept får inte innehålla `meat`-ingredienser. Kontrollera att receptet hamnar rätt i filtren: `Vegetariskt`, `Kött & grönt`, `Familjevänligt`, `Somrigt` (tagg `somrig`).
- **Skalning:** räkna om mängderna vid 4, 7 och 11 portioner (använd `scaleIngredient`) och kontrollera `st`-varor, vitlök, buljong och kryddor.
- Lägg till/uppdatera `EXPECTED_TOTAL` vid tillägg eller borttagning.

**Lös själv (redovisa antagandet):** `id`, ingrediensnamn och kategori, enhet, `tags`, `difficulty`, `equipmentRequired`, `mainIngredient`, förvaringstider, `description`, vilket befintligt recept som är mest likt, hur källans mått avrundas.

**Fråga Elis bara när något av detta gäller:**
- Receptet går inte att läsa i sin helhet, eller mängder/portioner är oklara på ett sätt som ändrar resultatet.
- En **huvudingrediens saknar pris** eller prismatchningen är tveksam (t.ex. kycklinglår med ben eller benfria – kontrollera **källreceptet först** – eller biff/filé, specialprodukter). *Väsentligt* = huvudkomponenten, eller ingrediensen står för mer än ca 2 kr per portion, eller den skulle ändra receptets plats bland "billiga" recept.
- Receptet kräver ändring i appkod, ingrediensregler (`COUNT_RULES`), prismotorn eller datastrukturen.
- Receptet är i praktiken en dubblett av ett befintligt, eller en borttagning gör att en filterpool, ett minimiantal eller en andel i valideringen underskrids.
- Receptet bryter mot kostvalet det ska tillhöra, eller en säkerhetsfråga (t.ex. rått ägg, ostekt fågel) går inte att lösa i texten.

### 2.4 Bilder
**Gör**
- **Återanvänd en befintlig godkänd bild** när den *faktiskt visar den färdiga rätten* (samma huvudråvara, tillagning och tillbehör). Ändras ett recept så att bilden fortfarande stämmer behålls filen. Ett *nytt* recept kan inte peka på en annan rätts fil (valideringen kräver unika bildvägar, och konventionen är att filnamnet = id): kopiera i så fall filen till `<nytt-id>.jpg` och redovisa att bilden är återanvänd. Om bilden bara liknar rätten ska den inte återanvändas.
- **Behövs ny bild:** ta fram ett komplett bildbrief (mall i 3.2) utifrån det **färdiga** receptet och bildstandarden (3.1). Skapa inga bilder själv. Bildgenerering sker i Elis separata bildchatt. Leverera receptet utan bild enbart som utkast och säg tydligt att bilden saknas: kontrollera att `image` pekar på en fil som finns, annars visas bara en textplatshållare. Säg också att den saknade bilden är det som återstår.
- **Bildstandard:** gäller den som är dokumenterad i 3.1 (Elis har godkänt stilen 2026-10-30). Avvik inte från den i briefen. Behövs ett undantag (som burgaren från lägre vinkel): skriv det som ett uttryckligt förslag i briefen och låt Elis godkänna det. Claude väljer aldrig själv mellan alternativa genererade bilder, det gör Elis i bildchatten.
- När en bild levereras: följ `CLAUDE.md` för bildfiler (JPG, 1200–1600 px, helst under ca 500 KB, ingen märkbar kvalitetsförlust, samma filnamn som `image`-fältet) och kontrollera i webbläsare: receptkort, receptvy (mobil) och Byt rätt-miniatyr, på mobil och desktop. Jämför bilden med receptets ingredienser, tillbehör och uppläggning, och rapportera avvikelser.

### 2.5 Verifiering
Följ `CLAUDE.md` ("Tester efter ändringens risk") och anpassa efter ändringen:

| Ändring | Kontroller |
|---|---|
| Nytt recept | `npm run validate:recipes` (efter `EXPECTED_TOTAL`), `npm run verify:recipe -- <id>` (bilaga A), `npm run test:swap`, webbläsare: kort, receptvy, Byt rätt-miniatyr |
| Ändrade ingredienser, mängder eller priser | som ovan. För prisändringar i `referencePrices.js`: kör planverifiering för minst 3 recept som använder varan och redovisa ändrade totalsummor |
| Ändrad text, tid, tagg, förvaring (inte ingredienser/mängder) | `npm run validate:recipes`, receptvyn i webbläsaren |
| Borttaget recept | flytta receptobjektet oförändrat till `src/data/historicalRecipes.js` och **behåll bildfilen** (sparade planer kan hänvisa till receptet i 30 dagar), `validate:recipes` (efter `EXPECTED_TOTAL`), sök efter id i `src`, `tests`, `scripts`, att poolerna enligt 1.4 fortfarande är ≥ 14, `npm run test:swap` |
| Bildbyte | enligt `CLAUDE.md` för rena bildändringar |

**Planverifiering (`npm run verify:recipe -- <id> …`, bilaga A):** kontrollera en genererad plan som innehåller receptet: totalsumma, inköpslista och kostnadsskillnaden vid Byt rätt (åt båda håll). **Redovisa alltid hushåll, budget och period.**
- **Konkreta mängder och inköp, inte bara att koden är konsekvent.** Förhandsvisningen av Byt rätt och själva bytet delar kod, så att de stämmer med varandra bevisar inte att kostnaden är rätt. Skriptet summerar därför varje ingrediens över alla tillfällen i planen, räknar förpackningar och kronor direkt ur prislistan och jämför rad för rad med appens inköpslista och totalsumma. Redovisa några exempelrader (behov → förpackningar → kr) ur utskriften.
- **Prisunderlag.** Ingredienser utan referenspris, som appen prissätter med ett generiskt kategoripris, redovisas under `SAKNAT PRISUNDERLAG`. Det är inte ett verifierat pris och ska stå i rapporten, med kronbeloppet som användes. Ingredienser som prissätts som en annan produkt redovisas som antagande.
- Kontrollera även att mängderna är rimliga (hela förpackningar, inga ingredienser som saknar inköpsrad, inga märkliga enheter).
- Dessutom i webbläsaren: att receptet syns i planen, att receptvyn är komplett och att inget går sönder på mobil.

Bygg (`npm run build`) bara om appkod har ändrats. `test:analytics` bara om analytics berörs.

**Separat granskning** (egen granskningsagent) när ändringen har regressionsrisk, t.ex. flera recept, ändrade priser eller aliaser, borttagningar eller allt som rör skalning/prismotor. Låt granskaren kontrollera ingredienslistan mot stegen, tillbehör, enheter, kostval och planverifieringen. Ett enskilt nytt recept som följer flödet och är verifierat behöver ingen separat granskare, men gör det om något tvivel kvarstår.

### 2.6 Leverans
1. Utgå från den **senaste gren som innehåller senaste appversionen** (`CLAUDE.md`, "Standardflöde"). `main` är inte senaste versionen. Skapa en egen feature-gren, t.ex. `feature/recept-<id>`.
2. Ändra, testa och verifiera enligt 2.5, och rätta granskningsfynd. Committa lokalt med källa och prisunderlag i meddelandet.
3. Rapportera med skärmbilder och vänta på Elis klartecken innan push (`CLAUDE.md`, standardflödet steg 6). Efter klartecken: pusha med uttryckligt grennamn, `git push -u origin <gren>:<gren>`.
4. Efter push: försök hitta Vercel Preview och byggstatus (GitHub-status/checks). Hittas ingen: skriv att den inte kunnat bekräftas.
5. Rapporten innehåller:
   - **Ändrat:** recept (id), filer, bild (ny/återanvänd/saknas), gren och commit.
   - **Källa → appen:** avvikelser och antaganden (2.1, 2.3).
   - **Verifierat:** `validate:recipes`, planverifiering (hushåll, budget, period, totalsumma, generiska priser, Byt rätt-skillnad), webbläsarkontroll (bredder), vad som *inte* verifierats (Preview, riktig telefon).
   - **Elis ska bedöma:** smak/recept i verkligheten, receptets bild, kostnaden på mobilen, ev. beslut jag behöver.
6. **Ingen merge till `main`, ingen Production** utan Elis separata godkännande efter Preview-kontrollen.

---

## 3. Mallar

### 3.1 Bildstandard (godkänd av Elis)
**Krav:**
1. **Vinkel:** nästan rakt uppifrån. Undantag: burgaren (`husmansburgare-coleslaw.jpg`) har en redan godkänd lägre vinkel. Andra undantag föreslås i briefen och godkänns av Elis.
2. **Komposition:** hela tallriken syns, med lite bord runt omkring men utan stora tomma ytor.
3. **Ljus:** varmt, naturligt ljus.
4. **Mat:** verklighetstrogen (hemlagad, inte stiliserad).
5. **Format:** liggande. Godkända bilder är 3:2, 1536×1024. Filen i repot följer `CLAUDE.md` (JPG, 1200–1600 px bred, helst under ca 500 KB, filnamn `<id>.jpg`).
6. **Ingen text** i bilden.
7. **Bilden ska stämma med receptet:** ingredienser, tillagning och tillbehör. Allt som syns ska finnas i receptets ingredienslista och allt som ingår i måltiden (ris, potatis, couscous, sås, sallad, bröd m.m.) ska synas. Ytan, stekgraden och såsen ska motsvara stegen. Råvarudetaljer ska stämma, t.ex. långkornigt, smalt basmatiris till butter chicken och små oregelbundna bitar kycklinglårfilé i den marockanska grytan.

**Beskärning:** appen visar bilden med `object-cover`: knappt beskuren i mobilens 240 px höga ruta, men ca 5–6 % av bredden försvinner på varje sida i desktopens 4:3-kort. Håll tallriken och det viktiga inom de mittersta ca 85 % av bredden. Burgarens tallrikskant beskärs på desktop och är godkänd ändå.

**Exempel (godkända bilder i `public/recipe-images/`):** `butter-chicken.jpg`, `krispig-torsk-citronyoghurt-potatis.jpg`, `ugnsbakad-sej-medelhavsgronsaker.jpg`, `marockansk-kycklinggryta-citron-oliver.jpg`, `kycklingpaella-formenklad.jpg`, `kycklingshawarma-bulgur-yoghurtsas.jpg`, `flaskytterfile-appel-senapssas-rostad-potatis.jpg`, `kottbullar-mellanosternstil-kummin-kanel.jpg`, och som undantag `husmansburgare-coleslaw.jpg`. Titta på dem innan en brief skrivs och bifoga dem till bildchatten.

**Observerat i exemplen (inget krav, får variera):** ljus beige stenyta, rund ljus keramiktallrik, gaffel till höger, gråbeige linneduk i vänstra kanten, vattenglas uppe i högra hörnet, citron endast när citron ingår i receptet.

Bilder genereras i Elis bildchatt. Claude väljer aldrig mellan alternativa genererade bilder. `public/recipe-images/README.md` är föråldrad och ersätts av det här avsnittet och `CLAUDE.md`.

### 3.2 Bildbrief
Fylls i utifrån det färdiga receptet (efter 2.2) och skickas till Elis för bildchatten.

```
BILDBRIEF
Recept:      <namn> (id: <id>) → fil: public/recipe-images/<id>.jpg
Bild finns:  nej / ja (befintlig bild används inte för att …)

1. Rätten färdig, som den serveras (1 portion på tallriken)
   Huvudråvara och tillagning: <t.ex. panerad torsk, ugnsstekt, gyllene yta>
   Sås/vätska: <färg, konsistens, mängd, hur den ligger>
   Tillbehör som ingår i måltiden: <ris/potatis/pasta/sallad/bröd … med mängd>
   Garnityr: <endast sådant som finns i receptets ingredienslista, t.ex. persilja>
2. Råvaror som SKA synas igen: <lista ur receptet, t.ex. gröna ärtor, röd paprika>
3. Får INTE synas: <råvaror som inte ingår, fel ris/pasta, extra tillbehör, text>
4. Uppläggning: <hur komponenterna ligger på tallriken, vad som är i förgrunden>
5. Stil och teknik: enligt bildstandarden i RECEPTFLÖDE.md 3.1 (nästan rakt uppifrån,
   hela tallriken med lite bord runt men utan stora tomma ytor, varmt naturligt ljus,
   verklighetstrogen mat, liggande 3:2, 1536×1024, ingen text, viktigt inom mittersta
   ca 85 % av bredden).
   Undantag från standarden (om något): <förslag + skäl, Elis godkänner>
6. Kontroll när bilden finns: jämför ingrediens för ingrediens mot receptet,
   inga ingredienser som saknas eller är fel, rimlig portion, tillbehör med, 3:2,
   skarp på mobil.
Bifoga referensbilder: public/recipe-images/butter-chicken.jpg m.fl. (se 3.1).
```

### 3.3 Receptskelett (`src/data/recipes.js`)
```js
{
  id: 'kebab-case-ascii',
  name: 'Svenskt namn',
  description: 'En mening.',
  baseServings: 4,
  dietTypes: ['blandkost', 'kott-gront', 'proteinrikt'], // veg: ['vegetarisk', 'blandkost']
  familyFriendly: true,
  activeTimeMinutes: 20,
  totalTimeMinutes: 40,
  difficulty: 'enkel',
  tags: ['familjevänlig'],
  mainIngredient: 'huvudråvara',
  proteinType: 'kyckling',        // vegetariskt | kyckling | fisk | köttfärs | korv | nötkött | fläsk
  carbohydrateType: 'ris',        // potatis | ris | pasta | couscous | bulgur | tortilla | bröd | nudlar | pannkaka | gnocchi
  freezerFriendly: false,
  servedWith: 'Serveras med …',
  fridgeStorage: '3 dagar',
  freezerStorage: 'Fryses ej (…)',
  equipmentRequired: ['spis', 'kastrull'],
  ingredients: [
    { name: 'Befintligt namn', quantity: 400, unit: 'g', category: 'meat' },
  ],
  instructions: ['Steg 1 …', 'Steg 2 …'],
  image: '/recipe-images/<id>.jpg',
},
```

---

## 4. Kvarstående frågor och receptlogg (2026-10-30)

### Kvarstående frågor i nuvarande data (ej åtgärdade)
Befintliga avvikelser som inte orsakas av en ny receptuppgift. Redovisa dem som "fanns redan" och åtgärda dem bara efter uttrycklig uppgift.
- `Parmesanost` (i `en-riktigt-god-kottfarssas`) saknar referenspris, och `Parmesan` är en annan rad i inköpslistan.
- *Åtgärdat 2026-10-30 (`feature/fix-inkopslista-enheter`):* ingredienser med olika enheter tappade mängd i inköpslistan (Salt, Kanel, Oregano, Paprikapulver, Dijonsenap, basilika). Se 1.5. Skedmått slås nu ihop exakt och övriga mängder bevaras på egna rader.
- Styckevaror som inte är räknebara skalas med decimaler i receptvyn (Bröd, Äpple, Gurka, Tomat, Hamburgerbröd, Lagerblad, t.ex. "5,3 st Lagerblad" vid 7 portioner). Inköpslistan visar Lagerblad som "1 påse". *Åtgärdat 2026-11-19:* Tortillabröd ("0,8 tortillabröd" i inköpslistan, se receptloggen). Färsk basilika är inte längre en ingrediens i något recept (se avsnitt 4).
- *Åtgärdat 2026-11-19 (Elis godkännande):* "Har hemma" matchade på delsträng, så t.ex. "ris"/"pasta" tog bort Harissapasta och Röd currypasta, "salt" Salta jordnötter, "majs" Majsstärkelse, "sallad" Salladslök, "mjöl" Mjölk och Kokosmjölk, "ost" Ostronsås och "lök" Vitlök. Nu hela ord och uttryckliga alias (se 1.5). Medvetet utan alias: "kyckling" och "färs" (flera olika produkter; användaren skriver t.ex. "kycklingfilé" eller "köttfärs"), "paprika" (färsk paprika är inte paprikapulver) och "curry" (curry är inte röd currypasta).
- Prislistans alias `kycklinglår` och `kycklinglårfilé` pekar på Kycklingfilé (benfritt). `Kycklinglår med skinn och ben` kopplas därför med `priceKey` till en egen produkt. Använd aldrig aliaset `kycklinglår` för lår med ben.
- `Rödbetor` i `pyttipanna-stekt-agg` prissätts som färska rödbetor (kilopris), fast rätten traditionellt serveras med inlagda. Fanns redan, inte åtgärdat (`Inlagda rödbetor` finns nu som egen produkt).
- *Åtgärdat 2026-11-19:* de tre nya recepten har bilder från Elis bildchatt (PNG 1536×1024, konverterade till progressiv JPEG kvalitet 90 utan omskalning eller beskärning): `currykyckling-kokosmjolk-mangochutney.jpg` 511 272 B, `kycklinglar-i-ugn.jpg` 513 612 B, `klassisk-kalops.jpg` 492 267 B. Kalopsens spad ser något tjockare ut än receptets oredda spad (liten avvikelse). Kycklinglårens ben syns inte på bilden.
- Kategoribilderna och `fallback.jpg` finns inte. Två bilder står i stående format (`krispiga-potatistacos-bonor-vitloksyoghurt.jpg`, `kycklingwok-nudlar.jpg`), tre bildfiler används inte (`klassisk-kottfarssas.jpg`, `korv-potatismos.jpg`, `kramig-broccolipasta-citron-parmesan.jpg`) och 46 av 63 bilder är över 500 KB.
- Fem recept har `familyFriendly: true` men saknar taggen `familjevänlig` (taggen används inte).
- Tre varningar från `validate:recipes` (vitlök vid 18 portioner) och bara 5 lågprisrecept (< 14 kr/portion).
- **Osäkerheter i prisunderlaget (kvarstår, ej åtgärdade):** (a) Samma vara på flera rader räknas som flera inköp (med kruk-visning skulle t.ex. både `Färsk basilika` i g och i tsk visas som "– 1 kruka" och kosta två gånger). Hypotetiskt exempel: Smör 100 g + 2 msk. I nuvarande receptdata gäller det inte längre någon vara. (b) Skedmått kan inte räknas om till vikt, så en vara med viktförpackning (t.ex. `Tomatpuré` 22,5 msk mot 200 g) prissätts alltid som en förpackning. (c) **Färsk basilika saknar verifierat pris och gram per kruka** (se nedan). Inget av detta kan avgöras utan prisunderlag.
- Prislistans alias `biff av nöt` och `grytbitar av nöt` ger Högrev-priset (se 1.3).
- `public/recipe-images/README.md` och kommentarerna överst i `recipes.js` är föråldrade.

### Redaktionella receptval (logg)
| Datum | Recept | Ändring | Skäl |
|---|---|---|---|
| 2026-11-01 | `en-riktigt-god-kottfarssas` | `Färsk basilika` ändrad från `1 st` till `10 g` per 4 portioner (skalas linjärt: 17,5 g vid 7 portioner, 35 g för två tillfällen à 7). Huvuddelen används i såsen och en mindre del sparas till servering: steg 5 och 6 omformulerade ("Blanda ner det mesta i såsen och spara resten till servering", "toppa … med den sparade basilikan"). Ingrediensen har `priceKey: 'farsk-basilika'`, torkade basilikan `priceKey: 'torkad-basilika'` | Elis beslut 2026-11-01. `st` var odefinierat och gav decimaler vid skalning. Gram ger en mätbar mängd och en förpackningsberäkning. Den exakta fördelningen mellan sås och servering anges inte (receptet säger "det mesta"). Ingen källa finns i projektet |
| 2026-11-03 | `en-riktigt-god-kottfarssas` | **`Färsk basilika` borttagen helt** (ingrediens, steg "skölj och finhacka" och omnämnanden i `description` och `servedWith`). Receptet har 5 steg och torkad basilika (0,5 tsk) finns kvar. **Ersätter valet 2026-11-01 ovan.** Receptbilden visade färsk basilika och är bytt 2026-11-03 (se nedan) | Elis beslut 2026-11-03: färsk basilika behövs inte i köttfärssåsen. `priceKey`-mekanismen för färsk/torkad basilika finns kvar för framtida recept |
| 2026-11-01 | `ugnsbakad-gnocchi-mozzarella` | `Basilika` (1 tsk) förtydligad till `Torkad basilika` (ingrediens och steg 3), med `priceKey: 'torkad-basilika'` | Elis beslut 2026-11-01. Enheten (tsk) och kategorin (`pantry`) pekade på torkad, men namnet gjorde att den slogs ihop med färsk basilika i matchningen |
| 2026-11-19 | `linsbolognese` | De torra gröna linserna (300 g) kokas separat i ca 1 l vatten under lock, 20–25 min, och hälls av. Såsen får 2 dl vatten och sjuder 10 min, pastan kokas medan såsen sjuder, därefter linserna 5 min i såsen. Total tid 35 → 40 min (fortfarande snabb). Inga nya ingredienser, ingen buljong | Fel: linserna sjöd tidigare 20 min i bara 400 g krossade tomater utan vatten. Förpackningsanvisning (Garant Eko gröna linser, Willys): 1 del linser till 2 delar vatten, 20–25 min, häll av. Köket "Bolognese på linser" kokar linserna separat. ICA "Kokta gröna linser": 15–20 min |
| 2026-11-19 | `kycklingwok-nudlar` | Ny sås: 3 msk soja (oförändrat), **2 msk ostronsås, 1 tsk socker, 2 tsk majsstärkelse**, 1 dl vatten. Såsen blandas först, 1 msk används till kycklingen. Kycklingen steks i omgångar och tas upp, grönsakerna steks separat tills vätskan kokat bort, såsen tillsätts sist med nudlarna. Tid 20/25 → 25/35 min | Granskning 2026-11-19: bara soja, inget sött, ingen redning, kycklingen och de frysta grönsakerna kokade i stället för att stekas. Källor: ICA "Kycklingwok med ostronsås" (4 port: 500 g kyckling, 500 g wokgrönsaker, 2 msk ostronsås, 1 msk socker), Köket "Chow mein" (4 port: 1,5 msk soja, 1,5 msk ostronsås, 1 tsk socker, 2 tsk majsstärkelse, 0,6 dl vatten), RecipeTin Eats "Chow mein" (2–3 port, 2 tsp majsstärkelse, 1/4 cup vatten). Ingen syra: ingen av källorna har syra i såsen |
| 2026-11-19 | `kottfarslimpa-potatis-sas` | Såsen görs på stekskyn (½ dl vatten i formen, fettet skummas bort), 2 dl matlagningsgrädde, **2 tsk kalvfond**, **1 tsk soja**. Sjud 3–5 min, salta först efter avsmakning | Granskning: såsen var bara uppvärmd grädde. Källor (4 port): ICA "Köttfärslimpa med gräddsås" (1 buljongtärning till ca 3,5 dl vätska), Köket "Klassisk köttfärslimpa med gräddsås" (1 tärning och 1 tsk soja till 4 dl), Köket "Köttfärslimpa med gräddsås" (2 msk kalvfond till 6 dl, köttsaft från limpan). Fonden doseras i tsk eftersom en halv buljongtärning avrundas till en hel i appen. Kalvfonden (180 ml räcker till 4 l) ger ca 13 ml fullstyrka till 3 dl, minskat till 10 ml eftersom skyn och sojan är salta |
| 2026-11-19 | `harissakyckling-couscous` | **Harissapasta 1 msk** (öka till 2 msk för mer hetta) ersätter chilipulver 2 tsk. Spiskummin 2 → 1 tsk. Steget varnar för att harissan bränns | Namnet lovade harissa men receptet hade ingen. Källor: Arla "Grillade kryddmarinerade kycklinglår" (500 g lårfilé, 1 msk harissa), Köket "Grillad kyckling med harissa" (800 g lårfilé, 1 msk harissa). Spiskumminet minskades eftersom harissapastan (Dea) redan innehåller kummin |
| 2026-11-19 | `currykyckling-kokosmjolk-mangochutney` (nytt) | Elis grundrecept för 6 omräknat till 4 (×2/3): kyckling 1 kg → 650 g, kokosmjölk 1 l → 600 ml, curry 4–5 msk → 3 msk, smör 25 → 15 g, sambal 2–3 tsk → 1 tsk, buljong 2 → 1 tärning, ingefära 1,5 msk riven → 15 g (≈1 msk riven, uppskattning), vitlök 2–3 → 2, stor lök → 1, paprika 1 → 1, chutney 200 → 130 g, ris → 300 g. Sallad: äpple 2 → 1, salladslök 2–3 → 30 g (≈2 st, knippe 100 g), "krispig sallad" → romansallad 100 g, ¼ citron → ½ citron (avrundas till halva i appen), "en näve" jordnötter → 20 g, koriander → 10 g, olivolja → 2 msk, salt ½ tsk, peppar 1 krm. Kontroll av genomlagad kyckling (vit rakt igenom, klar köttsaft eller 72 °C) före dragningen | Intervall och ospecificerade mängder gjorda till grundmängder enligt Elis uppdrag. Intervall avrundade nedåt där hetta påverkar barnvänlighet (sambal). Sjudtiden 20 min + 10 min vila enligt originalet |
| 2026-11-19 | `kycklinglar-i-ugn` (nytt) | Arla "Kycklinglår i ugn" (4 port). Behållet: 900 g kycklinglår med skinn och ben, salt, peppar, smör, soltorkade tomater, vitlök, chiliflakes, vispgrädde, hönsbuljong, parmesan, 82 °C vid benet. **2 dl vitt vin → 2 dl vatten + 1 msk vinäger.** "1 dl strimlade soltorkade tomater" → 60 g avrunna (uppskattning). Tillbehör: ris 300 g. "Blandad grönsallad" → grönsallad 150 g (prissatt som plocksallad i kruka; en tidigare vald Willys-"Blandsallad" med vitkål, morot och escarole ersattes eftersom den inte är grönsallad). Såsen hälls runt låren så att skinnet ligger fritt | Vin säljs bara på Systembolaget och en flaska kostar mer än resten av rätten. 1 msk vinäger ger ungefär samma mängd syra som 2 dl vin (beräknat, inte provlagat). Ris valdes bland källans alternativ (ris, couscous, bulgur) för den krämiga såsen. `familyFriendly: false` (1 tsk chiliflakes i såsen, konservativt enligt 2.2; Elis kan ändra) |
| 2026-11-19 | `klassisk-kalops` (nytt) | Köket "Klassisk kalops" (4 port). **Nötkött 1 kg → högrev 680 g** (styckdetalj för långkok, samma mängd som gulasch och bœuf). Morot 200 g → 3 st (2–3 medelstora morötter; appens inköp räknar med schablonen 150 g/st, så inköpet blir större än källans 200 g). 12 kryddpepparkorn → 1 tsk hel kryddpeppar (≈12 korn, uppskattning). Vatten "så att det precis täcker" (ca 7–8 dl). Potatis 800 g och inlagda rödbetor 200 g tillagda med mängd. Tid 25/120 min (bryning, 1,5 h sjudning) i stället för sidans "20 min" | Köket anger ingen styckdetalj. 250 g rått kött per portion överskrider riktvärdet 170 g. Kryddpepparkorn i st gav decimaler (19,5 korn) vid skalning |
| 2026-11-19 | `vuxen-fisktaco-chililime`, `kycklingtacos-majs-bonor`, `krispiga-potatistacos-bonor-vitloksyoghurt`, `vegetariska-quesadillas-bonor-majs-ost` | `Tortillabröd` 1 st → **8 st** (antal bröd). Ny produkt Tortillabröd (8 st per förpackning, 15 kr) med inköpsenhet "förpackning (8 st)", och aliasen tortilla/tortillabröd borttagna från Bröd. Test: `tests/swap/tortilla-package.test.mjs` | Testarfynd: "0,8 tortillabröd" i inköpslistan. "1 st" betydde en förpackning, men skalningen gav decimaler som visades som antal bröd. 8 st per 4 portioner motsvarar den tidigare förpackningen. Antal bröd per förpackning från produktsidan (Santa Maria Tortilla Original Medium: "En förpackning innehåller 8 st") |

### Färsk basilika i kruka: regel och underlag
**Elis krav 2026-11-03.** Färsk basilika visas som hela krukor i inköpslistan, `Färsk basilika – 1 kruka` eller `Färsk basilika – 2 krukor`. Receptet anger mängden i **gram**. Behovet summeras över hela planen, avrundas uppåt till hela krukor, och kostnaden räknas på samma antal krukor som listan visar. En separat produkt (`farsk-basilika`, kruka) används, aldrig priset för en burk torkad basilika, och färsk och torkad hålls åtskilda. Krukans mängd är **användbar mängd basilika**, inte krukans totalvikt med jord. Detta ersätter det tidigare önskemålet att visa gram som inköpsenhet. Befintlig design behålls (en vanlig rad med namn).

**Byggt och testat** (`packageLabel`, se 1.3; `tests/swap/package-label.test.mjs`): summering över flera tillagningar före avrundning (3 tillagningar à 17,5 g = 52,5 g blir 2 krukor à 30 g, inte 3), gränsfall vid hela krukor, kostnad = antal krukor × pris, skafferi, Byt rätt (både i `basil-products.test.mjs` och med kruk-produkt i `package-label.test.mjs`), och att `validate:recipes` och `verify:recipe` kontrollerar enheten. Sett i webbläsare (mobil och desktop) med tillfälliga **testvärden** (30 g per kruka, 40 kr, som inte är data): `Färsk basilika – 2 krukor ca 80 kr` respektive `Färsk basilika – 1 kruka ca 40 kr`.

**Läge.** Inget recept använder färsk basilika (borttagen ur köttfärssåsen 2026-11-03) och produkten `farsk-basilika` finns **inte** i `referencePrices.js`, så regeln syns inte i appen än. Ingen uppgift nedan är inlagd som data.

**Underlag som hittats, ALLT OVERIFIERAT** (butikssidorna `handla.ica.se`, `www.willys.se`, `www.mathem.se` och `www.coop.se` gick inte att öppna från sessionen: namnuppslagningen nekades av miljöns nätverksregler. Uppgifterna kommer från sökträffar, inte från lästa produktsidor):
| Uppgift | Källa (sökträff) | Status |
|---|---|---|
| Ekologisk Basilika i kruka, 1-p, KRAV, Svegro: 19,90 kr (Willys Botkyrka Handel) och 22,95 kr (Maxi ICA Stormarknad Botkyrka) | [natmat.se](https://www.natmat.se/produkt/basilika-i-kruka-ekologisk-klass-1-) (jämförelsesajt) | odaterat, butiksspecifikt, andrahandskälla; produktsidorna hos butikerna är inte lästa |
| ICA-produktsidor för basilika/basilika i kruka | [handla.ica.se/produkt/1379072](https://handla.ica.se/produkt/1379072), [handla.ica.se/produkt/1382628](https://handla.ica.se/produkt/1382628) | kunde inte öppnas: ingen vikt, inget pris, inget datum |
| "Basilika i kruka EKO KRAV (Orto Novo) fr. 17,90 kr" och en lista "Basilika Kruka EKO KRAV, 20g" | [matspar.se/kategori/basilika](https://www.matspar.se/kategori/basilika), [matspar.se/produkt/basilika-kruka-20g](https://www.matspar.se/produkt/basilika-kruka-20g) | oklart vad "20 g" avser (användbar basilika eller något annat); inte läst på sidan |
| "Basilika i Kruka Eko 200 g" och "Basilika /kruka ca 250 g" | nedostavka.net, farmerandbutcher.se | **används inte**: troligen krukans totalvikt inklusive jord (oklart) |
| En köpt kruka innehåller "omkring 20 g" basilika | en odlingsleverantörs (GrowInCube) marknadsföringstext | sekundär och ej verifierad; ingen primärkälla för användbar mängd per kruka hittades |

**Förslag för Elis godkännande (inget av detta är använt):**
1. **Användbar mängd per kruka: 20 g** som uppskattat standardvärde. Det stöds bara av de två svaga indikationerna ovan (en "20 g"-lista och leverantörens uppskattning) och är **inte verifierat**. Behövs godkännande innan det används. Anger du ett annat värde (t.ex. från en kruka du vägt) används det i stället.
2. **Referenspris:** kan inte godkännas förrän en produktsida har lästs (butik, pris, krukstorlek, datum) eller du anger priset och butiken. Sökträffarna antyder ungefär 18 till 23 kr för en ekologisk kruka, men det är inget verifierat referenspris och gäller inte säkert samma krukstorlek.
3. När värdena är godkända blir produktraden: `{ key: 'farsk-basilika', displayName: 'Färsk basilika', aliases: [], packageQuantity: 20, packageUnit: 'g', estimatedPackagePrice: <kr>, purchaseType: 'package', packageLabel: { singular: 'kruka', plural: 'krukor' }, source: { store: '<butik>', url: '<produktsida>', retrieved: '<datum>', note: 'referenspris, butiksspecifikt; 20 g användbar basilika per kruka är ett uppskattat värde (godkänt av Elis <datum>)' } }`. Receptets ingrediens får `priceKey: 'farsk-basilika'`, mängd i gram och `category: 'vegetables'`. Lämna `aliases` tom.
4. För att läsa produktsidor behöver domänerna `handla.ica.se`, `www.willys.se`, `www.mathem.se` och `www.coop.se` tillåtas under Network access i miljöns inställningar (menyn i sessionens titelrad, Edit).

**Tester som hoppar över sig själva när produkten finns:** fem tester pinnar läget "produkten saknas" (3 i `basil-products.test.mjs`, 2 i `package-label.test.mjs`) och ska då kompletteras med tester av den verkliga krukan. Övriga tester lägger tillfälligt in en TESTprodukt i minnet och tål att en verklig produkt finns.

### Receptbild: en-riktigt-god-kottfarssas (löst 2026-11-03)
Den tidigare bilden visade färsk basilika (blad, kruka och skål) som inte längre ingår i receptet. Den är **ersatt** med en av Elis godkänd bild utan basilika, på samma filnamn (`public/recipe-images/en-riktigt-god-kottfarssas.jpg`): källa en WebP 1445×1089 (sRGB), konverterad till progressiv JPEG kvalitet 93 utan omskalning, 1445×1089 och 496 497 B (förut 729 894 B). Kontrollerad i receptkort, öppen receptvy (mobil 390 och 360), "Byt rätt"-miniatyr och desktopkort. Bilden är äldre i stil än bildstandarden (3.1): träbord, gaffel med mörkt skaft och parmesanbit i stället för beige stenyta. Den är ändå godkänd av Elis och innehåller bara ingredienser som finns i receptet (pasta, köttfärssås, parmesan).

### Receptlogg – receptuppdraget
**Receptomgång 2026-11-19 (`feature/receptkvalitet-omgang-1`, bas `origin/main` 07ef07f):** tre recept borttagna och tre nya tillagda (60 recept), fyra recept ändrade efter en skrivbordsgranskning av smak och metod, och tortillabröd rättat i fyra recept. Detaljer i tabellen *Redaktionella receptval* ovan och nedan. Recepten är **inte provlagade**.

**Borttagna 2026-11-19** (Elis beslut 2026-10-30). Recepten ligger kvar som historiska recept i `src/data/historicalRecipes.js` och bildfilerna finns kvar, så att sparade planer kan återställas (se 1.5):

| Befintligt recept | Notering inför borttagning |
|---|---|
| Krämig kikärtspasta (`kramig-kikartspasta`) | vegetariskt: efter borttagning 16 vegetariska = valideringens minimum; ett av de 5 lågprisrecepten |
| Kycklinggryta med dijonsenap, purjolök och grädde (`kycklinggryta-dijonsenap-purjolok`) | kyckling 18 → 17 (minimum 16) |
| Skagen-räkpasta (`skagen-rakpasta`) | fisk: efter borttagning 9 fisk = valideringens minimum |

Tre borttagna och tre tillagda i samma uppdrag, så `EXPECTED_TOTAL` är fortfarande 60. Efter borttagningen: vegetariska 16 (minimum 16), fisk 9 (minimum 9), kyckling 19.

**Ersättare.** Elis ändrade 2026-11-19 planen nedan: i stället för *Kycklinggryta med bacon* och *Nötköttsgryta med svamp, dijonsenap och crème fraîche* tillkom `currykyckling-kokosmjolk-mangochutney` (Elis eget grundrecept) och `klassisk-kalops` (Köket). `kycklinglar-i-ugn` (Arla) tillkom enligt planen. Tabellen nedan är den ursprungliga planen och behålls som underlag:

| Nytt recept | Underlag och att tänka på |
|---|---|
| Kycklinggryta med bacon | Första receptet som provar flödet. `Bacon` och `Kycklingfilé`/`Kycklinglårfilé` har referenspris. Bacon finns i `boeuf-bourguignon-formenklad` |
| Kycklinglår i ugn | **Kontrollera källreceptet först: avser det kycklinglår med ben eller benfria?** Först därefter bedöms råvara, mängd per portion och pris. `Kycklinglår` och `Kycklinglårfilé` prissätts som Kycklingfilé (benfritt, 900 g för 100 kr), och lår med ben väger mer per portion. Närmast befintliga (benfri lårfilé, ugn): `grekisk-citronkyckling-ugn-potatis`, `honungs-senapskyckling-rostad-potatis` |
| Nötköttsgryta med svamp, dijonsenap och crème fraîche | Originalet använder **biff eller filé som steks snabbt**. Behåll receptets råvara. Högrev är inte likvärdig råvara eller prisreferens för den tillagningen (lång tillagning), och aliasen `biff av nöt`/`grytbitar av nöt` får inte användas som prisunderlag. **Prisunderlag för biff/filé saknas** i `referencePrices.js`: be Elis om pris och underlag, annars redovisas `SAKNAT PRISUNDERLAG` (generiskt proteinpris 80 kr, inte verifierat). Välj ingrediensnamn som inte råkar matcha ett Högrev-alias och kontrollera med `npm run verify:recipe`. Champinjoner har referenspris och Dijonsenap prissätts som Senap |

---

## Bilaga A – Planverifieringsskript (`npm run verify:recipe`)
Skriptet `scripts/verify-recipe-plan.mjs` ändrar inga filer och behöver ingen API-nyckel. Receptet måste redan finnas i `src/data/recipes.js`.

```
npm run verify:recipe -- <recept-id> [vuxna] [barn] [period] [budget] [rätter] [kostval]
npm run verify:recipe -- en-riktigt-god-kottfarssas 2 1 "1 månad" 4000 14
npm run verify:recipe -- vegetarisk-stroganoff 3 0 "2 veckor" 2500 10 vegetariskt
```
Standard: 2 vuxna, 1 barn, "1 månad", **budget 100000 kr**, 14 rätter, inga kostval. Standardbudgeten är hög med flit: är den låg byter appen ut dyra recept mot billigare (`swapForBudget`) och receptet kan väljas bort ur planen (skriptet ger då avslutskod 1 och säger det). Ange en egen budget när du vill redovisa ett realistiskt hushåll. Period är "1 vecka", "2 veckor" eller "1 månad", rätter är 5, 7, 10 eller 14, kostval är kommaseparerade (`vegetariskt`, `kott-gront`, `blandkost`, `familjevanligt`, `proteinrikt`, `somrigt`).

**Vad det gör**
1. Genererar planer med den riktiga `/api/meal-plan`-handlern tills receptet ingår.
2. **Räknar oberoende om mängder och inköp:** summerar varje ingrediens över alla tillagningstillfällen i planen, räknar förpackningar och kronor direkt ur `REFERENCE_PRICES` och jämför rad för rad med appens inköpslista och totalsumma. Samma sak görs för planen utan receptet. Varje ingrediens (per enhetsfamilj) i planens recept måste ha en inköpsrad med rätt summerad mängd. Tappad eller felräknad mängd är FEL.
3. Kontrollerar receptets skalning med egen härledning (linjär, dämpad och räknebar) mot mängderna i planen.
4. Skriver ut för varje ingrediens: mängd vid 4/7/11 portioner, mängd i planen, vad hela planen behöver och hur inköpet räknas (t.ex. `1760 g ÷ 800 g/förp → 3 förp × 90 kr = 270 kr`).
5. **Prisunderlag:** `SAKNAT PRISUNDERLAG` (ingen referensprodukt, appen använder ett generiskt kategoripris) och "prissätts som annan produkt" (t.ex. `Nötfärs → Köttfärs`).
6. **Byt rätt** åt båda håll. Kontrollen med delad kod visar bara att förhandsvisning och byte är konsekventa. Skillnaden jämförs därför även mot de oberoende totalsummorna.
7. Bildfilen: att `image` är `/recipe-images/<id>.jpg`, att filen finns och dess storlek.

**Utfall:** `FEL` ger avslutskod 1: okänt id, bildfil saknas, mängd, skalning eller kostnad avviker från den oberoende uträkningen, en ingrediens saknar inköpsrad, Byt rätt-skillnaden stämmer inte. `SAKNAT PRISUNDERLAG`, prisantaganden och `ATT BEDÖMA/REDOVISA` ger avslutskod 0 men **ska stå i rapporten**. Det senare gäller decimaler på styckevaror, samma vara på flera rader och bild över ca 500 KB.

**Begränsningar**
- Prislistan (`REFERENCE_PRICES`, `GENERIC_CATEGORY_PRICES`) och namnmatchningen (`findReferenceProduct`, namnnormaliseringen) delas medvetet med appen. Uppslag via `priceKey` görs oberoende: nyckeln läses ur receptdatan (inte ur appens utdata) och produkten slås upp direkt i prislistan, så ett fel i appens koppling (t.ex. att nyckeln tappas vid skalning) upptäcks som FEL. Skriptet visar vilken produkt varje ingrediens matchar, men om priserna i sig är rimliga kräver underlag och kontrolleras inte.
- Skafferifunktionen ("Har hemma") testas inte.
- Skalnings- och avrundningskontrollen gäller bara mängderna i det aktuella receptet vid de portionstal planen ger. Ett fel i en avrundningsregel syns bara om receptet berör det.
- Mängder jämförs per (normaliserat namn, enhetsfamilj); skedmått jämförs exakt via volymmåtten. Att samma vara ligger på flera rader redovisas som `ATT BEDÖMA`, eftersom priset då kan räknas som flera inköp.

**Provkört 2026-10-30:** sju recept (kött, kyckling, fisk, vegetariskt och burgare, med olika hushåll, perioder och kostval) stämde rad för rad och i total mot den oberoende uträkningen. Granskaren (separat agent) och jag körde följande avsiktligt införda fel i appens kod på kopior eller tillfälligt med omedelbar återställning, och skriptet gav avslutskod 1 för alla: `Math.ceil` → `Math.floor` för förpackningar, 150 g → 100 g per styck lösvikt, fel `dl`-konstant, `Math.round` → `Math.floor` på totalsumman, Byt rätt-skillnaden +1, sammanslagning som tappar mängd, saknad inköpsrad, fel dämpningstakt och uppåtavrundning av räknebara varor (den sista syns bara för recept med mängder som påverkas). Ett ändrat generiskt proteinpris upptäcks inte, eftersom prislistan delas.

Skriptet ersätter inte webbläsarkontrollen (kort, receptvy, Byt rätt-miniatyr på mobil och desktop), `npm run validate:recipes`, `npm run test:swap` eller innehållsgranskningen av ingredienslista mot steg.
