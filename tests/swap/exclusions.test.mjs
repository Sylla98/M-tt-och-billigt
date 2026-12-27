// Tester för "Uteslut ingredienser": ingrediensregistret, regeln att okänt innehåll väljer bort receptet,
// kombinerade uteslutningar, receptvarianter, Byt rätt, inköpslista och pris, samtycke i API:t, sparad plan,
// och att valen aldrig loggas eller skickas till statistiken.
//
// Kör med: npm run test:swap  (kräver alias-laddaren för '@/'-importer)

import { test, describe, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { POST: planPost } = await import('../../src/app/api/meal-plan/route.js')
const sel = await import('../../src/utils/selectRecipes.js')
const ex = await import('../../src/utils/exclusions.js')
const saved = await import('../../src/utils/savedPlan.js')
const { RECIPES } = await import('../../src/data/recipes.js')
const { HISTORICAL_RECIPES } = await import('../../src/data/historicalRecipes.js')
const { RECIPE_VARIANTS } = await import('../../src/data/recipeVariants.js')
const { INGREDIENTS, OFFERED_GROUP_IDS, FOOD_IDS, getIngredientEntry } = await import('../../src/data/ingredients.js')
const { shoppingListText } = await import('../../src/utils/shoppingDisplay.js')
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

let ipCounter = 0
async function post(body) {
  ipCounter++
  const req = new Request('http://localhost/api/meal-plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.77.${ipCounter >> 8}.${ipCounter & 255}` },
    body: JSON.stringify(body),
  })
  return planPost(req)
}
const BASE = { adults: 2, children: 1, duration: '2 veckor', budget: 100000, foodTypes: [], pantry: '', numberOfDishes: 5 }
const E = (groups = [], foods = []) => ({ groups, foods })
const allItems = (plan) => Object.values(plan.shoppingList).flatMap((c) => c.items)
const baseIds = (plan) => [...new Set(plan.recipes.map((r) => sel.getBaseRecipeId(r.id)))]

/** Oberoende kontroll av regeln, direkt mot registret (inte via exclusions.js). */
function passesIndependently(recipe, groups, foods) {
  return recipe.ingredients.every((ing) => {
    const e = INGREDIENTS.find((x) => x.id === ing.ingredientId)
    if (!e) return false
    const groupsOk = groups.every((g) => e.allergens[g] === 'innehaller-inte' && !(e.traces.status === 'markt' && e.traces.groups.includes(g)))
    const foodsOk = foods.every((f) => !e.foods.includes(f) && e.foodsUnknown !== 'alla' && !e.foodsUnknown.includes(f))
    return groupsOk && foodsOk
  })
}

describe('ingrediensregistret och de uttryckliga kopplingarna', () => {
  test('varje ingrediens i recept, varianter och historiska recept har ett ingredientId med samma namn i registret', () => {
    for (const r of [...RECIPES, ...RECIPE_VARIANTS, ...HISTORICAL_RECIPES]) {
      for (const ing of r.ingredients) {
        const e = getIngredientEntry(ing.ingredientId)
        assert.ok(e, `${r.id}: ${ing.name} saknar registerpost`)
        assert.equal(e.name, ing.name, `${r.id}: ${ing.name}`)
      }
    }
  })

  test('okänt innehåll anges aldrig som "innehåller inte", och referensprodukter har källa och kontrolldatum', () => {
    for (const e of INGREDIENTS) {
      if (e.basis === 'okant') assert.ok(!Object.values(e.allergens).includes('innehaller-inte'), e.id)
      if (e.basis === 'referensprodukt') {
        assert.ok(e.reference.product && e.reference.url && e.reference.checked && e.reference.ingredientsText, e.id)
        assert.equal(e.traces.status, 'ingen-markning-i-kallan', `${e.id}: ingen spårmärkning är dokumenterad i källorna`)
      }
    }
  })

  test('de tre slagen av uppgifter hålls isär: dokumenterat innehåll, spårmärkning och saknade uppgifter', () => {
    const smor = getIngredientEntry('smor')
    assert.equal(smor.allergens.mjolkprotein, 'innehaller')
    assert.equal(smor.allergens.laktos, 'okant', 'smör klassas inte som laktos utan underlag')
    assert.equal(getIngredientEntry('mjolk').allergens.laktos, 'innehaller')
    assert.equal(getIngredientEntry('kycklingbuljong').basis, 'okant')
    assert.match(getIngredientEntry('kycklingbuljong').missing, /403/)
    assert.equal(getIngredientEntry('sambal-oelek').basis, 'okant', 'Garant Sambal Oelek: motstridiga uppgifter')
    assert.equal(getIngredientEntry('chilipulver').basis, 'okant')
    assert.equal(getIngredientEntry('curry').reference.gtin, '07311311016080')
    assert.equal(getIngredientEntry('salt').traces.status, 'ej-kontrollerad')
    assert.equal(getIngredientEntry('vinager').allergens.gluten, 'okant', 'vinäger utan angivelse kan vara maltvinäger')
  })

  test('en referensprodukt med spårmärkning måste ange grupper, annars stoppar valideringen', async () => {
    const { execFileSync } = await import('node:child_process')
    assert.doesNotThrow(() => execFileSync('node', ['scripts/validate-recipes.mjs'], { cwd: root, stdio: 'pipe' }))
    for (const e of INGREDIENTS) if (e.traces.status === 'markt') assert.ok(e.traces.groups.length > 0, e.id)
  })

  test('laktos erbjuds inte än, mjölkprotein gör det', () => {
    assert.ok(!OFFERED_GROUP_IDS.includes('laktos'))
    assert.ok(OFFERED_GROUP_IDS.includes('mjolkprotein'))
    assert.equal(ex.parseExclusions(E(['laktos'])).ok, false)
  })
})

describe('regeln: okänt innehåll väljer bort receptet', () => {
  test('saknas ingrediensen i registret eller saknas ingredientId väljs receptet bort', () => {
    const r = { id: 'x', ingredients: [{ name: 'Ris', ingredientId: 'ris' }, { name: 'Något', ingredientId: 'finns-inte' }] }
    assert.equal(ex.assessRecipe(r, E(['gluten'])).ok, false)
    assert.equal(ex.assessRecipe({ id: 'y', ingredients: [{ name: 'Ris' }] }, E(['gluten'])).ok, false)
    assert.equal(ex.assessRecipe({ id: 'z', ingredients: [{ name: 'Ris', ingredientId: 'ris' }] }, E(['gluten'])).ok, true)
  })

  test('dokumenterad spårmärkning för en vald grupp väljer bort receptet', () => {
    const entry = getIngredientEntry('kokosmjolk')
    const saved = entry.traces
    entry.traces = { status: 'markt', groups: ['notter'] }
    try {
      const r = { id: 't', ingredients: [{ name: 'Kokosmjölk', ingredientId: 'kokosmjolk' }] }
      assert.deepEqual(ex.assessRecipe(r, E(['notter'])).problems.map((p) => p.reason), ['spar'])
      assert.equal(ex.assessRecipe(r, E(['gluten'])).ok, true)
    } finally {
      entry.traces = saved
    }
  })

  test('ett recept med buljong (okänd produkt) passerar ingen allergengrupp och inget livsmedel', () => {
    const withBroth = RECIPES.filter((r) => r.ingredients.some((i) => /buljong/.test(i.ingredientId)))
    assert.ok(withBroth.length >= 15)
    for (const r of withBroth) {
      for (const g of OFFERED_GROUP_IDS) assert.equal(ex.assessRecipe(r, E([g])).ok, false, `${r.id} / ${g}`)
      assert.equal(ex.assessRecipe(r, E([], ['apple'])).ok, false, `${r.id} / äpple`)
    }
  })

  test('varje enskild grupp och varje livsmedel: urvalet stämmer exakt med en oberoende kontroll mot registret', () => {
    for (const g of OFFERED_GROUP_IDS) {
      const got = sel.eligibleRecipes({ foodTypes: [], exclusions: E([g]) }).map((r) => r.variantOf || r.id).sort()
      const expected = RECIPES.filter((r) => passesIndependently(r, [g], []) || RECIPE_VARIANTS.some((v) => v.variantOf === r.id && passesIndependently(v, [g], []))).map((r) => r.id).sort()
      assert.deepEqual(got, expected, g)
    }
    for (const f of FOOD_IDS) {
      const got = sel.eligibleRecipes({ foodTypes: [], exclusions: E([], [f]) })
      for (const r of got) assert.ok(passesIndependently(r, [], [f]), `${r.id} / ${f}`)
    }
  })

  test('kombinerade uteslutningar: varje recept i urvalet klarar alla val, och urvalet är en delmängd av varje enskilt val', () => {
    const combos = [['gluten', 'mjolkprotein'], ['agg', 'mjolkprotein'], ['jordnotter', 'notter', 'soja'], ['gluten', 'mjolkprotein', 'agg', 'fisk']]
    for (const groups of combos) {
      const pool = sel.eligibleRecipes({ foodTypes: [], exclusions: E(groups) })
      for (const r of pool) assert.ok(passesIndependently(r, groups, []), `${r.id} / ${groups}`)
      for (const g of groups) {
        const single = new Set(sel.eligibleRecipes({ foodTypes: [], exclusions: E([g]) }).map((r) => r.variantOf || r.id))
        for (const r of pool) assert.ok(single.has(r.variantOf || r.id), `${r.id} saknas i ${g}`)
      }
    }
    const mixed = sel.eligibleRecipes({ foodTypes: ['vegetariskt'], exclusions: E(['mjolkprotein'], ['tomat', 'apple']) })
    for (const r of mixed) {
      assert.ok(r.dietTypes.includes('vegetarisk'))
      assert.ok(passesIndependently(r, ['mjolkprotein'], ['tomat', 'apple']), r.id)
    }
  })

  test('ett livsmedel i en referensprodukts ingrediensförteckning räknas: chili i curry (cayennepeppar)', () => {
    const currys = RECIPES.filter((r) => r.ingredients.some((i) => i.ingredientId === 'curry'))
    assert.ok(currys.length > 0)
    for (const r of currys) assert.equal(ex.assessRecipe(r, E([], ['chili'])).ok, false, r.id)
    const kikartscurry = RECIPES.find((r) => r.id === 'kikartscurry')
    assert.equal(ex.assessRecipe(kikartscurry, E([], ['apple'])).ok, true, 'curry och kokosmjölk är dokumenterade utan äpple')
    assert.equal(ex.assessRecipe(kikartscurry, E([], ['koriander'])).ok, false, 'koriander finns i Santa Maria Curry')
  })

  test('bearbetade varor passerar inte salt eller socker (okända tillsatser), t.ex. fetaost och majs', () => {
    for (const id of ['ugnsrostade-gronsaker-fetaost', 'halloumigryta-couscous', 'kikartscurry', 'tacogryta-kottfars']) {
      assert.equal(ex.assessRecipe(RECIPES.find((r) => r.id === id), E([], ['salt'])).ok, false, id)
    }
    for (const r of sel.eligibleRecipes({ foodTypes: [], exclusions: E([], ['socker']) })) {
      assert.ok(!r.ingredients.some((i) => i.ingredientId === 'majs'), r.id)
    }
  })

  test('tomat utesluter även krossade tomater och tomatpuré; köttfärs väljs bort för fläskkött eftersom sorten är okänd', () => {
    for (const r of sel.eligibleRecipes({ foodTypes: [], exclusions: E([], ['tomat']) })) {
      assert.ok(!r.ingredients.some((i) => ['tomat', 'krossade-tomater', 'tomatpure', 'soltorkade-tomater', 'ketchup'].includes(i.ingredientId)), r.id)
    }
    for (const r of sel.eligibleRecipes({ foodTypes: [], exclusions: E([], ['flask']) })) {
      assert.ok(!r.ingredients.some((i) => i.ingredientId === 'kottfars'), r.id)
    }
  })
})

describe('receptvarianter', () => {
  const pasta = RECIPES.find((r) => r.id === 'pasta-e-ceci')
  const roast = RECIPES.find((r) => r.id === 'ugnsrostade-gronsaker-fetaost')

  test('utan uteslutningar används alltid originalet, och inga varianter förekommer', () => {
    assert.equal(ex.chooseRecipeVersion(pasta, null), pasta)
    assert.equal(ex.chooseRecipeVersion(pasta, E()), pasta)
    const pool = sel.eligibleRecipes({ foodTypes: [], exclusions: null })
    assert.equal(pool.length, RECIPES.length)
    assert.ok(!pool.some((r) => r.variantOf))
  })

  test('mjölkprotein: pasta e ceci utan ost; gluten: ugnsrostade grönsaker med ris', () => {
    assert.equal(ex.chooseRecipeVersion(pasta, E(['mjolkprotein'])).id, 'pasta-e-ceci--utan-ost')
    assert.equal(ex.chooseRecipeVersion(roast, E(['gluten'])).id, 'ugnsrostade-gronsaker-fetaost--med-ris')
    assert.ok(!ex.chooseRecipeVersion(pasta, E(['mjolkprotein'])).ingredients.some((i) => i.ingredientId === 'riven-ost'))
    assert.ok(!ex.chooseRecipeVersion(roast, E(['gluten'])).ingredients.some((i) => i.ingredientId === 'bulgur'))
  })

  test('varianter kombineras inte: med både gluten och mjölkprotein väljs båda recepten bort', () => {
    assert.equal(ex.chooseRecipeVersion(pasta, E(['gluten', 'mjolkprotein'])), null)
    assert.equal(ex.chooseRecipeVersion(roast, E(['gluten', 'mjolkprotein'])), null)
  })

  test('varianterna har ingen bild, och steg och serveringsförslag nämner inte det som tagits bort', () => {
    for (const v of RECIPE_VARIANTS) assert.equal(v.image, null, v.id)
    const p = RECIPE_VARIANTS.find((v) => v.id === 'pasta-e-ceci--utan-ost')
    assert.ok(!/ost/i.test([...p.instructions, p.servedWith, p.description.replace('utan riven ost', '')].join(' ')))
    const r = RECIPE_VARIANTS.find((v) => v.id === 'ugnsrostade-gronsaker-fetaost--med-ris')
    assert.ok(!/bulgur/i.test([...r.instructions, r.servedWith, r.description].join(' ')))
    assert.equal(r.carbohydrateType, 'ris')
  })

  test('currykycklingen har ingen variant: innehållsunderlaget räcker inte (sambal oelek, kycklingbuljong, salta jordnötter är okända)', () => {
    assert.equal(ex.variantsOf('currykyckling-kokosmjolk-mangochutney').length, 0)
    const curry = RECIPES.find((r) => r.id === 'currykyckling-kokosmjolk-mangochutney')
    const withoutApple = { ...curry, ingredients: curry.ingredients.filter((i) => i.ingredientId !== 'apple') }
    const blockers = ex.assessRecipe(withoutApple, E([], ['apple'])).problems.map((p) => p.ingredientId).sort()
    assert.deepEqual(blockers, ['kycklingbuljong', 'salta-jordnotter', 'sambal-oelek'])
  })
})

describe('planen: API, pris och inköpslista följer uteslutningarna', () => {
  test('alla recept i planen klarar uteslutningarna; inköpslistan har inga varor som innehåller det valda', async () => {
    for (const groups of [['mjolkprotein'], ['gluten'], ['agg'], ['jordnotter', 'notter']]) {
      for (let n = 0; n < 8; n++) {
        const res = await post({ ...BASE, exclusions: E(groups), exclusionConsent: true })
        assert.equal(res.status, 200, groups.join())
        const plan = await res.json()
        assert.deepEqual(plan.exclusions, E([...groups].sort()))
        for (const id of baseIds(plan)) assert.ok(ex.assessRecipe(sel.findPlanRecipe(id), plan.exclusions).ok, `${id} / ${groups}`)
        for (const item of allItems(plan)) {
          const e = getIngredientEntry(item.ingredientId)
          assert.ok(e, item.displayName)
          for (const g of groups) assert.equal(e.allergens[g], 'innehaller-inte', `${item.displayName} / ${g}`)
        }
      }
    }
  })

  test('en variant i planen: ingredienser, inköpslista och totalsumma följer varianten', async () => {
    let plan
    for (let n = 0; n < 60 && !plan; n++) {
      const p = await (await post({ ...BASE, exclusions: E(['mjolkprotein']), exclusionConsent: true })).json()
      if (baseIds(p).includes('pasta-e-ceci--utan-ost')) plan = p
    }
    assert.ok(plan, 'varianten valdes i någon av planerna')
    const occ = plan.recipes.find((r) => sel.getBaseRecipeId(r.id) === 'pasta-e-ceci--utan-ost')
    assert.equal(occ.title, 'Pasta e ceci utan ost')
    assert.equal(occ.variantOf, 'pasta-e-ceci')
    assert.equal(occ.image, null)
    assert.ok(!occ.ingredients.some((i) => i.ingredientId === 'riven-ost'))
    assert.ok(!allItems(plan).some((i) => i.ingredientId === 'riven-ost'))
    const rebuilt = sel.rebuildPlanData(plan.recipes.map((r) => ({ baseId: sel.getBaseRecipeId(r.id), servings: r.servings })), '', plan.pricing.budget)
    assert.equal(rebuilt.pricing.estimatedTotalCost, plan.pricing.estimatedTotalCost)
    assert.equal(Math.round(allItems(plan).reduce((s, i) => s + i.lineCost, 0)), plan.pricing.estimatedTotalCost)
    // Samma plan med originalet i stället kostar mer (riven ost, en förpackning).
    const withOriginal = sel.rebuildPlanData(plan.recipes.map((r) => ({ baseId: sel.getBaseRecipeId(r.id) === 'pasta-e-ceci--utan-ost' ? 'pasta-e-ceci' : sel.getBaseRecipeId(r.id), servings: r.servings })), '', plan.pricing.budget)
    assert.ok(withOriginal.pricing.estimatedTotalCost > plan.pricing.estimatedTotalCost)
  })

  test('för få recept: tydligt besked med antal, uteslutningarna lättas aldrig (inte heller av familjevänligt)', async () => {
    const available = sel.eligibleRecipes({ foodTypes: [], exclusions: E(['gluten', 'mjolkprotein']) }).length
    assert.ok(available < 5)
    const res = await post({ ...BASE, exclusions: E(['gluten', 'mjolkprotein']), exclusionConsent: true })
    assert.equal(res.status, 422)
    const { error } = await res.json()
    assert.match(error, new RegExp(`${available} rätt`))
    assert.match(error, /aldrig/)
    for (let n = 0; n < 10; n++) {
      const fam = await post({ ...BASE, foodTypes: ['familjevanligt'], numberOfDishes: 7, exclusions: E(['gluten']), exclusionConsent: true })
      if (fam.status !== 200) { assert.equal(fam.status, 422); continue }
      const plan = await fam.json()
      for (const id of baseIds(plan)) assert.ok(ex.assessRecipe(sel.findPlanRecipe(id), E(['gluten'])).ok, id)
    }
  })

  test('samtycke och validering: uteslutningar utan samtycke, okända id:n och laktos avvisas', async () => {
    assert.equal((await post({ ...BASE, exclusions: E(['gluten']) })).status, 400)
    assert.equal((await post({ ...BASE, exclusions: E(['gluten']), exclusionConsent: 'ja' })).status, 400)
    assert.equal((await post({ ...BASE, exclusions: E(['finns-inte']), exclusionConsent: true })).status, 400)
    assert.equal((await post({ ...BASE, exclusions: E(['laktos']), exclusionConsent: true })).status, 400)
    assert.equal((await post({ ...BASE, exclusions: E([], ['finns-inte']), exclusionConsent: true })).status, 400)
    assert.equal((await post({ ...BASE, exclusions: { groups: ['gluten'], annat: 1 }, exclusionConsent: true })).status, 400)
    assert.equal((await post({ ...BASE, exclusions: E(), exclusionConsent: false })).status, 200, 'tomma val kräver inget samtycke')
  })

  test('utan uteslutningar fungerar API:t som tidigare: inget exclusions-fält och aldrig varianter', async () => {
    for (let n = 0; n < 15; n++) {
      const plan = await (await post({ ...BASE, numberOfDishes: 7 })).json()
      assert.ok(!('exclusions' in plan))
      assert.ok(!plan.recipes.some((r) => r.variantOf))
    }
  })

  test('servern loggar inga uteslutningar (inte heller vid fel)', async () => {
    const lines = []
    const orig = { log: console.log, warn: console.warn, error: console.error }
    for (const k of Object.keys(orig)) console[k] = (...a) => lines.push(a.join(' '))
    try {
      await post({ ...BASE, exclusions: E(['gluten', 'mjolkprotein']), exclusionConsent: true })
      await post({ ...BASE, exclusions: E(['mjolkprotein'], ['apple']), exclusionConsent: true })
      await post({ ...BASE, exclusions: E(['laktos']), exclusionConsent: true })
    } finally {
      Object.assign(console, orig)
    }
    const text = lines.join('\n').toLowerCase()
    for (const word of ['gluten', 'mjolk', 'mjölk', 'apple', 'äpple', 'laktos', 'exclusion', 'uteslut']) assert.ok(!text.includes(word), `loggen innehåller "${word}"`)
  })
})

describe('Byt rätt följer samma regler', () => {
  test('alternativen klarar uteslutningarna; varianter och original räknas som samma receptplats', () => {
    const exclusions = E(['mjolkprotein'])
    const alts = sel.selectSwapAlternatives({ foodTypes: [], excludeIds: ['pasta-e-ceci--utan-ost', 'linsbolognese'], exclusions })
    assert.ok(alts.length > 0)
    for (const { recipe } of alts) assert.ok(ex.assessRecipe(recipe, exclusions).ok, recipe.id)
    assert.ok(!alts.some(({ recipe }) => (recipe.variantOf || recipe.id) === 'pasta-e-ceci'), 'originalet erbjuds inte när varianten redan finns i planen')
  })

  test('vegetariskt och recept som redan finns i planen gäller fortfarande', () => {
    const alts = sel.selectSwapAlternatives({ foodTypes: ['vegetariskt'], excludeIds: ['linsbolognese'], exclusions: E(['gluten']) })
    for (const { recipe } of alts) {
      assert.ok(recipe.dietTypes.includes('vegetarisk'))
      assert.notEqual(recipe.id, 'linsbolognese')
    }
    assert.ok(alts.some(({ recipe }) => recipe.id === 'ugnsrostade-gronsaker-fetaost--med-ris'))
  })

  test('utan uteslutningar erbjuds aldrig varianter', () => {
    const alts = sel.selectSwapAlternatives({ foodTypes: [], excludeIds: [], exclusions: null })
    assert.equal(alts.length, RECIPES.length)
    assert.ok(!alts.some(({ recipe }) => recipe.variantOf))
  })

  test('kostnadsskillnaden vid byte stämmer med den ombyggda planen', async () => {
    const plan = await (await post({ ...BASE, exclusions: E(['mjolkprotein']), exclusionConsent: true })).json()
    const slots = baseIds(plan)
    const alt = sel.selectSwapAlternatives({ foodTypes: [], excludeIds: slots, exclusions: plan.exclusions })[0]
    assert.ok(alt)
    const delta = sel.calculateSwapCostDelta({ occurrences: plan.recipes, replacedBaseId: slots[0], newRecipeId: alt.recipe.id, pantryText: '', budget: plan.pricing.budget, currentTotalCost: plan.pricing.estimatedTotalCost })
    const swapped = sel.rebuildPlanData(sel.buildSwapOccurrenceSpecs(plan.recipes, slots[0], alt.recipe.id), '', plan.pricing.budget)
    assert.equal(delta, swapped.pricing.estimatedTotalCost - plan.pricing.estimatedTotalCost)
  })
})

describe('sparad plan', () => {
  const realWindow = globalThis.window
  beforeEach(() => {
    const m = new Map()
    globalThis.window = { localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) } }
  })
  afterEach(() => { if (realWindow === undefined) delete globalThis.window; else globalThis.window = realWindow })

  test('uteslutningar och varianter återställs med planen; borttagna uteslutningar följer inte med', async () => {
    let plan
    for (let n = 0; n < 60 && !plan; n++) {
      const p = await (await post({ ...BASE, exclusions: E(['gluten']), exclusionConsent: true })).json()
      if (baseIds(p).includes('ugnsrostade-gronsaker-fetaost--med-ris')) plan = p
    }
    assert.ok(plan)
    saved.savePlan(plan, 1)
    const back = saved.loadSavedPlan(2)
    assert.deepEqual(back.plan.exclusions, E(['gluten']))
    assert.ok(baseIds(back.plan).includes('ugnsrostade-gronsaker-fetaost--med-ris'))
    assert.equal(back.plan.pricing.estimatedTotalCost, plan.pricing.estimatedTotalCost)
    saved.updateSavedPlan({ exclusions: null })
    assert.equal(saved.loadSavedPlan(3).plan.exclusions, null)
  })

  test('en sparad plan som inte kan visas behåller inte uteslutningarna i webbläsaren', async () => {
    const plan = await (await post({ ...BASE, exclusions: E(['agg']), exclusionConsent: true })).json()
    plan.recipes[0] = { ...plan.recipes[0], id: 'recept-som-inte-finns' }
    saved.savePlan(plan, 1)
    assert.equal(saved.loadSavedPlan(2).unavailable, true)
    const stored = JSON.parse(globalThis.window.localStorage.getItem(saved.STORAGE_KEY))
    assert.equal(stored.plan.exclusions, null)
    assert.equal(stored.plan.recipes[0].id, 'recept-som-inte-finns', 'planen i övrigt lämnas orörd')
  })

  test('kopierad inköpslista: med uteslutningar anges referensprodukten, utan är texten exakt som tidigare', async () => {
    const plan = await (await post({ ...BASE, numberOfDishes: 7 })).json()
    const categories = Object.values(plan.shoppingList)
    assert.equal(shoppingListText(categories, [], 100, null), shoppingListText(categories, [], 100))
    const withCurry = await (async () => {
      for (let n = 0; n < 60; n++) {
        const p = await (await post({ ...BASE, exclusions: E(['mjolkprotein']), exclusionConsent: true })).json()
        if (baseIds(p).includes('kikartscurry')) return p
      }
      return null
    })()
    assert.ok(withCurry)
    const notes = ex.planReferenceNotes(baseIds(withCurry).map((id) => sel.findPlanRecipe(id)), withCurry.exclusions)
    const text = shoppingListText(Object.values(withCurry.shoppingList), [], 100, notes)
    assert.match(text, /Curry.*\(bedömd utifrån Santa Maria Curry, 34 g\)/)
  })

  test('en sparad plan kontrolleras mot nuvarande underlag: ett recept som inte klarar uteslutningarna upptäcks', () => {
    assert.equal(ex.assessRecipe(sel.findPlanRecipe('kramig-tomatpasta'), E(['gluten'])).ok, false)
    assert.equal(ex.parseExclusions({ groups: ['tidigare-grupp'], foods: [] }).ok, false)
  })

  test('referensprodukter för inköpslistan bara med uteslutningar', () => {
    const notes = ex.planReferenceNotes([sel.findPlanRecipe('kikartscurry')], E(['gluten']))
    assert.deepEqual(Object.keys(notes).sort(), ['curry', 'kokosmjolk'])
    assert.match(notes.curry, /Santa Maria Curry, 34 g/)
    assert.deepEqual(ex.planReferenceNotes([sel.findPlanRecipe('kikartscurry')], null), {})
  })
})

describe('valen lämnar aldrig appen via statistik eller URL', () => {
  const srcFiles = (dir) => readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f)
    return statSync(p).isDirectory() ? srcFiles(p) : p.endsWith('.js') ? [p] : []
  })
  const files = srcFiles(path.join(root, 'src'))

  test('ingen trackEvent-händelse skickar egenskaper, utom den sanerade sidvisningen', () => {
    for (const f of files) {
      if (f.endsWith(path.join('utils', 'analytics.js'))) continue
      const code = readFileSync(f, 'utf8')
      for (const m of code.matchAll(/trackEvent\(([^)]*)\)/g)) {
        if (f.endsWith('providers.js') && m[1].startsWith("'$pageview'")) continue
        assert.ok(!m[1].includes(','), `${path.relative(root, f)}: trackEvent(${m[1]}) skickar egenskaper`)
      }
    }
  })

  test('filer som hanterar uteslutningar bygger inga URL:er, och bara ResultView använder statistik (utan egenskaper)', () => {
    for (const f of files) {
      const code = readFileSync(f, 'utf8')
      if (!/exclusion/i.test(code)) continue
      assert.ok(!/URLSearchParams|router\.push|searchParams|location\.(href|search)\s*=/.test(code), path.relative(root, f))
      if (!f.endsWith('ResultView.js')) assert.ok(!/trackEvent|posthog/i.test(code), path.relative(root, f))
    }
  })
})
