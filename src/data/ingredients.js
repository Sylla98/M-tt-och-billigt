// ─── Ingrediensregister för "Uteslut ingredienser" ──────────────────────────
// Separat från prislistan (referencePrices.js) och från skafferimatchningen ("Har hemma"). Varje
// receptingrediens pekar hit med ett uttryckligt `ingredientId` (src/data/recipes.js). Ingen namn-,
// alias- eller ordmatchning används för att bedöma allergener.
//
// Tre slags uppgifter hålls isär för varje ingrediens:
//  1. Dokumenterat innehåll per allergengrupp (`allergens`): 'innehaller' eller 'innehaller-inte'.
//     Källan är antingen ingrediensens identitet (en råvara eller enkel vara vars namn anger vad den är,
//     `basis: 'identitet'`) eller en namngiven referensprodukts ingrediensförteckning
//     (`basis: 'referensprodukt'`, med källa och kontrolldatum i `reference`).
//  2. Spårmärkning ("kan innehålla spår av …") i `traces`. Den är frivillig för företagen och har inga
//     gränsvärden (Livsmedelsverket). Att en källa saknar spårmärkning är INTE en garanti för att spår saknas.
//  3. Saknade uppgifter: allt som inte är dokumenterat är 'okant'. Okänt behandlas aldrig som "innehåller inte".
//
// En referensprodukts innehåll gäller bara den produkten, inte alla märken. När en bedömning bygger på en
// referensprodukt visas produkten i receptet och inköpslistan.
//
// Regeln (src/utils/exclusions.js): ett recept passerar en uteslutning bara om VARJE ingrediens har
// dokumenterat 'innehaller-inte' för vald grupp (eller dokumenterat att det valda livsmedlet inte ingår)
// och ingen dokumenterad spårmärkning gäller gruppen.

// ── Allergengrupper ──────────────────────────────────────────────────────────
// EU:s 14 allergener enligt Livsmedelsverket (livsmedelsverket.se/livsmedel-och-innehall/
// text-pa-forpackning-markning/allergimarkning, läst 2026-11-20). Mjölk delas i mjölkprotein och laktos:
// "Det är viktigt att skilja på allergi mot mjölkprotein och laktosintolerans" (Livsmedelsverket, mjölk och
// laktos). Mjölkprotein utesluter all mjölk, även laktosfri. Laktos erbjuds inte ännu (se `offered`).
export const ALLERGEN_GROUPS = [
  { id: 'gluten', label: 'Gluten', detail: 'vete, råg, korn, havre, spelt/dinkel, khorasanvete', synonyms: ['vete', 'råg', 'korn', 'havre', 'spelt', 'dinkel', 'khorasanvete', 'celiaki', 'bröd', 'pasta', 'mjöl', 'bulgur', 'couscous', 'tortilla'] },
  { id: 'mjolkprotein', label: 'Mjölkprotein', detail: 'all mjölk och mjölkprodukter, även laktosfria', synonyms: ['mjölk', 'mejeri', 'ost', 'grädde', 'smör', 'yoghurt', 'crème fraiche', 'creme fraiche', 'kasein', 'vassle'] },
  { id: 'laktos', label: 'Laktos', detail: 'mjölksocker', synonyms: ['laktosintolerans', 'mjölksocker'], offered: false,
    notOfferedReason: 'Laktos kan inte väljas ännu. Vi saknar underlag om laktoshalt i bland annat ost och smör, och hur mycket laktos som tolereras varierar. Välj Mjölkprotein om all mjölk ska bort.' },
  { id: 'agg', label: 'Ägg', synonyms: ['ägg', 'äggula', 'äggvita', 'lysozym'] },
  { id: 'fisk', label: 'Fisk', synonyms: ['lax', 'torsk', 'sej', 'fisksås'] },
  { id: 'kraftdjur', label: 'Kräftdjur', synonyms: ['räkor', 'räka', 'kräftor', 'hummer', 'krabba', 'skaldjur'] },
  { id: 'blotdjur', label: 'Blötdjur', detail: 'snäckor, musslor och bläckfisk', synonyms: ['musslor', 'ostron', 'ostronsås', 'bläckfisk', 'snäckor', 'skaldjur'] },
  { id: 'jordnotter', label: 'Jordnötter', synonyms: ['jordnöt', 'jordnötssmör'] },
  { id: 'notter', label: 'Nötter', detail: 'mandel, hasselnöt, valnöt, cashewnöt, pekannöt, paranöt, pistaschmandel, makadamianöt', synonyms: ['nöt', 'mandel', 'hasselnöt', 'valnöt', 'cashew', 'pekannöt', 'paranöt', 'pistasch', 'makadamia'] },
  { id: 'soja', label: 'Soja', synonyms: ['sojabönor', 'sojasås', 'soja'] },
  { id: 'selleri', label: 'Selleri', synonyms: ['selleri', 'rotselleri', 'blekselleri'] },
  { id: 'senap', label: 'Senap', synonyms: ['senap', 'dijonsenap', 'senapsfrö'] },
  { id: 'sesam', label: 'Sesamfrön', synonyms: ['sesam', 'tahini'] },
  { id: 'sulfit', label: 'Svaveldioxid och sulfit', synonyms: ['sulfit', 'svaveldioxid'] },
  { id: 'lupin', label: 'Lupin', synonyms: ['lupin'] },
]

export const GROUP_IDS = ALLERGEN_GROUPS.map((g) => g.id)
export const OFFERED_GROUP_IDS = ALLERGEN_GROUPS.filter((g) => g.offered !== false).map((g) => g.id)

// ── Livsmedel som går att söka fram och utesluta ─────────────────────────────
// Ett livsmedel kan finnas i flera receptingredienser (t.ex. tomat i krossade tomater och tomatpuré) och
// i en referensprodukts ingrediensförteckning (t.ex. chili i mango chutney). Varor som täcks av en
// allergengrupp (mjölk, ägg, fisk, vete …) väljs via gruppen.
export const FOODS = [
  { id: 'apple', label: 'Äpple', synonyms: ['äpplen'] },
  { id: 'broccoli', label: 'Broccoli' },
  { id: 'champinjon', label: 'Champinjoner', synonyms: ['svamp', 'champinjon'] },
  { id: 'citron', label: 'Citron' },
  { id: 'lime', label: 'Lime' },
  { id: 'gurka', label: 'Gurka' },
  { id: 'koriander', label: 'Koriander', synonyms: ['korianderfrö'] },
  { id: 'morot', label: 'Morot', synonyms: ['morötter'] },
  { id: 'paprika', label: 'Paprika', detail: 'även paprikapulver', synonyms: ['paprikapulver'] },
  { id: 'chili', label: 'Chili', detail: 'även chilipulver, chiliflakes och cayennepeppar', synonyms: ['chilipulver', 'chiliflakes', 'cayennepeppar', 'cayenne', 'sambal'] },
  { id: 'potatis', label: 'Potatis', synonyms: ['potatisstärkelse'] },
  { id: 'rodbeta', label: 'Rödbetor', synonyms: ['rödbeta', 'inlagda rödbetor'] },
  { id: 'purjolok', label: 'Purjolök', synonyms: ['lök'] },
  { id: 'gul-lok', label: 'Gul lök', synonyms: ['lök'] },
  { id: 'rodlok', label: 'Rödlök', synonyms: ['lök'] },
  { id: 'salladslok', label: 'Salladslök', synonyms: ['lök'] },
  { id: 'vitlok', label: 'Vitlök' },
  { id: 'spenat', label: 'Spenat' },
  { id: 'tomat', label: 'Tomat', detail: 'även krossade tomater, tomatpuré och soltorkade tomater', synonyms: ['tomater', 'krossade tomater', 'tomatpuré', 'soltorkade tomater', 'ketchup'] },
  { id: 'vitkal', label: 'Vitkål', synonyms: ['kål'] },
  { id: 'zucchini', label: 'Zucchini', synonyms: ['squash'] },
  { id: 'sallad', label: 'Sallad', detail: 'grönsallad och romansallad', synonyms: ['grönsallad', 'romansallad'] },
  { id: 'ingefara', label: 'Ingefära' },
  { id: 'dill', label: 'Dill' },
  { id: 'arter', label: 'Ärtor', synonyms: ['gröna ärtor', 'frysta ärtor'] },
  { id: 'linser', label: 'Linser', synonyms: ['röda linser', 'gröna linser'] },
  { id: 'bonor', label: 'Bönor', detail: 'kidneybönor, svarta och vita bönor', synonyms: ['kidneybönor', 'svarta bönor', 'vita bönor'] },
  { id: 'kikartor', label: 'Kikärtor' },
  { id: 'majs', label: 'Majs', detail: 'även majsstärkelse', synonyms: ['majsstärkelse', 'maizena'] },
  { id: 'kokos', label: 'Kokos', synonyms: ['kokosmjölk', 'kokosnöt'] },
  { id: 'oliv', label: 'Oliver', detail: 'även olivolja', synonyms: ['olivolja', 'oliv'] },
  { id: 'mango', label: 'Mango' },
  { id: 'rapsolja', label: 'Rapsolja', synonyms: ['raps'] },
  { id: 'ris', label: 'Ris' },
  { id: 'honung', label: 'Honung' },
  { id: 'socker', label: 'Socker', synonyms: ['strösocker'] },
  { id: 'salt', label: 'Salt' },
  { id: 'peppar', label: 'Peppar', detail: 'svartpeppar och vitpeppar', synonyms: ['svartpeppar', 'vitpeppar'] },
  { id: 'kryddpeppar', label: 'Kryddpeppar' },
  { id: 'spiskummin', label: 'Spiskummin' },
  { id: 'gurkmeja', label: 'Gurkmeja' },
  { id: 'kanel', label: 'Kanel' },
  { id: 'oregano', label: 'Oregano' },
  { id: 'basilika', label: 'Basilika' },
  { id: 'lagerblad', label: 'Lagerblad' },
  { id: 'fankal', label: 'Fänkål' },
  { id: 'bockhornsklover', label: 'Bockhornsklöver' },
  { id: 'vinager', label: 'Vinäger', synonyms: ['balsamvinäger'] },
  { id: 'kyckling', label: 'Kyckling' },
  { id: 'notkott', label: 'Nötkött', synonyms: ['högrev', 'nötfärs', 'köttfärs'] },
  { id: 'flask', label: 'Fläskkött', synonyms: ['fläskfilé', 'bacon', 'köttfärs'] },
]

export const FOOD_IDS = FOODS.map((f) => f.id)

// ── Källor (lästa 2026-11-20) ────────────────────────────────────────────────
// Referensprodukter är förslag från Elis. Priserna i prislistan är inte kontrollerade mot dessa produkter.
const CHECKED = '2026-11-20'
const SOURCES = {
  matlagningsgradde: {
    product: 'Klöver Matlagningsgrädde 15 %', brand: 'Klöver (Arla)', size: '500 ml', gtin: '4016241020437',
    url: 'https://kund.arla.se/sortiment/produkt/klover/matlagningsgradde-15-500ml-589204/', sourceName: 'Arla kundsajt', checked: CHECKED,
    ingredientsText: 'Pastöriserad grädde, modifierad stärkelse (majs).', allergenText: 'Allergiinformation: Mjölk', tracesText: null,
  },
  rivenOst: {
    product: 'Arla Familjefavoriter Svensk riven ost 24 %', brand: 'Arla', size: '500 g', gtin: '7311877016685',
    url: 'https://www.arla.se/produkter/arla-brand/familjefav-svensk-riven-ost-500g-583817/', sourceName: 'arla.se', checked: CHECKED,
    ingredientsText: 'Pastöriserad MJÖLK, klumpförebyggande medel: potatisstärkelse, salt, syrningskultur, ystenzym, konserveringsmedel: kaliumsorbat, kalciumklorid.',
    allergenText: 'Innehåller: mjölk', tracesText: null,
  },
  curry: {
    product: 'Santa Maria Curry', brand: 'Santa Maria', size: '34 g', gtin: '07311311016080',
    url: 'https://www.dabas.com/productsheet/07311311016080', sourceName: 'Dabas (leverantörsuppgifter, dokumentets giltighetstidpunkt 2018-08-01)', checked: CHECKED,
    ingredientsText: 'Koriander (34%), gurkmeja (31%), bockhornsklöver, cayennepeppar, spiskummin, fänkål, svartpeppar.',
    allergenText: 'Allergenfälten är tomma i Dabas.', tracesText: null,
  },
  kokosmjolk: {
    product: 'ICA Asia Kokosmjölk', brand: 'ICA Asia', size: '400 ml', gtin: null,
    url: 'https://handla.ica.se/produkt/1026268', sourceName: 'ICA Handla (information från leverantör)', checked: CHECKED,
    ingredientsText: 'Kokosnötsextrakt, vatten, vegetabiliskt emulgeringsmedel (E435), förtjockningsmedel (E466).',
    allergenText: null, tracesText: null,
  },
  tortillabrod: {
    product: 'Santa Maria Tortilla Original Medium 8-pack', brand: 'Santa Maria', size: '8 st, 320 g', gtin: null,
    url: 'https://handla.ica.se/produkt/2104904', sourceName: 'ICA Handla', checked: CHECKED,
    ingredientsText: 'VETEMJÖL (72%), vatten, fuktighetsbevarande medel (E422), rapsolja, salt, emulgeringsmedel (E471), bakpulver (natriumkarbonater), surhetsreglerande medel (citronsyra), sockerbetsfiber.',
    allergenText: null, tracesText: null,
  },
  mangoChutney: {
    product: 'Santa Maria Mango Chutney Original', brand: 'Santa Maria', size: '350 g', gtin: null,
    url: 'https://handla.ica.se/produkt/1310424', sourceName: 'ICA Handla (information från leverantör)', checked: CHECKED,
    ingredientsText: 'Socker, mango (46%), salt, surhetsreglerande medel (ättiksyra), chili, ingefära, vitlök.',
    allergenText: null, tracesText: null,
  },
}

// Uppgifter som saknas (redovisas i `missing` och i dokumentationen). Gissa inte innehållet.
const MISSING = {
  knorrBlocked: (product) => `${product}: Knorrs produktsida nekade åtkomst (HTTP 403) ${CHECKED}. Ingrediensförteckning saknas.`,
  noProduct: 'Ingen bestämd referensprodukt är kontrollerad.',
}

// ── Byggstenar ───────────────────────────────────────────────────────────────
const allStates = (state) => Object.fromEntries(GROUP_IDS.map((g) => [g, state]))

/**
 * Råvara eller enkel vara vars namn anger vad den är. Innehållet följer av identiteten: grupperna i
 * `contains` innehåller den, grupperna i `unknown` vet vi inte, övriga innehåller den inte.
 * Spårmärkning är inte kontrollerad.
 * `foodsUnknown`: livsmedel som kan ingå utan att framgå av namnet. Bearbetade varor (konserver, ost, smör,
 * pasta, kyckling i saltlake, vinäger) får PROCESSED: salt och socker är vanliga tillsatser som inte är
 * kontrollerade, så sådana varor passerar inte en uteslutning av salt eller socker (t.ex. salt i fetaost,
 * socker i majs). Övrigt innehåll följer av identiteten, på samma sätt som allergengrupperna.
 */
function identity(id, name, { contains = [], unknown = [], foods = [], foodsUnknown = [], note } = {}) {
  const allergens = allStates('innehaller-inte')
  for (const g of unknown) allergens[g] = 'okant'
  for (const g of contains) allergens[g] = 'innehaller'
  return { id, name, basis: 'identitet', allergens, foods, foodsUnknown, traces: { status: 'ej-kontrollerad' }, ...(note ? { note } : {}) }
}

/**
 * Sammansatt vara utan kontrollerad produkt. Bara det som namnet bevisar är dokumenterat (`contains`,
 * `foods`). Allt annat är okänt.
 */
function unknownProduct(id, name, { contains = [], foods = [], missing = MISSING.noProduct } = {}) {
  const allergens = allStates('okant')
  for (const g of contains) allergens[g] = 'innehaller'
  return { id, name, basis: 'okant', allergens, foods, foodsUnknown: 'alla', traces: { status: 'ej-kontrollerad' }, missing }
}

/**
 * Sammansatt vara bedömd utifrån en namngiven referensprodukts ingrediensförteckning. Innehållet gäller
 * bara den produkten. `unknown` är grupper som förteckningen inte avgör (t.ex. laktoshalt).
 * Spårmärkning: källan visade ingen spårmärkning. Det är dokumenterat, men ingen garanti för att spår saknas.
 * Har källan spårmärkning (`tracesText`) måste grupperna anges i `traceGroups`; annars stoppar valideringen.
 */
function referenceProduct(id, name, reference, { contains = [], unknown = [], foods = [], traceGroups = [] } = {}) {
  const allergens = allStates('innehaller-inte')
  for (const g of unknown) allergens[g] = 'okant'
  for (const g of contains) allergens[g] = 'innehaller'
  return {
    id, name, basis: 'referensprodukt', allergens, foods, foodsUnknown: [],
    traces: { status: reference.tracesText ? 'markt' : 'ingen-markning-i-kallan', groups: reference.tracesText ? traceGroups : [] },
    reference,
  }
}

const DAIRY = ['mjolkprotein']
// Bearbetade varor: innehållet följer av identiteten, men vanliga tillsatser (salt, socker) är inte kontrollerade.
const PROCESSED = { foodsUnknown: ['salt', 'socker'] }

// ── Registret ────────────────────────────────────────────────────────────────
export const INGREDIENTS = [
  // Grönsaker, frukt och örter (färska råvaror)
  identity('apple', 'Äpple', { foods: ['apple'] }),
  identity('broccoli', 'Broccoli', { foods: ['broccoli'] }),
  identity('champinjoner', 'Champinjoner', { foods: ['champinjon'] }),
  identity('citron', 'Citron', { foods: ['citron'] }),
  identity('lime', 'Lime', { foods: ['lime'] }),
  identity('gurka', 'Gurka', { foods: ['gurka'] }),
  identity('koriander', 'Koriander', { foods: ['koriander'] }),
  identity('morotter', 'Morötter', { foods: ['morot'] }),
  identity('paprika', 'Paprika', { foods: ['paprika'] }),
  identity('potatis', 'Potatis', { foods: ['potatis'] }),
  identity('rodbetor', 'Rödbetor', { foods: ['rodbeta'] }),
  identity('purjolok', 'Purjolök', { foods: ['purjolok'] }),
  identity('gul-lok', 'Gul lök', { foods: ['gul-lok'] }),
  identity('rodlok', 'Rödlök', { foods: ['rodlok'] }),
  identity('salladslok', 'Salladslök', { foods: ['salladslok'] }),
  identity('vitlok', 'Vitlök', { foods: ['vitlok'] }),
  identity('spenat', 'Spenat', { foods: ['spenat'] }),
  identity('tomat', 'Tomat', { foods: ['tomat'] }),
  identity('vitkal', 'Vitkål', { foods: ['vitkal'] }),
  identity('zucchini', 'Zucchini', { foods: ['zucchini'] }),
  identity('gronsallad', 'Grönsallad', { foods: ['sallad'] }),
  identity('romansallad', 'Romansallad', { foods: ['sallad'] }),
  identity('ingefara', 'Ingefära', { foods: ['ingefara'] }),
  identity('dill', 'Dill', { foods: ['dill'] }),
  identity('frysta-artor', 'Frysta ärtor', { foods: ['arter'] }),
  identity('grona-artor', 'Gröna ärtor', { foods: ['arter'] }),
  unknownProduct('frysta-gronsaker', 'Frysta grönsaker', { missing: 'Blandningens innehåll är inte angivet och ingen produkt är kontrollerad.' }),

  // Kött, fisk, skaldjur och ägg
  // Färsk råvara enligt det låsta underlaget: bedömningen avser kyckling utan tillsatser. Ingen produkt är
  // kontrollerad, så en filé med tillsatt saltlake omfattas inte (salt och socker räknas därför som okända).
  // Beslut för Elis: ska kycklingfilé, kycklinglårfilé och kycklingfärs i stället räknas som okända tills en
  // produkt är kontrollerad, som kycklinglår med ben? Det minskar utbudet (t.ex. mjölkprotein 6 → 4 rätter).
  identity('kycklingfile', 'Kycklingfilé', { foods: ['kyckling'], ...PROCESSED, note: 'Avser kycklingfilé utan tillsatser; ingen produkt är kontrollerad.' }),
  identity('kycklinglarfile', 'Kycklinglårfilé', { foods: ['kyckling'], ...PROCESSED, note: 'Avser kycklinglårfilé utan tillsatser; ingen produkt är kontrollerad.' }),
  identity('kycklingfars', 'Kycklingfärs', { foods: ['kyckling'], ...PROCESSED, note: 'Avser kycklingfärs utan tillsatser; ingen produkt är kontrollerad.' }),
  unknownProduct('kycklinglar-med-skinn-och-ben', 'Kycklinglår med skinn och ben', { foods: ['kyckling'], missing: 'Prisunderlaget (Garant Kycklinglår fryst) anger "87 % kyckling och saltlake". Saltlakens innehåll är inte kontrollerat.' }),
  identity('hogrev', 'Högrev', { foods: ['notkott'] }),
  identity('notfars', 'Nötfärs', { foods: ['notkott'] }),
  identity('kottfars', 'Köttfärs', { foodsUnknown: ['notkott', 'flask'], note: 'Köttfärs kan vara nötfärs eller blandfärs.' }),
  identity('flaskytterfile', 'Fläskytterfilé', { foods: ['flask'] }),
  unknownProduct('bacon', 'Bacon', { foods: ['flask'] }),
  unknownProduct('falukorv', 'Falukorv'),
  unknownProduct('chorizo', 'Chorizo'),
  identity('lax', 'Lax', { contains: ['fisk'] }),
  identity('sej', 'Sej', { contains: ['fisk'] }),
  identity('torsk', 'Torsk', { contains: ['fisk'] }),
  unknownProduct('rakor', 'Räkor', { contains: ['kraftdjur'] }),
  identity('agg', 'Ägg', { contains: ['agg'] }),

  // Mejeri
  identity('mjolk', 'Mjölk', { contains: [...DAIRY, 'laktos'] }),
  identity('vispgradde', 'Vispgrädde', { contains: [...DAIRY, 'laktos'] }),
  identity('creme-fraiche', 'Crème fraiche', { contains: [...DAIRY, 'laktos'] }),
  identity('yoghurt', 'Yoghurt', { contains: [...DAIRY, 'laktos'] }),
  identity('smor', 'Smör', { contains: DAIRY, unknown: ['laktos'], ...PROCESSED }),
  identity('fetaost', 'Fetaost', { contains: DAIRY, unknown: ['laktos'], ...PROCESSED }),
  identity('halloumi', 'Halloumi', { contains: DAIRY, unknown: ['laktos'], ...PROCESSED }),
  identity('mozzarella', 'Mozzarella', { contains: DAIRY, unknown: ['laktos'], ...PROCESSED }),
  identity('cheddar-ost', 'Cheddar ost', { contains: DAIRY, unknown: ['laktos'], ...PROCESSED }),
  identity('parmesan', 'Parmesan', { contains: DAIRY, unknown: ['laktos', 'agg'], ...PROCESSED, note: 'Vissa hårdostar innehåller lysozym från ägg.' }),
  identity('parmesanost', 'Parmesanost', { contains: DAIRY, unknown: ['laktos', 'agg'], ...PROCESSED, note: 'Vissa hårdostar innehåller lysozym från ägg.' }),
  referenceProduct('matlagningsgradde', 'Matlagningsgrädde', SOURCES.matlagningsgradde, { contains: [...DAIRY, 'laktos'], foods: ['majs'] }),
  referenceProduct('riven-ost', 'Riven ost', SOURCES.rivenOst, { contains: DAIRY, unknown: ['laktos'], foods: ['potatis', 'salt'] }),

  // Spannmål, pasta, ris och bröd
  identity('vetemjol', 'Vetemjöl', { contains: ['gluten'] }),
  identity('bulgur', 'Bulgur', { contains: ['gluten'] }),
  identity('couscous', 'Couscous', { contains: ['gluten'] }),
  identity('pasta', 'Pasta', { contains: ['gluten'], unknown: ['agg'], ...PROCESSED, note: 'Ägg i pastan är inte kontrollerat.' }),
  identity('spaghetti', 'Spaghetti', { contains: ['gluten'], unknown: ['agg'], ...PROCESSED, note: 'Ägg i pastan är inte kontrollerat.' }),
  identity('lasagneplattor', 'Lasagneplattor', { contains: ['gluten'], unknown: ['agg'], ...PROCESSED, note: 'Ägg i pastan är inte kontrollerat.' }),
  identity('ris', 'Ris', { foods: ['ris'] }),
  unknownProduct('nudlar', 'Nudlar', { missing: 'Nudlar kan vara vete-, ägg- eller risnudlar. Ingen produkt är kontrollerad.' }),
  unknownProduct('gnocchi', 'Gnocchi', { foods: ['potatis'] }),
  unknownProduct('brod', 'Bröd', { contains: ['gluten'] }),
  unknownProduct('hamburgerbrod', 'Hamburgerbröd', { contains: ['gluten'] }),
  referenceProduct('tortillabrod', 'Tortillabröd', SOURCES.tortillabrod, { contains: ['gluten'], foods: ['rapsolja', 'salt'] }),

  // Konserver, baljväxter och torrvaror
  identity('grona-linser', 'Gröna linser', { foods: ['linser'], ...PROCESSED }),
  identity('roda-linser', 'Röda linser', { foods: ['linser'] }),
  identity('kidneybonor', 'Kidneybönor', { foods: ['bonor'], ...PROCESSED }),
  identity('svarta-bonor', 'Svarta bönor', { foods: ['bonor'], ...PROCESSED }),
  identity('vita-bonor', 'Vita bönor', { foods: ['bonor'], ...PROCESSED }),
  identity('kikartor', 'Kikärtor', { foods: ['kikartor'], ...PROCESSED }),
  identity('majs', 'Majs', { foods: ['majs'], ...PROCESSED }),
  identity('krossade-tomater', 'Krossade tomater', { foods: ['tomat'], ...PROCESSED }),
  identity('tomatpure', 'Tomatpuré', { foods: ['tomat'], ...PROCESSED }),
  unknownProduct('soltorkade-tomater', 'Soltorkade tomater', { foods: ['tomat'] }),
  unknownProduct('grona-oliver', 'Gröna oliver', { foods: ['oliv'] }),
  unknownProduct('inlagda-rodbetor', 'Inlagda rödbetor', { foods: ['rodbeta'] }),
  referenceProduct('kokosmjolk', 'Kokosmjölk', SOURCES.kokosmjolk, { foods: ['kokos'] }),

  // Kryddor, oljor, socker och smaksättare
  identity('salt', 'Salt', { foods: ['salt'] }),
  identity('socker', 'Socker', { foods: ['socker'] }),
  identity('strosocker', 'Strösocker', { foods: ['socker'] }),
  identity('honung', 'Honung', { foods: ['honung'] }),
  identity('majsstarkelse', 'Majsstärkelse', { foods: ['majs'] }),
  identity('rapsolja', 'Rapsolja', { foods: ['rapsolja'] }),
  identity('olivolja', 'Olivolja', { foods: ['oliv'] }),
  identity('paprikapulver', 'Paprikapulver', { foods: ['paprika'] }),
  identity('spiskummin', 'Spiskummin', { foods: ['spiskummin'] }),
  identity('gurkmeja', 'Gurkmeja', { foods: ['gurkmeja'] }),
  identity('kanel', 'Kanel', { foods: ['kanel'] }),
  identity('oregano', 'Oregano', { foods: ['oregano'] }),
  identity('torkad-basilika', 'Torkad basilika', { foods: ['basilika'] }),
  // Används inte i något recept just nu (RECEPTFLÖDE.md avsnitt 4), men har en egen priceKey.
  identity('farsk-basilika', 'Färsk basilika', { foods: ['basilika'] }),
  identity('svartpeppar', 'Svartpeppar', { foods: ['peppar'] }),
  identity('vitpeppar', 'Vitpeppar', { foods: ['peppar'] }),
  identity('hel-kryddpeppar', 'Hel kryddpeppar', { foods: ['kryddpeppar'] }),
  identity('lagerblad', 'Lagerblad', { foods: ['lagerblad'] }),
  identity('chiliflakes', 'Chiliflakes', { foods: ['chili'] }),
  identity('mandel', 'Mandel', { contains: ['notter'] }),
  identity('vinager', 'Vinäger', { unknown: ['sulfit', 'gluten'], foods: ['vinager'], ...PROCESSED, note: 'Sulfit är inte kontrollerat, och vinäger utan närmare angivelse kan vara maltvinäger (korn).' }),
  identity('balsamvinager', 'Balsamvinäger', { unknown: ['sulfit'], foods: ['vinager'], ...PROCESSED, note: 'Sulfit i vinäger är inte kontrollerat.' }),
  referenceProduct('curry', 'Curry', SOURCES.curry, { foods: ['koriander', 'gurkmeja', 'bockhornsklover', 'chili', 'spiskummin', 'fankal', 'peppar'] }),
  referenceProduct('mango-chutney', 'Mango chutney', SOURCES.mangoChutney, { foods: ['socker', 'mango', 'salt', 'chili', 'ingefara', 'vitlok'] }),
  unknownProduct('chilipulver', 'Chilipulver', { foods: ['chili'], missing: 'Ingen säker koppling till en bestämd produkt. Chilipulver kan vara en kryddblandning.' }),
  unknownProduct('sambal-oelek', 'Sambal oelek', { foods: ['chili'], missing: 'Garant Sambal Oelek har motstridiga innehållsuppgifter och räknas som okänd.' }),
  unknownProduct('harissapasta', 'Harissapasta', { foods: ['chili'], missing: 'Prisunderlaget har en ingredienslista för Dea Harissa (2026-11-19) men allergen- och spårmärkning är inte bekräftad.' }),
  unknownProduct('garam-masala', 'Garam masala'),
  unknownProduct('gronsaksbuljong', 'Grönsaksbuljong', { missing: MISSING.knorrBlocked('Knorr Grönsaksbuljong (EAN 8712100816017)') }),
  unknownProduct('kycklingbuljong', 'Kycklingbuljong', { missing: MISSING.knorrBlocked('Knorr Hönsbuljong (EAN 8712100750618)') }),
  unknownProduct('kottbuljong', 'Köttbuljong', { missing: MISSING.knorrBlocked('Knorr Köttbuljong (EAN 8712100750588)') }),
  unknownProduct('kalvfond', 'Kalvfond'),
  unknownProduct('ketchup', 'Ketchup', { foods: ['tomat'] }),
  unknownProduct('sojasas', 'Sojasås', { contains: ['soja'] }),
  unknownProduct('japansk-soja', 'Japansk soja', { contains: ['soja'] }),
  unknownProduct('fisksas', 'Fisksås', { contains: ['fisk'] }),
  unknownProduct('ostronsas', 'Ostronsås', { contains: ['blotdjur'] }),
  unknownProduct('rod-currypasta', 'Röd currypasta'),
  unknownProduct('dijonsenap', 'Dijonsenap', { contains: ['senap'] }),
  unknownProduct('grovkornig-senap', 'Grovkornig senap', { contains: ['senap'] }),
  unknownProduct('jordnotssmor', 'Jordnötssmör', { contains: ['jordnotter'] }),
  unknownProduct('salta-jordnotter', 'Salta jordnötter', { contains: ['jordnotter'] }),
]

const BY_ID = new Map(INGREDIENTS.map((e) => [e.id, e]))

/** Registerposten för ett ingrediens-id, eller null. */
export function getIngredientEntry(id) {
  return BY_ID.get(id) || null
}
