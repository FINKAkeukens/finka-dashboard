'use client'

import { Fragment, useState } from 'react'
import { ChevronRight, ExternalLink, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Checkbox } from '@/components/ui/checkbox'
import { NumberInput } from '@/components/ui/number-input'
import { formatPrice } from '@/lib/appliance-utils'
import { CostCategoryKey, ProjectFinancialItem, ProjectFinancialLine } from '@/lib/types'
import type { MoneybirdCostDocument } from '@/lib/moneybird'
import { CATEGORY_LABELS, GROUPS } from '@/lib/financial-categories'
import MoneybirdRefreshButton from './MoneybirdRefreshButton'
import { format } from 'date-fns'
import { nl } from 'date-fns/locale'

function round2(n: number) {
  return Math.round(n * 100) / 100
}

// Kolomkop met de eenheid (€ of %) als klein onderschrift onder de titel,
// i.p.v. in de titel zelf verwerkt.
function ColHeader({ label, unit, className = '' }: { label: string; unit: string; className?: string }) {
  return (
    <th className={`text-right px-3 py-3 text-xs font-medium text-[#6B6560] ${className}`}>
      {label}
      <span className="block text-[10px] font-normal text-[#9A948D] normal-case">{unit}</span>
    </th>
  )
}

// Verschil kosten: hogere werkelijke kosten dan begroot is slecht nieuws (rood).
function verschilClass(n: number) {
  if (n > 0) return 'text-red-600'
  if (n < 0) return 'text-green-600'
  return 'text-[#6B6560]'
}

// Marge: andersom — een positieve marge is juist goed nieuws (groen).
function margeClass(n: number) {
  if (n > 0) return 'text-green-600'
  if (n < 0) return 'text-red-600'
  return 'text-[#6B6560]'
}

// Zolang "betaald" niet is aangevinkt is het cijfer nog maar een schatting
// (werkelijk = begroot totdat er iets anders is ingevuld) — dan blijft de
// tekst grijzig. Zodra bevestigd wordt de volle (rode/groene) kleur getoond
// én iets vetter, zodat duidelijk is dat het bedrag vaststaat.
function confirmClass(betaald: boolean, semanticClass: string) {
  return betaald ? semanticClass : 'text-[#6B6560]'
}

function signedPrice(n: number) {
  return n > 0 ? `+${formatPrice(n)}` : formatPrice(n)
}

// Rijberekeningen: begroot_bedrag + marge_percentage (vastgelegd bij
// accorderen) bepalen samen de vaste "prijs klant" per categorie. Verschil/
// marge werkelijk worden altijd berekend (werkelijke kosten vallen terug op
// begroot zolang er niets anders is ingevuld) — "betaald" bepaalt alleen of
// dat cijfer al als definitief getoond wordt, niet of het berekend wordt.
function rowFigures(item: ProjectFinancialItem) {
  const begroot = item.begroot_bedrag
  const prijsKlant = round2(begroot * (1 + item.marge_percentage / 100))
  const margeBegroot = round2(prijsKlant - begroot)
  // Bruto marge% = marge / prijs klant (niet / kosten — dat is al de
  // ingevulde "Opslag %"-kolom, de opslag op de kostprijs).
  const margeBegrootPct = prijsKlant > 0 ? Math.round((margeBegroot / prijsKlant) * 100) : null
  const werkelijk = item.werkelijk_bedrag ?? begroot
  const margeWerkelijk = round2(prijsKlant - werkelijk)
  const margeWerkelijkPct = prijsKlant > 0 ? Math.round((margeWerkelijk / prijsKlant) * 100) : null
  const verschilKosten = round2(werkelijk - begroot)
  return { begroot, prijsKlant, margeBegroot, margeBegrootPct, werkelijk, margeWerkelijk, margeWerkelijkPct, verschilKosten }
}

interface GroupTotals {
  begroot: number
  prijsKlant: number
  margeBegroot: number
  werkelijkSum: number
  betaaldCount: number
  count: number
}

function emptyTotals(): GroupTotals {
  return { begroot: 0, prijsKlant: 0, margeBegroot: 0, werkelijkSum: 0, betaaldCount: 0, count: 0 }
}

function addRow(t: GroupTotals, item: ProjectFinancialItem): GroupTotals {
  const f = rowFigures(item)
  return {
    begroot: t.begroot + f.begroot,
    prijsKlant: t.prijsKlant + f.prijsKlant,
    margeBegroot: t.margeBegroot + f.margeBegroot,
    werkelijkSum: t.werkelijkSum + f.werkelijk,
    betaaldCount: t.betaaldCount + (item.betaald ? 1 : 0),
    count: t.count + 1,
  }
}

function TotalsRow({ label, t, bold }: { label: string; t: GroupTotals; bold?: boolean }) {
  const allConfirmed = t.count > 0 && t.betaaldCount === t.count
  const partial = t.betaaldCount > 0 && t.betaaldCount < t.count
  const margeBegrootPct = t.prijsKlant > 0 ? Math.round((t.margeBegroot / t.prijsKlant) * 100) : null
  const margeWerkelijk = round2(t.prijsKlant - t.werkelijkSum)
  const margeWerkelijkPct = t.prijsKlant > 0 ? Math.round((margeWerkelijk / t.prijsKlant) * 100) : null
  const verschil = round2(t.werkelijkSum - t.begroot)
  const textClass = bold ? 'font-semibold text-[#1C1B19]' : 'font-medium text-[#1C1B19]'
  const weight = allConfirmed ? 'font-semibold' : 'font-medium'
  return (
    <tr className={bold ? 'border-t-2 border-[#1C1B19] bg-[#F7F5F2]' : 'border-t border-[#DDD8D2] bg-[#FBFAF8]'}>
      <td className={`px-3 py-2.5 align-top ${textClass}`}>
        {label}
        {partial && <span className="block text-[10px] font-normal text-[#9A948D]">nog niet alles bevestigd</span>}
      </td>
      <td className={`px-3 py-2.5 align-top text-right ${textClass}`}>{formatPrice(t.begroot)}</td>
      <td className="px-3 py-2.5" />
      <td className={`px-3 py-2.5 align-top text-right ${textClass}`}>
        {formatPrice(t.margeBegroot)}
        {margeBegrootPct != null && <span className="block text-[10px] font-normal">{margeBegrootPct}%</span>}
      </td>
      <td className={`px-3 py-2.5 align-top text-right ${textClass}`}>{formatPrice(t.prijsKlant)}</td>
      <td className={`px-3 py-2.5 align-top text-right bg-[#C9A96E]/10 ${textClass}`}>{formatPrice(t.werkelijkSum)}</td>
      <td className="px-3 py-2.5" />
      <td className={`px-3 py-2.5 align-top text-right ${weight} ${confirmClass(allConfirmed, verschilClass(verschil))}`}>
        {signedPrice(verschil)}
      </td>
      <td className={`px-3 py-2.5 align-top text-right ${weight} ${confirmClass(allConfirmed, margeClass(margeWerkelijk))}`}>
        {formatPrice(margeWerkelijk)}
        {margeWerkelijkPct != null && <span className="block text-[10px] font-normal">{margeWerkelijkPct}%</span>}
      </td>
    </tr>
  )
}

// Lokale datum van vandaag (niet toISOString: dat is UTC en zet 's avonds de
// dag terug).
function vandaagISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface PnlMaand {
  key: string
  label: string
  omzet: number
  kosten: number
  marge: number
}

// PNL per project, per maand. Er is geen maandboekhouding, dus:
// - de omzet (prijs klant, excl. btw) valt volledig in de maand waarin de
//   offerte akkoord ging — dat is het moment waarop de opbrengst vastligt;
// - kosten vallen in de maand van hun betaaldatum. Zolang die leeg is (nog
//   niet betaald, of nooit ingevuld) tellen ze mee in de akkoord-maand, zodat
//   het totaal onderaan altijd gelijk blijft aan het overzicht hierboven.
//   Heeft een categorie losse betalingen, dan telt elke betaling in de maand
//   waarin die als betaald is aangevinkt (anders in de akkoord-maand);
// - de reeks loopt van de akkoord-maand tot de afronding, of tot de huidige
//   maand zolang het project nog loopt.
export function buildProjectPnl(
  items: ProjectFinancialItem[],
  lines: ProjectFinancialLine[],
  omzet: number,
  akkoordDate: string | null,
  afrondingDate: string | null
): PnlMaand[] {
  if (!akkoordDate) return []
  const startKey = akkoordDate.slice(0, 7)
  const eindKandidaat = (afrondingDate ?? vandaagISO()).slice(0, 7)
  // Een afronding vóór het akkoord (of een rare datum) mag de reeks niet
  // omkeren — dan tonen we alleen de akkoord-maand.
  const eindKey = eindKandidaat < startKey ? startKey : eindKandidaat

  const maanden = new Map<string, PnlMaand>()
  const [startJaar, startMaand] = startKey.split('-').map(Number)
  for (let i = 0; ; i++) {
    const d = new Date(startJaar, startMaand - 1 + i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    maanden.set(key, { key, label: format(d, 'MMMM yyyy', { locale: nl }), omzet: 0, kosten: 0, marge: 0 })
    if (key >= eindKey || i > 240) break
  }

  const eersteMaand = maanden.get(startKey)!
  eersteMaand.omzet = round2(omzet)

  // Een betaaldatum buiten de reeks (bv. vooruitbetaald vóór akkoord) valt
  // terug op de dichtstbijzijnde maand binnen de reeks.
  const boek = (bedrag: number, datum: string | null) => {
    if (!bedrag) return
    const key = datum ? datum.slice(0, 7) : startKey
    const doel = maanden.get(key) ?? (key < startKey ? eersteMaand : [...maanden.values()][maanden.size - 1])
    doel.kosten = round2(doel.kosten + bedrag)
  }
  for (const item of items) {
    const own = lines.filter((l) => l.financial_id === item.id)
    if (own.length) own.forEach((l) => boek(Number(l.bedrag), l.betaald ? l.datum : null))
    else boek(Number(item.werkelijk_bedrag ?? item.begroot_bedrag ?? 0), item.betaald_op)
  }

  return [...maanden.values()].map((m) => ({ ...m, marge: round2(m.omzet - m.kosten) }))
}

// Begroot vs. werkelijk per kostencategorie, gegroepeerd in Inkoop/Diensten
// — zelfde opbouw als FINKA's eigen financiële sjabloon (Kosten/Opslag%/
// Prijs klant/Bruto marge), aangevuld met de werkelijke kosten zodra die
// bekend zijn. Elk veld slaat direct op (geen aparte "Opslaan"-knop).
export default function FinancieelTab({
  items: initialItems,
  lines: initialLines,
  referenceNumber,
  moneybirdCosts,
  moneybirdCostsError,
  supplierCategories,
  btwPercentage,
  akkoordDate,
  afrondingDate,
}: {
  items: ProjectFinancialItem[]
  lines: ProjectFinancialLine[]
  referenceNumber: string
  // null = Moneybird niet gekoppeld (dan geen blok "Kosten uit Moneybird").
  moneybirdCosts: MoneybirdCostDocument[] | null
  moneybirdCostsError: string | null
  // Standaardonderdeel per leverancier (Moneybird-contact-ID → categorie),
  // in te stellen op de pagina Leveranciers.
  supplierCategories: Record<string, CostCategoryKey>
  btwPercentage: number
  // Begin en eind van de PNL per project onderaan — komen uit de projecttijdlijn
  // (akkoord uit de offerte, afronding uit de mijlpaal Oplevering of de
  // handmatige datum).
  akkoordDate: string | null
  afrondingDate: string | null
}) {
  const supabase = createClient()
  const [items, setItems] = useState<ProjectFinancialItem[]>(initialItems)
  const [lines, setLines] = useState<ProjectFinancialLine[]>(initialLines)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')

  const linesFor = (itemId: string) => lines.filter((l) => l.financial_id === itemId)

  function toggleOpen(itemId: string) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      return next
    })
  }

  // Heeft een categorie betalingen, dan zijn de werkelijke kosten hun som en
  // staat de categorie op betaald zodra álle betalingen zijn aangevinkt (met
  // de laatste betaaldatum) — ook in de database, zodat /financieel en de PNL
  // hetzelfde blijven tonen. Zonder betalingen (laatste weggehaald) vallen de
  // werkelijke kosten terug op het begrote bedrag.
  async function syncItem(item: ProjectFinancialItem, nextLines: ProjectFinancialLine[]) {
    const own = nextLines.filter((l) => l.financial_id === item.id)
    const patch: Partial<ProjectFinancialItem> = {
      werkelijk_bedrag: own.length ? round2(own.reduce((sum, l) => sum + Number(l.bedrag), 0)) : null,
    }
    if (own.length) {
      patch.betaald = own.every((l) => l.betaald)
      patch.betaald_op = patch.betaald ? own.map((l) => l.datum ?? vandaagISO()).sort().at(-1)! : null
    }
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)))
    const { error: updError } = await supabase
      .from('finka_project_financials')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', item.id)
    if (updError) setError(updError.message)
  }

  async function addLine(item: ProjectFinancialItem) {
    setError('')
    const { data, error: insError } = await supabase
      .from('finka_project_financial_lines')
      .insert({ financial_id: item.id, project_id: item.project_id })
      .select()
      .single()
    if (insError) return setError(insError.message)
    const nextLines = [...lines, data as ProjectFinancialLine]
    setLines(nextLines)
    setOpen((prev) => new Set(prev).add(item.id))
    await syncItem(item, nextLines)
  }

  // Inkoopfactuur/bonnetje uit Moneybird als betaling(en): bedrag excl. btw,
  // eventueel verdeeld over meerdere onderdelen (bijv. apparatuur en
  // accessoires op één factuur). Betaald (met betaaldatum) als Moneybird 'm al
  // betaald heeft.
  async function addMoneybirdLines(doc: MoneybirdCostDocument, parts: { item: ProjectFinancialItem; amount: number }[]) {
    setError('')
    const omschrijving = [doc.supplier, doc.reference].filter(Boolean).join(' · ') || 'Moneybird'
    const { data, error: insError } = await supabase
      .from('finka_project_financial_lines')
      .insert(
        parts.map(({ item, amount }) => ({
          financial_id: item.id,
          project_id: item.project_id,
          omschrijving,
          bedrag: round2(amount),
          betaald: doc.paid,
          datum: doc.paid ? doc.paidAt ?? vandaagISO() : null,
          moneybird_document_id: doc.id,
        }))
      )
      .select()
    if (insError) return setError(insError.message)
    const nextLines = [...lines, ...((data ?? []) as ProjectFinancialLine[])]
    setLines(nextLines)
    for (const item of new Set(parts.map((p) => p.item))) await syncItem(item, nextLines)
  }

  async function updateLine(
    item: ProjectFinancialItem,
    line: ProjectFinancialLine,
    patch: Partial<Pick<ProjectFinancialLine, 'omschrijving' | 'bedrag' | 'betaald' | 'datum'>>
  ) {
    setError('')
    const nextLines = lines.map((l) => (l.id === line.id ? { ...l, ...patch } : l))
    setLines(nextLines)
    const { error: updError } = await supabase
      .from('finka_project_financial_lines')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', line.id)
    if (updError) return setError(updError.message)
    if ('bedrag' in patch || 'betaald' in patch) await syncItem(item, nextLines)
  }

  async function deleteLine(item: ProjectFinancialItem, line: ProjectFinancialLine) {
    if (!confirm(`Betaling${line.omschrijving ? ` "${line.omschrijving}"` : ''} verwijderen?`)) return
    setError('')
    const { error: delError } = await supabase.from('finka_project_financial_lines').delete().eq('id', line.id)
    if (delError) return setError(delError.message)
    const nextLines = lines.filter((l) => l.id !== line.id)
    setLines(nextLines)
    await syncItem(item, nextLines)
  }

  function itemFor(category: CostCategoryKey) {
    return items.find((i) => i.category === category)
  }

  function updateLocalWerkelijk(id: string, value: number | null) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, werkelijk_bedrag: value } : i)))
  }

  async function saveWerkelijk(id: string, value: number) {
    const { error: updError } = await supabase
      .from('finka_project_financials')
      .update({ werkelijk_bedrag: value, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (updError) setError(updError.message)
  }

  async function toggleBetaald(item: ProjectFinancialItem) {
    const betaald = !item.betaald
    // Aanvinken zet op de achtergrond de datum van vandaag (tenzij er al
    // eentje stond); uitvinken wist 'm. Niet meer zichtbaar of aan te passen
    // in de tabel, maar de PNL per maand gebruikt 'm nog.
    const betaald_op = betaald ? item.betaald_op ?? vandaagISO() : null
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, betaald, betaald_op } : i)))
    const { error: updError } = await supabase
      .from('finka_project_financials')
      .update({ betaald, betaald_op, updated_at: new Date().toISOString() })
      .eq('id', item.id)
    if (updError) setError(updError.message)
  }

  const hasAnyRows = GROUPS.some((g) => g.categories.some((c) => itemFor(c)))

  if (!hasAnyRows) {
    return (
      <div className="bg-white rounded-xl border border-dashed border-[#DDD8D2] py-16 text-center">
        <p className="text-sm text-[#6B6560]">
          Nog geen begrote bedragen — die verschijnen hier automatisch zodra de offerte op het Offerte-tabblad op &quot;Akkoord&quot; wordt gezet.
        </p>
      </div>
    )
  }

  const grandTotal = GROUPS.reduce((t, g) => {
    const rows = g.categories.map((c) => itemFor(c)).filter((i): i is ProjectFinancialItem => !!i)
    return rows.reduce(addRow, t)
  }, emptyTotals())

  const btwBedrag = round2(grandTotal.prijsKlant * (btwPercentage / 100))
  const totaalInclBtw = round2(grandTotal.prijsKlant + btwBedrag)

  // Zelfde omzet (prijs klant, excl. btw) en kosten als hierboven, alleen
  // uitgesplitst per maand — zie buildProjectPnl.
  const pnlMaanden = buildProjectPnl(items, lines, grandTotal.prijsKlant, akkoordDate, afrondingDate)
  const pnlTotaal = pnlMaanden.reduce(
    (t, m) => ({ omzet: round2(t.omzet + m.omzet), kosten: round2(t.kosten + m.kosten), marge: round2(t.marge + m.marge) }),
    { omzet: 0, kosten: 0, marge: 0 }
  )

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2.5">{error}</p>}

      <p className="text-xs text-[#6B6560]">
        Begroot (Kosten/Opslag%/Prijs klant) komt uit de geaccordeerde offerte en blijft vastliggen. Vul &quot;Werkelijke kosten&quot; in zodra die bekend zijn — de marge werkelijk laat dan meteen zien wat een afwijking kost. Meerdere betalingen voor één onderdeel? Klap het onderdeel open en voeg ze los toe; de werkelijke kosten zijn dan het totaal.
      </p>

      <div className="bg-white rounded-xl border border-[#DDD8D2] overflow-x-auto">
        <table className="text-sm min-w-[980px]">
          <thead>
            <tr className="border-b border-[#DDD8D2] bg-[#F7F5F2]">
              <th className="text-left px-3 py-3 text-xs font-medium text-[#6B6560] w-40">Onderdeel</th>
              <ColHeader label="Kosten" unit="€" className="w-24" />
              <ColHeader label="Opslag" unit="%" className="w-16" />
              <ColHeader label="Marge begroot" unit="€" className="w-32" />
              <ColHeader label="Prijs klant" unit="€" className="w-24" />
              <ColHeader label="Werkelijke kosten" unit="€" className="w-36 bg-[#C9A96E]/10" />
              <th className="text-center px-2 py-3 text-xs font-medium text-[#6B6560] w-14">Betaald</th>
              <ColHeader label="Verschil kosten" unit="€" className="w-32" />
              <ColHeader label="Marge werkelijk" unit="€" className="w-32" />
            </tr>
          </thead>
          {GROUPS.map((group) => {
            const rows = group.categories.map((c) => itemFor(c)).filter((i): i is ProjectFinancialItem => !!i)
            if (!rows.length) return null
            const groupTotals = rows.reduce(addRow, emptyTotals())
            return (
              <tbody key={group.label} className="divide-y divide-[#DDD8D2]">
                {rows.map((item) => {
                  const f = rowFigures(item)
                  const own = linesFor(item.id)
                  const isOpen = open.has(item.id)
                  return (
                    <Fragment key={item.id}>
                    <tr>
                      <td className="px-3 py-2.5 align-top text-[#1C1B19]">
                        <button
                          type="button"
                          onClick={() => toggleOpen(item.id)}
                          className="inline-flex items-center gap-1 text-left hover:text-[#8A6A2E]"
                          title="Betalingen tonen of toevoegen"
                        >
                          <ChevronRight size={13} className={`shrink-0 text-[#9A948D] transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                          {CATEGORY_LABELS[item.category]}
                        </button>
                        {/* Dichtgeklapt: de omschrijvingen van de betalingen onder elkaar. */}
                        {own.length > 0 && !isOpen && (
                          <ul className="pl-[17px] mt-0.5 space-y-px text-[10px] leading-tight text-[#9A948D]">
                            {own.map((l) => (
                              <li key={l.id} className="truncate max-w-40">
                                {l.omschrijving || 'Betaling zonder omschrijving'}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top text-right text-[#6B6560]">{formatPrice(f.begroot)}</td>
                      <td className="px-3 py-2.5 align-top text-right text-[#6B6560]">{item.marge_percentage}%</td>
                      <td className="px-3 py-2.5 align-top text-right text-[#1C1B19]">
                        {formatPrice(f.margeBegroot)}
                        {f.margeBegrootPct != null && <span className="block text-[10px] font-normal text-[#9A948D]">{f.margeBegrootPct}%</span>}
                      </td>
                      <td className="px-3 py-2.5 align-top text-right text-[#1C1B19]">{formatPrice(f.prijsKlant)}</td>
                      <td className="px-3 py-2.5 align-top bg-[#C9A96E]/10">
                        {own.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => toggleOpen(item.id)}
                            title="Som van de betalingen"
                            className={`w-full text-right text-sm px-2 py-1 text-[#1C1B19] hover:text-[#8A6A2E] ${!item.betaald ? 'opacity-60 italic' : ''}`}
                          >
                            {formatPrice(f.werkelijk)}
                          </button>
                        ) : (
                        <div
                          className={`flex items-center gap-1.5 rounded px-2 py-1 border border-transparent hover:border-[#DDD8D2] focus-within:border-[#1C1B19] focus-within:bg-white ${
                            !item.betaald ? 'opacity-60' : ''
                          }`}
                        >
                          <span className="text-sm text-[#9A948D] shrink-0">€</span>
                          {/* NumberInput i.p.v. type="number": een getypte komma of punt maakte het
                              natieve veld leeg, en leeg = terug naar het begrote bedrag. */}
                          <NumberInput
                            value={Number(item.werkelijk_bedrag ?? item.begroot_bedrag)}
                            placeholder="—"
                            onChange={(v) => updateLocalWerkelijk(item.id, v)}
                            onBlur={(v) => saveWerkelijk(item.id, v)}
                            className={`h-auto w-full min-w-0 rounded-none border-0 bg-transparent p-0 text-sm text-right ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 ${
                              !item.betaald ? 'italic' : ''
                            }`}
                          />
                        </div>
                        )}
                      </td>
                      <td className="px-2 py-2.5 align-middle text-center">
                        <div className="flex items-center justify-center">
                          <Checkbox
                            checked={item.betaald}
                            onCheckedChange={() => toggleBetaald(item)}
                            disabled={own.length > 0}
                            title={
                              own.length > 0
                                ? 'Gaat vanzelf aan zodra alle betalingen zijn aangevinkt'
                                : 'Vink aan zodra dit bedrag écht betaald/bevestigd is'
                            }
                          />
                        </div>
                      </td>
                      <td className={`px-3 py-2.5 align-top text-right ${item.betaald ? 'font-semibold' : 'font-medium'} ${confirmClass(item.betaald, verschilClass(f.verschilKosten))}`}>
                        {signedPrice(f.verschilKosten)}
                      </td>
                      <td className={`px-3 py-2.5 align-top text-right ${item.betaald ? 'font-semibold' : 'font-medium'} ${confirmClass(item.betaald, margeClass(f.margeWerkelijk))}`}>
                        {formatPrice(f.margeWerkelijk)}
                        {f.margeWerkelijkPct != null && <span className="block text-[10px] font-normal">{f.margeWerkelijkPct}%</span>}
                      </td>
                    </tr>
                    {/* Betalingen als eigen rijen: het bedrag in de kolom Werkelijke
                        kosten, het vinkje in de kolom Betaald. */}
                    {isOpen &&
                      own.map((line) => (
                        <tr key={line.id} className="bg-[#FBFAF8]">
                          <td colSpan={5} className="pl-8 pr-3 py-1.5">
                            <input
                              defaultValue={line.omschrijving}
                              onBlur={(e) => e.target.value !== line.omschrijving && updateLine(item, line, { omschrijving: e.target.value })}
                              placeholder="Omschrijving, bijv. factuur monteur"
                              className="w-full max-w-md h-8 px-2 text-sm bg-white border border-[#DDD8D2] rounded focus:outline-none focus:border-[#1C1B19]"
                            />
                          </td>
                          <td className="px-3 py-1.5 bg-[#C9A96E]/10">
                            <div className="flex items-center gap-1.5 h-8 px-2 bg-white border border-[#DDD8D2] rounded focus-within:border-[#1C1B19]">
                              <span className="text-sm text-[#9A948D] shrink-0">€</span>
                              <NumberInput
                                value={Number(line.bedrag)}
                                onChange={(v) => setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, bedrag: v } : l)))}
                                onBlur={(v) => updateLine(item, line, { bedrag: v })}
                                aria-label="Bedrag"
                                className="h-auto w-full min-w-0 rounded-none border-0 bg-transparent p-0 text-sm text-right ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </td>
                          <td className="px-2 py-1.5 align-middle text-center">
                            <div className="flex items-center justify-center">
                              <Checkbox
                                checked={line.betaald}
                                onCheckedChange={() =>
                                  updateLine(item, line, { betaald: !line.betaald, datum: line.betaald ? null : line.datum ?? vandaagISO() })
                                }
                                title="Vink aan zodra deze betaling is gedaan"
                              />
                            </div>
                          </td>
                          <td colSpan={2} className="px-3 py-1.5">
                            <button type="button" onClick={() => deleteLine(item, line)} title="Betaling verwijderen">
                              <Trash2 size={14} className="text-[#9A948D] hover:text-red-600" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    {isOpen && (
                      <tr className="bg-[#FBFAF8]">
                        <td colSpan={9} className="pl-8 pr-3 py-2">
                          <button
                            type="button"
                            onClick={() => addLine(item)}
                            className="inline-flex items-center gap-1 text-xs text-[#6B6560] hover:text-[#1C1B19]"
                          >
                            <Plus size={12} /> Betaling toevoegen
                          </button>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
                <TotalsRow label={group.label} t={groupTotals} />
              </tbody>
            )
          })}
          <tfoot>
            <TotalsRow label="Totaal" t={grandTotal} bold />
            <tr className="bg-white">
              <td colSpan={8} className="px-3 py-2 text-right text-xs text-[#6B6560]">Btw ({btwPercentage}%)</td>
              <td className="px-3 py-2 text-right text-xs text-[#6B6560]">{formatPrice(btwBedrag)}</td>
            </tr>
            <tr className="bg-white border-t border-[#DDD8D2]">
              <td colSpan={8} className="px-3 py-2.5 text-right text-sm font-semibold text-[#1C1B19]">Totaal (incl. btw)</td>
              <td className="px-3 py-2.5 text-right text-sm font-semibold text-[#1C1B19]">{formatPrice(totaalInclBtw)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {(moneybirdCosts || moneybirdCostsError) && (
        <MoneybirdCosts
          referenceNumber={referenceNumber}
          docs={moneybirdCosts ?? []}
          error={moneybirdCostsError}
          items={GROUPS.flatMap((g) => g.categories.map((c) => itemFor(c)).filter((i): i is ProjectFinancialItem => !!i))}
          lines={lines}
          supplierCategories={supplierCategories}
          onAdd={addMoneybirdLines}
        />
      )}

      {/* PNL per project: dezelfde omzet/kosten als hierboven, maar uitgesplitst
         over de maanden dat het project loopt. */}
      {pnlMaanden.length > 0 && (
        <div className="bg-white rounded-xl border border-[#DDD8D2] overflow-x-auto">
          <div className="px-3 pt-4 pb-2">
            <h3 className="text-sm font-medium text-[#1C1B19]">PNL per maand</h3>
            <p className="text-xs text-[#6B6560] mt-0.5">
              De omzet valt in de maand van akkoord; kosten tellen in de maand waarin ze als betaald zijn aangevinkt. Nog niet betaalde kostenregels staan in de akkoord-maand, dus het totaal is altijd gelijk aan het overzicht hierboven.
            </p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#DDD8D2] bg-[#F7F5F2]">
                <th className="text-left px-3 py-3 text-xs font-medium text-[#6B6560]">Maand</th>
                <ColHeader label="Omzet" unit="€ excl. btw" className="w-36" />
                <ColHeader label="Kosten" unit="€" className="w-36" />
                <ColHeader label="Marge" unit="€" className="w-36" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD8D2]">
              {pnlMaanden.map((m) => (
                <tr key={m.key}>
                  <td className="px-3 py-2.5 text-[#1C1B19] capitalize">{m.label}</td>
                  <td className="px-3 py-2.5 text-right text-[#6B6560]">{m.omzet ? formatPrice(m.omzet) : '—'}</td>
                  <td className="px-3 py-2.5 text-right text-[#6B6560]">{m.kosten ? formatPrice(m.kosten) : '—'}</td>
                  <td className={`px-3 py-2.5 text-right font-medium ${margeClass(m.marge)}`}>
                    {m.omzet || m.kosten ? formatPrice(m.marge) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#1C1B19] bg-[#F7F5F2]">
                <td className="px-3 py-2.5 text-sm font-semibold text-[#1C1B19]">Totaal</td>
                <td className="px-3 py-2.5 text-right text-sm font-semibold text-[#1C1B19]">{formatPrice(pnlTotaal.omzet)}</td>
                <td className="px-3 py-2.5 text-right text-sm font-semibold text-[#1C1B19]">{formatPrice(pnlTotaal.kosten)}</td>
                <td className={`px-3 py-2.5 text-right text-sm font-semibold ${margeClass(pnlTotaal.marge)}`}>{formatPrice(pnlTotaal.marge)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {pnlMaanden.length === 0 && (
        <p className="text-xs text-[#6B6560]">
          Een PNL per maand verschijnt hier zodra de offerte op &quot;Akkoord&quot; staat — die datum bepaalt de eerste maand.
        </p>
      )}
    </div>
  )
}

// Inkoopfacturen en bonnetjes uit Moneybird waarin het projectnummer staat
// (notitie of regelomschrijving): per document kiezen bij welk onderdeel het
// hoort, of het verdelen (bijv. accessoires apart van apparatuur) — de rest
// gaat naar het hoofdonderdeel.
function MoneybirdCosts({
  referenceNumber,
  docs,
  error,
  items,
  lines,
  supplierCategories,
  onAdd,
}: {
  referenceNumber: string
  docs: MoneybirdCostDocument[]
  error: string | null
  items: ProjectFinancialItem[]
  lines: ProjectFinancialLine[]
  supplierCategories: Record<string, CostCategoryKey>
  onAdd: (doc: MoneybirdCostDocument, parts: { item: ProjectFinancialItem; amount: number }[]) => Promise<void>
}) {
  return (
    <div className="bg-white rounded-xl border border-[#DDD8D2]">
      <div className="px-3 pt-4 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-[#1C1B19]">Kosten uit Moneybird</h3>
          <MoneybirdRefreshButton />
        </div>
        <p className="text-xs text-[#6B6560] mt-0.5">
          Inkoopfacturen en bonnetjes met <span className="font-medium text-[#1C1B19]">{referenceNumber}</span> in een notitie of
          regelomschrijving. Kies het onderdeel en voeg ze toe als betaling (bedrag excl. btw); staan er meerdere soorten op één
          factuur, gebruik dan &quot;Verdelen&quot;.
        </p>
      </div>
      {error ? (
        <p className="mx-3 mb-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2.5">{error}</p>
      ) : !docs.length ? (
        <p className="px-3 pb-4 text-sm text-[#9A948D]">
          Nog niets gevonden. Zet in Moneybird {referenceNumber} in een notitie of in de omschrijving van een regel van de inkoopfactuur.
        </p>
      ) : (
        <ul className="divide-y divide-[#EFEBE6] border-t border-[#EFEBE6]">
          {docs.map((doc) => (
            <MoneybirdCostRow
              key={doc.id}
              doc={doc}
              items={items}
              linked={lines.filter((l) => l.moneybird_document_id === doc.id)}
              defaultCategory={doc.supplierId ? supplierCategories[doc.supplierId] : undefined}
              onAdd={onAdd}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function MoneybirdCostRow({
  doc,
  items,
  linked,
  defaultCategory,
  onAdd,
}: {
  doc: MoneybirdCostDocument
  items: ProjectFinancialItem[]
  linked: ProjectFinancialLine[]
  defaultCategory: CostCategoryKey | undefined
  onAdd: (doc: MoneybirdCostDocument, parts: { item: ProjectFinancialItem; amount: number }[]) => Promise<void>
}) {
  // Standaardonderdeel van deze leverancier (kolom op de pagina Leveranciers) staat
  // alvast gekozen; per factuur aan te passen.
  const [mainId, setMainId] = useState(() => items.find((i) => i.category === defaultCategory)?.id ?? '')
  // Deel van het document voor dít project — standaard wat nog niet bij andere
  // projecten is toegevoegd (een factuur kan voor meerdere projecten zijn).
  const elsewhereTotal = round2(doc.elsewhere.reduce((t, e) => t + e.amount, 0))
  const [share, setShare] = useState(() => Math.max(0, round2(doc.amountExcl - elsewhereTotal)))
  // Extra delen bij "Verdelen"; het hoofdonderdeel krijgt wat overblijft.
  const [extra, setExtra] = useState<{ itemId: string; amount: number }[] | null>(null)
  const [busy, setBusy] = useState(false)

  const itemById = (id: string) => items.find((i) => i.id === id)
  const rest = round2(share - (extra ?? []).reduce((t, p) => t + (p.amount || 0), 0))
  const extraValid = (extra ?? []).every((p) => p.itemId && p.amount > 0)
  const canAdd = !!mainId && share > 0 && extraValid && rest >= 0 && !busy

  async function add() {
    const main = itemById(mainId)
    if (!main) return
    const parts = [
      ...(extra ?? []).map((p) => ({ item: itemById(p.itemId)!, amount: p.amount })),
      ...(rest > 0 || !extra?.length ? [{ item: main, amount: rest }] : []),
    ]
    setBusy(true)
    await onAdd(doc, parts)
    setBusy(false)
    setExtra(null)
  }

  const categorySelect = (value: string, onChange: (id: string) => void, placeholder: string) => (
    <select
      aria-label="Onderdeel"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-44 h-8 px-2 text-xs bg-white border border-[#DDD8D2] rounded focus:outline-none focus:border-[#1C1B19]"
    >
      <option value="">{placeholder}</option>
      {items.map((i) => (
        <option key={i.id} value={i.id}>
          {CATEGORY_LABELS[i.category]}
        </option>
      ))}
    </select>
  )

  return (
    <li className="px-3 py-2.5 text-sm space-y-2">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex-1 min-w-[220px]">
          <p className="text-[#1C1B19]">
            {doc.supplier || 'Onbekende leverancier'}
            <span className="text-[#9A948D]">
              {' · '}
              {doc.kind}
              {doc.reference && ` ${doc.reference}`}
            </span>
          </p>
          {doc.description && <p className="text-[11px] text-[#6B6560]">{doc.description}</p>}
          <p className="text-[11px] text-[#9A948D]">
            {doc.date ? new Date(doc.date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}
            {' · '}
            {doc.paid ? 'betaald' : 'nog niet betaald'}
          </p>
          {(doc.otherProjects.length > 0 || doc.elsewhere.length > 0) && (
            <p className="text-[11px] text-[#8A6A2E]">
              Ook voor{' '}
              {[...new Set([...doc.otherProjects, ...doc.elsewhere.map((e) => e.project)])]
                .map((p) => {
                  const e = doc.elsewhere.find((x) => x.project === p)
                  return e ? `${p} (${formatPrice(e.amount)} toegevoegd)` : `${p} (nog niet toegevoegd)`
                })
                .join(', ')}
            </p>
          )}
        </div>
        <span className="w-32 text-right">
          <span className="block text-[#1C1B19]">{formatPrice(doc.amountExcl)}</span>
          {!linked.length && (
            <span className="mt-1 flex items-center justify-end gap-1 text-[11px] text-[#6B6560]">
              voor dit project
              <span className="flex items-center gap-0.5 h-7 w-24 px-1.5 bg-white border border-[#DDD8D2] rounded focus-within:border-[#1C1B19]">
                <span className="text-[#9A948D]">€</span>
                <NumberInput
                  value={share}
                  onChange={(v) => setShare(Math.max(0, v))}
                  aria-label="Bedrag voor dit project"
                  className="h-auto w-full min-w-0 rounded-none border-0 bg-transparent p-0 text-xs text-right ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                />
              </span>
            </span>
          )}
          {linked.length > 0 && Math.abs(linked.reduce((t, l) => t + Number(l.bedrag), 0) - doc.amountExcl) > 0.005 && (
            <span className="block text-[11px] text-[#6B6560]">
              hier {formatPrice(linked.reduce((t, l) => t + Number(l.bedrag), 0))}
            </span>
          )}
        </span>
        {linked.length > 0 ? (
          <span className="w-72 text-xs text-[#6B6560]">
            Toegevoegd bij{' '}
            {linked
              .map((l) => {
                const item = items.find((i) => i.id === l.financial_id)
                return `${item ? CATEGORY_LABELS[item.category] : 'een onderdeel'}${linked.length > 1 ? ` (${formatPrice(Number(l.bedrag))})` : ''}`
              })
              .join(', ')}
          </span>
        ) : (
          <span className="w-72 flex items-center gap-2">
            {categorySelect(mainId, setMainId, extra ? 'Rest naar…' : 'Kies onderdeel')}
            {!extra && (
              <button
                type="button"
                onClick={() => setExtra([{ itemId: '', amount: 0 }])}
                className="h-8 px-2 text-xs rounded border border-[#DDD8D2] text-[#6B6560] hover:text-[#1C1B19]"
              >
                Verdelen
              </button>
            )}
            <button
              type="button"
              disabled={!canAdd}
              onClick={add}
              className="h-8 px-3 text-xs rounded bg-[#1C1B19] text-white disabled:opacity-40"
            >
              {busy ? 'Bezig...' : 'Toevoegen'}
            </button>
          </span>
        )}
        <a href={doc.url} target="_blank" rel="noreferrer" title="Openen in Moneybird" className="pt-1 text-[#9A948D] hover:text-[#1C1B19]">
          <ExternalLink size={14} />
        </a>
      </div>

      {extra && !linked.length && (
        <div className="ml-4 rounded-lg bg-[#FBFAF8] border border-[#EFEBE6] p-2.5 space-y-1.5 max-w-xl">
          {extra.map((p, idx) => (
            <div key={idx} className="flex items-center gap-2">
              {categorySelect(p.itemId, (id) => setExtra(extra.map((x, i) => (i === idx ? { ...x, itemId: id } : x))), 'Kies onderdeel')}
              <div className="flex items-center gap-1 h-8 w-32 px-2 bg-white border border-[#DDD8D2] rounded focus-within:border-[#1C1B19]">
                <span className="text-xs text-[#9A948D]">€</span>
                <NumberInput
                  value={p.amount}
                  onChange={(v) => setExtra(extra.map((x, i) => (i === idx ? { ...x, amount: v } : x)))}
                  aria-label="Bedrag"
                  className="h-auto w-full min-w-0 rounded-none border-0 bg-transparent p-0 text-xs text-right ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                />
              </div>
              <button type="button" onClick={() => setExtra(extra.length > 1 ? extra.filter((_, i) => i !== idx) : null)} title="Deel weghalen">
                <Trash2 size={13} className="text-[#9A948D] hover:text-red-600" />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => setExtra([...extra, { itemId: '', amount: 0 }])}
              className="inline-flex items-center gap-1 text-[#6B6560] hover:text-[#1C1B19]"
            >
              <Plus size={12} /> nog een onderdeel
            </button>
            <span className={`ml-auto ${rest < 0 ? 'text-red-600' : 'text-[#6B6560]'}`}>
              Rest {mainId ? `naar ${CATEGORY_LABELS[itemById(mainId)!.category]}` : '(kies hierboven het onderdeel)'}:{' '}
              <span className="font-semibold">{formatPrice(rest)}</span>
              {rest < 0 && ' — meer dan het bedrag voor dit project'}
            </span>
          </div>
        </div>
      )}
    </li>
  )
}
