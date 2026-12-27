// ─── "Uteslut ingredienser": bedömning av recept ─────────────────────────────
// Ren logik utan sidoeffekter, samma kod på servern (planen skapas i /api/meal-plan) och i webbläsaren
// (Byt rätt, antal rätter som passar, kontroll av en sparad plan). Valen loggas inte och skickas aldrig
// till statistiken.
//
// Regel: ett recept passerar bara om VARJE ingrediens har dokumenterat att den inte innehåller det som
// valts bort (src/data/ingredients.js). Innehåller en ingrediens det valda, saknas uppgift ('okant'),
// saknas ingrediensen i registret eller finns dokumenterad spårmärkning för gruppen, väljs receptet bort.
// Okänt innehåll lättar aldrig på uteslutningen.
//
// Varianter (src/data/recipeVariants.js) används bara när originalet inte passerar men varianten gör det.
// Varianter kombineras aldrig.

import { getIngredientEntry, ALLERGEN_GROUPS, FOODS, OFFERED_GROUP_IDS, FOOD_IDS } from '@/data/ingredients'
import { RECIPE_VARIANTS } from '@/data/recipeVariants'

export const MAX_EXCLUDED_GROUPS = OFFERED_GROUP_IDS.length
export const MAX_EXCLUDED_FOODS = 20

const EMPTY = Object.freeze({ groups: [], foods: [] })

/** Är några uteslutningar valda? Tål null/undefined och felaktiga värden. */
export function hasExclusions(ex) {
  return Boolean(ex && ((Array.isArray(ex.groups) && ex.groups.length > 0) || (Array.isArray(ex.foods) && ex.foods.length > 0)))
}

/**
 * Kontrollerar uteslutningar från en okänd källa (API-anrop, sparad plan). Bara kända id:n godtas:
 * allergengrupper som erbjuds (laktos ingår inte än) och livsmedel i registret. Returnerar
 * { ok: true, value } med sorterade, unika id:n, eller { ok: false, error }.
 */
export function parseExclusions(raw) {
  if (raw == null) return { ok: true, value: EMPTY }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Ogiltiga uteslutningar' }
  const keys = Object.keys(raw)
  if (keys.some((k) => k !== 'groups' && k !== 'foods')) return { ok: false, error: 'Ogiltiga uteslutningar' }
  const groups = raw.groups ?? []
  const foods = raw.foods ?? []
  if (!Array.isArray(groups) || !Array.isArray(foods)) return { ok: false, error: 'Ogiltiga uteslutningar' }
  if (groups.length > MAX_EXCLUDED_GROUPS || foods.length > MAX_EXCLUDED_FOODS) return { ok: false, error: 'För många uteslutningar' }
  if (!groups.every((g) => typeof g === 'string' && OFFERED_GROUP_IDS.includes(g))) return { ok: false, error: 'Okänd allergengrupp' }
  if (!foods.every((f) => typeof f === 'string' && FOOD_IDS.includes(f))) return { ok: false, error: 'Okänd ingrediens' }
  return { ok: true, value: { groups: [...new Set(groups)].sort(), foods: [...new Set(foods)].sort() } }
}

/** Visningsnamn för valda uteslutningar, i registrets ordning. */
export function exclusionLabels(ex) {
  if (!hasExclusions(ex)) return []
  const groups = ALLERGEN_GROUPS.filter((g) => ex.groups?.includes(g.id)).map((g) => g.label)
  const foods = FOODS.filter((f) => ex.foods?.includes(f.id)).map((f) => f.label)
  return [...groups, ...foods]
}

/**
 * Bedömer en ingrediens mot uteslutningarna. Returnerar en lista med problem (tom = passerar):
 * { target, kind: 'grupp' | 'livsmedel', reason: 'innehaller' | 'okant' | 'spar' }.
 */
export function assessIngredient(ing, ex) {
  const problems = []
  const entry = getIngredientEntry(ing?.ingredientId)
  for (const g of ex.groups || []) {
    if (!entry) { problems.push({ target: g, kind: 'grupp', reason: 'okant' }); continue }
    const state = entry.allergens[g]
    if (state === 'innehaller') problems.push({ target: g, kind: 'grupp', reason: 'innehaller' })
    else if (state !== 'innehaller-inte') problems.push({ target: g, kind: 'grupp', reason: 'okant' })
    else if (entry.traces?.status === 'markt' && entry.traces.groups?.includes(g)) problems.push({ target: g, kind: 'grupp', reason: 'spar' })
  }
  for (const f of ex.foods || []) {
    if (!entry) { problems.push({ target: f, kind: 'livsmedel', reason: 'okant' }); continue }
    if (entry.foods.includes(f)) problems.push({ target: f, kind: 'livsmedel', reason: 'innehaller' })
    else if (entry.foodsUnknown === 'alla' || entry.foodsUnknown.includes(f)) problems.push({ target: f, kind: 'livsmedel', reason: 'okant' })
  }
  return problems
}

/**
 * Bedömer ett recept. Returnerar { ok, problems, referenceIngredients }:
 *  - problems: [{ ingredientId, name, target, kind, reason }]
 *  - referenceIngredients: ingredienser vars bedömning bygger på en namngiven referensprodukt
 *    ({ ingredientId, name, reference }). De visas i receptet och inköpslistan.
 * Utan uteslutningar passerar alla recept och inget visas.
 */
export function assessRecipe(recipe, ex) {
  if (!hasExclusions(ex)) return { ok: true, problems: [], referenceIngredients: [] }
  if (!recipe || !Array.isArray(recipe.ingredients)) {
    return { ok: false, problems: [{ ingredientId: null, name: null, target: null, kind: null, reason: 'okant' }], referenceIngredients: [] }
  }
  const problems = []
  const referenceIngredients = []
  for (const ing of recipe.ingredients) {
    for (const p of assessIngredient(ing, ex)) problems.push({ ingredientId: ing.ingredientId || null, name: ing.name, ...p })
    const entry = getIngredientEntry(ing.ingredientId)
    if (entry?.basis === 'referensprodukt' && !referenceIngredients.some((r) => r.ingredientId === entry.id)) {
      referenceIngredients.push({ ingredientId: entry.id, name: entry.name, reference: entry.reference })
    }
  }
  return { ok: problems.length === 0, problems, referenceIngredients: problems.length === 0 ? referenceIngredients : [] }
}

/** Varianterna av ett recept, i den ordning de är definierade. */
export function variantsOf(recipeId) {
  return RECIPE_VARIANTS.filter((v) => v.variantOf === recipeId)
}

/**
 * Den version av receptet som ska användas med uteslutningarna: originalet om det passerar, annars den
 * första varianten som passerar, annars null. Utan uteslutningar alltid originalet.
 */
export function chooseRecipeVersion(recipe, ex) {
  if (!hasExclusions(ex)) return recipe
  if (assessRecipe(recipe, ex).ok) return recipe
  return variantsOf(recipe.id).find((v) => assessRecipe(v, ex).ok) || null
}

/** Ersätter varje recept med den version som passerar och tar bort de som inte passerar. */
export function applyExclusions(recipes, ex) {
  if (!hasExclusions(ex)) return recipes
  return recipes.map((r) => chooseRecipeVersion(r, ex)).filter(Boolean)
}

/** Originalets id för ett recept eller en variant. */
export function recipeFamilyId(recipe) {
  return recipe?.variantOf || recipe?.id || null
}

/** Kort beskrivning av en referensprodukt för receptet och inköpslistan, t.ex. "Santa Maria Curry, 34 g". */
export function referenceLabel(reference) {
  if (!reference) return ''
  return [reference.product, reference.size].filter(Boolean).join(', ')
}

/**
 * Referensprodukterna som en hel plan bygger på (ingrediens-id → beskrivning), för inköpslistan. Bara
 * när uteslutningar är valda; annars ett tomt objekt.
 */
export function planReferenceNotes(recipes, ex) {
  const notes = {}
  if (!hasExclusions(ex)) return notes
  for (const r of recipes || []) {
    for (const ref of assessRecipe(r, ex).referenceIngredients) notes[ref.ingredientId] = referenceLabel(ref.reference)
  }
  return notes
}
