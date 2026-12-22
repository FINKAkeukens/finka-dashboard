'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import {
  Appliance,
  ApparatuurOptionData,
  ConfiguratorOption,
  ConfiguratorOptionData,
  ConfiguratorScenario,
  ConfiguratorSection,
  CostCategoryKey,
  EurolineRates,
  KastenOptionData,
  MaatwerkOptionData,
  OpslagOptionData,
  Quote,
  QuoteCustomerCategory,
  QuoteItemType,
  WerkbladOptionData,
  WerkbladRates, QuoteCustomerSection } from '@/lib/types'
import { DEFAULT_WERKBLAD_RATES } from '@/lib/werkblad-calc'
import { computeEurolineTotals, DEFAULT_EUROLINE_INPUTS, DEFAULT_EUROLINE_RATES, EUROLINE_CUSTOM_RATE_CATEGORIES, EUROLINE_OWN_COST_KEYS } from '@/lib/euroline-calc'
import { applianceCustomerText, applyEurolineExtra, patchCostRow, replaceCategoryLines, withDefaultCostRows } from '@/lib/configurator'
import { ACCESSOIRE_APPLIANCE_TYPES } from '@/lib/appliance-utils'
import KastenOptionEditor from './configurator/KastenOptionEditor'
import WerkbladOptionEditor from './configurator/WerkbladOptionEditor'
import OpslagOptionEditor from './configurator/OpslagOptionEditor'
import ApparatuurOptionEditor from './configurator/ApparatuurOptionEditor'
import MaatwerkOptionEditor from './configurator/MaatwerkOptionEditor'
import OptionTabs from './configurator/OptionTabs'
import ScenarioCard from './configurator/ScenarioCard'

const SECTIONS: ConfiguratorSection[] = ['kasten', 'apparatuur', 'accessoires', 'werkblad', 'maatwerk', 'opslag']

const SECTION_LABELS: Record<ConfiguratorSection, string> = {
  kasten: 'Kasten',
  apparatuur: 'Apparatuur',
  accessoires: 'Accessoires',
  werkblad: 'Werkblad',
  maatwerk: 'Maatwerk',
  opslag: 'Opslag, levering en montage',
}

const SECTION_DESCRIPTIONS: Record<ConfiguratorSection, string> = {
  kasten: 'Winner Flex / Compusoft-uitdraai — upload de tekening + onderdelenlijst per optie.',
  apparatuur: 'Kies apparatuur uit de bibliotheek — vergelijk bijvoorbeeld twee merken als losse opties.',
  accessoires: 'Kranen en spoelbakken uit de bibliotheek — eigen kostenrij, los van de apparatuur.',
  werkblad: 'Upload een werkblad-specificatie of bereken zelf een richtprijs per optie.',
  maatwerk: 'Upload een offerte voor maatwerk of vul zelf kostprijs en omschrijving in.',
  opslag: 'Opslag, levering, installatie en service op basis van de Euroline-tarieven.',
}

type OptionPatch = Partial<Pick<ConfiguratorOption, 'name' | 'data' | 'cost_total'>>
type ScenarioPatch = Partial<Pick<ConfiguratorScenario, 'name' | 'kasten_option_id' | 'apparatuur_option_id' | 'accessoires_option_id' | 'werkblad_option_id' | 'maatwerk_option_id' | 'opslag_option_id'>>

const SCENARIO_FIELD_BY_SECTION: Record<ConfiguratorSection, keyof ScenarioPatch> = {
  kasten: 'kasten_option_id',
  apparatuur: 'apparatuur_option_id',
  accessoires: 'accessoires_option_id',
  werkblad: 'werkblad_option_id',
  maatwerk: 'maatwerk_option_id',
  opslag: 'opslag_option_id',
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

export default function ConfiguratorTab({
  quote,
  options: initialOptions,
  scenarios: initialScenarios,
  werkbladRates,
  eurolineRates,
  appliances,
}: {
  quote: Quote | null
  options: ConfiguratorOption[]
  scenarios: ConfiguratorScenario[]
  werkbladRates: WerkbladRates | null
  eurolineRates: EurolineRates | null
  appliances: Appliance[]
}) {
  const wbRates = werkbladRates ?? DEFAULT_WERKBLAD_RATES
  // Merge i.p.v. harde ?? fallback: als de DB-rij bestaat maar een nieuw
  // toegevoegd tariefveld nog mist, voorkomt dit een crash op een ontbrekend
  // veld i.p.v. alleen de hele rij te negeren wanneer er kennelijk al wél
  // een rij bestaat. Zelfde patroon als voorheen in QuoteEditor.
  const eRates = { ...DEFAULT_EUROLINE_RATES, ...(eurolineRates ?? {}) }
  const supabase = createClient()
  const [options, setOptions] = useState<ConfiguratorOption[]>(initialOptions)
  const [activeIds, setActiveIds] = useState<Partial<Record<ConfiguratorSection, string>>>(() => {
    const initial: Partial<Record<ConfiguratorSection, string>> = {}
    for (const section of SECTIONS) {
      const first = initialOptions.filter((o) => o.section === section).sort((a, b) => a.sort_order - b.sort_order)[0]
      if (first) initial[section] = first.id
    }
    return initial
  })
  const [scenarios, setScenarios] = useState<ConfiguratorScenario[]>(
    [...initialScenarios].sort((a, b) => a.sort_order - b.sort_order)
  )
  const [applyingIds, setApplyingIds] = useState<Set<string>>(new Set())
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set())
  const [applyErrors, setApplyErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  if (!quote) {
    return (
      <div className="bg-white rounded-xl border border-dashed border-[#DDD8D2] py-16 text-center">
        <p className="text-sm text-[#6B6560]">
          Maak eerst een offerte aan op het Offerte-tabblad — de Configurator werkt per offerte.
        </p>
      </div>
    )
  }

  function optionsFor(section: ConfiguratorSection) {
    return options.filter((o) => o.section === section).sort((a, b) => a.sort_order - b.sort_order)
  }

  async function createOption(section: ConfiguratorSection, overrides: { name?: string; data?: ConfiguratorOptionData; cost_total?: number } = {}) {
    if (!quote) return
    const sectionOptions = optionsFor(section)
    const { data, error: insError } = await supabase
      .from('finka_configurator_options')
      .insert({
        quote_id: quote.id,
        section,
        name: overrides.name ?? `Optie ${sectionOptions.length + 1}`,
        sort_order: sectionOptions.length,
        data: overrides.data ?? {},
        cost_total: overrides.cost_total ?? 0,
      })
      .select()
      .single()
    if (insError) {
      setError(insError.message)
      return
    }
    const created = data as ConfiguratorOption
    setOptions((prev) => [...prev, created])
    setActiveIds((prev) => ({ ...prev, [section]: created.id }))
  }

  function duplicateOption(section: ConfiguratorSection) {
    const active = optionsFor(section).find((o) => o.id === activeIds[section])
    if (!active) return
    createOption(section, { name: `${active.name} (kopie)`, data: active.data, cost_total: active.cost_total })
  }

  async function updateOption(id: string, patch: OptionPatch) {
    setOptions((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)))
    const { error: updError } = await supabase
      .from('finka_configurator_options')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (updError) setError(updError.message)
  }

  async function deleteOption(section: ConfiguratorSection, id: string) {
    const remaining = optionsFor(section).filter((o) => o.id !== id)
    setOptions((prev) => prev.filter((o) => o.id !== id))
    setActiveIds((prev) => ({ ...prev, [section]: remaining[0]?.id }))
    const { error: delError } = await supabase.from('finka_configurator_options').delete().eq('id', id)
    if (delError) setError(delError.message)
  }

  async function createScenario() {
    if (!quote) return
    const { data, error: insError } = await supabase
      .from('finka_configurator_scenarios')
      .insert({ quote_id: quote.id, name: `Kostenoverzicht ${scenarios.length + 1}`, sort_order: scenarios.length })
      .select()
      .single()
    if (insError) {
      setError(insError.message)
      return
    }
    setScenarios((prev) => [...prev, data as ConfiguratorScenario])
  }

  async function updateScenario(id: string, patch: ScenarioPatch) {
    setScenarios((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
    const { error: updError } = await supabase
      .from('finka_configurator_scenarios')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (updError) setError(updError.message)
  }

  async function deleteScenario(id: string) {
    setScenarios((prev) => prev.filter((s) => s.id !== id))
    const { error: delError } = await supabase.from('finka_configurator_scenarios').delete().eq('id', id)
    if (delError) setError(delError.message)
  }

  // De kern van de Configurator: neemt de per onderdeel gekozen optie van dit
  // kostenoverzicht en zet 'm door naar de daadwerkelijke offerte —
  // kostprijs-opbouw + klantversie in finka_quotes, en de apparatuur-regels
  // in finka_quote_items (zodat de downloadgeschiedenis/diff-functie in
  // Offerte kloppend blijft). Werkt rechtstreeks op de database: Configurator
  // en Offerte zijn twee losse pagina's, geen gedeelde React-state.
  // Hoeveel tekstregels de offerte nu per onderdeel heeft, voor de keuze
  // welke teksten "Toepassen op Offerte" mag overschrijven.
  async function offerteRegels(): Promise<Partial<Record<ConfiguratorSection, number>>> {
    if (!quote) return {}
    const { data } = await supabase.from('finka_quotes').select('customer_sections').eq('id', quote.id).single()
    const secties = (Array.isArray(data?.customer_sections) ? data.customer_sections : []) as QuoteCustomerSection[]
    const uit: Partial<Record<ConfiguratorSection, number>> = {}
    for (const s of secties) {
      if (s.category === 'overig') continue
      const n = s.lines.filter((l) => l.text.trim()).length
      uit[s.category as ConfiguratorSection] = (uit[s.category as ConfiguratorSection] ?? 0) + n
    }
    return uit
  }

  // tekstVoor: van welke onderdelen de tekst in de offerte overschreven
  // wordt. De prijzen (kostprijs-opbouw) en de apparatuur-/accessoireregels
  // in de offerte worden altijd bijgewerkt; de klantteksten alleen waar
  // gekozen, zodat aanpassingen in de offerte niet ongemerkt verdwijnen.
  async function applyScenario(scenario: ConfiguratorScenario, tekstVoor: ConfiguratorSection[]) {
    const tekst = new Set(tekstVoor)
    if (!quote) return
    setApplyingIds((prev) => new Set(prev).add(scenario.id))
    setApplyErrors((prev) => ({ ...prev, [scenario.id]: '' }))
    try {
      const { data: freshQuote, error: fetchError } = await supabase
        .from('finka_quotes')
        .select('cost_breakdown, customer_sections')
        .eq('id', quote.id)
        .single()
      if (fetchError || !freshQuote) throw new Error(fetchError?.message ?? 'Offerte niet gevonden')

      let costBreakdown = withDefaultCostRows(freshQuote.cost_breakdown ?? [])
      let customerSections = Array.isArray(freshQuote.customer_sections) ? freshQuote.customer_sections : []

      const kasten = options.find((o) => o.id === scenario.kasten_option_id)
      const werkblad = options.find((o) => o.id === scenario.werkblad_option_id)
      const maatwerk = options.find((o) => o.id === scenario.maatwerk_option_id)
      const opslag = options.find((o) => o.id === scenario.opslag_option_id)
      const apparatuur = options.find((o) => o.id === scenario.apparatuur_option_id)
      const accessoires = options.find((o) => o.id === scenario.accessoires_option_id)

      // Eigen Euroline-tarieven in rijen van andere onderdelen — pas aan het
      // eind optellen, ná de eigen waarde van die rij (zie applyEurolineExtra).
      let eurolineExtra: Partial<Record<CostCategoryKey, number>> | null = null

      if (kasten) {
        const d = kasten.data as KastenOptionData
        costBreakdown = patchCostRow(costBreakdown, 'keukenkastjes', kasten.cost_total)
        if (tekst.has('kasten')) customerSections = replaceCategoryLines(customerSections, 'kasten', 'Kasten', d.summary_lines ?? [])
      }
      if (werkblad) {
        const d = werkblad.data as WerkbladOptionData
        costBreakdown = patchCostRow(costBreakdown, 'werkblad', werkblad.cost_total)
        if (tekst.has('werkblad')) customerSections = replaceCategoryLines(customerSections, 'werkblad', 'Werkblad', d.summary_lines ?? [])
      }
      if (maatwerk) {
        const d = maatwerk.data as Partial<MaatwerkOptionData>
        costBreakdown = patchCostRow(costBreakdown, 'maatwerk', maatwerk.cost_total)
        if (tekst.has('maatwerk')) customerSections = replaceCategoryLines(customerSections, 'maatwerk', 'Maatwerk', d.summary_lines ?? [])
      }
      if (opslag) {
        // Optie nog nooit aangeraakt (data === {}) → val terug op de
        // standaardinvoer, anders crasht computeEurolineTotals op een
        // ontbrekend veld.
        const d = opslag.data as Partial<OpslagOptionData>
        const inputs = d.euroline_inputs && Object.keys(d.euroline_inputs).length
          ? { ...DEFAULT_EUROLINE_INPUTS, ...d.euroline_inputs }
          : DEFAULT_EUROLINE_INPUTS
        const totals = computeEurolineTotals(inputs, eRates)
        costBreakdown = patchCostRow(costBreakdown, 'opslag', totals.opslag)
        costBreakdown = patchCostRow(costBreakdown, 'levering', totals.levering)
        costBreakdown = patchCostRow(costBreakdown, 'installatie', totals.installatie)
        costBreakdown = patchCostRow(costBreakdown, 'service', totals.service)
        costBreakdown = patchCostRow(costBreakdown, 'inmeten', totals.inmeten)
        eurolineExtra = totals.extra
      }
      // Apparatuur en accessoires werken identiek (zelfde datavorm), maar elk
      // met een eigen kostenrij, klantsectie en offerteregel-type — zo wist de
      // ene sectie nooit de regels van de andere.
      const itemSections: {
        option: ConfiguratorOption | undefined
        costKey: CostCategoryKey
        category: QuoteCustomerCategory
        title: string
        itemType: QuoteItemType
      }[] = [
        { option: apparatuur, costKey: 'apparatuur', category: 'apparatuur', title: 'Apparatuur', itemType: 'apparaat' },
        { option: accessoires, costKey: 'accessoires', category: 'accessoires', title: 'Accessoires', itemType: 'accessoire' },
      ]
      const itemsToReplace: { itemType: QuoteItemType; items: ApparatuurOptionData['items'] }[] = []
      for (const sectionSpec of itemSections) {
        if (!sectionSpec.option) continue
        const d = sectionSpec.option.data as Partial<ApparatuurOptionData>
        const items = d.items ?? []
        costBreakdown = patchCostRow(costBreakdown, sectionSpec.costKey, sectionSpec.option.cost_total)
        const itemLines = items
          .filter((i) => i.include_in_customer_view)
          .map((i) => {
            const appliance = i.appliance_id ? appliances.find((a) => a.id === i.appliance_id) : undefined
            if (appliance) return applianceCustomerText(appliance)
            return i.brand && i.model ? `${i.brand} ${i.model}` : i.description
          })
          .filter((text): text is string => !!text)
        if (tekst.has(sectionSpec.category as ConfiguratorSection)) {
          customerSections = replaceCategoryLines(customerSections, sectionSpec.category, sectionSpec.title, [...itemLines, ...(d.summary_lines ?? [])])
        }
        itemsToReplace.push({ itemType: sectionSpec.itemType, items })
      }

      if (eurolineExtra) {
        const patchedKeys = new Set<CostCategoryKey>([
          ...(kasten ? ['keukenkastjes' as const] : []),
          ...(werkblad ? ['werkblad' as const] : []),
          ...(maatwerk ? ['maatwerk' as const] : []),
          ...itemSections.filter((s) => s.option).map((s) => s.costKey),
        ])
        for (const key of Object.keys(EUROLINE_CUSTOM_RATE_CATEGORIES) as CostCategoryKey[]) {
          if (EUROLINE_OWN_COST_KEYS.includes(key)) continue
          costBreakdown = applyEurolineExtra(costBreakdown, key, eurolineExtra[key] ?? 0, patchedKeys.has(key))
        }
      }

      const { error: updError } = await supabase
        .from('finka_quotes')
        .update({ cost_breakdown: costBreakdown, customer_sections: customerSections, updated_at: new Date().toISOString() })
        .eq('id', quote.id)
      if (updError) throw new Error(updError.message)

      for (const { itemType, items } of itemsToReplace) {
        const { error: delError } = await supabase.from('finka_quote_items').delete().eq('quote_id', quote.id).eq('type', itemType)
        if (delError) throw new Error(delError.message)
        if (!items.length) continue
        // sort_order verder laten lopen na de al bestaande regels, i.p.v. bij 0
        // te beginnen — anders raken de nieuwe regels door elkaar gehusseld met
        // de product/dienst/maatwerk-regels die al in de tabel stonden. Per
        // type opnieuw tellen, want het vorige blok heeft er net regels bij
        // gezet.
        const { count } = await supabase
          .from('finka_quote_items')
          .select('id', { count: 'exact', head: true })
          .eq('quote_id', quote.id)
        const baseOrder = count ?? 0
        const { error: insError } = await supabase.from('finka_quote_items').insert(
          items.map((item, idx) => ({
            quote_id: quote.id,
            type: itemType,
            appliance_id: item.appliance_id,
            description: item.description,
            brand: item.brand,
            model: item.model,
            quantity: item.quantity,
            unit_price: item.unit_price,
            unit_price_source: 'in' as const,
            line_total: round2(item.quantity * item.unit_price),
            line_total_source: 'auto' as const,
            sort_order: baseOrder + idx,
            include_in_customer_view: item.include_in_customer_view,
          }))
        )
        if (insError) throw new Error(insError.message)
      }

      setAppliedIds((prev) => new Set(prev).add(scenario.id))
      setTimeout(() => {
        setAppliedIds((prev) => {
          const next = new Set(prev)
          next.delete(scenario.id)
          return next
        })
      }, 3000)
    } catch (err) {
      setApplyErrors((prev) => ({ ...prev, [scenario.id]: err instanceof Error ? err.message : 'Toepassen mislukt' }))
    } finally {
      setApplyingIds((prev) => {
        const next = new Set(prev)
        next.delete(scenario.id)
        return next
      })
    }
  }

  const optionsBySection: Record<ConfiguratorSection, ConfiguratorOption[]> = {
    kasten: optionsFor('kasten'),
    apparatuur: optionsFor('apparatuur'),
    accessoires: optionsFor('accessoires'),
    werkblad: optionsFor('werkblad'),
    maatwerk: optionsFor('maatwerk'),
    opslag: optionsFor('opslag'),
  }

  // Kranen/spoelbakken horen bij Accessoires, al het andere bij Apparatuur —
  // zo kan hetzelfde artikel niet in twee secties staan en dus niet dubbel in
  // de kostprijs belanden.
  const accessoireAppliances = appliances.filter((a) => ACCESSOIRE_APPLIANCE_TYPES.includes(a.type))
  const apparatuurAppliances = appliances.filter((a) => !ACCESSOIRE_APPLIANCE_TYPES.includes(a.type))

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-4 py-2.5">{error}</p>}

      {SECTIONS.map((section) => {
        const sectionOptions = optionsFor(section)
        const active = sectionOptions.find((o) => o.id === activeIds[section]) ?? sectionOptions[0]

        return (
          <div key={section} className="bg-white rounded-xl border border-[#DDD8D2] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-medium text-[#1C1B19]">{SECTION_LABELS[section]}</h3>
              <p className="text-xs text-[#6B6560] mt-0.5">{SECTION_DESCRIPTIONS[section]}</p>
            </div>

            {sectionOptions.length === 0 ? (
              <button
                type="button"
                onClick={() => createOption(section)}
                className="text-sm text-[#C9A96E] hover:underline"
              >
                + Eerste optie aanmaken
              </button>
            ) : (
              <>
                <OptionTabs
                  options={sectionOptions}
                  activeId={active?.id ?? null}
                  onSelect={(id) => setActiveIds((prev) => ({ ...prev, [section]: id }))}
                  onAdd={() => createOption(section)}
                  onDuplicate={() => duplicateOption(section)}
                  onRename={(id, name) => updateOption(id, { name })}
                  onDelete={(id) => deleteOption(section, id)}
                />
                {active && section === 'kasten' && (
                  <KastenOptionEditor
                    quoteId={quote.id}
                    option={active}
                    onChange={(patch) => updateOption(active.id, patch)}
                  />
                )}
                {active && section === 'werkblad' && (
                  <WerkbladOptionEditor
                    quoteId={quote.id}
                    wbRates={wbRates}
                    option={active}
                    onChange={(patch) => updateOption(active.id, patch)}
                  />
                )}
                {active && section === 'maatwerk' && (
                  <MaatwerkOptionEditor
                    quoteId={quote.id}
                    option={active}
                    onChange={(patch) => updateOption(active.id, patch)}
                  />
                )}
                {active && section === 'opslag' && (
                  <OpslagOptionEditor
                    rates={eRates}
                    option={active}
                    onChange={(patch) => updateOption(active.id, patch)}
                  />
                )}
                {active && section === 'apparatuur' && (
                  <ApparatuurOptionEditor
                    quoteId={quote.id}
                    appliances={apparatuurAppliances}
                    option={active}
                    onChange={(patch) => updateOption(active.id, patch)}
                  />
                )}
                {active && section === 'accessoires' && (
                  <ApparatuurOptionEditor
                    quoteId={quote.id}
                    appliances={accessoireAppliances}
                    option={active}
                    onChange={(patch) => updateOption(active.id, patch)}
                    pickerLabel="Accessoire uit bibliotheek"
                    uploadHint="Accessoires die niet uit de bibliotheek komen: upload de leveranciersofferte."
                  />
                )}
              </>
            )}
          </div>
        )
      })}

      {/* Kostenoverzichten — elk combineert precies één optie per onderdeel
         tot een vergelijkbaar totaal, en kan met "Toepassen op Offerte"
         daadwerkelijk naar de offerte doorgezet worden. */}
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-medium text-[#1C1B19]">Kostenoverzichten</h3>
          <p className="text-xs text-[#6B6560] mt-0.5">
            Vink per onderdeel de optie aan die je in dit overzicht wilt meenemen, en vergelijk het totaal met een ander overzicht.
          </p>
        </div>

        {scenarios.length === 0 ? (
          <button type="button" onClick={createScenario} className="text-sm text-[#C9A96E] hover:underline">
            + Eerste kostenoverzicht aanmaken
          </button>
        ) : (
          <div className="space-y-4">
            {scenarios.map((scenario) => (
              <ScenarioCard
                key={scenario.id}
                scenario={scenario}
                optionsBySection={optionsBySection}
                onSelectOption={(section, optionId) => updateScenario(scenario.id, { [SCENARIO_FIELD_BY_SECTION[section]]: optionId })}
                onRename={(name) => updateScenario(scenario.id, { name })}
                onDelete={() => deleteScenario(scenario.id)}
                onApply={(tekstVoor) => applyScenario(scenario, tekstVoor)}
                laadOfferteRegels={offerteRegels}
                canDelete={scenarios.length > 1}
                applying={applyingIds.has(scenario.id)}
                applied={appliedIds.has(scenario.id)}
                applyError={applyErrors[scenario.id] ?? ''}
                costBreakdown={withDefaultCostRows(quote?.cost_breakdown ?? [])}
                btwPercentage={quote?.btw_percentage ?? 21}
                eurolineRates={eRates}
              />
            ))}
            <Button variant="outline" size="sm" onClick={createScenario}>
              Extra kostenoverzicht toevoegen
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
