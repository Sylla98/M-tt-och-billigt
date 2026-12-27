'use client'
import { useState, useMemo } from 'react'
import Link from 'next/link'
import { ALLERGEN_GROUPS, FOODS, INGREDIENTS } from '@/data/ingredients'
import { hasExclusions, exclusionLabels, MAX_EXCLUDED_FOODS } from '@/utils/exclusions'
import { eligibleRecipes, tooFewWithExclusionsMessage } from '@/utils/selectRecipes'

// Samma id:n och samma values som tidigare – endast presentationen är ny.
// Backend, payload och urvalslogik är oförändrade.
const DIET_TYPES = [
  { id: 'blandkost', label: 'Blandkost' },
  { id: 'kott-gront', label: 'Kött & grönt' },
  { id: 'vegetariskt', label: 'Vegetariskt' },
]

const PREFERENCES = [
  { id: 'familjevanligt', label: 'Familjevänligt' },
  { id: 'proteinrikt', label: 'Proteinrikt' },
  { id: 'somrigt', label: 'Somrigt & fräscht' },
]

const MAX_FOOD_TYPES = 2

const DURATIONS = ['1 vecka', '2 veckor', '1 månad']

// Budgetreglagets intervall beror på vald period. Steg om 100 kr.
// Själva budgetvärdet som skickas till backend är oförändrat i format.
const BUDGET_RANGES = {
  '1 vecka':  { min: 500,  max: 3000 },
  '2 veckor': { min: 500,  max: 5000 },
  '1 månad':  { min: 1000, max: 10000 },
}
const BUDGET_STEP = 100

// Vilka antal rätter som är rimliga per period
const DISHES_BY_DURATION = {
  '1 vecka':  [5, 7],
  '2 veckor': [5, 7, 10],
  '1 månad':  [7, 10, 14],
}

const TOTAL_STEPS = 5

// Alla etiketter samlade för sammanfattningen på steg 5
const ALL_FOOD_TYPES = [...DIET_TYPES, ...PREFERENCES]

/** Sektionsrubrik – konsekvent label-stil genom hela formuläret */
function FieldLabel({ children, hint }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-2.5">
      <span className="text-label font-semibold text-ink">{children}</span>
      {hint && <span className="text-xs text-ink-light font-normal">{hint}</span>}
    </div>
  )
}

/** Valknapp – vald status signaleras med både färg, ram och en bock,
 *  så färg aldrig är enda signalen (tillgänglighetskrav). */
function ChoiceButton({ selected, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`relative py-2.5 px-3 rounded-lg text-sm font-medium text-center
                  border transition-colors duration-150 min-h-[44px]
        ${selected
          ? 'bg-primary text-on-primary border-primary'
          : 'bg-surface text-ink border-line hover:border-ink-light/40'}`}
    >
      {selected && <span aria-hidden="true" className="mr-1.5">✓</span>}
      {children}
    </button>
  )
}

function StepperField({ label, value, onChange, min = 0 }) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          aria-label={`Minska ${label.toLowerCase()}`}
          disabled={value <= min}
          className="w-11 h-11 rounded-lg border border-line bg-surface text-ink text-lg
                     hover:border-ink-light/40 disabled:opacity-35 disabled:cursor-not-allowed
                     transition-colors flex items-center justify-center"
        >
          −
        </button>
        <div className="flex-1 text-center text-lg font-semibold text-ink tabular-nums" aria-live="polite">
          {value}
        </div>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          aria-label={`Öka ${label.toLowerCase()}`}
          className="w-11 h-11 rounded-lg border border-line bg-surface text-ink text-lg
                     hover:border-ink-light/40 transition-colors flex items-center justify-center"
        >
          +
        </button>
      </div>
    </div>
  )
}

/** Diskret stegindikator – segment istället för ett stort progresskort */
function StepProgress({ step }) {
  return (
    <div className="mb-5">
      <div className="flex items-center gap-1.5 mb-2" aria-hidden="true">
        {Array.from({ length: TOTAL_STEPS }, (_, i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-colors duration-200
              ${i < step ? 'bg-primary' : 'bg-line'}`}
          />
        ))}
      </div>
      <p className="text-xs text-ink-light" aria-live="polite">
        Steg {step} av {TOTAL_STEPS}
      </p>
    </div>
  )
}

/** Minimal bakåtkontroll – en riktig pilkaraktär, ingen emoji.
 *  Placeras vid progressraden så den inte konkurrerar med huvud-CTA:n. */
function BackButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Tillbaka"
      className="w-11 h-11 -ml-2.5 flex items-center justify-center rounded-lg
                 text-ink-light hover:text-ink hover:bg-line/60
                 transition-colors text-lg leading-none flex-shrink-0"
    >
      <span aria-hidden="true">&#8592;</span>
    </button>
  )
}

// ── Uteslut ingredienser ─────────────────────────────────────────────────────
// Frivillig funktion med eget samtycke (inte statistiksamtycket). Inget går att välja förrän rutan är
// ikryssad, och avmarkeras den tas alla val bort. Söktexten stannar i komponenten och skickas aldrig.
const OFFERED_GROUPS = ALLERGEN_GROUPS.filter((g) => g.offered !== false)
const LACTOSE = ALLERGEN_GROUPS.find((g) => g.id === 'laktos')
const SEARCH_LIMIT = 6

const searchText = (s) => (s || '').toLocaleLowerCase('sv-SE').trim()
function matchesQuery(item, q) {
  return [item.label, ...(item.synonyms || [])].some((t) => searchText(t).includes(q))
}

function ExclusionPicker({ open, onOpenChange, consent, onConsentChange, groups, foods, onToggleGroup, onToggleFood, availableCount, inputClass }) {
  const [query, setQuery] = useState('')
  const q = searchText(query)
  const foodsFull = foods.length >= MAX_EXCLUDED_FOODS
  // Söker även på receptens ingrediensnamn: "fetaost" föreslår Mjölkprotein och "vetemjöl" Gluten (de grupper
  // ingrediensen innehåller enligt registret). Livsmedel föreslås bara för enkla varor, inte för en sammansatt
  // varas beståndsdelar.
  const entryHits = q.length >= 2 ? INGREDIENTS.filter((e) => searchText(e.name).includes(q)) : []
  const groupsFromEntries = new Set(entryHits.flatMap((e) => OFFERED_GROUPS.filter((g) => e.allergens[g.id] === 'innehaller').map((g) => g.id)))
  const foodsFromEntries = new Set(entryHits.filter((e) => e.basis === 'identitet').flatMap((e) => e.foods))
  const groupHits = q.length >= 2 ? OFFERED_GROUPS.filter((g) => !groups.includes(g.id) && (matchesQuery(g, q) || groupsFromEntries.has(g.id))) : []
  const foodHits = q.length >= 2 && !foodsFull ? FOODS.filter((f) => !foods.includes(f.id) && (matchesQuery(f, q) || foodsFromEntries.has(f.id))) : []
  const lactoseHit = q.length >= 2 && LACTOSE && matchesQuery(LACTOSE, q)
  const hits = [
    ...groupHits.map((g) => ({ kind: 'group', id: g.id, label: g.label, detail: 'allergengrupp' })),
    ...foodHits.map((f) => ({ kind: 'food', id: f.id, label: f.label, detail: f.detail })),
  ].slice(0, SEARCH_LIMIT)
  const selectedFoods = FOODS.filter((f) => foods.includes(f.id))
  const active = consent && (groups.length > 0 || foods.length > 0)

  return (
    <div className="mt-6 pt-5 border-t border-line">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls="exclusion-panel"
        className="w-full flex items-center justify-between gap-3 min-h-[44px] text-left"
      >
        <span>
          <span className="text-label font-semibold text-ink">Uteslut ingredienser</span>
          <span className="text-xs text-ink-light ml-2">frivilligt</span>
        </span>
        <span aria-hidden="true" className={`text-ink-light transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>↓</span>
      </button>
      {!open && active && (
        <p className="text-meta text-ink-light mt-1">Utesluter: {exclusionLabels({ groups, foods }).join(', ')}</p>
      )}

      {open && (
        <div id="exclusion-panel" className="mt-2 space-y-4">
          <p className="text-sm text-ink-light leading-relaxed">
            Välj bort allergener eller enskilda ingredienser. Vi tar bara med recept där vi har uppgifter om alla
            ingrediensers innehåll, och saknas uppgifter väljs receptet bort. Vi kan inte garantera att maten är fri
            från allergener: spårmärkning (”kan innehålla spår av”) är inte kontrollerad, och du behöver alltid läsa
            förpackningen.
          </p>

          <div className="rounded-lg border border-line bg-page/60 p-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => onConsentChange(e.target.checked)}
                aria-describedby="exclusion-consent-info"
                className="mt-0.5 w-5 h-5 flex-shrink-0 accent-primary"
              />
              <span className="text-sm text-ink leading-snug">
                Jag samtycker till att mina val om uteslutna ingredienser används för att skapa och spara min plan.
              </span>
            </label>
            <p id="exclusion-consent-info" className="text-meta text-ink-light mt-2 leading-relaxed">
              Valen kan visa att någon i hushållet har en allergi eller annan överkänslighet, alltså uppgifter om
              hälsa. De skickas till appens server när planen skapas, används bara för att välja recept och sparas
              inte där. I den här webbläsaren sparas de med planen, så att Byt rätt följer dem. De skickas aldrig till
              statistiken. Du kan återkalla samtycket när som helst: avmarkera rutan, eller välj ”Ta bort
              uteslutningarna” i planen.{' '}
              <Link href="/integritet#uteslut-ingredienser" className="underline underline-offset-2 hover:text-primary">
                Läs mer
              </Link>
            </p>
          </div>

          {consent && (
            <>
              <fieldset>
                <legend className="text-label font-semibold text-ink mb-2.5">Allergener</legend>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {OFFERED_GROUPS.map((g) => (
                    <ChoiceButton key={g.id} selected={groups.includes(g.id)} onClick={() => onToggleGroup(g.id)}>
                      {g.label}
                    </ChoiceButton>
                  ))}
                </div>
                {LACTOSE && <p className="text-meta text-ink-light mt-2.5 leading-relaxed">{LACTOSE.notOfferedReason}</p>}
              </fieldset>

              <div>
                <label htmlFor="exclusion-search" className="block text-label font-semibold text-ink mb-2.5">
                  Sök ingrediens
                </label>
                <input
                  id="exclusion-search"
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value.slice(0, 40))}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
                  placeholder="T.ex. äpple, tomat eller koriander"
                  className={inputClass}
                />
                {foodsFull && (
                  <p className="text-meta text-ink-light mt-2">
                    Du har valt {MAX_EXCLUDED_FOODS} ingredienser, vilket är det högsta antalet. Ta bort någon för att välja en annan.
                  </p>
                )}
                {q.length >= 2 && (
                  <ul className="mt-2 space-y-1.5" aria-label="Sökträffar">
                    {hits.map((h) => (
                      <li key={`${h.kind}-${h.id}`}>
                        <button
                          type="button"
                          onClick={() => { (h.kind === 'group' ? onToggleGroup : onToggleFood)(h.id); setQuery('') }}
                          className="w-full flex items-baseline justify-between gap-3 text-left rounded-lg border border-line bg-surface
                                     px-3 py-2 min-h-[44px] hover:border-ink-light/40 transition-colors"
                        >
                          <span className="text-sm text-ink">
                            <span aria-hidden="true" className="mr-1.5">+</span>{h.label}
                            {h.detail && <span className="text-meta text-ink-light ml-1.5">({h.detail})</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                    {lactoseHit && (
                      <li className="text-meta text-ink-light px-1">{LACTOSE.notOfferedReason}</li>
                    )}
                    {hits.length === 0 && !lactoseHit && !foodsFull && (
                      <li className="text-meta text-ink-light px-1">
                        Inget att välja för den sökningen. Välj en allergengrupp ovan, eller sök på en enskild råvara som äpple eller tomat.
                      </li>
                    )}
                  </ul>
                )}
                {selectedFoods.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedFoods.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onToggleFood(f.id)}
                        aria-label={`Ta bort ${f.label} från uteslutningarna`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary bg-primary text-on-primary
                                   text-sm font-medium px-3 min-h-[44px]"
                      >
                        {f.label}<span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <p className="text-sm text-ink" aria-live="polite">
                {active
                  ? `${availableCount} ${availableCount === 1 ? 'rätt passar' : 'rätter passar'} dina val just nu.`
                  : 'Inga uteslutningar valda.'}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** En rad i sammanfattningen på steg 5 */
function SummaryRow({ label, value, onEdit }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-xs text-ink-light mb-0.5">{label}</div>
        <div className="text-sm text-ink break-words">{value}</div>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="text-xs text-primary hover:text-primary-hover underline underline-offset-4
                   flex-shrink-0 py-1 px-1 transition-colors"
      >
        Ändra
      </button>
    </div>
  )
}

export default function InputForm({ onSubmit, loading, onInteraction }) {
  // All formulärstate ligger kvar i komponenten oavsett vilket steg som
  // visas – stegen byter bara vilken sektion som renderas. Därför bevaras
  // alla val automatiskt när användaren går fram och tillbaka.
  const [step, setStep] = useState(1)
  const [error, setError] = useState('')
  // Sätts när användaren hoppar till ett steg via "Ändra" på sammanfattningen.
  // Då byter huvudknappen till "Klar" och tar användaren direkt tillbaka
  // till steg 5 istället för att tvinga fram genom resten av flödet.
  const [editingFromSummary, setEditingFromSummary] = useState(false)

  const [adults, setAdults] = useState(2)
  const [children, setChildren] = useState(1)
  const [duration, setDuration] = useState('2 veckor')
  const [budget, setBudget] = useState(1500)
  const [foodTypes, setFoodTypes] = useState([])
  const [pantry, setPantry] = useState('')
  const [numberOfDishes, setNumberOfDishes] = useState(5)
  const [exclusionsOpen, setExclusionsOpen] = useState(false)
  const [exclusionConsent, setExclusionConsent] = useState(false)
  const [excludedGroups, setExcludedGroups] = useState([])
  const [excludedFoods, setExcludedFoods] = useState([])

  // Uteslutningarna gäller bara med samtycke. Utan val är payloaden och planeringen exakt som tidigare.
  const exclusions = { groups: excludedGroups, foods: excludedFoods }
  const exclusionsActive = exclusionConsent && hasExclusions(exclusions)
  // Hur många rätter som passar kostvalet och uteslutningarna (räknas i webbläsaren, samma regel som servern).
  const availableCount = useMemo(
    () => (exclusionsActive ? eligibleRecipes({ foodTypes, exclusions }).length : null),
    [exclusionsActive, foodTypes, excludedGroups, excludedFoods] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const handleConsentChange = (checked) => {
    setExclusionConsent(checked)
    if (!checked) {
      setExcludedGroups([])
      setExcludedFoods([])
    }
    if (error) setError('')
  }
  const toggleIn = (setter, max = Infinity) => (id) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= max ? prev : [...prev, id]))
    if (error) setError('')
  }

  // planning_started ska registreras vid den FÖRSTA faktiska interaktionen
  // med formuläret – inte bara för att /planera laddas. Själva "bara en
  // gång"-spärren ägs numera av föräldern (planera/page.js) eftersom DEN
  // komponenten överlever hela sidbesöket, medan InputForm kan monteras om
  // (t.ex. vid "Försök igen" efter ett fel) – se motivering där.
  const markPlanningStarted = () => onInteraction?.()

  const availableDishes = DISHES_BY_DURATION[duration] || [5, 7]
  const budgetRange = BUDGET_RANGES[duration] || BUDGET_RANGES['2 veckor']
  const budgetValue = budget

  const handleDurationChange = (d) => {
    markPlanningStarted()
    setDuration(d)
    // Återställ antal rätter till lägsta tillgängliga för ny period
    const options = DISHES_BY_DURATION[d] || [5]
    if (!options.includes(numberOfDishes)) {
      setNumberOfDishes(options[0])
    }
    // Klampa budgeten till den nya periodens tillåtna intervall, så att
    // t.ex. 8 000 kr på "1 månad" blir 3 000 kr när man byter till "1 vecka".
    const range = BUDGET_RANGES[d]
    if (range) {
      setBudget((b) => Math.min(range.max, Math.max(range.min, b)))
    }
  }

  // Oförändrad logik: max 2 val totalt, äldsta valet byts ut vid nytt val.
  // Gäller fortfarande över BÅDA grupperna tillsammans.
  const toggleFoodType = (id) => {
    markPlanningStarted()
    setFoodTypes((prev) => {
      if (prev.includes(id)) return prev.filter((f) => f !== id)
      if (prev.length >= MAX_FOOD_TYPES) return [prev[1], id]
      return [...prev, id]
    })
  }

  const handleBudgetChange = (e) => {
    markPlanningStarted()
    setBudget(Number(e.target.value))
    if (error) setError('')
  }

  /** Validering per steg. Returnerar felmeddelande eller null. */
  const validateStep = (s) => {
    if (s === 1) {
      if (adults + children < 1) return 'Lägg till minst en person.'
    }
    if (s === 2) {
      if (!DURATIONS.includes(duration)) return 'Välj hur länge maten ska räcka.'
      if (budgetValue < 100) return 'Ange en budget på minst 100 kr.'
    }
    if (s === 4) {
      if (!availableDishes.includes(numberOfDishes)) return 'Välj hur många rätter du vill ha.'
    }
    // Uteslutningarna lättas aldrig: räcker utbudet inte går det inte att gå vidare.
    if (exclusionsActive) {
      const minDishes = Math.min(...availableDishes)
      if (s === 3 && availableCount < minDishes) {
        if (availableCount === 0) return tooFewWithExclusionsMessage(0, minDishes)
        return `Med dina uteslutningar och kostval finns just nu ${availableCount} ${availableCount === 1 ? 'rätt' : 'rätter'} där vi har ` +
          `uppgifter om alla ingredienser. För vald period behövs minst ${minDishes} rätter. Ta bort någon uteslutning eller ändra kostvalet.`
      }
      if ((s === 4 || s === 5) && availableCount < numberOfDishes) {
        return tooFewWithExclusionsMessage(availableCount, numberOfDishes)
      }
    }
    // Steg 3 har inget obligatoriskt val – samma regler som tidigare.
    return null
  }

  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' })

  const goNext = () => {
    markPlanningStarted()
    const validationError = validateStep(step)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    // I edit-läge tar "Klar" användaren direkt tillbaka till sammanfattningen
    if (editingFromSummary) {
      setEditingFromSummary(false)
      setStep(TOTAL_STEPS)
    } else {
      setStep((s) => Math.min(TOTAL_STEPS, s + 1))
    }
    scrollTop()
  }

  const goBack = () => {
    setError('')
    // Bakåtpilen i edit-läge går tillbaka till sammanfattningen istället för
    // att kasta in användaren i en förvirrande stegsekvens. Ändringar som
    // redan gjorts ligger kvar (state uppdateras live).
    if (editingFromSummary) {
      setEditingFromSummary(false)
      setStep(TOTAL_STEPS)
    } else {
      setStep((s) => Math.max(1, s - 1))
    }
    scrollTop()
  }

  /** Anropas från "Ändra" på sammanfattningen */
  const goToStep = (s) => {
    setError('')
    setEditingFromSummary(true)
    setStep(s)
    scrollTop()
  }

  const handleSubmit = () => {
    const validationError = validateStep(5)
    if (validationError) {
      setError(validationError)
      return
    }
    // Utan uteslutningar är payloaden exakt densamma som tidigare. Med uteslutningar skickas de som fasta
    // id:n tillsammans med samtycket till just den funktionen.
    onSubmit({
      adults,
      children,
      duration,
      budget: budgetValue,
      foodTypes,
      pantry,
      numberOfDishes,
      ...(exclusionsActive ? { exclusions: { groups: excludedGroups, foods: excludedFoods }, exclusionConsent: true } : {}),
    })
  }

  // Enter i ett textfält går VIDARE till nästa steg – aldrig direkt till
  // generering. Formuläret använder heller inget <form>-element, så
  // webbläsaren kan inte implicit submitta på steg 1–4.
  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      goNext()
    }
  }

  const inputClass =
    'w-full rounded-lg border border-line bg-surface text-ink placeholder-ink-light ' +
    'px-3.5 py-3 text-base focus:outline-none focus:border-primary transition-colors'

  const selectedFoodLabels = foodTypes
    .map((id) => ALL_FOOD_TYPES.find((t) => t.id === id)?.label)
    .filter(Boolean)

  const stepTitles = {
    1: 'Hur många ska maten räcka till?',
    2: 'Hur länge ska maten räcka?',
    3: 'Hur vill du äta?',
    4: 'Hur många olika rätter vill du ha?',
    5: 'Din plan',
  }

  return (
    <div className="w-full max-w-[660px] mx-auto">
      {/* Hero – ligger kvar på samma plats; endast formulärinnehållet byts */}
      <header className="mb-6 animate-slide-up">
        <h1 className="font-display font-semibold text-[1.75rem] leading-[1.15] md:text-4xl text-ink mb-2.5 text-balance">
          Slipp tänka på maten
        </h1>
        <p className="text-ink-light text-[0.9375rem] md:text-base leading-relaxed max-w-md">
          Få en komplett matplan med recept, inköpslista och portioner
          som räcker hela perioden.
        </p>
      </header>

      <div className="bg-surface rounded-xl border border-line p-4 md:p-6">
        <div className="flex items-start gap-1">
          {step > 1 && <BackButton onClick={goBack} />}
          <div className="flex-1 min-w-0">
            <StepProgress step={step} />
          </div>
        </div>

        {/* key={step} gör att varje steg tonar in diskret.
            prefers-reduced-motion respekteras globalt i globals.css. */}
        <div key={step} className="animate-fade-in">
          <h2 className="text-lg md:text-xl font-bold text-ink mb-4">
            {stepTitles[step]}
          </h2>

          {/* ── Steg 1: hushåll ───────────────────────────────────── */}
          {step === 1 && (
            <div className="grid grid-cols-2 gap-4">
              <StepperField label="Vuxna" value={adults} onChange={(v) => { markPlanningStarted(); setAdults(v) }} min={0} />
              <StepperField label="Barn" value={children} onChange={(v) => { markPlanningStarted(); setChildren(v) }} min={0} />
            </div>
          )}

          {/* ── Steg 2: period + budget ───────────────────────────── */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-2">
                {DURATIONS.map((d) => (
                  <ChoiceButton key={d} selected={duration === d} onClick={() => handleDurationChange(d)}>
                    {d}
                  </ChoiceButton>
                ))}
              </div>

              <div>
                <label htmlFor="budget-slider" className="block text-label font-semibold text-ink mb-2">
                  Budget för hela perioden
                </label>

                {/* Beloppet visas alltid som text – användaren ska aldrig
                    behöva tolka reglagets position för att förstå värdet. */}
                <div className="text-2xl font-semibold text-ink tabular-nums mb-3" aria-hidden="true">
                  {budgetValue.toLocaleString('sv-SE')} kr
                </div>

                <input
                  id="budget-slider"
                  type="range"
                  min={budgetRange.min}
                  max={budgetRange.max}
                  step={BUDGET_STEP}
                  value={budgetValue}
                  onChange={handleBudgetChange}
                  aria-label="Budget för hela perioden i kronor"
                  aria-valuetext={`${budgetValue.toLocaleString('sv-SE')} kronor`}
                  className="budget-slider w-full"
                />

                <div className="flex justify-between mt-2 text-xs text-ink-light tabular-nums">
                  <span>{budgetRange.min.toLocaleString('sv-SE')} kr</span>
                  <span>{budgetRange.max.toLocaleString('sv-SE')} kr</span>
                </div>
              </div>
            </div>
          )}

          {/* ── Steg 3: matval ────────────────────────────────────── */}
          {step === 3 && (
            <div>
              <div className="flex items-baseline justify-between gap-3 mb-3.5">
                <span className="text-xs text-ink-light">Välj det som passar er bäst</span>
                <span className="text-xs text-ink-light tabular-nums" aria-live="polite">
                  {foodTypes.length} av {MAX_FOOD_TYPES} valda
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-5">
                {DIET_TYPES.map((type) => (
                  <ChoiceButton
                    key={type.id}
                    selected={foodTypes.includes(type.id)}
                    onClick={() => toggleFoodType(type.id)}
                  >
                    {type.label}
                  </ChoiceButton>
                ))}
              </div>

              <h3 className="text-label font-semibold text-ink mb-2.5">Vad är viktigt för dig?</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PREFERENCES.map((type) => (
                  <ChoiceButton
                    key={type.id}
                    selected={foodTypes.includes(type.id)}
                    onClick={() => toggleFoodType(type.id)}
                  >
                    {type.label}
                  </ChoiceButton>
                ))}
              </div>

              <ExclusionPicker
                open={exclusionsOpen}
                onOpenChange={setExclusionsOpen}
                consent={exclusionConsent}
                onConsentChange={handleConsentChange}
                groups={excludedGroups}
                foods={excludedFoods}
                onToggleGroup={toggleIn(setExcludedGroups)}
                onToggleFood={toggleIn(setExcludedFoods, MAX_EXCLUDED_FOODS)}
                availableCount={availableCount}
                inputClass={inputClass}
              />
            </div>
          )}

          {/* ── Steg 4: antal rätter + skafferi ───────────────────── */}
          {step === 4 && (
            <div className="space-y-5">
              <div
                className="grid gap-2"
                style={{ gridTemplateColumns: `repeat(${availableDishes.length}, 1fr)` }}
              >
                {availableDishes.map((n) => (
                  <ChoiceButton key={n} selected={numberOfDishes === n} onClick={() => { setNumberOfDishes(n); if (error) setError('') }}>
                    {n} rätter
                  </ChoiceButton>
                ))}
              </div>
              {exclusionsActive && (
                <p className="text-meta text-ink-light -mt-2" aria-live="polite">
                  Med dina uteslutningar passar {availableCount} {availableCount === 1 ? 'rätt' : 'rätter'}.
                </p>
              )}

              <div>
                <FieldLabel hint="frivilligt">Har ni något hemma?</FieldLabel>
                <input
                  type="text"
                  value={pantry}
                  onChange={(e) => { markPlanningStarted(); setPantry(e.target.value.slice(0, 500)) }}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Ris, pasta, kryddor, olja"
                  aria-label="Varor du redan har hemma"
                  aria-describedby="pantry-help"
                  className={inputClass}
                />
                <p id="pantry-help" className="text-xs text-ink-light mt-2">
                  Det du har hemma tas bort från inköpslistan. Skriv bara matvaror, inte
                  hälsouppgifter eller andra personuppgifter.
                </p>
              </div>
            </div>
          )}

          {/* ── Steg 5: sammanfattning ────────────────────────────── */}
          {step === 5 && (
            <div className="divide-y divide-line -mt-1">
              <SummaryRow
                label="Hushåll"
                value={`${adults} ${adults === 1 ? 'vuxen' : 'vuxna'}${children > 0 ? ` · ${children} ${children === 1 ? 'barn' : 'barn'}` : ''}`}
                onEdit={() => goToStep(1)}
              />
              <SummaryRow label="Period" value={duration} onEdit={() => goToStep(2)} />
              <SummaryRow
                label="Budget"
                value={`${budgetValue.toLocaleString('sv-SE')} kr`}
                onEdit={() => goToStep(2)}
              />
              <SummaryRow
                label="Matval"
                value={selectedFoodLabels.length > 0 ? selectedFoodLabels.join(' · ') : 'Inget särskilt valt'}
                onEdit={() => goToStep(3)}
              />
              {exclusionsActive && (
                <SummaryRow label="Uteslut" value={exclusionLabels(exclusions).join(' · ')} onEdit={() => goToStep(3)} />
              )}
              <SummaryRow label="Rätter" value={`${numberOfDishes} rätter`} onEdit={() => goToStep(4)} />
              {pantry.trim() && (
                <SummaryRow label="Har hemma" value={pantry.trim()} onEdit={() => goToStep(4)} />
              )}
            </div>
          )}

          {/* Inline-fel nära relevant fält, läsbart för hjälpmedel */}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger mt-4">
              {error}
            </p>
          )}
        </div>

        {/* Navigering – bakåt sitter numera som pil vid progressen */}
        <div className="mt-6">
          {step < TOTAL_STEPS ? (
            <button
              type="button"
              onClick={goNext}
              className="w-full bg-primary hover:bg-primary-hover text-on-primary font-bold
                         py-3.5 px-6 rounded-lg text-base min-h-[52px]
                         transition-colors duration-150"
            >
              {editingFromSummary ? 'Klar' : 'Fortsätt'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="w-full bg-primary hover:bg-primary-hover text-on-primary font-bold
                         py-3.5 px-6 rounded-lg text-base min-h-[52px]
                         disabled:opacity-80 disabled:cursor-not-allowed
                         transition-colors duration-150
                         flex items-center justify-center gap-2.5"
            >
              {loading ? (
                <>
                  <span className="loading-spinner inline-block w-4 h-4 border-2 border-on-primary border-t-transparent rounded-full" />
                  Skapar din matplan…
                </>
              ) : (
                'Generera matplan'
              )}
            </button>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-ink-light mt-3">
        Gratis · Ingen inloggning
      </p>
    </div>
  )
}
