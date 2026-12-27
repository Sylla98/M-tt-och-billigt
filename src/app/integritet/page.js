import Link from 'next/link'
import SiteFooter from '@/components/SiteFooter'
import AnalyticsSettingsButton from '@/components/AnalyticsSettingsButton'

export const metadata = {
  title: 'Integritet – Mätt & Billigt',
  description: 'Så fungerar valet om produktstatistik i Mätt & Billigt och vilka uppgifter som hanteras.',
}

// ─── Underlag för texten ────────────────────────────────────────────────────
// Texten beskriver hur koden faktiskt fungerar och följande uppgifter, kontrollerade
// 2026-11-18. Ändras något av detta ska texten ses över.
//  - Koden: statistik laddas först efter ja (src/utils/analytics.js, analyticsConsent.js),
//    PostHog körs i cookieless-läge utan personprofiler, autocapture och skärminspelning är
//    avstängda, sidvisningar skickas manuellt (src/app/providers.js) och adresser, hänvisare,
//    kampanjparametrar och sökord från sökmotorer tas bort (sanitizeAnalyticsProperties).
//  - PostHog-projektet (bekräftat av ägaren): EU Cloud, "Discard client IP data" påslaget,
//    lagringstid för händelser ett år, autocapture, Session Replay, Heatmaps, Web Vitals och
//    Dead Clicks avstängda, signerat biträdesavtal (DPA).
//  - PostHogs källor: posthog.com/docs/privacy/data-storage (IP sparas inte med händelserna),
//    posthog.com/tutorials/cookieless-tracking (daglig hash av IP, user agent och värdnamn),
//    posthog.com/pricing (ett års lagring på gratisplanen), posthog.com/dpa avsnitt 10
//    (behandling även utanför EU, bl.a. USA; DPF; standardavtalsklausuler),
//    posthog.com/subprocessors (EU Cloud i Tyskland; Cloudflare globalt för data under överföring).
//  - Vercel (Hobby, enligt ägaren): vercel.com/docs/logs/runtime (körloggar sparas en timme),
//    vercel.com/legal/privacy-notice (IP-adress, ort och land, systeminformation; överföring
//    utanför hemlandet med standardavtalsklausuler; certifierat enligt EU–US DPF).
//    Vercel Analytics och Speed Insights är inte aktiverade (bekräftat av ägaren).
//  - Personuppgiftsansvarig och kontaktadress: Elis Sylla Sundin, kontakt.mattochbilligt@gmail.com.
//  - Google Formulär (bekräftat av ägaren 2026-11-18): samlar inte in e-postadresser, kräver
//    ingen inloggning, bara ägaren har tillgång till svaren. Googles egen behandling enligt
//    policies.google.com/privacy (IP-adress, webbläsare, enhet) och
//    policies.google.com/privacy/frameworks (servrar globalt, DPF, standardavtalsklausuler).
//  - Typsnitt: Satoshi hämtas från Fontshare vid bygget (scripts/fetch-fonts.mjs, ITF Free Font
//    License tillåter egen hosting) och serveras från appens domän; webbläsaren kontaktar inte
//    Fontshare. Rubrikerna använder systemtypsnittet Georgia (Boska laddas inte).
//  - Rättslig grund, känsliga uppgifter, lagring i webbläsaren (LEK 9 kap. 28 §, PTS) och rätten
//    att invända (IMY): förslag för ägarens granskning, se INTRESSEAVVAGNING.md.
//  - Feedback: manuell radering senast 90 dagar (ägarens förslag; rutinen etableras av ägaren).
//  - Uteslut ingredienser: valen kräver ett eget samtycke (InputForm.js), skickas som fasta id:n i
//    POST-kroppen till /api/meal-plan (route.js loggar inga värden ur indata), sparas med planen i
//    localStorage (savedPlan.js) och skickas aldrig till PostHog. Rättslig grund (uttryckligt samtycke,
//    artikel 9.2 a) är ett förslag för ägarens granskning, se INTRESSEAVVAGNING.md avsnitt 6.
// Ej fastställt i texten: i vilken region Vercel kör appens serverfunktion. Texten påstår därför
// inget om den.

function Section({ title, id, children }) {
  return (
    <section id={id} className="mt-10 scroll-mt-20">
      <h2 className="font-display font-semibold text-ink text-2xl mb-3">{title}</h2>
      <div className="space-y-3 text-ink-light leading-relaxed">{children}</div>
    </section>
  )
}

export default function IntegritetPage() {
  return (
    <main className="min-h-screen flex flex-col">
      <header className="border-b border-line bg-page/90">
        <div className="max-w-[660px] mx-auto px-4 py-3.5 flex items-center justify-between">
          <Link href="/" className="font-display font-semibold text-ink text-[1.0625rem] tracking-tight">
            Mätt &amp; Billigt
          </Link>
          <Link href="/planera" className="text-sm font-medium text-ink-light hover:text-primary transition-colors py-1.5 px-2">
            Till planeringen
          </Link>
        </div>
      </header>

      <article className="flex-1 w-full max-w-[660px] mx-auto px-4 pt-10 pb-16">
        <h1 className="font-display font-semibold text-ink text-[2.25rem] leading-tight text-balance mb-4">
          Integritet och produktstatistik
        </h1>
        <p className="text-ink-light text-lg leading-relaxed">
          Du kan använda hela appen utan att tillåta någon statistik. Här förklarar vi vad
          valet gäller och vilka andra uppgifter som hanteras när du planerar.
        </p>
        <p className="text-sm text-ink-light mt-3">Senast uppdaterad 18 november 2026.</p>

        <Section title="Produktstatistik är ett frivilligt val">
          <p>
            Första gången du besöker appen frågar vi om du vill bidra med produktstatistik. Du kan
            välja <strong className="text-ink">Tillåt produktstatistik</strong> eller{' '}
            <strong className="text-ink">Fortsätt utan statistik</strong>. Inget av valen är
            förvalt, och planeringen fungerar likadant oavsett vad du väljer.
          </p>
          <p>
            Innan du har valt, och om du väljer att fortsätta utan statistik, laddas inte
            statistikverktyget och ingenting skickas dit. Du kan ändra ditt val när som helst via
            länken ”Ändra val för statistik” längst ned på sidorna. Har du tillåtit statistik finns
            också knappen ”Ändra statistikval” högst upp på varje sida, så att du kan ta tillbaka
            ditt ja utan att leta. Om du tar tillbaka ditt ja
            slutar appen skicka nya händelser. Händelser som redan har skickats finns kvar
            hos statistikverktyget under den lagringstid som beskrivs nedan.
          </p>
          <p>
            <AnalyticsSettingsButton className="text-primary font-bold underline underline-offset-4 hover:text-primary-hover" />
          </p>
        </Section>

        <Section title="Vad vi mäter om du tillåter statistik">
          <p>
            Vi använder verktyget PostHog för att förstå hur appen används, så att vi kan göra den
            bättre. Appen skickar själv en händelse när något av följande händer, utan någon
            information om vad du fyllt i:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>att du visar en sida i appen (sidans adress, utan sökparametrar eller fragment)</li>
            <li>att du klickar på knappen på startsidan för att skapa en matplan</li>
            <li>att du börjar fylla i planeringsformuläret</li>
            <li>att en matplan har skapats</li>
            <li>att du öppnar ett recept</li>
            <li>att du byter ett recept</li>
            <li>att du ser inköpslistan</li>
            <li>att du når slutet av inköpslistan</li>
          </ul>
          <p>
            Vi skickar <strong className="text-ink">aldrig</strong> din budget, hur många ni är i
            hushållet, vad du skriver i skafferifältet eller något annat du matar in. Händelserna
            innehåller inte vilka recept du valt eller öppnat. PostHogs automatiska insamling av klick, inspelning av
            skärmen, värmekartor, mätning av sidans prestanda och registrering av klick som inte
            leder någonstans är avstängda.
          </p>
        </Section>

        <Section title="Teknisk information som följer med">
          <p>
            Med varje händelse följer teknisk information om din webbläsare och enhet:
            operativsystem och version, webbläsare och version (inklusive webbläsarens
            fullständiga identifieringssträng), enhetstyp och ibland enhetsmodell (till exempel
            iPhone), skärm- och fönsterstorlek,
            webbläsarens språk, tidszon, sidans titel och adress, tidpunkt och slumpmässiga
            id-nummer för själva händelsen, samt vilken version av statistikverktyget som
            används. Om du kom till appen från en annan webbplats följer
            bara den webbplatsens domännamn med, och om det var en sökmotor även sökmotorns
            namn. Hela adressen och dina sökord skickas inte.
          </p>
          <p>
            Vi försöker inte ta reda på vem du är och skapar inga personprofiler. PostHog lägger
            inga cookies och sparar ingenting i din webbläsare.
          </p>
        </Section>

        <Section title="IP-adress och räkning av besökare">
          <p>
            När din webbläsare skickar en händelse tar PostHog emot din IP-adress, eftersom den
            ingår i varje internetanslutning. Vårt PostHog-projekt är inställt så att IP-adressen
            inte sparas tillsammans med händelserna.
          </p>
          <p>
            För att kunna räkna ungefär hur många som använder appen utan cookies räknar PostHog
            på sina servrar fram ett kodat värde (en så kallad hash) av IP-adressen, webbläsarens
            identifieringssträng, webbplatsens domännamn och ett slumpvärde som byts varje dag.
            Enligt PostHog raderas slumpvärdet när dagens händelser har behandlats, och värdet går
            inte att räkna tillbaka till IP-adressen. Samma besökare räknas därför som en ny
            besökare nästa dag.
          </p>
        </Section>

        <Section title="Hur länge sparas statistiken?">
          <p>
            PostHog sparar händelserna i ett år. Därefter kan de raderas permanent av PostHog. Vi
            kan inte ange någon exakt dag då en viss händelse tas bort.
          </p>
        </Section>

        <Section title="Var behandlas statistiken?">
          <p>
            Statistiken lagras i PostHogs EU-moln, på servrar i Tyskland. Enligt vårt
            biträdesavtal med PostHog kan PostHog ändå behandla uppgifter utanför EU/EES, bland
            annat i USA, till exempel hos de leverantörer som förmedlar trafiken. PostHog deltar
            i EU:s och USA:s ramverk för dataskydd (EU–US Data Privacy Framework), och avtalet
            innehåller EU-kommissionens standardavtalsklausuler.
          </p>
        </Section>

        <Section title="Vad appen sparar på din enhet">
          <p>Appen sparar två saker i din webbläsares lokala lagring, och inget annat:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-ink">Ditt val om statistik</strong> (ja eller nej). Det
              behövs för att ditt val ska gälla, så att statistikverktyget inte laddas efter ett
              nej och frågan inte ställs vid varje sidvisning. Valet sparas tills du ändrar det
              via ”Ändra val för statistik” eller rensar webbläsarens data.
            </li>
            <li>
              <strong className="text-ink">Din senaste matplan</strong>: recepten, inköpslistan,
              vilka varor du har bockat av och det du fyllde i formuläret (som skafferi och
              budget, eftersom planen byggs upp igen från dem). Planen sparas när du har bett om
              en plan, så att inköpslistan finns kvar när du handlar under planperioden. Har du
              använt ”Uteslut ingredienser” sparas även dina uteslutningar med planen (se nedan).
              Den sparas i högst 30 dagar, vilket motsvarar den längsta planperioden (en månad). En
              äldre plan används inte och tas bort nästa gång du öppnar planeringen. Planen tas
              också bort när du väljer att skapa en ny plan.
            </li>
          </ul>
          <p>
            Uppgifterna skickas inte någonstans och sparas även om du avböjer statistik, eftersom
            de behövs för funktionerna ovan. Om du rensar webbläsarens data eller byter webbläsare
            försvinner de. Använder du en dator som andra också använder kan du ta bort planen med
            ”Ny plan”.
          </p>
        </Section>

        <Section title="Dina matplaner och uppgifter i formuläret">
          <p>
            Det du fyller i (antal vuxna och barn, period, budget, kostval, skafferi och antal
            rätter, och dina uteslutningar om du använder den funktionen) skickas till appens egen
            server för att matplanen ska kunna räknas ut. Planen
            skapas från appens egna receptbibliotek. Ingen AI-tjänst eller annan extern part
            anropas för att skapa planen.
          </p>
          <p>
            Skafferifältet är bara till för matvaror. Skriv inga uppgifter om hälsa där, till
            exempel om allergier eller sjukdomar. Vill du välja bort allergener eller ingredienser
            finns den frivilliga funktionen ”Uteslut ingredienser”, som beskrivs nedan.
          </p>
          <p>
            Appens server sparar inte det du fyller i eller din färdiga plan i någon databas och
            skriver inte in det i sina loggar. Planen sparas bara i din webbläsare, enligt
            beskrivningen ovan. För att skydda tjänsten mot överbelastning håller servern en
            tillfällig räknare per IP-adress i sitt minne. Den gäller de senaste tio minuterna,
            rensas bort efterhand och sparas aldrig i någon databas eller logg.
          </p>
        </Section>

        <Section title="Uteslut ingredienser (frivilligt)" id="uteslut-ingredienser">
          <p>
            I planeringen kan du välja bort allergengrupper, till exempel gluten eller
            mjölkprotein, och enskilda ingredienser. Valen kan visa att du eller någon i hushållet
            har en allergi eller annan överkänslighet. Det är uppgifter om hälsa, som är
            känsliga personuppgifter. Därför används funktionen bara om du kryssar i ett eget
            samtycke till just den. Det är skilt från valet om statistik.
          </p>
          <p>
            <strong className="text-ink">Så används valen:</strong> när du skapar planen skickas
            valen som fasta koder till appens server, som bara använder dem för att välja recept i
            den uträkningen. Servern sparar dem inte och skriver inte in dem i sina loggar. I din
            webbläsare sparas valen tillsammans med planen, i högst 30 dagar, så att Byt rätt
            följer dem och så att planen kan kontrolleras mot dem när du kommer tillbaka. Det du
            skriver i sökfältet stannar i webbläsaren. Valen skickas aldrig till statistiken
            (PostHog) och läggs aldrig i en webbadress.
          </p>
          <p>
            <strong className="text-ink">Återkalla samtycket:</strong> avmarkera rutan i
            formuläret innan du skapar planen, eller välj ”Ta bort uteslutningarna (återkalla
            samtycket)” i din plan. Då tas valen bort ur planen i webbläsaren. ”Ny plan” tar bort
            hela planen. Du behöver inte använda funktionen för att använda appen.
          </p>
          <p>
            <strong className="text-ink">Begränsningar:</strong> funktionen lovar inte att maten
            är fri från allergener. Ett recept tas bara med om vi har uppgifter om innehållet i
            alla dess ingredienser. Sammansatta varor, som curry eller tortillabröd, bedöms utifrån
            en namngiven produkt som visas i receptet och inköpslistan, och saknas uppgifter väljs
            receptet bort. Spårmärkning (”kan innehålla spår av”) är inte kontrollerad. Läs alltid
            förpackningen på det du köper.
          </p>
          <p>
            <strong className="text-ink">Rättslig grund:</strong> ditt uttryckliga samtycke
            (artikel 9.2 a och 6.1 a i dataskyddsförordningen).
          </p>
        </Section>

        <Section title="Drift av appen">
          <p>
            Appen drivs hos Vercel (Vercel Inc., USA). När du besöker sidorna tar Vercel emot din
            IP-adress, ort och land som härleds ur den, och teknisk information om anslutningen
            och webbläsaren, för att kunna leverera sidorna och skydda tjänsten. De körloggar som
            vi har tillgång till i Vercel sparas i en timme.
          </p>
          <p>
            Vercel kan behandla uppgifter utanför EU/EES, bland annat i USA. Vercel är
            certifierat enligt EU–US Data Privacy Framework och använder standardavtalsklausuler
            eller andra lämpliga skyddsåtgärder vid överföring. Hur Vercel självt hanterar
            uppgifterna beskrivs i{' '}
            <a
              href="https://vercel.com/legal/privacy-notice"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-primary"
            >
              Vercels integritetsmeddelande
            </a>
            . Vi använder inte Vercels egna tjänster för besöksstatistik eller prestandamätning.
          </p>
        </Section>

        <Section title="Typsnitt">
          <p>
            All text utom rubrikerna använder typsnittet Satoshi. Typsnittsfilerna ligger på
            appens egen domän och levereras tillsammans med sidorna, så din webbläsare kontaktar
            ingen typsnittstjänst. Rubrikerna använder Georgia, eller enhetens eget
            serif-typsnitt om Georgia saknas, och hämtas inte någonstans ifrån.
          </p>
        </Section>

        <Section title="Feedback via Google Formulär">
          <p>
            Knapparna och länkarna ”Lämna feedback” (en fast knapp på startsidan och
            planeringen, en knapp i resultatet och en länk i sidfoten) öppnar ett Google Formulär
            i en ny flik. Det är frivilligt. Appen skickar inga uppgifter dit och tar inte emot
            dina svar.
          </p>
          <p>
            <strong className="text-ink">Så är formuläret inställt:</strong> det samlar inte in
            din e-postadress, du behöver inte logga in med ett Google-konto för att svara, och
            bara Elis Sylla Sundin, som driver appen, har tillgång till svaren. Svaren sparas i det
            Google-konto som formuläret tillhör och används bara för att förbättra appen. Vi
            raderar svaren manuellt senast 90 dagar efter att de kommit in. Skriv inga
            personuppgifter i fritextsvaren, och särskilt inga uppgifter om hälsa, till exempel
            allergier.
          </p>
          <p>
            <strong className="text-ink">Googles egen behandling:</strong> när du öppnar och
            skickar formuläret tar Google emot bland annat din IP-adress och information om
            webbläsare och enhet, och behandlar dem enligt{' '}
            <a
              href="https://policies.google.com/privacy?hl=sv"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-primary"
            >
              Googles integritetspolicy
            </a>
            . Google har servrar i hela världen, så uppgifterna och svaren kan behandlas utanför
            EU/EES. Google anger att företaget följer EU–US Data Privacy Framework och använder
            standardavtalsklausuler där det krävs. Om du är inloggad på ett Google-konto gäller
            Googles villkor för det kontot. Den behandlingen styr Google, inte vi.
          </p>
        </Section>

        <Section title="Ändamål och rättslig grund">
          <p>Varje behandling har ett eget ändamål och en egen rättslig grund:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-ink">Produktstatistik (PostHog):</strong> att förstå hur
              appen används så att den kan bli bättre. Grund: <strong className="text-ink">ditt
              samtycke</strong>. Utan ja skickas ingenting.
            </li>
            <li>
              <strong className="text-ink">Visa appen och skydda den (Vercel, räknaren mot
              överbelastning):</strong> att kunna leverera sidorna du öppnar, inklusive
              typsnittet, och hålla tjänsten
              tillgänglig och säker. Grund: <strong className="text-ink">intresseavvägning</strong>{' '}
              (vårt berättigade intresse av att driva och skydda tjänsten).
            </li>
            <li>
              <strong className="text-ink">Räkna ut din matplan:</strong> att skapa den plan du
              ber om utifrån det du fyller i. Uppgifterna används bara för uträkningen och sparas
              inte på servern. Grund: <strong className="text-ink">intresseavvägning</strong>.
            </li>
            <li>
              <strong className="text-ink">Uteslut ingredienser:</strong> att välja recept utan
              det du har valt bort, när planen skapas och i Byt rätt. Grund:{' '}
              <strong className="text-ink">ditt uttryckliga samtycke</strong>, som du kan
              återkalla när som helst. Utan samtycke används funktionen inte.
            </li>
            <li>
              <strong className="text-ink">Spara plan och statistikval på din enhet:</strong>{' '}
              att din plan och dina avbockningar finns kvar och att ditt val om statistik
              respekteras. Uppgifterna lämnar inte din enhet. Grund:{' '}
              <strong className="text-ink">intresseavvägning</strong>.
            </li>
            <li>
              <strong className="text-ink">Feedback (Google Formulär):</strong> att förbättra
              appen utifrån de synpunkter du själv väljer att lämna. Grund:{' '}
              <strong className="text-ink">intresseavvägning</strong>.
            </li>
          </ul>
          <p>
            Intresseavvägning innebär att behandlingen ska behövas för ändamålet och att den inte
            får väga tyngre än ditt intresse av skydd för dina uppgifter.
          </p>
          <p>
            <strong className="text-ink">Rätt att invända:</strong> du har rätt att invända mot
            behandling som bygger på intresseavvägning. Skicka din invändning till adressen nedan
            och beskriv gärna vilken behandling den gäller. Vi får då bara fortsätta om vi kan
            visa avgörande berättigade skäl som väger tyngre än dina intressen, rättigheter och
            friheter, eller om behandlingen behövs för att fastställa, utöva eller försvara
            rättsliga anspråk. Annars upphör vi med behandlingen av dina uppgifter, till exempel
            genom att radera dina feedbacksvar. Du får svar så snart som möjligt och senast inom
            en månad. Tiden kan i undantagsfall förlängas med två månader, och då får du veta
            varför.
          </p>
          <p>
            Vissa delar kan du dessutom styra själv: statistiken med ”Ändra val för statistik”,
            uteslutningarna med ”Ta bort uteslutningarna (återkalla samtycket)” och den sparade
            planen med ”Ny plan”. Att din IP-adress tas emot när en sida levereras
            går däremot inte att undvika medan du använder appen.
          </p>
        </Section>

        <Section title="Dina rättigheter och kontakt">
          <p>
            Mätt &amp; Billigt drivs av Elis Sylla Sundin som privatperson, inte av ett bolag.
            Elis Sylla Sundin är personuppgiftsansvarig för hanteringen av uppgifterna som
            beskrivs här. Med ”vi” på den här sidan menas Elis Sylla Sundin.
          </p>
          <p>
            Du kan när som helst ta tillbaka ditt samtycke till statistik eller till Uteslut
            ingredienser utan att det påverkar resten av appen. Statistiken är avsedd att inte kunna kopplas till dig som person, men om du vill
            veta mer, få tillgång till, rätta eller radera uppgifter, invända mot en behandling
            eller har frågor om integritet, hör av dig till{' '}
            <a
              href="mailto:kontakt.mattochbilligt@gmail.com"
              className="text-primary font-bold underline underline-offset-2 hover:text-primary-hover"
            >
              kontakt.mattochbilligt@gmail.com
            </a>
            .
          </p>
          <p>
            Du har också rätt att lämna klagomål till Integritetsskyddsmyndigheten (IMY).
          </p>
        </Section>
      </article>

      <SiteFooter widthClass="max-w-[660px]" />
    </main>
  )
}
