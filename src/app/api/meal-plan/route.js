// ─── Matplansgenerering: LOKALT RECEPTBIBLIOTEK ─────────────────────────────
// Standardflödet använder INTE Anthropic. Recepten väljs, skalas och
// prissätts helt lokalt (se src/utils/selectRecipes.js). Den gamla
// AI-baserade genereringen finns bevarad i src/legacy/ai-meal-plan-route.js.bak
// men importeras/anropas INTE härifrån.

import { checkRateLimit, getClientIdentifier } from '@/utils/rateLimit'
import { priceShoppingListWithReference } from '@/utils/referencePricing'
import {
  calculateCookingOccurrences,
  distributeBatchSizes,
  rotateRecipes,
} from '@/utils/batchPlanning'
import {
  selectRecipes,
  swapForBudget,
  scaleRecipe,
  buildShoppingItems,
  parsePantryTerms,
  groupItemsByCategory,
  buildFreshTips,
  buildRecipeOccurrences,
} from '@/utils/selectRecipes'
import { parseExclusions, hasExclusions } from '@/utils/exclusions'

// ─── Portionsberäkning ────────────────────────────────────────────────────────
// Vuxenekvivalent-modell: alla äter samma antal måltider per dag, men ett
// barn räknas som en mindre portion av varje måltid – inte som färre
// måltider.
//
// Mätt & Billigt planerar i nuläget LUNCH + MIDDAG, inte frukost – därför
// mealsPerDay = 2, inte 3. (Tidigare stod den felaktigt på 3, vilket var
// huvudorsaken till att planer blev ~65 portioner istället för ~40.)
//
// Exempel: 2 vuxna + 1 barn = 2,0 + 0,6 = 2,6 vuxenekvivalenter per måltid.
const MEALS_PER_DAY = 2
const CHILD_PORTION_FACTOR = 0.6 // 1 barn ≈ 0,6 vuxenportion
const MARGIN_FACTOR = 1.1        // liten säkerhetsmarginal, appliceras EN gång

// OBS: returnerar ett EXAKT (icke avrundat) portionsbehov. Avrundning sker
// medvetet inte här, utan en enda gång när det totala portionsmålet för
// hela planen bestäms (se totalServingsTarget i POST-handlern) – annars
// staplas flera uppåtavrundningar på varandra och blåser upp mängderna.
function calculateRequiredServings(adults, children, days) {
  const adultEquivalents = adults * 1.0 + children * CHILD_PORTION_FACTOR
  return adultEquivalents * MEALS_PER_DAY * days * MARGIN_FACTOR
}

// Fördelningslogik (tillagningstillfällen, batchstorlekar, receptrotation)
// flyttad till en central, testbar modul – se src/utils/batchPlanning.js.

function durationToDays(duration) {
  if (duration === '1 vecka') return 7
  if (duration === '2 veckor') return 14
  if (duration === '1 månad') return 30
  return 14
}

// ─── Input-validering ─────────────────────────────────────────────────────────
function validateInput(body) {
  const errors = []
  const { adults, children, duration, budget, foodTypes, pantry, numberOfDishes } = body

  // Formuläret tillåter 0 vuxna så länge minst en person är angiven (se InputForm.js), så API:t gör samma sak.
  if (!Number.isInteger(adults) || adults < 0 || adults > 20) errors.push('Ogiltigt antal vuxna')
  if (!Number.isInteger(children) || children < 0 || children > 20) errors.push('Ogiltigt antal barn')
  if (Number.isInteger(adults) && Number.isInteger(children) && adults + children < 1) errors.push('Lägg till minst en person')
  if (!['1 vecka', '2 veckor', '1 månad'].includes(duration)) errors.push('Ogiltig period')
  if (!Number.isFinite(budget) || budget < 100 || budget > 100000) errors.push('Ogiltig budget')
  if (!Array.isArray(foodTypes)) errors.push('Ogiltiga matkategorier')
  if (typeof pantry !== 'string' || pantry.length > 500) errors.push('Skafferiet är för långt')
  if (![5, 7, 10, 14].includes(numberOfDishes)) errors.push('Ogiltigt antal rätter')

  // "Uteslut ingredienser" (frivilligt): bara kända id:n, och bara med besökarens uttryckliga samtycke
  // till just den funktionen (exclusionConsent === true). Statistiksamtycket används inte här.
  const parsed = parseExclusions(body.exclusions)
  if (!parsed.ok) errors.push(parsed.error)
  else if (hasExclusions(parsed.value) && body.exclusionConsent !== true) errors.push('Samtycke krävs för att utesluta ingredienser')

  return errors
}

// ─── Plansammanfattning (lokalt genererad) ────────────────────────────────────
function buildPlanSummary(recipes, days, foodTypes) {
  const proteinTypes = [...new Set(recipes.map((r) => r.proteinType))]
  const styles = []
  if (foodTypes.includes('vegetariskt')) styles.push('helt vegetarisk')
  if (foodTypes.includes('familjevanligt')) styles.push('anpassad för barnfamiljer')
  const styleText = styles.length > 0 ? ` Planen är ${styles.join(' och ')}.` : ''
  return (
    `En varierad matplan för ${days} dagar med ${recipes.length} olika rätter ` +
    `(${proteinTypes.join(', ')}).${styleText} Recepten är valda för att vara enkla, ` +
    `prisvärda och fungera bra som matlådor.`
  )
}

// ─── Huvud-handler ────────────────────────────────────────────────────────────
export async function POST(request) {
  const startTime = Date.now()

  // Rate limiting – behålls även för det snabba lokala flödet
  const clientId = getClientIdentifier(request)
  const rateLimitResult = checkRateLimit(clientId)
  if (rateLimitResult.limited) {
    console.warn(`[meal-plan] Rate limit överskriden – väntetid ${rateLimitResult.retryAfterSeconds}s`)
    return Response.json(
      { error: 'Du har gjort ovanligt många genereringar på kort tid. Vänta en stund och försök igen.' },
      { status: 429, headers: { 'Retry-After': String(rateLimitResult.retryAfterSeconds) } }
    )
  }

  try {
    const body = await request.json()
    const inputErrors = validateInput(body)
    if (inputErrors.length > 0) {
      return Response.json({ error: inputErrors.join(', ') }, { status: 400 })
    }

    const { adults, children, duration, budget, foodTypes, pantry, numberOfDishes } = body
    // Uteslutningarna (validerade ovan) loggas aldrig och sparas inte på servern. De används bara för
    // att välja recept i det här anropet och skickas tillbaka i svaret så att Byt rätt kan följa dem.
    const exclusions = parseExclusions(body.exclusions).value
    const days = durationToDays(duration)
    const requiredServings = calculateRequiredServings(adults, children, days)

    // Fler rätter än portioner ger rätter med 0 portioner (t.ex. 0 vuxna + 1 barn, 1 vecka, 10 rätter).
    if (Math.round(requiredServings) < numberOfDishes) {
      return Response.json({ error: 'Det blir för få portioner för så många rätter. Välj färre rätter eller fler personer.' }, { status: 400 })
    }

    // ── 1. Välj recept lokalt ──────────────────────────────────────────────
    const selection = selectRecipes({ foodTypes, numberOfDishes, pantry, budget, requiredServings, exclusions })
    if (!selection.ok) {
      return Response.json({ error: selection.error }, { status: 422 })
    }

    let { selected, remaining } = selection

    // ── 2. Skala recepten till hushållets behov ────────────────────────────
    // Portionsmålet för HELA perioden avrundas en gång. Sedan skapas så
    // många TILLAGNINGSTILLFÄLLEN som behövs för att täcka det målet med
    // normal batchstorlek (6–8 portioner) – inte en enda jättebatch per
    // valt recept. De unika recepten (sel) roterar för att fylla
    // tillfällena; ett recept kan alltså förekomma flera gånger under en
    // längre period. Se src/utils/batchPlanning.js för detaljerna.
    const totalServingsTarget = Math.round(requiredServings)
    const scaleAndPrice = (sel) => {
      const uniqueRecipes = sel.map((s) => s.recipe)
      const occurrences = calculateCookingOccurrences(totalServingsTarget, uniqueRecipes.length)
      const batchSizes = distributeBatchSizes(totalServingsTarget, occurrences)
      const rotation = rotateRecipes(uniqueRecipes, occurrences)

      const scaled = rotation.map((recipe, i) => scaleRecipe(recipe, batchSizes[i]))
      const items = buildShoppingItems(scaled, pantry)
      const grouped = groupItemsByCategory(items)
      const priced = priceShoppingListWithReference(grouped)
      return { scaled, priced, occurrences, batchSizes }
    }

    let { scaled, priced, occurrences, batchSizes } = scaleAndPrice(selected)

    // ── 3. Budgetbyte: om över budget, byt dyra recept mot billigare ──────
    if (priced.estimatedTotalCost > budget) {
      const swaps = swapForBudget(selected, remaining, 3)
      if (swaps.length > 0) {
        ;({ scaled, priced, occurrences, batchSizes } = scaleAndPrice(selected))
      }
    }

    // ── 4. Bygg svar i samma format som frontend förväntar sig ────────────
    // totalServings = summan av det som faktiskt delades ut till
    // tillagningstillfällena, vilket per konstruktion är exakt lika med
    // totalServingsTarget.
    const totalServings = scaled.reduce((sum, r) => sum + r.servings, 0)
    // Loggar medvetet inga värden som härleds från besökarens indata (portioner, budget,
    // kostnad), se integritetssidan: servern sparar inte det besökaren fyller i.
    const estimatedTotalCost = priced.estimatedTotalCost
    const budgetDifference = estimatedTotalCost - budget
    const isWithinBudget = estimatedTotalCost <= budget

    const pantryTerms = parsePantryTerms(pantry)
    const pantryItemsUsed = pantryTerms.length > 0 ? pantryTerms : []

    const responseData = {
      planSummary: buildPlanSummary(scaled, days, foodTypes || []),
      numberOfDays: days,
      totalServings,
      requiredServings: Math.round(requiredServings),
      pantryItemsUsed,
      freshItemsTips: buildFreshTips(scaled),
      childFriendly: (foodTypes || []).includes('familjevanligt'),
      // Tillagda för "Byt rätt" (se selectRecipes.js: selectSwapAlternatives/
      // rebuildPlanData) – klienten behöver känna till samma kostval och
      // skafferitext som användes vid genereringen för att kunna föreslå
      // och skala ersättningsrecept med exakt samma regler. Påverkar inte
      // befintlig funktionalitet, bara två extra fält i svaret.
      foodTypes: foodTypes || [],
      pantry: pantry || '',
      recipes: buildRecipeOccurrences(scaled),
      shoppingList: priced.shoppingList,
      pricing: {
        budget,
        estimatedTotalCost,
        budgetDifference,
        isWithinBudget,
      },
      // Bara när besökaren har valt uteslutningar (med samtycke). Utan val är svaret som tidigare.
      ...(hasExclusions(exclusions) ? { exclusions } : {}),
    }

    const elapsedMs = Date.now() - startTime
    console.log(`[meal-plan] Lokal matplan skapad på ${elapsedMs} ms`)

    return Response.json(responseData)
  } catch (err) {
    // Bara feltypen loggas: ett felmeddelande kan återge delar av indata (t.ex. ogiltig JSON),
    // och serverloggarna ska inte innehålla något användaren fyllt i (se integritetssidan).
    console.error(`[meal-plan] Oväntat fel: ${err?.name || 'okänt'}`)
    return Response.json(
      { error: 'Något gick fel. Försök igen.' },
      { status: 500 }
    )
  }
}
