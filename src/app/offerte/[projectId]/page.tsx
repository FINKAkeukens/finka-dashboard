export const dynamic = 'force-dynamic'

import { Fragment, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { canAccessProject } from '@/lib/portal'
import { redirect, notFound } from 'next/navigation'
import { Customer, CustomerCostLine, Project, QUOTE_PAGE_ANCHORS, Quote, QuoteCustomerSection, QuotePageAnchor } from '@/lib/types'
import PrintButton from './PrintButton'
import DownloadButton from './DownloadButton'
import KeukenindelingPages from './KeukenindelingPages'
import { laadKeukenindelingVoorOfferte } from '@/lib/offerte-keukenindeling'
import { volledigeTekst } from '@/lib/offerte-kasten'

function formatPrice(n: number) {
  return new Intl.NumberFormat('nl-NL').format(Math.round(n))
}

// Kostenpagina: op de cent, zodat de losse regels precies optellen.
function formatPriceExact(n: number) {
  return new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Hoogte per gekozen foto-formaat bij een sectie ("Wat zit erin") — bewust
// alleen een hoogte, geen vaste breedte: de breedte volgt de eigen
// beeldverhouding van elke foto (objectFit: contain, geen bijsnijden). Zo
// hebben foto's met dezelfde maat altijd exact dezelfde hoogte en staan ze
// mooi op één lijn, ongeacht hun eigen verhouding. Iets groter dan het
// origineel (was 112/165/240) voor betere leesbaarheid zonder wit kader —
// bewust een bescheiden stap (eerdere poging van +130px per maat paste niet
// meer op 1 pagina, zie de imageWeight-berekening verderop die hiermee in
// verhouding moet blijven).
const SECTION_IMAGE_SIZES: Record<'klein' | 'medium' | 'groot', number> = {
  klein: 130,
  medium: 190,
  groot: 260,
}

// Vanaf dit aantal punten wordt een sectie in 2 kolommen naast elkaar gezet
// — anders past een lange lijst (bv. "Kasten" met 20+ punten) niet op de
// vaste paginahoogte en wordt het einde onzichtbaar afgesneden (overflow: hidden).
const SECTION_COLUMN_THRESHOLD = 8

// Hoeveel tekens er ongeveer op één regel passen (13px DM Sans): in de
// 2-koloms lay-out is een kolom ~300px breed, in één kolom ~650px. Een
// langere regel loopt door op een 2e regel en neemt dus 2× de hoogte in —
// zonder die correctie werd een sectie met veel lange regels te licht
// ingeschat, liep de pagina over en kwam er een lege pagina in de PDF.
const CHARS_PER_ROW = { columns: 48, single: 95 }

function lineRows(text: string, columns: boolean) {
  return Math.max(1, Math.ceil(text.length / (columns ? CHARS_PER_ROW.columns : CHARS_PER_ROW.single)))
}

// Gewicht van de tekstregels van een sectie in "regels van ~25px". Lange
// lijsten staan in 2 kolommen naast elkaar en wegen dus half.
function linesWeight(lines: { text: string }[]) {
  const columns = lines.length > SECTION_COLUMN_THRESHOLD
  const rows = lines.reduce((sum, l) => sum + lineRows(l.text, columns), 0)
  return columns ? Math.ceil(rows / 2) : rows
}

// Foto's wegen ongeveer als N tekstregels, afhankelijk van het gekozen
// formaat — geen exacte meting, maar voorkomt dat een fotosectie het
// regelbudget te optimistisch inschat. Meerdere foto's naast elkaar
// (imagePosition 'onder'/'boven') wegen zwaarder naarmate er meer zijn.
// Foto-only secties (geen tekst) renderen groot en krijgen vrijwel altijd
// hun eigen pagina.
function imagesWeight(section: QuoteCustomerSection, lineCount: number) {
  if (!section.images?.length) return 0
  if (lineCount === 0) return 10
  const n = section.images.length
  const basis = { klein: 5, medium: 7, groot: 10 }[section.imageSize ?? 'medium']
  // Foto's onder/boven de tekst staan in één rij en worden bij veel foto's
  // kleiner getoond (zie imageHeight verderop: ×0,8 vanaf 4, ×0,65 vanaf 6);
  // pas vanaf 9 foto's rekenen we op een tweede rij. Vroeger telde elke 3
  // foto's als een extra rij, waardoor een sectie als Apparatuur (7 regels +
  // 6 foto's) onnodig over twee pagina's werd verdeeld.
  if ((section.imagePosition ?? 'rechts') !== 'rechts') {
    const rij = Math.ceil(basis * (n > 5 ? 0.65 : n > 3 ? 0.8 : 1))
    return n > 8 ? rij * 2 : rij
  }
  return basis * Math.max(1, Math.ceil(n / 3))
}

// Beschikbare hoogte (px) voor een foto-only sectie ("Impressie" e.d.) — zie
// renderSectionGroup(). Twee vaste waarden i.p.v. steeds 420: de pagina met
// de "§ 02 · Specificaties"-kop erboven heeft merkbaar minder ruimte over
// dan een vervolgpagina zonder die kop. Bij een vaste waarde die op de
// kop-pagina net te groot was, viel het te veel af door overflow:hidden op
// de omringende flex-rij — vandaar deze twee, elk met een marge eronder t.o.v.
// de daadwerkelijk berekende beschikbare ruimte (167mm ≈ 631px pagina, min
// padding/kop/label — zie git-historie voor de berekening).
const PHOTO_ONLY_MAX_HEIGHT = { withHeading: 370, withoutHeading: 490 }

// Raster voor een foto-sectie: in hoeveel rijen (1–3) worden de foto's het
// grootst? Breedte = de pagina (297 mm ≈ 1122,5 px) min de marges (2 × 40),
// met wat speling: is een rij ook maar een halve pixel te breed, dan schuift
// de laatste foto door naar een extra rij die van de pagina valt. We rekenen
// met liggende foto's (3:2); staande passen dan ook. Geeft de maat van één vak.
const FOTO_GAP_X = 16
const FOTO_GAP_Y = 12
function fotoRaster(n: number, hoogte: number) {
  const breedte = 1122 - 80 - 12
  hoogte -= 12
  let beste = { w: breedte, h: hoogte, score: 0 }
  for (let rijen = 1; rijen <= Math.min(3, n); rijen++) {
    const kolommen = Math.ceil(n / rijen)
    const w = Math.floor((breedte - (kolommen - 1) * FOTO_GAP_X) / kolommen)
    const h = Math.floor((hoogte - (rijen - 1) * FOTO_GAP_Y) / rijen)
    const score = Math.min(w / 1.5, h)
    if (score > beste.score) beste = { w, h, score }
  }
  return beste
}

// De toelichting/vervolg-pagina heeft een vaste hoogte (167mm) — bij een
// korte tekst past dat ruim, maar een langere tekst (uitgebreide
// wijzigingslijst e.d.) heeft anders te veel regels nodig. Schaal
// lettergrootte en regelhoogte mee met de tekstlengte zodat elke lengte
// netjes op de pagina blijft passen. Drempels zijn geijkt op de bredere
// tekstkolom van de 2-koloms lay-out (TextIntroPage, kolom ~620px).
function introTextSizing(text: string) {
  const len = text.length
  if (len > 1400) return { heading: 36, body: 12, lineHeight: 1.5 }
  if (len > 900) return { heading: 42, body: 13, lineHeight: 1.55 }
  return { heading: 50, body: 14, lineHeight: 1.65 }
}

// Tekst tussen *sterretjes* wordt cursief, tekst tussen ==dubbele
// is-gelijk-tekens== wordt knalrood/vet getoond — een "markeerstift" die
// staff in elk tekstveld kan typen om zichzelf te herinneren dat iets nog
// niet af is. Bewust zo opvallend: dit moet opvallen als het per ongeluk
// blijft staan in een PDF die naar de klant gaat. Gedeeld door
// renderFormatted (kop, één regel/meerdere via <br>) en renderIntroBody
// (lopende tekst, met bullet-herkenning) en de "Wat zit erin"-regels.
function renderInline(text: string) {
  const nodes: ReactNode[] = []
  const regex = /\*(.+?)\*|==(.+?)==/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = regex.exec(text))) {
    if (match.index > lastIndex) nodes.push(<span key={key++}>{text.slice(lastIndex, match.index)}</span>)
    if (match[1] !== undefined) {
      nodes.push(<em key={key++}>{match[1]}</em>)
    } else if (match[2] !== undefined) {
      nodes.push(<mark key={key++} style={{ background: 'transparent', color: '#DC2626', fontWeight: 700 }}>{match[2]}</mark>)
    }
    lastIndex = regex.lastIndex
  }
  if (lastIndex < text.length) nodes.push(<span key={key++}>{text.slice(lastIndex)}</span>)
  return nodes
}

// Simpele opmaak in tekstvelden: tekst tussen *sterretjes* wordt cursief,
// een regeleinde (Enter) splitst de titel over meerdere regels.
function renderFormatted(text: string) {
  const lines = text.split('\n')
  return lines.map((line, li) => (
    <span key={li}>
      {renderInline(line)}
      {li < lines.length - 1 && <br />}
    </span>
  ))
}

// Introtekst/vervolgtekst: regels die beginnen met "- ", "* " of "• " worden
// als bullet-lijst getoond (zelfde goudkleurige streepje als de "Wat zit
// erin"-secties) i.p.v. als kale tekst met een letterlijk streepje/sterretje
// ervoor — dat was precies het probleem, opsommingstekens kwamen niet
// herkenbaar over.
function renderIntroBody(text: string) {
  const lines = text.split('\n')
  return lines.map((line, li) => {
    const bullet = line.match(/^\s*[-*•]\s+(.*)/)
    if (bullet) {
      return (
        <div key={li} style={{ display: 'flex', gap: 8, padding: '2px 0' }}>
          <span style={{ color: '#C9A96E', flexShrink: 0 }}>—</span>
          <span>{renderInline(bullet[1])}</span>
        </div>
      )
    }
    if (line.trim() === '') return <div key={li} style={{ height: '0.6em' }} />
    return <div key={li}>{renderInline(line)}</div>
  })
}

// Losse disclaimer-tekst onderaan een pagina — zelfde lichtgrijs als de
// sectielabels (§ 01 · Toelichting etc., #9B9591), cursief via *sterretjes*
// en de ==markeerstift== werken hier ook (renderInline). Elke `.page` heeft
// al position:relative, dus dit plakt gewoon onderaan diezelfde pagina.
function DisclaimerFooter({ text }: { text?: string | null }) {
  if (!text) return null
  return (
    <div style={{ position: 'absolute', left: 40, right: 40, bottom: 20, fontSize: 9, lineHeight: 1.5, color: '#9B9591' }}>
      {renderInline(text)}
    </div>
  )
}

// Gedeelde 2-koloms pagina voor § 01 Toelichting en § 04 Vervolg: label +
// kop links in een smalle kolom, lopende tekst rechts in een bredere kolom
// — zelfde stijl als de Nick & Floor-referentie. Bewust bovenaan uitgelijnd
// (niet verticaal gecentreerd): bij een korte tekst laat dat alleen onderin
// ruimte over i.p.v. een klein blokje midden op een verder lege pagina.
function TextIntroPage({ sectionLabel, heading, body, disclaimer }: { sectionLabel: string; heading: ReactNode; body?: string | null; disclaimer?: string | null }) {
  const sizing = body ? introTextSizing(body) : { heading: 50, body: 14, lineHeight: 1.65 }
  return (
    <div className="page" style={{ padding: '80px 56px 48px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 56 }}>
        <div>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 10 }}>
            {sectionLabel}
          </div>
          <h2 className="serif" style={{ fontSize: sizing.heading, fontWeight: 500, lineHeight: 1.05, color: '#1C1B19' }}>
            {heading}
          </h2>
        </div>
        {body && (
          <div style={{ fontSize: sizing.body, lineHeight: sizing.lineHeight, color: '#3d3a37', maxWidth: 640 }}>
            {renderIntroBody(body)}
          </div>
        )}
      </div>
      <DisclaimerFooter text={disclaimer} />
    </div>
  )
}

export default async function OffertePreviewPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: project } = await supabase
    .from('finka_projects')
    .select('*, customer:finka_customers(*)')
    .eq('id', projectId)
    .single() as { data: (Project & { customer: Customer }) | null }

  if (!project) notFound()
  if (!(await canAccessProject(project.customer?.id))) notFound()

  const { data: quote } = await supabase
    .from('finka_quotes')
    .select('*')
    .eq('project_id', projectId)
    .is('archived_at', null)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle() as { data: Quote | null }

  if (!quote) redirect(`/projecten/${projectId}?tab=offerte`)

  const c = project.customer
  const sections = (quote.customer_sections ?? []) as QuoteCustomerSection[]
  // Regels gekoppeld aan posten uit het kostenoverzicht opnieuw uitrekenen
  // (kostprijs + marge, excl. BTW): de Configurator kan cost_breakdown
  // bijwerken zonder dat de offerte daarna nog opgeslagen is.
  const costLines = ((quote.customer_cost_lines ?? []) as CustomerCostLine[]).map((l) =>
    l.excl_btw && l.keys?.length
      ? {
          ...l,
          amount: Math.round(
            (quote.cost_breakdown ?? [])
              .filter((r) => l.keys!.includes(r.key))
              .reduce((sum, r) => sum + (Number(r.werkelijke_kosten) || 0) * (1 + (Number(r.marge_percentage) || 0) / 100), 0) * 100
          ) / 100,
        }
      : l
  )
  // Sectie Kasten als keukenindeling (plattegrond + kaartjes): alleen laden
  // als een sectie daarom vraagt.
  const keukenindeling = sections.some((s) => s.category === 'kasten' && s.weergave === 'keukenindeling')
    ? await laadKeukenindelingVoorOfferte(projectId)
    : null
  const pageDisclaimers = quote.page_disclaimers ?? {}
  // Voorpagina-afbeelding komt uit de gekozen bibliotheekfoto — renders en de
  // tekening zijn bedoeld voor latere pagina's, niet voor de voorpagina.
  const heroImage = quote.cover_image_url ?? quote.standaard_afbeeldingen?.[0] ?? null
  const remainingRenders = quote.render_urls ?? []
  const price = quote.customer_price ?? quote.total_price
  // Kortingen zijn al van `price` afgetrokken (zie QuoteEditor) — hier alleen
  // nog per regel met omschrijving tonen.
  const discounts = (quote.discounts ?? []).filter((d) => d.amount > 0)
  const discountTotal = discounts.reduce((s, d) => s + d.amount, 0)
  // Kostenregels zijn excl. BTW (BTW onderaan erbij); oudere offertes
  // hebben nog regels incl. BTW, die tonen we zoals ze waren.
  const costExclBtw = costLines.length > 0 && costLines.every((l) => l.excl_btw)
  const costSubtotal = Math.round(costLines.reduce((s, l) => s + (Number(l.amount) || 0), 0) * 100) / 100
  const costBtw = costExclBtw ? Math.round(costSubtotal * (quote.btw_percentage ?? 21)) / 100 : 0

  // Secties gegroepeerd op anchor (welk vast blok ze voorafgaan — zie
  // QuotePageAnchor in types.ts en de "Vóór: ..."-keuze in QuoteEditor.tsx).
  // Onderlinge volgorde binnen een groep = customer_sections array-volgorde
  // (moveSection in de editor), ongewijzigd t.o.v. voorheen. Secties zonder
  // (oudere) of ongeldige anchor vallen terug op 'kosten' — dat reproduceert
  // exact het gedrag van vóór deze functie (alles samen ná Toelichting, vóór
  // Kosten).
  const sectionsByAnchor = new Map<QuotePageAnchor, QuoteCustomerSection[]>()
  for (const key of QUOTE_PAGE_ANCHORS) sectionsByAnchor.set(key, [])
  for (const s of sections) {
    const anchor = s.anchor && (QUOTE_PAGE_ANCHORS as readonly string[]).includes(s.anchor) ? s.anchor : 'kosten'
    sectionsByAnchor.get(anchor)!.push(s)
  }

  // De "§ 02 · Specificaties / Wat zit erin"-kop verschijnt maar één keer:
  // op de eerst-gerenderde pagina met sectie-inhoud, waar in de volgorde
  // die groep ook terechtkomt. Bepaalt ook of PHOTO_ONLY_MAX_HEIGHT.withHeading
  // of .withoutHeading geldt voor een foto-only sectie op die specifieke pagina.
  const headingState = { shown: false }

  // Rendert één anchor-groep secties als 1+ fysieke pagina's — zelfde
  // regelbudget-verdeling als voorheen (§ 02 Wat zit erin), nu herbruikbaar
  // per groep i.p.v. één keer over de hele sections-array. Een sectie met
  // heel veel punten wordt eerst opgeknipt in stukken die wél op één pagina
  // passen (18 regels in 2 kolommen ≈ 9 rijen). Passen twee stukken samen op
  // één pagina, dan worden ze verderop weer samengevoegd tot één blok.
  function renderSectionGroup(groupSections: QuoteCustomerSection[], anchorKey: string) {
    // sourceKey/chunkIndex houden bij welke stukken bij dezelfde sectie horen.
    // Het "(vervolg)"-label wordt pas ná de paginaverdeling bepaald: stukken
    // die op één pagina eindigen worden weer samengevoegd, dus dan is er geen
    // vervolg (zie mergedPages hieronder).
    type ChunkedSection = QuoteCustomerSection & { sourceKey: number; chunkIndex: number }
    // Budget in "regels" van ~25px: een tekstregel is 13px × lineHeight 1.5
    // plus 3px padding boven/onder. De pagina is 167mm ≈ 631px hoog; op een
    // vervolgpagina blijft na de padding (32+32) ~567px over ≈ 22 regels, en
    // op de pagina met de "Wat zit erin"-kop (64+32 padding + label + titel)
    // ~460px ≈ 18. Hieronder bewust iets lager dan die theoretische max, als
    // marge tegen afwijkende regelhoogtes — anders valt het einde van een
    // sectie buiten de vaste paginahoogte (overflow: hidden) en is het in de
    // PDF onzichtbaar. De ~31px witruimte + scheidingslijn per sectie zit in
    // de "+1" van sectionWeight hieronder.
    const LINE_BUDGET_WITH_HEADING = 16
    const LINE_BUDGET = 20
    // Alleen de eerste pagina van de eerste groep krijgt de kop (en dus minder
    // ruimte) — zie headingState / showHeading verderop.
    const firstPageHasHeading = !headingState.shown

    // Knipt de regels van een lange sectie in stukken die elk op één pagina
    // passen. Op gewicht (lange regels tellen dubbel) i.p.v. een vast aantal
    // regels, en het eerste stuk houdt ruimte over voor de foto's van de
    // sectie — die staan alleen bij dat eerste stuk.
    function chunkLines(s: QuoteCustomerSection) {
      const chunks: QuoteCustomerSection['lines'][] = []
      let current: QuoteCustomerSection['lines'] = []
      for (const line of s.lines) {
        // Eerste stuk: minder ruimte als de "Wat zit erin"-kop er nog boven
        // moet, en ruimte voor de foto's van de sectie.
        const budget = chunks.length === 0
          ? (firstPageHasHeading ? LINE_BUDGET_WITH_HEADING : LINE_BUDGET) - imagesWeight(s, s.lines.length) - 1
          : LINE_BUDGET - 1
        if (current.length && linesWeight([...current, line]) > Math.max(2, budget)) {
          chunks.push(current)
          current = []
        }
        current.push(line)
      }
      if (current.length) chunks.push(current)
      return chunks
    }

    const visibleSections: ChunkedSection[] = groupSections
      // Regels die in de keukenindeling-editor gesplitst zijn weer als één tekst.
      .map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, text: volledigeTekst(l) })).filter((l) => l.included && l.text.trim()) }))
      .filter((s) => s.lines.length > 0 || (s.images && s.images.length > 0))
      .flatMap((s, sourceKey) => {
        const lineChunks = chunkLines(s)
        if (lineChunks.length <= 1) return [{ ...s, sourceKey, chunkIndex: 0 }]
        return lineChunks.map((lines, chunkIndex) => ({ ...s, lines, images: chunkIndex === 0 ? s.images : [], sourceKey, chunkIndex }))
      })

    if (!visibleSections.length) return null

    const sectionPages: typeof visibleSections[] = []
    let current: typeof visibleSections = []
    let weight = 0
    // Een sfeerbeeld-sectie (alleen foto's) rendert groot en gecentreerd over
    // de volle pagina. Die hield voorheen vanzelf zijn eigen pagina doordat
    // imageWeight 10 vrijwel het hele budget opsnoepte; met het ruimere budget
    // hierboven gaat dat niet meer op, dus zetten we dat nu expliciet.
    let lastWasPhotoOnly = false
    for (const section of visibleSections) {
      // Zie linesWeight/imagesWeight bovenaan: lange regels tellen dubbel,
      // lijsten in 2 kolommen half, foto's naar formaat en aantal.
      const lineWeight = linesWeight(section.lines)
      const imageWeight = imagesWeight(section, section.lines.length)
      const sectionWeight = lineWeight + imageWeight + 1
      const budget = sectionPages.length === 0 && firstPageHasHeading ? LINE_BUDGET_WITH_HEADING : LINE_BUDGET
      const isPhotoOnly = section.lines.length === 0 && !!section.images?.length
      if (current.length && (isPhotoOnly || lastWasPhotoOnly || weight + sectionWeight > budget)) {
        sectionPages.push(current)
        current = []
        weight = 0
      }
      current.push(section)
      weight += sectionWeight
      lastWasPhotoOnly = isPhotoOnly
    }
    if (current.length) sectionPages.push(current)

    // Stukken van dezelfde sectie die op één pagina terechtkomen weer
    // samenvoegen — anders staat er "Kasten" met direct eronder "Kasten
    // (vervolg)" op diezelfde pagina. Alleen een stuk dat daadwerkelijk op een
    // nieuwe pagina begint houdt het "(vervolg)"-label. Samenvoegen kost nooit
    // extra ruimte: de sectie-overhead (+1) valt weg en één lijst van N regels
    // verdeelt zich efficiënter over de 2 kolommen dan twee losse lijsten.
    const mergedPages = sectionPages.map((pageSections) => {
      const merged: ChunkedSection[] = []
      for (const section of pageSections) {
        const previous = merged[merged.length - 1]
        if (previous && previous.sourceKey === section.sourceKey) {
          previous.lines = [...previous.lines, ...section.lines]
          continue
        }
        merged.push({
          ...section,
          title: section.chunkIndex > 0 ? `${section.title} (vervolg)` : section.title,
        })
      }
      return merged
    })

    return mergedPages.map((pageSections, pageIdx) => {
      const showHeading = !headingState.shown
      if (showHeading) headingState.shown = true
      const photoMaxHeight = showHeading ? PHOTO_ONLY_MAX_HEIGHT.withHeading : PHOTO_ONLY_MAX_HEIGHT.withoutHeading

      return (
        <div
          key={`${anchorKey}-${pageIdx}`}
          className="page"
          style={{ padding: showHeading ? '64px 40px 32px' : '32px 40px', display: 'flex', flexDirection: 'column', overflow: 'visible' }}
        >
          {showHeading && (
            <>
              <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 6 }}>
                § 02 · Specificaties
              </div>
              <h2 className="serif" style={{ fontSize: 42, fontWeight: 500, lineHeight: 1, color: '#1C1B19', marginBottom: 14 }}>
                Wat zit erin.
              </h2>
            </>
          )}
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {pageSections.map((section, sIdx) => {
              // Geen opgeslagen keuze (oudere secties) valt terug op
              // 'rechts' — 'onder' gaf bij een enkele foto een uitgerekt,
              // dun bannetje onder een korte regel tekst.
              const imagePosition = section.imagePosition ?? 'rechts'
              const useColumns = section.lines.length > SECTION_COLUMN_THRESHOLD
              const linesBlock = (
                <div style={useColumns ? { columnCount: 2, columnGap: 24 } : undefined}>
                  {section.lines.map((line, lIdx) => (
                    <div key={lIdx} style={{ fontSize: 13, color: '#1C1B19', lineHeight: 1.5, display: 'flex', gap: 8, padding: '3px 0', breakInside: 'avoid' }}>
                      <span style={{ color: '#C9A96E', flexShrink: 0 }}>—</span>
                      <span>{renderInline(line.text)}</span>
                    </div>
                  ))}
                </div>
              )
              const baseImageHeight = SECTION_IMAGE_SIZES[section.imageSize ?? 'medium']
              // Bij een rij met meerdere foto's naast elkaar ('onder'/'boven')
              // passen er bij het volle formaat vaak maar 2-3 op één rij —
              // de rest wrapte naar een 2e rij, waardoor de sectie hoger
              // werd dan de pagina toeliet (onzichtbaar bij scrollen op
              // scherm, maar een blanco pagina in de PDF-export, zie
              // imageCountFactor hierboven). Bij meer dan 3 foto's daarom
              // kleiner tonen zodat ze in de praktijk op één rij blijven.
              const imageCount = section.images?.length ?? 0
              const imageHeight = imagePosition !== 'rechts' && imageCount > 5 ? Math.round(baseImageHeight * 0.65)
                : imagePosition !== 'rechts' && imageCount > 3 ? Math.round(baseImageHeight * 0.8)
                : baseImageHeight
              const imagesBlock = section.images && section.images.length > 0 && (
                <div style={{
                  display: 'flex',
                  flexDirection: imagePosition === 'rechts' ? 'column' : 'row',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap', gap: 10, flexShrink: 0,
                  // Vangnet: ook als de schatting hierboven een keer niet
                  // klopt (bv. ongebruikelijke beeldverhoudingen), mag dit
                  // blok nooit meer dan ~2 rijen hoog worden — anders loopt
                  // de sectie door onder de volgende (ondoorzichtige) pagina
                  // en levert dat in de PDF een lege pagina op.
                  maxHeight: imagePosition === 'rechts' ? undefined : imageHeight * 2 + 10,
                  overflow: imagePosition === 'rechts' ? undefined : 'hidden',
                }}>
                  {section.images.map((url, i) => (
                    <div key={i} style={{ height: imageHeight, overflow: 'hidden', flexShrink: 0 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="Sfeerfoto" style={{ height: '100%', width: 'auto', objectFit: 'contain', display: 'block', ...(section.zonderWit ? { mixBlendMode: 'multiply' } : { borderRadius: 10 }) }} />
                    </div>
                  ))}
                </div>
              )

              // Een sectie met alleen een foto (geen enkele tekstregel) is
              // bedoeld als sfeerbeeld, niet als specificatie — die krijgt
              // daarom geen label-kolom en géén vast thumbnail-formaat,
              // maar wordt groot en gecentreerd op de pagina getoond.
              const isPhotoOnly = section.lines.length === 0 && section.images && section.images.length > 0
              if (isPhotoOnly) {
                // Vult de rest van de pagina (flex: 1 op deze sectie binnen
                // de flex-column wrapper hierboven) en centreert de foto
                // zowel horizontaal als verticaal over die hele ruimte,
                // i.p.v. bovenaan de content-flow te blijven hangen.
                return (
                  <div key={sIdx} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '15px 0', borderTop: '1px solid #E6E2D9' }}>
                    <div style={{ fontSize: 11, letterSpacing: '0.1em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 12, flexShrink: 0 }}>
                      {renderInline(section.title)}
                    </div>
                    {/* maxHeight als vaste px-waarde i.p.v. height:100% — een
                       percentage-hoogte op een flex-kind met
                       alignItems:'center' (niet 'stretch') kan niet
                       resolven omdat de omringende box zelf geen
                       vastgelegde hoogte heeft, en viel dan terug op de
                       volledige natuurlijke afbeeldingsgrootte (vandaar de
                       enorme overloop). Een harde px-waarde kan dat
                       probleem niet hebben — zie PHOTO_ONLY_MAX_HEIGHT
                       hierboven voor waarom dit er twee zijn i.p.v. één. */}
                    {/* Foto's zo groot mogelijk: in 1, 2 of 3 rijen, wat de
                       grootste foto's geeft (fotoRaster). Elke foto krijgt een
                       vak met vaste px-maten, zodat er nooit een extra rij
                       ontstaat die door overflow:hidden wegvalt. */}
                    {(() => {
                      const r = fotoRaster(section.images!.length, photoMaxHeight)
                      return (
                        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', columnGap: FOTO_GAP_X, rowGap: FOTO_GAP_Y, overflow: 'hidden' }}>
                          {section.images!.map((url, i) => (
                            <div key={i} style={{ width: r.w, height: r.h, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={section.title}
                                style={{
                                  maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block',
                                  ...(section.zonderWit ? { mixBlendMode: 'multiply' } : { borderRadius: 10 }),
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      )
                    })()}
                    {section.disclaimer && (
                      <div style={{ flexShrink: 0, fontSize: 9, lineHeight: 1.5, color: '#9B9591', marginTop: 8 }}>
                        {renderInline(section.disclaimer)}
                      </div>
                    )}
                  </div>
                )
              }

              return (
                <div key={sIdx} style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: 24, padding: '15px 0', borderTop: '1px solid #E6E2D9' }}>
                  <div style={{ fontSize: 11, letterSpacing: '0.1em', color: '#9B9591', textTransform: 'uppercase' }}>
                    {renderInline(section.title)}
                  </div>
                  {imagePosition === 'rechts' ? (
                    <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>{linesBlock}</div>
                      {imagesBlock}
                    </div>
                  ) : imagePosition === 'boven' ? (
                    <div>
                      {imagesBlock && <div style={{ marginBottom: section.lines.length ? 10 : 0 }}>{imagesBlock}</div>}
                      {linesBlock}
                    </div>
                  ) : (
                    <div>
                      {linesBlock}
                      {imagesBlock && <div style={{ marginTop: section.lines.length ? 10 : 0 }}>{imagesBlock}</div>}
                    </div>
                  )}
                  {section.disclaimer && (
                    <div style={{ gridColumn: '1 / -1', fontSize: 9, lineHeight: 1.5, color: '#9B9591', marginTop: 4 }}>
                      {renderInline(section.disclaimer)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )
    })
  }

  // Als renderSectionGroup, maar een sectie Kasten met weergave
  // "keukenindeling" krijgt eigen pagina's (KeukenindelingPages); de
  // secties ervoor en erna lopen gewoon via renderSectionGroup. Foto's bij
  // zo'n sectie komen daarna als fotopagina.
  function renderGroup(groupSections: QuoteCustomerSection[], anchorKey: string) {
    const out: ReactNode[] = []
    let run: QuoteCustomerSection[] = []
    const flush = () => {
      if (run.length) out.push(<Fragment key={`${anchorKey}-${out.length}`}>{renderSectionGroup(run, `${anchorKey}-${out.length}`)}</Fragment>)
      run = []
    }
    for (const s of groupSections) {
      if (s.category === 'kasten' && s.weergave === 'keukenindeling' && keukenindeling) {
        flush()
        const showHeading = !headingState.shown
        headingState.shown = true
        out.push(
          <KeukenindelingPages key={`${anchorKey}-${out.length}`} ki={keukenindeling} section={s} showHeading={showHeading} pageKey={`${anchorKey}-ki-${out.length}`} renderInline={renderInline} />
        )
        if (s.images?.length) run.push({ ...s, lines: [], disclaimer: undefined })
      } else {
        run.push(s)
      }
    }
    flush()
    return out
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300;1,400&family=DM+Sans:wght@300;400;500&display=swap');

        * { box-sizing: border-box; margin: 0; padding: 0; }

        body {
          font-family: 'DM Sans', sans-serif;
          background: #fff;
          color: #1C1B19;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .page {
          width: 297mm;
          height: 167mm;
          position: relative;
          overflow: hidden;
          background: #E6E2D9;
        }

        /* page-break-after alleen tussen pagina's, niet ná de laatste — anders
           voegt de print-engine een extra lege pagina toe aan het einde van de PDF. */
        .page:not(:last-child) {
          page-break-after: always;
          break-after: page;
        }

        .serif { font-family: 'Cormorant Garamond', serif; }

        @media print {
          @page { size: 297mm 167mm; margin: 0; }
          .no-print { display: none !important; }
          .page { width: 100%; height: 167mm; }
          .page:not(:last-child) { page-break-after: always; break-after: page; }
        }

        @media screen {
          body { background: #e5e5e5; }
          .pages { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 24px 0 48px; }
          .page { box-shadow: 0 2px 16px rgba(0,0,0,0.12); }
        }
      `}</style>

      <div className="no-print fixed top-0 left-0 right-0 z-50 bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <a href={`/projecten/${projectId}?tab=offerte`} className="text-sm text-gray-500 hover:text-gray-800">
          ← Terug naar editor
        </a>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500">
            {c.first_name} {c.last_name} — {project.title}
          </span>
          {quote.include_aansluitschema_bijlage && (
            <a
              href={`/aansluitschema/${projectId}`}
              className="px-5 py-2.5 border border-[#DDD8D2] text-gray-700 text-sm rounded-lg hover:bg-[#F7F5F2] transition-colors"
            >
              Bijlage: Aansluitschema →
            </a>
          )}
          <DownloadButton projectId={projectId} includeAansluitschemaBijlage={quote.include_aansluitschema_bijlage} />
          <PrintButton />
        </div>
      </div>
      <div className="no-print" style={{ height: 57 }} />

      <div className="pages">

        {/* ─── Pagina 1: Voorpagina — altijd absoluut eerst, geen anchor ─── */}
        <div className="page" style={{ display: 'flex', flexDirection: 'column' }}>
          {/* Header, los boven de foto */}
          <div style={{
            flexShrink: 0, background: '#EAE6DD', padding: '14px 32px',
            display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center',
          }}>
            <span style={{ fontSize: 9, letterSpacing: '0.15em', color: '#6B6560', textTransform: 'uppercase', justifySelf: 'start' }}>
              {quote.customer_document_label} · {c.city || `${c.first_name} ${c.last_name}`}
            </span>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 15, fontWeight: 400, letterSpacing: '0.06em', color: '#1C1B19' }}>FINKA</div>
              <div style={{ fontSize: 7, letterSpacing: '0.25em', color: '#9B9591', marginTop: 1 }}>keukens</div>
            </div>
            <span style={{ fontSize: 9, letterSpacing: '0.1em', color: '#6B6560', textTransform: 'uppercase', justifySelf: 'end' }}>
              {formatDate(new Date().toISOString())}
            </span>
          </div>

          {/* Beeld met titel + prijs erover */}
          <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
            {heroImage && (
              <div style={{ position: 'absolute', inset: 0 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={heroImage} alt="Render" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(20,19,17,0.7), rgba(20,19,17,0.05) 55%)' }} />
              </div>
            )}

            <div style={{
              position: 'absolute', left: 0, right: 0, bottom: '14%', padding: '0 32px',
              display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 24,
              color: heroImage ? '#FAF8F5' : '#1C1B19',
            }}>
              <div style={{ maxWidth: '68%' }}>
                <div style={{ fontSize: 9, letterSpacing: '0.15em', textTransform: 'uppercase', opacity: 0.85, marginBottom: 6 }}>
                  {quote.customer_document_label} · voor {c.first_name} {c.last_name}
                </div>
                {quote.customer_headline && (
                  <h1 className="serif" style={{ fontSize: 56, fontWeight: 600, lineHeight: 1.02, letterSpacing: '-0.01em' }}>
                    {renderFormatted(quote.customer_headline)}
                  </h1>
                )}
                {quote.customer_subtitle && (
                  <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 14, maxWidth: 420, opacity: 0.95 }}>
                    {renderInline(quote.customer_subtitle)}
                  </p>
                )}
              </div>

              {price != null && (
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 9, letterSpacing: '0.15em', opacity: 0.85, textTransform: 'uppercase' }}>{quote.customer_document_label}</div>
                  <div className="serif" style={{ fontSize: 32, fontWeight: 400, lineHeight: 1.15 }}>€{formatPrice(price)}</div>
                  <div style={{ fontSize: 9, opacity: 0.75, textTransform: 'uppercase', letterSpacing: '0.1em' }}>incl. BTW</div>
                </div>
              )}
            </div>
            {/* Zelfde grijstint als DisclaimerFooter elders, maar via opacity
               i.p.v. #9B9591 vast — deze pagina staat over een foto en kan
               zowel licht als donker zijn (zie color hierboven). */}
            {quote.page_disclaimers?.voorpagina && (
              <div style={{
                position: 'absolute', left: 32, right: 32, bottom: 16, fontSize: 9, lineHeight: 1.5,
                color: heroImage ? '#FAF8F5' : '#1C1B19', opacity: 0.6,
              }}>
                {renderInline(quote.page_disclaimers.voorpagina)}
              </div>
            )}
          </div>
        </div>

        {/* ─── Secties vóór Toelichting (bv. een sfeerbeeld meteen na de voorpagina) ─── */}
        {renderGroup(sectionsByAnchor.get('toelichting')!, 'toelichting')}

        {/* ─── Pagina 2: Toelichting ─── */}
        {quote.customer_intro_text && (
          <TextIntroPage sectionLabel="§ 01 · Toelichting" heading={<>Hi {c.first_name},</>} body={quote.customer_intro_text} disclaimer={quote.page_disclaimers?.toelichting} />
        )}

        {/* ─── Secties vóór Kosten (standaard: hier komen "Wat zit erin"-secties zonder expliciete keuze terecht) ─── */}
        {renderGroup(sectionsByAnchor.get('kosten')!, 'kosten')}

        {/* ─── Kosten (optioneel, alleen als staff dit expliciet heeft ingevuld) ─── */}
        {costLines.length > 0 && (
          <div className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column' }}>
            <h2 className="serif" style={{ fontSize: 40, fontWeight: 550, lineHeight: 1, color: '#1C1B19', marginBottom: 24 }}>
              Kosten.
            </h2>
            {/* Volle paginabreedte, zodat het blok gelijke marges links en
                rechts heeft. Brede labelkolom schuift de omschrijvingen naar
                rechts; bedragen in een vaste kolom tegen de rechtermarge,
                subtotaal/BTW/totaal als blok rechts eronder. */}
            <div>
              <div style={{ borderTop: '1px solid #E6E2D9' }}>
                {costLines.map((line, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '300px 1fr 130px', columnGap: 24, padding: '14px 0', borderBottom: '1px solid #E6E2D9', alignItems: 'baseline' }}>
                    <div style={{ fontSize: 10, letterSpacing: '0.1em', color: '#9B9591', textTransform: 'uppercase' }}>{renderInline(line.label)}</div>
                    <div style={{ fontSize: 12, color: '#1C1B19' }}>{renderInline(line.description)}</div>
                    <div style={{ fontSize: 13, color: '#1C1B19', textAlign: 'right' }}>€ {formatPriceExact(line.amount)}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginLeft: 'auto', width: 340, paddingTop: 10 }}>
                {costExclBtw && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 16, padding: '4px 0' }}>
                      <div style={{ fontSize: 12, color: '#6B6560' }}>Subtotaal excl. BTW</div>
                      <div style={{ fontSize: 13, color: '#1C1B19', textAlign: 'right' }}>€ {formatPriceExact(costSubtotal)}</div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 16, padding: '4px 0' }}>
                      <div style={{ fontSize: 12, color: '#6B6560' }}>BTW {quote.btw_percentage}%</div>
                      <div style={{ fontSize: 13, color: '#1C1B19', textAlign: 'right' }}>€ {formatPriceExact(costBtw)}</div>
                    </div>
                  </>
                )}
                {discounts.map((d, i) => (
                  <div key={`korting-${i}`} style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 16, padding: '4px 0' }}>
                    <div style={{ fontSize: 12, color: '#6B6560' }}>Korting{d.description ? <> — {renderInline(d.description)}</> : null}</div>
                    <div style={{ fontSize: 13, color: '#1C1B19', textAlign: 'right' }}>− € {formatPriceExact(d.amount)}</div>
                  </div>
                ))}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 16, padding: '10px 0 0', marginTop: 6, borderTop: '1px solid #1C1B19', alignItems: 'baseline' }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', color: '#1C1B19', textTransform: 'uppercase', fontWeight: 600 }}>Totaal incl. BTW</div>
                  <div style={{ fontSize: 14, color: '#1C1B19', fontWeight: 600, textAlign: 'right' }}>€ {formatPriceExact(costSubtotal + costBtw - discountTotal)}</div>
                </div>
              </div>
            </div>
            <DisclaimerFooter text={pageDisclaimers.kosten} />
          </div>
        )}

        {/* ─── Secties vóór Aansluitingen ─── */}
        {renderGroup(sectionsByAnchor.get('aansluitingen')!, 'aansluitingen')}

        {/* ─── Secties vóór Prijspagina ─── */}
        {renderGroup(sectionsByAnchor.get('prijs')!, 'prijs')}

        {/* ─── Prijspagina ─── */}
        {price != null && (
          <div className="page" style={{ background: '#1C1B19', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontSize: 9, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 12 }}>
              Totale {quote.customer_document_label.toLowerCase()} — incl. BTW
            </div>
            <div className="serif" style={{ fontSize: 56, fontWeight: 300, color: '#FAF8F5', lineHeight: 1, letterSpacing: '-0.02em' }}>
              €{formatPrice(price)}
            </div>
            {discounts.length > 0 && (
              <div style={{ marginTop: 18, fontSize: 11, color: '#9B9591', textAlign: 'center', lineHeight: 1.7 }}>
                {discounts.map((d, i) => (
                  <div key={i}>
                    Inclusief {renderInline(d.description)} <span style={{ color: '#FAF8F5' }}>− €{formatPrice(d.amount)}</span>
                  </div>
                ))}
              </div>
            )}
            {quote.customer_disclaimer_text && (
              <div style={{ marginTop: 22, fontSize: 11, color: '#9B9591', textAlign: 'center', maxWidth: 340, lineHeight: 1.6 }}>
                {renderInline(quote.customer_disclaimer_text)}
              </div>
            )}
          </div>
        )}

        {/* ─── Secties vóór Tekening ─── */}
        {renderGroup(sectionsByAnchor.get('tekening')!, 'tekening')}

        {/* ─── Tekening / renders ─── */}
        {(() => {
          const ontwerpImages = [
            ...(quote.plattegrond_url ? [{ url: quote.plattegrond_url, alt: 'Plattegrond' }] : []),
            ...remainingRenders.map((url, i) => ({ url, alt: `Render ${i + 1}` })),
          ]
          if (!ontwerpImages.length) return null

          // Max 3 per pagina, altijd naast elkaar in 1 rij (nooit 2x2) — bij
          // tekeningen moeten maten/getallen leesbaar blijven, en die worden
          // te klein in een grid met meer rijen. Extra foto's krijgen
          // automatisch een vervolgpagina i.p.v. alles op één pagina te proppen.
          const MAX_PER_PAGE = 3
          const imagePages: typeof ontwerpImages[] = []
          for (let i = 0; i < ontwerpImages.length; i += MAX_PER_PAGE) {
            imagePages.push(ontwerpImages.slice(i, i + MAX_PER_PAGE))
          }

          return imagePages.map((pageImages, pageIdx) => {
            const columns = pageImages.length
            return (
              <div key={pageIdx} className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {pageIdx === 0 && (
                  <div style={{ flexShrink: 0 }}>
                    <div style={{ fontSize: 9, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 5 }}>
                      § 03 · Tekening
                    </div>
                    <h2 className="serif" style={{ fontSize: 36, fontWeight: 500, lineHeight: 1, color: '#1C1B19' }}>
                      Ontwerp
                    </h2>
                  </div>
                )}

                {/* Altijd 1 rij naast elkaar (max 3 per pagina, zie MAX_PER_PAGE
                   hierboven) — geen 2x2 grid meer, dat maakte maten/getallen op
                   tekeningen onleesbaar klein. Geen kader/achtergrondkleur —
                   volledig zichtbare (contain) foto, lege ruimte smelt samen met
                   de paginakleur. De witte canvas-achtergrond van een plattegrond
                   wordt al bij het uploaden transparant gemaakt (zie
                   removeWhiteBackground in QuoteEditor.tsx). */}
                <div style={{
                  flex: 1, minHeight: 0,
                  display: 'grid',
                  gridTemplateColumns: `repeat(${columns}, 1fr)`,
                  gridAutoRows: '1fr',
                  gap: 12,
                }}>
                  {pageImages.map((img, i) => (
                    // width/height:100% + objectFit:contain liet de ronde hoeken
                    // op de rand van de (te grote, onzichtbare) box vallen i.p.v.
                    // op de zichtbare foto zelf, zodra de beeldverhouding niet
                    // precies bij het grid-vak paste — vandaar dat het leek alsof
                    // er niets veranderde. maxWidth/maxHeight + width/height:auto
                    // laat de afbeelding exact zo groot renderen als zijn eigen
                    // zichtbare inhoud, gecentreerd via flex, zodat borderRadius
                    // altijd precies op de rand van de foto zelf zit.
                    <div key={i} style={{ minHeight: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.url} alt={img.alt} style={{ maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block', borderRadius: 10 }} />
                    </div>
                  ))}
                </div>
                {/* Als normale flow-regel i.p.v. absoluut gepositioneerd
                   (zoals DisclaimerFooter elders) — de foto-grid hierboven
                   vult al de volledige resterende hoogte, dus een overlay
                   zou over de onderste rij foto's heen vallen. */}
                {pageIdx === imagePages.length - 1 && pageDisclaimers.ontwerp && (
                  <div style={{ flexShrink: 0, fontSize: 9, lineHeight: 1.5, color: '#9B9591' }}>
                    {renderInline(pageDisclaimers.ontwerp)}
                  </div>
                )}
              </div>
            )
          })
        })()}

        {/* ─── Secties vóór Vervolg ─── */}
        {renderGroup(sectionsByAnchor.get('vervolg')!, 'vervolg')}

        {/* ─── Vervolg — eigen pagina, zelfde stijl als § 01 Toelichting ─── */}
        {quote.customer_closing_heading && (
          <TextIntroPage sectionLabel="§ 04 · Vervolg" heading={quote.customer_closing_heading} body={quote.customer_closing_text} disclaimer={quote.page_disclaimers?.vervolg} />
        )}

        {/* ─── Secties vóór Afsluiting ─── */}
        {renderGroup(sectionsByAnchor.get('afsluiting')!, 'afsluiting')}

        {/* ─── Afsluitpagina ─── */}
        <div className="page" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
            {quote.customer_closing_quote && (
              <p className="serif" style={{ fontSize: 30, fontWeight: 300, fontStyle: 'italic', textAlign: 'center', color: '#1C1B19', lineHeight: 1.3 }}>
                &ldquo;{renderInline(quote.customer_closing_quote)}&rdquo;
              </p>
            )}
            <p style={{ fontSize: 10, letterSpacing: '0.15em', color: '#9B9591', textTransform: 'uppercase', marginTop: 18 }}>
              Merel &amp; Kieke · FINKA keukens
            </p>
            {pageDisclaimers.afsluiting && (
              <div style={{ fontSize: 9, lineHeight: 1.5, color: '#9B9591', textAlign: 'center', marginTop: 14, maxWidth: 420 }}>
                {renderInline(pageDisclaimers.afsluiting)}
              </div>
            )}
          </div>

          <div style={{ background: '#1C1B19', padding: '24px 40px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 20 }}>
            {[
              { title: 'Contact', lines: ['contact@finkakeukens.nl', 'Merel — 06 1616 5175', 'Kieke — 06 5131 5775'] },
              { title: 'Bedrijf', lines: ['KVK 98060597', 'finkakeukens.nl'] },
              { title: 'Voor', lines: [`${c.first_name} ${c.last_name}`, c.city ?? '', formatDate(new Date().toISOString())].filter(Boolean) },
            ].map((col) => (
              <div key={col.title}>
                <div style={{ fontSize: 8, letterSpacing: '0.18em', color: '#6B6560', textTransform: 'uppercase', marginBottom: 8 }}>
                  {col.title}
                </div>
                {col.lines.map((line, i) => (
                  <div key={i} style={{ fontSize: 10, color: '#9B9591', lineHeight: 1.6 }}>{line}</div>
                ))}
              </div>
            ))}
            <div />
          </div>

          <div style={{ background: '#1C1B19', padding: '0 40px 12px', display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 9, color: '#6B6560' }}>© {new Date().getFullYear()} FINKA keukens</span>
            <span style={{ fontSize: 9, color: '#6B6560' }}>{quote.customer_document_label} onder voorbehoud</span>
          </div>
          <div style={{ background: '#1C1B19', padding: '0 40px 18px' }}>
            <span style={{ fontSize: 10, color: '#9B9591', lineHeight: 1.5 }}>Op deze {quote.customer_document_label.toLowerCase()} en alle door FINKA keukens uitgebrachte offertes zijn onze algemene voorwaarden van toepassing.</span>
          </div>
        </div>

        {/* ─── Bijlage: Opstelling en aansluitingen (optioneel, altijd achteraan) ─── */}
        {(quote.customer_connections_intro || quote.connections_image_url) && (
          <div className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 6, flexShrink: 0 }}>
              Bijlage
            </div>
            <h2 className="serif" style={{ fontSize: 38, fontWeight: 550, lineHeight: 1, color: '#1C1B19', marginBottom: 16, flexShrink: 0 }}>
              Opstelling en aansluitingen.
            </h2>

            <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 24 }}>
              {quote.connections_image_url && (
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 10, border: '1px solid #DDD8D2' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={quote.connections_image_url!} alt="Opstelling" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', borderRadius: 10 }} />
                </div>
              )}

              <div style={{ flex: 1.3, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                {quote.customer_connections_intro && (
                  <div style={{ fontSize: 11, lineHeight: 1.5, color: '#3d3a37', marginBottom: 12 }}>
                    {renderIntroBody(quote.customer_connections_intro)}
                  </div>
                )}
                {quote.customer_connections_disclaimer && (
                  <p style={{ fontSize: 10, fontStyle: 'italic', lineHeight: 1.5, color: '#9B9591', marginTop: 12 }}>
                    {renderInline(quote.customer_connections_disclaimer)}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ─── Bijlage: Aansluitschema (optioneel) — de volledige inhoud (schema-tabel
           + tekening met pins) staat in een apart, los downloadbaar document;
           hier alleen een korte verwijzingspagina zodat wie de offerte
           doorbladert weet dat de bijlage erbij hoort. ─── */}
        {quote.include_aansluitschema_bijlage && (
          <div className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 10 }}>
              Bijlage
            </div>
            <h2 className="serif" style={{ fontSize: 44, fontWeight: 550, lineHeight: 1, color: '#1C1B19', marginBottom: 14 }}>
              Aansluitschema.
            </h2>
            <p style={{ fontSize: 12, lineHeight: 1.6, color: '#6B6560', maxWidth: 420 }}>
              Het volledige aansluitschema — schema en tekening — is als apart document bijgevoegd.
            </p>
          </div>
        )}

      </div>
    </>
  )
}
