// ─── Förberedda receptvarianter för "Uteslut ingredienser" ───────────────────
// En variant är ett komplett, granskat recept som bygger på ett recept i RECIPES (`variantOf`). Den används
// BARA när användaren har valt uteslutningar som originalet inte uppfyller men varianten gör (se
// src/utils/exclusions.js). Varianter kombineras aldrig automatiskt, och de ingår inte i RECIPES: de räknas
// inte som egna recept i biblioteket och erbjuds aldrig utan uteslutningar.
//
// Ingredienser, steg, serveringsförslag och beskrivning anges i sin helhet här, så att varianten går att
// granska som ett eget recept. Övriga uppgifter (tider, taggar, förvaring, proteintyp …) ärvs från originalet
// om de inte anges.
//
// Bild: originalbilden visar det som tagits bort (riven ost respektive bulgur). Varianterna har därför
// ingen bild (`image: null`), och appen visar receptnamnet på en neutral yta i stället.
//
// Currykyckling utan äpple finns inte: sambal oelek, kycklingbuljong och salta jordnötter i receptet har
// okänt innehåll, så en äppelfri variant kan inte bedömas.

import { RECIPES } from './recipes.js'

function variantOf(baseId, variant) {
  const base = RECIPES.find((r) => r.id === baseId)
  if (!base) throw new Error(`Receptvariant: originalet ${baseId} finns inte`)
  return { ...base, ...variant, variantOf: baseId }
}

export const RECIPE_VARIANTS = [
  variantOf('pasta-e-ceci', {
    id: 'pasta-e-ceci--utan-ost',
    name: 'Pasta e ceci utan ost',
    variantLabel: 'Utan riven ost',
    // Uteslutningen varianten är gjord för (används av verify:recipe och testerna, inte av urvalet).
    designedFor: { groups: ['mjolkprotein'], foods: [] },
    description: 'Italiensk klassiker med kikärtor och tomat – här utan riven ost.',
    servedWith: 'Ätfärdig i sig',
    ingredients: [
      { name: 'Pasta', ingredientId: 'pasta', quantity: 350, unit: 'g', category: 'pasta' },
      { name: 'Kikärtor', ingredientId: 'kikartor', quantity: 400, unit: 'g', category: 'canned' },
      { name: 'Krossade tomater', ingredientId: 'krossade-tomater', quantity: 400, unit: 'g', category: 'canned' },
      { name: 'Vitlök', ingredientId: 'vitlok', quantity: 3, unit: 'st', category: 'vegetables' },
      { name: 'Rapsolja', ingredientId: 'rapsolja', quantity: 1, unit: 'msk', category: 'pantry' },
      { name: 'Oregano', ingredientId: 'oregano', quantity: 1, unit: 'tsk', category: 'pantry' },
      { name: 'Salt', ingredientId: 'salt', quantity: 1, unit: 'tsk', category: 'pantry' },
    ],
    instructions: [
      'Koka pastan enligt förpackningen.',
      'Pressa vitlöken.',
      'Hetta upp oljan i en kastrull och fräs vitlöken 1 minut.',
      'Tillsätt krossade tomater och oregano. Låt sjuda 5 minuter.',
      'Häll i avsköljda kikärtor och mosa en del av dem lätt med en gaffel för krämig konsistens.',
      'Sjud 8–10 minuter. Smaka av med salt.',
      'Blanda med pastan och servera.',
    ],
    image: null,
  }),
  variantOf('ugnsrostade-gronsaker-fetaost', {
    id: 'ugnsrostade-gronsaker-fetaost--med-ris',
    name: 'Ugnsrostade grönsaker med fetaost och ris',
    variantLabel: 'Ris i stället för bulgur',
    designedFor: { groups: ['gluten'], foods: [] },
    description: 'Färgglada ugnsrostade grönsaker med salt fetaost och ris.',
    carbohydrateType: 'ris',
    servedWith: 'Serveras med ris',
    ingredients: [
      { name: 'Zucchini', ingredientId: 'zucchini', quantity: 2, unit: 'st', category: 'vegetables' },
      { name: 'Paprika', ingredientId: 'paprika', quantity: 2, unit: 'st', category: 'vegetables' },
      { name: 'Rödlök', ingredientId: 'rodlok', quantity: 2, unit: 'st', category: 'vegetables' },
      { name: 'Morötter', ingredientId: 'morotter', quantity: 4, unit: 'st', category: 'vegetables' },
      { name: 'Fetaost', ingredientId: 'fetaost', quantity: 150, unit: 'g', category: 'dairy' },
      { name: 'Ris', ingredientId: 'ris', quantity: 300, unit: 'g', category: 'pasta' },
      { name: 'Rapsolja', ingredientId: 'rapsolja', quantity: 2, unit: 'msk', category: 'pantry' },
      { name: 'Oregano', ingredientId: 'oregano', quantity: 1, unit: 'tsk', category: 'pantry' },
    ],
    instructions: [
      'Sätt ugnen på 220°C.',
      'Koka riset enligt förpackningen.',
      'Skär zucchini, paprika, rödlök och morötter i bitar.',
      'Blanda grönsakerna med olja och oregano på en ugnsplåt.',
      'Rosta i ugnen i 25 minuter tills grönsakerna är mjuka och fått färg.',
      'Smula fetaosten över grönsakerna de sista 5 minuterna.',
      'Servera grönsakerna över riset.',
    ],
    image: null,
  }),
]
