// ─── Lokal receptmatchning ───────────────────────────────────────────────────
// Filtrerar, poängsätter och väljer recept ur det lokala biblioteket helt
// utan externa anrop. Skalar sedan ingredienser och bygger den sammanslagna
// inköpslistan. Ingen AI används i detta flöde.

import { RECIPES } from '@/data/recipes'
import { HISTORICAL_RECIPES } from '@/data/historicalRecipes'
import { RECIPE_VARIANTS } from '@/data/recipeVariants'
import { applyExclusions, hasExclusions, recipeFamilyId } from '@/utils/exclusions'
import { resolveReferenceProduct, normalizeIngredientName, priceShoppingListWithReference } from '@/utils/referencePricing'
import { scaleIngredient } from '@/utils/portionScaling'

// ── Kostnadsuppskattning per recept ─────────────────────────────────────────
// Proportionell uppskattning (mängd × pris per enhet) – används endast för
// poängsättning och budgetbyten. Den slutliga totalen räknas alltid från den
// riktiga inköpslistan med hela förpackningar.
const WEIGHT_TO_GRAMS = { g: 1, kg: 1000 }
const VOLUME_TO_ML = { ml: 1, cl: 10, dl: 100, l: 1000 }

function estimateIngredientCost(ing) {
  const product = resolveReferenceProduct({ priceKey: ing.priceKey, name: ing.name })
  if (!product) return 10 // konservativ schablon för okänd vara

  const u = (ing.unit || '').toLowerCase()

  if (product.purchaseType === 'weight') {
    let grams = null
    if (u in WEIGHT_TO_GRAMS) grams = ing.quantity * WEIGHT_TO_GRAMS[u]
    else if (u === 'st') grams = ing.quantity * 150
    if (grams != null) return (grams / 1000) * product.estimatedPricePerUnit
    return 5
  }

  // Förpackad vara: proportionell andel av förpackningen
  const pkgU = (product.packageUnit || '').toLowerCase()
  let ratio = null
  if (u in WEIGHT_TO_GRAMS && pkgU in WEIGHT_TO_GRAMS) {
    ratio = (ing.quantity * WEIGHT_TO_GRAMS[u]) / (product.packageQuantity * WEIGHT_TO_GRAMS[pkgU])
  } else if (u in VOLUME_TO_ML && pkgU in VOLUME_TO_ML) {
    ratio = (ing.quantity * VOLUME_TO_ML[u]) / (product.packageQuantity * VOLUME_TO_ML[pkgU])
  } else if (u === 'st' && pkgU === 'st') {
    ratio = ing.quantity / product.packageQuantity
  } else if (u === 'msk' || u === 'tsk' || u === 'krm') {
    ratio = 0.1 // liten andel av en förpackning
  }
  if (ratio == null) ratio = 0.5
  return ratio * product.estimatedPackagePrice
}

export function estimateRecipeCostPerServing(recipe) {
  const total = recipe.ingredients.reduce((sum, ing) => sum + estimateIngredientCost(ing), 0)
  return total / recipe.baseServings
}

// ── Filtrering ───────────────────────────────────────────────────────────────
export function filterByDiet(recipes, foodTypes) {
  // Vegetariskt är ett hårt filter – kött/fisk får ALDRIG slinka igenom
  if (foodTypes.includes('vegetariskt')) {
    return recipes.filter((r) => r.dietTypes.includes('vegetarisk'))
  }
  // Kött & grönt: recept med kött/fisk-protein
  if (foodTypes.includes('kott-gront')) {
    return recipes.filter((r) => r.proteinType !== 'vegetariskt')
  }
  // Blandkost/övrigt: hela biblioteket
  return recipes
}

// ── Skafferimatchning ("Har hemma") ──────────────────────────────────────────
// En skafferiterm matchar en ingrediens på HELA ORD i de normaliserade namnen, inte på godtyckliga
// delsträngar. Förut räckte en delsträng, så "ris" och "pasta" tog bort Harissapasta, "salt" tog bort
// Salta jordnötter, "majs" Majsstärkelse, "sallad" Salladslök, "ost" Ostronsås och "lök" Vitlök.
//   - Exakt samma namn, eller termen som hela ord i namnet ("tomater" → "krossade tomater",
//     "lök" → "gul lök"), eller namnet som hela ord i termen ("riven ost hemma" → "ost").
//   - Ord jämförs även i singularform med samma enkla regel som prismatchningen ("tomater" = "tomat").
//   - Ord som gör varan till en annan produkt (PRODUCT_VARIANT_WORDS, t.ex. "soltorkade") måste finnas på båda
//     sidor eller ingen: "tomater" tar inte bort Soltorkade tomater och "soltorkade tomater" tar inte bort
//     färska eller krossade tomater. "soltorkad tomat" och "soltorkade tomater" är samma vara.
//   - Sammansatta ord matchar bara via uttryckliga alias nedan: ett allmänt ord som användaren skriver
//     om en vara man brukar ha hemma, och som täcker sammansättningar av samma vara.
const PANTRY_ALIASES = {
  olja: ['rapsolja', 'olivolja'],
  socker: ['strösocker'],
  mjöl: ['vetemjöl'],
  soja: ['sojasås'],
  senap: ['dijonsenap'],
  vinäger: ['balsamvinäger'],
  ost: ['parmesanost', 'fetaost'],
  parmesan: ['parmesanost'],
  buljong: ['grönsaksbuljong', 'kycklingbuljong', 'köttbuljong'],
  grädde: ['matlagningsgrädde', 'vispgrädde'],
  peppar: ['svartpeppar', 'vitpeppar'],
  chili: ['chilipulver', 'chiliflakes'],
  harissa: ['harissapasta'],
  maizena: ['majsstärkelse'],
  sallad: ['grönsallad', 'romansallad'],
  bönor: ['kidneybönor'],
  morot: ['morötter'],
  fond: ['kalvfond'],
  // Specifik vara hemma → receptets allmänna namn (samma produkt i inköpslistan).
  parmesanost: ['parmesan'],
  mozzarellaost: ['mozzarella'],
  feta: ['fetaost'],
  strösocker: ['socker'],
  dijon: ['dijonsenap'],
  tortilla: ['tortillabröd'],
  tortillas: ['tortillabröd'],
  lättmjölk: ['mjölk'],
  mellanmjölk: ['mjölk'],
  standardmjölk: ['mjölk'],
  jasminris: ['ris'],
  basmatiris: ['ris'],
  havssalt: ['salt'],
  flingsalt: ['salt'],
  äpplen: ['äpple'],
  babyspenat: ['spenat'],
  vitvinsvinäger: ['vinäger'],
}

// Ord som gör en vara till en annan produkt, med sin grundform (böjningsformer slås ihop i pantryWords).
// Soltorkade tomater är en annan vara än färska och krossade tomater: de säljs, prissätts och används olika.
const PRODUCT_VARIANT_WORDS = { soltorkade: 'soltorkad', soltorkad: 'soltorkad' }

function pantryWordStem(word) {
  if (word.length >= 6 && (word.endsWith('arna') || word.endsWith('erna'))) return word.slice(0, -4)
  if (word.length >= 5 && (word.endsWith('ar') || word.endsWith('er') || word.endsWith('or'))) return word.slice(0, -2)
  return word
}

function containsWordSequence(hay, needle) {
  if (needle.length === 0 || needle.length > hay.length) return false
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((w, j) => w === hay[i + j] || pantryWordStem(w) === pantryWordStem(hay[i + j]))) return true
  }
  return false
}

// Ord = följder av bokstäver. Skiljetecken och siffror skiljer ord åt, så "pasta." och "ris/pasta" fungerar.
const pantryWords = (s) =>
  (s || '').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean).map((w) => PRODUCT_VARIANT_WORDS[w] || w)

const variantWordsOf = (words) => [...new Set(words.filter((w) => Object.values(PRODUCT_VARIANT_WORDS).includes(w)))].sort().join(' ')

/** Matchar skafferitermen (normaliserad) ingrediensnamnet (normaliserat)? Se regeln ovan. */
export function pantryTermMatches(term, normName) {
  const termWords = pantryWords(term)
  const nameWords = pantryWords(normName)
  if (termWords.length === 0 || nameWords.length === 0) return false
  if (variantWordsOf(termWords) !== variantWordsOf(nameWords)) return false
  if (containsWordSequence(nameWords, termWords) || containsWordSequence(termWords, nameWords)) return true
  return (PANTRY_ALIASES[termWords.join(' ')] || []).includes(nameWords.join(' '))
}

// ── Poängsättning ────────────────────────────────────────────────────────────
export function scoreRecipe(recipe, { foodTypes, pantryTerms, budgetPerServing }) {
  let score = 50

  const wantsFamilyFriendly = foodTypes.includes('familjevanligt')
  if (wantsFamilyFriendly) {
    if (recipe.familyFriendly) score += 20
    if (recipe.activeTimeMinutes <= 25 && recipe.totalTimeMinutes <= 40) score += 10
  }

  if (foodTypes.includes('somrigt') && recipe.tags.includes('somrig')) score += 15
  if (foodTypes.includes('proteinrikt') && recipe.proteinType !== 'vegetariskt') score += 10

  // Skafferivaror: recept som använder det användaren redan har får bonus
  let pantryMatches = 0
  for (const term of pantryTerms) {
    if (recipe.ingredients.some((ing) => pantryTermMatches(term, normalizeIngredientName(ing.name)))) {
      pantryMatches++
    }
  }
  score += Math.min(pantryMatches * 8, 24)

  // Låg budget: billiga recept prioriteras. Tröskel ~14 kr/portion i råvarukostnad.
  const costPerServing = estimateRecipeCostPerServing(recipe)
  if (budgetPerServing != null && budgetPerServing < 14) {
    // Ju billigare receptet är relativt tröskeln, desto högre bonus (0–15 p)
    const cheapness = Math.max(0, 14 - costPerServing)
    score += Math.min(15, Math.round(cheapness * 2))
  }

  return score
}

// ── Urval med variation ──────────────────────────────────────────────────────
const MAX_SAME_PROTEIN = 2
const MAX_SAME_CARB = 2

/**
 * Väljer `count` recept ur poolen med kontrollerad slumpning:
 * bland kandidater vars poäng ligger inom 10 poäng från bästa kvarvarande
 * väljs slumpmässigt. Variationsregler (max 2 per protein-/kolhydrattyp)
 * upprätthålls när alternativ finns, men släpps om de skulle blockera valet.
 */
function pickWithVariation(scored, count) {
  const selected = []
  const proteinCount = {}
  const carbCount = {}
  const remaining = [...scored]

  while (selected.length < count && remaining.length > 0) {
    remaining.sort((a, b) => b.score - a.score)
    const bestScore = remaining[0].score
    const band = remaining.filter((c) => c.score >= bestScore - 10)

    // Kandidater som inte bryter variationsreglerna
    const variationOk = band.filter(
      (c) =>
        (proteinCount[c.recipe.proteinType] || 0) < MAX_SAME_PROTEIN &&
        (carbCount[c.recipe.carbohydrateType] || 0) < MAX_SAME_CARB
    )

    // Om reglerna blockerar alla i bandet: prova hela remaining, annars släpp reglerna
    let pool = variationOk
    if (pool.length === 0) {
      pool = remaining.filter(
        (c) =>
          (proteinCount[c.recipe.proteinType] || 0) < MAX_SAME_PROTEIN &&
          (carbCount[c.recipe.carbohydrateType] || 0) < MAX_SAME_CARB
      )
    }
    if (pool.length === 0) pool = band // reglerna släpps – bättre än att misslyckas

    const chosen = pool[Math.floor(Math.random() * pool.length)]
    selected.push(chosen)
    proteinCount[chosen.recipe.proteinType] = (proteinCount[chosen.recipe.proteinType] || 0) + 1
    carbCount[chosen.recipe.carbohydrateType] = (carbCount[chosen.recipe.carbohydrateType] || 0) + 1
    remaining.splice(remaining.indexOf(chosen), 1)
  }

  return { selected, remaining }
}

// ── Skalning ─────────────────────────────────────────────────────────────────
// Skalningen delegeras helt till portionScaling.js/ingredientRules.js, som
// avgör per ingrediens om den ska räknas i antal, dampas vid stora
// portionstal, eller skalas normalt linjärt. Se dessa filer för detaljerna.
export function scaleRecipe(recipe, targetServings) {
  return {
    ...recipe,
    servings: targetServings,
    ingredients: recipe.ingredients.map((ing) =>
      scaleIngredient(ing, recipe.baseServings, targetServings)
    ),
  }
}

// ── Inköpslista: slå ihop ingredienser över alla recept ─────────────────────
// Mängder får bara slås ihop när det finns en EXAKT omräkning:
//  - vikt: g och kg (till gram)
//  - volym: ml, cl, dl och l (till ml)
//  - skedmått: krm, tsk och msk. Svenska måttsatsen är exakta volymmått
//    (1 krm = 1 ml, 1 tsk = 5 ml, 1 msk = 15 ml) och räknas bara om
//    sinsemellan, aldrig till gram eller antal.
//  - antal (st), och övriga enheter var för sig.
// Det finns ingen säker omräkning mellan familjerna (t.ex. msk ↔ g, st ↔ tsk,
// ml ↔ g, utan påhittad densitet eller storlek). Då bevaras mängderna på
// SEPARATA rader i stället för att summeras felaktigt eller tappas bort.
const SPOON_TO_ML = { krm: 1, tsk: 5, msk: 15 }

function toBase(quantity, unit) {
  const u = (unit || '').toLowerCase()
  if (u in WEIGHT_TO_GRAMS) return { family: 'vikt', value: quantity * WEIGHT_TO_GRAMS[u], unit: 'g' }
  if (u in VOLUME_TO_ML) return { family: 'volym', value: quantity * VOLUME_TO_ML[u], unit: 'ml' }
  if (u in SPOON_TO_ML) return { family: 'sked', value: quantity, unit: u }
  if (!u || u === 'st') return { family: 'antal', value: quantity, unit: 'st' }
  return { family: `annat:${u}`, value: quantity, unit: u }
}

/**
 * Slår ihop samma ingrediens från alla skalade recept till en rad per vara och
 * enhetsfamilj (se toBase: bara exakta omräkningar summeras, övriga mängder
 * bevaras på separata rader). Skafferivaror (som användaren redan har) utesluts
 * helt ur listan.
 * Returnerar platta rader: { displayName, searchTerm, quantity, unit, category }
 */
export function buildShoppingItems(scaledRecipes, pantryText) {
  const pantryTerms = parsePantryTermsQualified(pantryText)
  const merged = new Map() // normaliserat namn + priceKey + enhetsfamilj → rad

  for (const recipe of scaledRecipes) {
    for (const ing of recipe.ingredients) {
      const normName = normalizeIngredientName(ing.name)

      // Har användaren varan hemma? Hoppa över. För varor med priceKey (t.ex. färsk/torkad
      // basilika) räcker det inte att namnen normaliseras lika: skriver användaren
      // "torkad basilika" gäller det bara den torkade, och "färsk basilika" bara den färska.
      // En term utan färsk/torkad-angivelse ("basilika") gäller som förut båda.
      const ingQualifier = ing.priceKey ? qualifierOf(ing.name) : null
      const inPantry = pantryTerms.some(
        (t) => pantryTermMatches(t.term, normName) && !(ing.priceKey && t.qualifier && t.qualifier !== ingQualifier)
      )
      if (inPantry) continue

      const base = toBase(ing.quantity, ing.unit)
      // Olika produkter (priceKey) slås aldrig ihop, även om namn och enhetsfamilj är lika. Inte heller olika
      // ingredienser i ingrediensregistret (ingredientId), så att en inköpsrad alltid hör till en bedömd ingrediens.
      const key = `${normName}|${ing.priceKey || ''}|${ing.ingredientId || ''}|${base.family}`

      if (merged.has(key)) {
        const row = merged.get(key)
        if (base.family === 'sked') {
          // Skedmått med olika enheter räknas om exakt via volymmåttet. Summan hålls
          // exakt i ml och avrundas först när raden presenteras (inget avrundningsfel
          // som växer för varje sammanslagning).
          row.exactMl += base.value * SPOON_TO_ML[base.unit]
          row.quantity = Math.round((row.exactMl / SPOON_TO_ML[row.unit]) * 10000) / 10000
        } else {
          row.quantity += base.value // samma enhet (g, ml, st eller övrig enhet)
        }
      } else {
        // Samma vara med en annan enhetsfamilj får en egen rad. Är namnet identiskt
        // med en syskonrad läggs enheten till, så att raderna går att skilja åt
        // (inköpslistan använder namnet som nyckel).
        const sameName = [...merged.values()].some((r) => r.searchTerm === normName && r.displayName === ing.name)
        merged.set(key, {
          displayName: sameName ? `${ing.name} (${base.unit})` : ing.name,
          searchTerm: normName,
          quantity: base.value,
          unit: base.unit,
          category: ing.category || 'pantry',
          ...(ing.priceKey ? { priceKey: ing.priceKey } : {}),
          ...(ing.ingredientId ? { ingredientId: ing.ingredientId } : {}),
          ...(base.family === 'sked' ? { exactMl: base.value * SPOON_TO_ML[base.unit] } : {}),
        })
      }
    }
  }

  // exactMl är bara en hjälpsumma för skedmått och ska inte följa med i inköpsraderna
  return [...merged.values()].map(({ exactMl, ...row }) => row)
}

// "färsk", "torkad" eller "fryst" i skafferitexten. Normaliseringen tar bort orden, så de läses ur
// originaltexten. Används bara för varor med priceKey (se buildShoppingItems).
function qualifierOf(text) {
  const m = (text || '').toLowerCase().match(/\b(färsk|färska|torkad|torkade|fryst|frysta)\b/)
  return m ? m[1].replace(/e$|a$/, '') : null
}

export function parsePantryTermsQualified(pantryText) {
  return (pantryText || '')
    .split(/[,;\n]+/)
    .map((raw) => ({ term: normalizeIngredientName(raw), qualifier: qualifierOf(raw) }))
    .filter((t) => t.term.length >= 2)
}

export function parsePantryTerms(pantryText) {
  return (pantryText || '')
    .split(/[,;\n]+/)
    .map((s) => normalizeIngredientName(s))
    .filter((s) => s.length >= 2)
}

// ── Huvudfunktion ────────────────────────────────────────────────────────────
/**
 * Väljer recept efter användarens val.
 * Returnerar { ok: true, recipes } eller { ok: false, error }.
 */
/**
 * Recepten som passar kostvalet och uteslutningarna, med varianter där de behövs. Används både vid
 * planering och för att visa hur många rätter som passar i formuläret.
 */
export function eligibleRecipes({ foodTypes, exclusions }) {
  return applyExclusions(filterByDiet(RECIPES, foodTypes || []), exclusions)
}

export function selectRecipes({ foodTypes, numberOfDishes, pantry, budget, requiredServings, exclusions = null }) {
  // Uteslutningar är ett hårt filter som aldrig lättas: recept vars innehåll inte är dokumenterat väljs bort.
  let pool = eligibleRecipes({ foodTypes, exclusions })

  // Familjevänligt ska vara ett HÅRT filter, inte bara en poängbonus –
  // annars kan icke-familjevänliga recept ändå väljas om de vinner på
  // andra poäng (variation, budget). Faller tillbaka till hela poolen bara
  // om det inte skulle finnas tillräckligt många familjevänliga alternativ
  // för det begärda antalet rätter (så att en giltig begäran aldrig
  // avvisas i onödan).
  if ((foodTypes || []).includes('familjevanligt')) {
    const familyFriendlyPool = pool.filter((r) => r.familyFriendly)
    if (familyFriendlyPool.length >= numberOfDishes) {
      pool = familyFriendlyPool
    }
  }

  if (pool.length < numberOfDishes) {
    if (hasExclusions(exclusions)) return { ok: false, error: tooFewWithExclusionsMessage(pool.length, numberOfDishes), available: pool.length }
    return {
      ok: false,
      error:
        `Receptbiblioteket har just nu bara ${pool.length} rätter som passar dina val. ` +
        `Prova med färre rätter eller en annan kosttyp.`,
    }
  }

  const pantryTerms = parsePantryTerms(pantry)
  const budgetPerServing = requiredServings > 0 ? budget / requiredServings : null

  const scored = pool.map((recipe) => ({
    recipe,
    score: scoreRecipe(recipe, { foodTypes: foodTypes || [], pantryTerms, budgetPerServing }),
    costPerServing: estimateRecipeCostPerServing(recipe),
  }))

  const { selected, remaining } = pickWithVariation(scored, numberOfDishes)

  if (selected.length < numberOfDishes) {
    return {
      ok: false,
      error: 'Det gick inte att sätta ihop tillräckligt många passande rätter. Prova andra val.',
    }
  }

  return { ok: true, selected, remaining }
}

/** Beskedet när uteslutningarna lämnar för få rätter. Uteslutningarna lättas aldrig. */
export function tooFewWithExclusionsMessage(available, requested) {
  if (available === 0) {
    return 'Inga rätter i receptbiblioteket uppfyller just nu alla dina uteslutningar med det underlag vi har. ' +
      'Vi tar aldrig med recept där vi saknar uppgifter om innehållet. Ta bort någon uteslutning för att kunna skapa en plan.'
  }
  return `Med dina uteslutningar och kostval finns just nu ${available} ${available === 1 ? 'rätt' : 'rätter'} där vi har uppgifter om alla ingredienser. ` +
    `Du valde ${requested} rätter. Välj färre rätter eller färre uteslutningar. Vi tar aldrig med recept där vi saknar uppgifter om innehållet.`
}

/**
 * Budgetbyte: om planens uppskattade kostnad överstiger budgeten, byt ut det
 * dyraste valda receptet mot det billigaste opasserade alternativet.
 * Högst `maxAttempts` byten – ingen oändlig loop.
 */
export function swapForBudget(selected, remaining, maxAttempts = 3) {
  const swaps = []
  let attempts = 0

  while (attempts < maxAttempts && remaining.length > 0) {
    // dyraste valda
    const sortedSel = [...selected].sort((a, b) => b.costPerServing - a.costPerServing)
    const expensive = sortedSel[0]
    // billigaste kvarvarande som är billigare än den dyra
    const sortedRem = [...remaining].sort((a, b) => a.costPerServing - b.costPerServing)
    const cheap = sortedRem[0]

    if (!cheap || cheap.costPerServing >= expensive.costPerServing) break

    selected.splice(selected.indexOf(expensive), 1, cheap)
    remaining.splice(remaining.indexOf(cheap), 1)
    remaining.push(expensive)
    swaps.push({ out: expensive.recipe.name, in: cheap.recipe.name })
    attempts++
  }

  return swaps
}

// ── Inköpslistekategorier ───────────────────────────────────────────────────
// Flyttad hit (oförändrad) från route.js så att både den vanliga
// genereringen OCH "Byt rätt"-funktionen använder EXAKT samma kategorisering
// – en enda source of truth istället för två kopior som kan glida isär.
const CATEGORY_DEFS = {
  meat:       { label: 'Kött & chark',          emoji: '🥩' },
  dairy:      { label: 'Mejeri & ägg',          emoji: '🧀' },
  vegetables: { label: 'Grönsaker & frukt',     emoji: '🧅' },
  canned:     { label: 'Konserver & torrvaror', emoji: '🥫' },
  pasta:      { label: 'Pasta, ris & bröd',     emoji: '🍚' },
  pantry:     { label: 'Skafferi',              emoji: '🫙' },
}

export function groupItemsByCategory(flatItems) {
  const grouped = {}
  for (const key of Object.keys(CATEGORY_DEFS)) {
    grouped[key] = { label: CATEGORY_DEFS[key].label, emoji: CATEGORY_DEFS[key].emoji, items: [] }
  }
  for (const item of flatItems) {
    const key = CATEGORY_DEFS[item.category] ? item.category : 'pantry'
    grouped[key].items.push(item)
  }
  for (const key of Object.keys(grouped)) {
    if (grouped[key].items.length === 0) delete grouped[key]
  }
  return grouped
}

// ── Färskvarutips ────────────────────────────────────────────────────────────
// Också flyttad hit oförändrad, av samma skäl som ovan.
export function buildFreshTips(recipes) {
  const tips = []
  const usesOnion = recipes.some((r) => r.ingredients.some((i) => i.name.toLowerCase().includes('lök')))
  const freezables = recipes.filter((r) => r.freezerFriendly).length
  if (usesOnion) tips.push('Lök och vitlök håller länge i rumstemperatur – köp allt på en gång.')
  if (freezables > 0) tips.push(`${freezables} av rätterna går bra att frysa in – laga dubbel sats och spara.`)
  tips.push('Färskvaror som grädde och crème fraiche håller längst om de köps nyligen datummärkta.')
  return tips
}

// ── Skalade recept -> API-/frontend-format ──────────────────────────────────
// Flyttad hit oförändrad från route.js:s tidigare inline-IIFE. Ger varje
// tillagningstillfälle rätt id (receptid, eller receptid-tillfalle-N för
// upprepningar) i den ordning recepten faktiskt förekommer i planen.
export function buildRecipeOccurrences(scaledRecipes) {
  const occurrenceCount = {}
  return scaledRecipes.map((r) => {
    occurrenceCount[r.id] = (occurrenceCount[r.id] || 0) + 1
    const n = occurrenceCount[r.id]
    const id = n > 1 ? `${r.id}-tillfalle-${n}` : r.id
    return {
      id,
      title: r.name,
      description: r.description,
      servings: r.servings,
      cookingTimeMinutes: r.totalTimeMinutes,
      childFriendly: r.familyFriendly,
      freezerFriendly: r.freezerFriendly,
      servedWith: r.servedWith,
      fridgeStorage: r.fridgeStorage,
      freezerStorage: r.freezerStorage,
      ingredients: r.ingredients.map((ing) => ({
        name: ing.name, quantity: ing.quantity, unit: ing.unit,
        ...(ing.priceKey ? { priceKey: ing.priceKey } : {}),
        ...(ing.ingredientId ? { ingredientId: ing.ingredientId } : {}),
      })),
      instructions: r.instructions,
      image: r.image,
      ...(r.variantOf ? { variantOf: r.variantOf, variantLabel: r.variantLabel } : {}),
    }
  })
}

// ─── "Byt rätt" ─────────────────────────────────────────────────────────────
// Två funktioner för att byta ut EN receptplats i en redan genererad plan,
// utan att skapa en ny plan. Återanvänder filterByDiet/scoreRecipe/
// scaleRecipe/buildShoppingItems/groupItemsByCategory/buildFreshTips ovan –
// ingen logik dupliceras, bara en tunn koppling specifik för bytesflödet.

/**
 * Väljer alternativa recept för en receptplats som ska bytas ut. Kandidaterna är HELA det aktiva
 * receptutbudet (RECIPES) utom recept som redan ingår i planen (`excludeIds`, vilket också är receptet
 * som byts ut). Bara två saker får dölja ett recept: att planen är vegetarisk (då visas bara
 * vegetariska recept, samma regel som filterByDiet vid planering) och planens uteslutningar (samma hårda
 * regel som vid planering, se src/utils/exclusions.js; en variant ersätter originalet där den behövs).
 *
 * Allt annat är rangordning, inte filtrering: familjevänligt, skafferi, budget (poängen i scoreRecipe),
 * kött & grönt (icke-vegetariska först), samt litet avdrag för skillnad i pris och tid mot receptet som
 * byts. Alla giltiga kandidater rangordnas (istället för att bara plocka ut några) så att anroparen kan
 * "bläddra" vidare i en stabil, redan beräknad lista – se RecipeSwapSheet.js för hur "Visa andra
 * förslag" använder detta utan att redan visade förslag kan komma tillbaka.
 *
 * Urvalet när planen först skapas (selectRecipes) påverkas inte av detta.
 */
export function selectSwapAlternatives({ foodTypes, excludeIds = [], budgetPerServing = null, pantryTerms = [], referenceRecipe = null, exclusions = null }) {
  const types = foodTypes || []
  let pool = RECIPES
  if (types.includes('vegetariskt')) pool = pool.filter((r) => r.dietTypes.includes('vegetarisk'))
  // Uteslutningar: samma hårda regel som när planen skapas (varianter där de behövs, annars bort).
  pool = applyExclusions(pool, exclusions)
  // Recept som redan finns i planen, även som variant (en variant och dess original är samma receptplats).
  const familiesInPlan = new Set(excludeIds.map((id) => recipeFamilyId(findPlanRecipe(id)) || id))
  pool = pool.filter((r) => !familiesInPlan.has(recipeFamilyId(r)))

  const scored = pool.map((recipe) => {
    let score = scoreRecipe(recipe, { foodTypes: types, pantryTerms, budgetPerServing })

    // "Kött & grönt" styr bara ordningen här (vid planering är det ett filter): kött- och fiskrecept först.
    if (types.includes('kott-gront') && recipe.proteinType !== 'vegetariskt') score += 15

    if (referenceRecipe) {
      const costDiff = Math.abs(estimateRecipeCostPerServing(recipe) - estimateRecipeCostPerServing(referenceRecipe))
      const timeDiff = Math.abs((recipe.totalTimeMinutes || 0) - (referenceRecipe.totalTimeMinutes || 0))
      score -= Math.min(8, costDiff * 0.4)
      score -= Math.min(6, timeDiff * 0.15)
    }

    return { recipe, score, costPerServing: estimateRecipeCostPerServing(recipe) }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored.map((s) => ({ recipe: s.recipe, costPerServing: s.costPerServing }))
}

/**
 * Ett tillagningstillfälle har id "receptid" eller "receptid-tillfalle-N"
 * (se buildRecipeOccurrences). Returnerar det ursprungliga receptid:t.
 */
export function getBaseRecipeId(id) {
  return (id || '').replace(/-tillfalle-\d+$/, '')
}

/**
 * Beskriver planen efter ett byte: byter ut ALLA tillagningstillfällen som
 * tillhörde receptplatsen `replacedBaseId` mot `newRecipeId` och behåller alla
 * andra exakt som de är (inklusive deras portionsantal). `occurrences` är
 * planens `recipes`-lista. Används både av det faktiska bytet och av
 * förhandsvisningen av kostnadsskillnaden, så de ALDRIG kan räkna olika.
 */
export function buildSwapOccurrenceSpecs(occurrences, replacedBaseId, newRecipeId) {
  return occurrences.map((r) => {
    const baseId = getBaseRecipeId(r.id)
    return { baseId: baseId === replacedBaseId ? newRecipeId : baseId, servings: r.servings }
  })
}

/**
 * Hur planens uppskattade inköpskostnad (kr, heltal) skulle ändras av ett
 * byte, jämfört med planens nuvarande totalsumma. Bygger om HELA planen med
 * samma pipeline som ett faktiskt byte (rebuildPlanData): alla
 * tillagningstillfällen, skafferi, sammanslagen inköpslista och hela
 * förpackningar – alltså inte bara skillnaden i kr per portion. Negativt tal
 * = billigare, positivt = dyrare. Skillnaden är exakt den ändring av
 * totalsumman som visas efter bytet, eftersom båda beräknas med
 * estimatedTotalCost från rebuildPlanData.
 */
export function calculateSwapCostDelta({ occurrences, replacedBaseId, newRecipeId, pantryText, budget, currentTotalCost }) {
  const specs = buildSwapOccurrenceSpecs(occurrences, replacedBaseId, newRecipeId)
  const rebuilt = rebuildPlanData(specs, pantryText, budget)
  return rebuilt.pricing.estimatedTotalCost - currentTotalCost
}

/**
 * Receptet för en receptplats i en BEFINTLIG plan: det aktiva biblioteket först, därefter förberedda
 * receptvarianter (src/data/recipeVariants.js, väljs bara via uteslutningar) och sist historiska recept
 * (borttagna ur biblioteket, se src/data/historicalRecipes.js) så att en sparad plan kan återställas.
 * Används aldrig för att välja recept till nya planer eller Byt rätt-alternativ.
 */
export function findPlanRecipe(id) {
  return RECIPES.find((r) => r.id === id) || RECIPE_VARIANTS.find((r) => r.id === id) || HISTORICAL_RECIPES.find((r) => r.id === id) || null
}

/**
 * Bygger om den skalade receptlistan, inköpslistan och priserna för HELA
 * planen utifrån en lista av (baseId, servings)-par – det enda en
 * receptplats behöver beskrivas av. Samma pipeline som route.js använder
 * vid generering (scaleRecipe -> buildShoppingItems -> groupItemsByCategory
 * -> priceShoppingListWithReference), så resultatet blir identiskt
 * strukturerat.
 */
export function rebuildPlanData(occurrenceSpecs, pantryText, budget) {
  const scaled = occurrenceSpecs.map(({ baseId, servings }) => {
    const recipe = findPlanRecipe(baseId)
    return scaleRecipe(recipe, servings)
  })

  const items = buildShoppingItems(scaled, pantryText)
  const grouped = groupItemsByCategory(items)
  const priced = priceShoppingListWithReference(grouped)

  const totalServings = scaled.reduce((sum, r) => sum + r.servings, 0)
  const estimatedTotalCost = priced.estimatedTotalCost
  const budgetDifference = estimatedTotalCost - budget
  const isWithinBudget = estimatedTotalCost <= budget

  return {
    recipes: buildRecipeOccurrences(scaled),
    shoppingList: priced.shoppingList,
    freshItemsTips: buildFreshTips(scaled),
    totalServings,
    pricing: { budget, estimatedTotalCost, budgetDifference, isWithinBudget },
  }
}
