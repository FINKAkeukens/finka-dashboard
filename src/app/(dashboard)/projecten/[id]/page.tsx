export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import EditProjectForm from './EditProjectForm'
import TabBar from './TabBar'
import ComingSoonTab from './ComingSoonTab'
import HistoryTab from './HistoryTab'
import DocumentenTab from './DocumentenTab'
import QuoteEditor from './offerte/QuoteEditor'
import ConfiguratorTab from './ConfiguratorTab'
import PlanningTab from './PlanningTab'
import ProjectTijdlijn from './ProjectTijdlijn'
import { phaseLabelForStatus } from '@/lib/draaiboek'
import VragenlijstTab from './VragenlijstTab'
import MaatformulierTab from './MaatformulierTab'
import KeuzesTab, { type KeuzesSourceProject } from './KeuzesTab'
import FinancieelTab from './FinancieelTab'
import AansluitschemaTab from './AansluitschemaTab'
import MontageTab, { type MontageWallSuggestion } from './MontageTab'
import FacturenTab from './FacturenTab'
import { MoneybirdCostDocument, MoneybirdSalesInvoice, moneybirdConfigured, purchaseDocumentsForProject, salesInvoicesForProject, supplierForMoneybirdName, toCostDocument } from '@/lib/moneybird'
import { wallLetter } from '@/lib/montage'
import NotesPanel from './NotesPanel'
import ProjectNotesButton from './ProjectNotesButton'
import PortalActivityPanel from './PortalActivityPanel'
import KeuzemoduleTab from './keuzemodule/KeuzemoduleTab'
import { ProjectTimeSummary } from '@/components/ProjectTimer'
import { Appliance, Assignee, ChecklistCategoryItem, ChecklistItem, ChecklistTemplateItem, ConfiguratorOption, ConfiguratorScenario, ConnectionItem, ConnectionSchema, DefaultTexts, EurolineRates, Project, ProjectFinancialItem, ProjectFinancialLine, CostCategoryKey, ProjectMilestone, ProjectStatus, QuestionnaireCategoryItem, QuestionnaireResponse, QuestionnaireTemplateQuestion, Quote, QuoteDownloadMeta, QUOTE_DOWNLOAD_META_COLUMNS, QuoteItem, QuoteTextSnippet, WerkbladRates, PortalActivity, ProjectDocument, MaatformulierItem, MaatformulierSignoff, CustomerType, StandardDocument, ProjectKeuze, MontageWall, MontageNote } from '@/lib/types'
import { leadTimeDays, RETIRED_MILESTONE_KEY } from '@/lib/planning'
import { formatProjectDate, isOnHold, onHoldDays, projectDates, projectPhaseRows } from '@/lib/project-dates'
import { DEFAULT_TEXTS } from '@/lib/default-texts'
import { standardDocumentsFor, termsReferenceDate } from '@/lib/standard-documents'
import { laadKeukenindelingVoorOfferte } from '@/lib/offerte-keukenindeling'
import type { Keukenindeling } from '@/lib/offerte-kasten'

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const { id } = await params
  const { tab: tabParam = 'offerte' } = await searchParams
  // De losse Checklist-tab is opgegaan in de Planning-tab (tijdlijn); oude
  // links met ?tab=checklist komen daar uit.
  const tab = tabParam === 'checklist' ? 'planning' : tabParam
  const supabase = await createClient()

  // Alles wat bij élk tabblad nodig is, in één keer opgevraagd. Deze vijf
  // hangen alleen van `id` af en niet van elkaar, dus ze hoeven niet op
  // elkaar te wachten — sequentieel kostte dat vijf losse netwerkrondjes
  // (~85ms per stuk) vóórdat de tab-data überhaupt begon.
  const [
    { data: project },
    { data: statuses },
    { data: customers },
    { data: akkoordQuote },
    { data: timelineMilestonesData },
    { data: portalActivityData },
  ] = await Promise.all([
    supabase
      .from('finka_projects')
      .select('*, customer:finka_customers(id, first_name, last_name), status:finka_project_statuses(id, label, color)')
      .eq('id', id)
      .maybeSingle(),
    supabase.from('finka_project_statuses').select('*').order('sort_order'),
    supabase.from('finka_customers').select('id, first_name, last_name').order('first_name'),
    // Bronnen voor de automatische mijlpaaldatums (akkoord/montage/afronding) —
    // zie projectDates() in src/lib/project-dates.ts. Altijd ophalen, want de
    // tijdlijn staat bovenaan bij elk tabblad.
    supabase
      .from('finka_quotes')
      .select('akkoord_at')
      .eq('project_id', id)
      .not('akkoord_at', 'is', null)
      .order('akkoord_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('finka_project_milestones')
      .select('milestone_key, date')
      .eq('project_id', id)
      .in('milestone_key', ['montage_start', 'oplevering']),
    // Nog niet gezien door staff — voedt het meldingenblok bovenaan.
    supabase
      .from('finka_portal_activity')
      .select('*')
      .eq('project_id', id)
      .is('seen_at', null)
      .order('created_at', { ascending: false }),
  ])

  // .maybeSingle() i.p.v. .single() hierboven: bij een onbekend project geeft
  // .single() een query-fout, terwijl we hier gewoon een 404 willen tonen.
  if (!project) notFound()
  const projectRow = project as Project
  const statusList = (statuses ?? []) as ProjectStatus[]
  const portalActivity = (portalActivityData ?? []) as PortalActivity[]

  const dates = projectDates(projectRow, {
    quoteAkkoordAt: (akkoordQuote as { akkoord_at: string | null } | null)?.akkoord_at,
    milestones: (timelineMilestonesData ?? []) as Pick<ProjectMilestone, 'milestone_key' | 'date'>[],
  })

  let historyEntries: Array<{ id: string; field_name: string | null; old_value: string | null; new_value: string | null; action: string; changed_by: string | null; changed_at: string }> = []
  if (tab === 'historie') {
    const { data } = await supabase
      .from('finka_audit_log')
      .select('*')
      .eq('table_name', 'finka_projects')
      .eq('record_id', id)
      .order('changed_at', { ascending: false })
    historyEntries = data ?? []
  }

  // Planning-tab = tijdlijn van checklist + afspraken samen, dus daar ook
  // de checklist-punten en het draaiboek (sjabloon + kopjes) bij.
  let milestones: ProjectMilestone[] = []
  let checklistItems: ChecklistItem[] = []
  let checklistTemplates: ChecklistTemplateItem[] = []
  let checklistCategories: ChecklistCategoryItem[] = []
  let assignees: Assignee[] = []
  if (tab === 'planning') {
    const [{ data: msData }, { data: itemsData }, { data: tplData }, { data: catData }, { data: assigneeData }] = await Promise.all([
      supabase.from('finka_project_milestones').select('*').eq('project_id', id).neq('milestone_key', RETIRED_MILESTONE_KEY).order('sort_order'),
      supabase.from('finka_checklist_items').select('*').eq('project_id', id).order('sort_order'),
      supabase.from('finka_checklist_templates').select('*').order('sort_order'),
      supabase.from('finka_checklist_categories').select('*').order('sort_order'),
      supabase.from('finka_assignees').select('*').order('sort_order'),
    ])
    assignees = (assigneeData ?? []) as Assignee[]
    milestones = (msData ?? []) as ProjectMilestone[]
    checklistItems = (itemsData ?? []) as ChecklistItem[]
    checklistTemplates = (tplData ?? []) as ChecklistTemplateItem[]
    checklistCategories = (catData ?? []) as ChecklistCategoryItem[]
  }

  let questionnaireCategories: QuestionnaireCategoryItem[] = []
  let questionnaireQuestions: QuestionnaireTemplateQuestion[] = []
  let questionnaireResponses: QuestionnaireResponse[] = []
  if (tab === 'vragenlijst') {
    const [{ data: categoriesData }, { data: questionsData }, { data: responsesData }] = await Promise.all([
      supabase.from('finka_questionnaire_categories').select('*').order('sort_order'),
      supabase.from('finka_questionnaire_templates').select('*').order('sort_order'),
      supabase.from('finka_questionnaire_responses').select('*').eq('project_id', id),
    ])
    questionnaireCategories = (categoriesData ?? []) as QuestionnaireCategoryItem[]
    questionnaireQuestions = (questionsData ?? []) as QuestionnaireTemplateQuestion[]
    questionnaireResponses = (responsesData ?? []) as QuestionnaireResponse[]
  }

  let maatformulierItems: MaatformulierItem[] = []
  let maatformulierSignoff: MaatformulierSignoff | null = null
  if (tab === 'maatformulier') {
    const [{ data: mfItems }, { data: mfSignoff }] = await Promise.all([
      supabase.from('finka_maatformulier_items').select('*').eq('project_id', id).order('sort_order'),
      supabase.from('finka_maatformulier_signoff').select('*').eq('project_id', id).maybeSingle(),
    ])
    maatformulierItems = (mfItems ?? []) as MaatformulierItem[]
    maatformulierSignoff = mfSignoff as MaatformulierSignoff | null
  }

  // Keuzes: de vragen van dit project, en andere projecten met keuzes om
  // vragen uit over te nemen.
  let keuzes: ProjectKeuze[] = []
  let keuzesSources: KeuzesSourceProject[] = []
  if (tab === 'keuzes') {
    const [{ data: keuzesData }, { data: otherData }] = await Promise.all([
      supabase.from('finka_project_keuzes').select('*').eq('project_id', id).order('sort_order'),
      supabase
        .from('finka_project_keuzes')
        .select('project_id, project:finka_projects(reference_number, title)')
        .neq('project_id', id),
    ])
    keuzes = (keuzesData ?? []) as ProjectKeuze[]
    const byProject = new Map<string, KeuzesSourceProject>()
    for (const row of (otherData ?? []) as unknown as { project_id: string; project: { reference_number: string; title: string } | null }[]) {
      const existing = byProject.get(row.project_id)
      if (existing) existing.count++
      else byProject.set(row.project_id, { id: row.project_id, label: row.project ? `${row.project.reference_number} · ${row.project.title.trim()}` : 'Project', count: 1 })
    }
    keuzesSources = [...byProject.values()].sort((a, b) => b.label.localeCompare(a.label))
  }

  let financialItems: ProjectFinancialItem[] = []
  let financialLines: ProjectFinancialLine[] = []
  let moneybirdCosts: MoneybirdCostDocument[] | null = null
  let moneybirdCostsError: string | null = null
  const supplierCategories: Record<string, CostCategoryKey> = {}
  let financialBtwPercentage = 21
  if (tab === 'financieel') {
    const [{ data: financialsData }, { data: linesData }, { data: latestQuote }] = await Promise.all([
      supabase.from('finka_project_financials').select('*').eq('project_id', id),
      supabase.from('finka_project_financial_lines').select('*').eq('project_id', id).order('created_at'),
      supabase
        .from('finka_quotes')
        .select('btw_percentage')
        .eq('project_id', id)
        .is('archived_at', null)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    financialItems = (financialsData ?? []) as ProjectFinancialItem[]
    financialLines = (linesData ?? []) as ProjectFinancialLine[]
    if (moneybirdConfigured()) {
      try {
        const docs = await purchaseDocumentsForProject(projectRow.reference_number)
        // Wat er van deze documenten al bij andere projecten is toegevoegd
        // (een factuur kan voor meerdere projecten zijn).
        const { data: otherLines } = docs.length
          ? await supabase
              .from('finka_project_financial_lines')
              .select('moneybird_document_id, bedrag, project:finka_projects(reference_number)')
              .in('moneybird_document_id', docs.map((d) => d.id))
              .neq('project_id', id)
          : { data: [] }
        const elsewhere = new Map<string, { project: string; amount: number }[]>()
        for (const l of (otherLines ?? []) as unknown as { moneybird_document_id: string; bedrag: number; project: { reference_number: string } | null }[]) {
          const list = elsewhere.get(l.moneybird_document_id) ?? []
          const project = l.project?.reference_number ?? 'ander project'
          const entry = list.find((e) => e.project === project)
          if (entry) entry.amount += Number(l.bedrag)
          else list.push({ project, amount: Number(l.bedrag) })
          elsewhere.set(l.moneybird_document_id, list)
        }
        moneybirdCosts = docs.map((d) => toCostDocument(d, projectRow.reference_number, elsewhere.get(d.id)))
        // Standaard kostenonderdeel van de leverancier (Leveranciers), op naam
        // gekoppeld aan de Moneybird-leverancier.
        const { data: supplierRows } = await supabase.from('finka_suppliers').select('name, default_cost_category').not('default_cost_category', 'is', null)
        const withDefault = (supplierRows ?? []) as { name: string; default_cost_category: CostCategoryKey }[]
        for (const doc of moneybirdCosts) {
          const supplier = doc.supplierId && supplierForMoneybirdName(doc.supplier, withDefault)
          if (supplier) supplierCategories[doc.supplierId!] = supplier.default_cost_category
        }
      } catch (err) {
        moneybirdCostsError = err instanceof Error ? err.message : 'Moneybird kon niet worden bereikt.'
      }
    }
    financialBtwPercentage = (latestQuote as { btw_percentage: number } | null)?.btw_percentage ?? 21
  }

  let connectionItems: ConnectionItem[] = []
  let connectionSchema: ConnectionSchema | null = null
  let vooraanzichtUrls: string[] = []
  let aansluitschemaDefaultTexts: DefaultTexts = DEFAULT_TEXTS
  if (tab === 'aansluitschema') {
    const [{ data: itemsData }, { data: schemaData }, { data: latestQuote }, { data: defaultTextsData }] = await Promise.all([
      supabase.from('finka_connection_items').select('*').eq('project_id', id).order('sort_order'),
      supabase.from('finka_connection_schema').select('*').eq('project_id', id).maybeSingle(),
      supabase
        .from('finka_quotes')
        .select('vooraanzicht_urls')
        .eq('project_id', id)
        .is('archived_at', null)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('finka_default_texts').select('*').limit(1).maybeSingle(),
    ])
    connectionItems = (itemsData ?? []) as ConnectionItem[]
    connectionSchema = schemaData as ConnectionSchema | null
    vooraanzichtUrls = (latestQuote as { vooraanzicht_urls: string[] | null } | null)?.vooraanzicht_urls ?? []
    aansluitschemaDefaultTexts = defaultTextsData ? { ...DEFAULT_TEXTS, ...(defaultTextsData as DefaultTexts) } : DEFAULT_TEXTS
  }

  let montageWalls: MontageWall[] = []
  let montageNotes: MontageNote[] = []
  let montageSuggestions: MontageWallSuggestion[] = []
  let montagePlattegrond: string | null = null
  if (tab === 'montage') {
    const [{ data: wallsData }, { data: notesData }, { data: schemaData }, { data: latestQuote }] = await Promise.all([
      supabase.from('finka_montage_walls').select('*').eq('project_id', id).order('sort_order'),
      supabase.from('finka_montage_notes').select('*').eq('project_id', id),
      supabase.from('finka_connection_schema').select('wanden').eq('project_id', id).maybeSingle(),
      supabase
        .from('finka_quotes')
        .select('vooraanzicht_urls, plattegrond_url')
        .eq('project_id', id)
        .is('archived_at', null)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    montageWalls = (wallsData ?? []) as MontageWall[]
    montageNotes = (notesData ?? []) as MontageNote[]
    montagePlattegrond = (latestQuote as { plattegrond_url: string | null } | null)?.plattegrond_url ?? null
    // Vooraanzichten om over te nemen: de wanden uit het aansluitschema (met
    // hun naam), anders de vooraanzichten uit de offerte.
    const wanden = ((schemaData as Pick<ConnectionSchema, 'wanden'> | null)?.wanden ?? []).filter((w) => w.bron_afbeelding_url)
    montageSuggestions = wanden.length
      ? wanden.map((w, i) => ({ label: w.label || `Wand ${wallLetter(i)}`, image_url: w.bron_afbeelding_url! }))
      : ((latestQuote as { vooraanzicht_urls: string[] | null } | null)?.vooraanzicht_urls ?? []).map((url, i) => ({
          label: `Wand ${wallLetter(i)}`,
          image_url: url,
        }))
  }

  let salesInvoices: MoneybirdSalesInvoice[] = []
  let salesInvoicesError: string | null = null
  if (tab === 'facturen') {
    if (!moneybirdConfigured()) salesInvoicesError = 'Moneybird is nog niet gekoppeld (MONEYBIRD_API_TOKEN / MONEYBIRD_ADMINISTRATION_ID ontbreken).'
    else {
      try {
        salesInvoices = await salesInvoicesForProject(projectRow.reference_number)
      } catch (err) {
        salesInvoicesError = err instanceof Error ? err.message : 'Moneybird kon niet worden bereikt.'
      }
    }
  }

  let documentDownloads: QuoteDownloadMeta[] = []
  let projectDocuments: ProjectDocument[] = []
  let customerType: CustomerType | null = null
  let portalStandardDocuments: StandardDocument[] = []
  if (tab === 'documenten') {
    const [{ data: quotesForProject }, { data: documentsData }, { data: customerTypeData }, { data: standardDocsData }] = await Promise.all([
      supabase.from('finka_quotes').select('id').eq('project_id', id),
      supabase
        .from('finka_project_documents')
        .select('*')
        .eq('project_id', id)
        .order('uploaded_at', { ascending: false }),
      // Los opgehaald (niet in de project-select bovenaan), zodat alleen dit
      // tabblad iets merkt als migratie-sectie 81 nog niet gedraaid is.
      (project as Project).customer_id
        ? supabase.from('finka_customers').select('customer_type').eq('id', (project as Project).customer_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from('finka_standard_documents').select('*').eq('active', true),
    ])
    projectDocuments = (documentsData ?? []) as ProjectDocument[]
    customerType = (customerTypeData as { customer_type: CustomerType } | null)?.customer_type ?? null
    portalStandardDocuments = standardDocumentsFor(
      (standardDocsData ?? []) as StandardDocument[],
      customerType,
      termsReferenceDate([(akkoordQuote as { akkoord_at: string } | null)?.akkoord_at])
    )
    const quoteIds = (quotesForProject ?? []).map((q) => q.id)
    if (quoteIds.length) {
      const { data } = await supabase
        .from('finka_quote_downloads')
        .select(QUOTE_DOWNLOAD_META_COLUMNS)
        .in('quote_id', quoteIds)
        .order('downloaded_at', { ascending: false })
      documentDownloads = (data ?? []) as unknown as QuoteDownloadMeta[]
    }
  }

  let quote: Quote | null = null
  let quoteItems: QuoteItem[] = []
  let quoteDownloads: QuoteDownloadMeta[] = []
  let appliances: Appliance[] = []
  let eurolineRates: EurolineRates | null = null
  let werkbladRates: WerkbladRates | null = null
  let configuratorOptions: ConfiguratorOption[] = []
  let configuratorScenarios: ConfiguratorScenario[] = []
  let offerteDefaultTexts: DefaultTexts = DEFAULT_TEXTS
  let quoteTextSnippets: QuoteTextSnippet[] = []
  let keukenindeling: Keukenindeling | null = null
  if (tab === 'offerte' || tab === 'configurator') {
    const [{ data: quoteData }, { data: applianceData }, { data: ratesData }, { data: werkbladRatesData }] = await Promise.all([
      supabase
        .from('finka_quotes')
        .select('*')
        .eq('project_id', id)
        .is('archived_at', null)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('finka_appliances').select('*').is('archived_at', null).order('brand'),
      supabase.from('finka_euroline_rates').select('*').limit(1).maybeSingle(),
      supabase.from('finka_werkblad_rates').select('*').limit(1).maybeSingle(),
    ])
    quote = quoteData as Quote | null
    appliances = (applianceData ?? []) as Appliance[]
    eurolineRates = ratesData as EurolineRates | null
    werkbladRates = werkbladRatesData as WerkbladRates | null

    if (quote && tab === 'offerte') {
      const [{ data: itemsData }, { data: downloadsData }, { data: defaultTextsData }, { data: snippetsData }] = await Promise.all([
        supabase.from('finka_quote_items').select('*').eq('quote_id', quote.id).order('sort_order'),
        supabase.from('finka_quote_downloads').select(QUOTE_DOWNLOAD_META_COLUMNS).eq('quote_id', quote.id).order('downloaded_at', { ascending: false }),
        supabase.from('finka_default_texts').select('*').limit(1).maybeSingle(),
        supabase.from('finka_quote_text_snippets').select('*').order('sort_order'),
      ])
      quoteTextSnippets = (snippetsData ?? []) as QuoteTextSnippet[]
      keukenindeling = await laadKeukenindelingVoorOfferte(id)
      quoteItems = (itemsData ?? []) as QuoteItem[]
      quoteDownloads = (downloadsData ?? []) as unknown as QuoteDownloadMeta[]
      // Merge i.p.v. harde ?? fallback: als de rij bestaat maar een nieuw
      // toegevoegd tekstveld nog mist, voorkomt dit een leeg veld i.p.v.
      // alleen de hele rij te negeren. Zelfde patroon als eurolineRates.
      offerteDefaultTexts = defaultTextsData ? { ...DEFAULT_TEXTS, ...(defaultTextsData as DefaultTexts) } : DEFAULT_TEXTS
    }

    if (quote && tab === 'configurator') {
      const [{ data: optionsData }, { data: scenariosData }] = await Promise.all([
        supabase.from('finka_configurator_options').select('*').eq('quote_id', quote.id).order('sort_order'),
        supabase.from('finka_configurator_scenarios').select('*').eq('quote_id', quote.id).order('sort_order'),
      ])
      configuratorOptions = (optionsData ?? []) as ConfiguratorOption[]
      configuratorScenarios = (scenariosData ?? []) as ConfiguratorScenario[]
    }
  }

  // Keukenindeling: veel kolommen naast de plattegrond, dus breder.
  return (
    <div className={`p-4 md:p-8 ${tab === 'keuzemodule' ? 'max-w-[1800px]' : 'max-w-7xl'}`}>
      <Link href="/projecten" className="flex items-center gap-1.5 text-sm text-[#6B6560] hover:text-[#1C1B19] mb-6">
        <ArrowLeft size={14} />
        Terug naar projecten
      </Link>

      <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <h1 className="text-2xl font-semibold text-[#1C1B19]">{projectRow.title}</h1>
          {projectRow.status && (
            <span
              className="text-xs px-2 py-0.5 rounded-full border"
              style={{ borderColor: projectRow.status.color, color: projectRow.status.color }}
            >
              {projectRow.status.label}
            </span>
          )}
        </div>
        <p className="text-sm font-mono text-[#6B6560]">{projectRow.reference_number}</p>
        {projectRow.customer && (
          <Link href={`/klanten/${projectRow.customer.id}`} className="text-sm text-[#C9A96E] hover:underline">
            {projectRow.customer.first_name} {projectRow.customer.last_name} →
          </Link>
        )}
        <ProjectTimeSummary projectId={id} />

        {/* Tijdlijn: eerste contact → akkoord → montage → afronding, met per
            fase de doorlooptijd sinds de vorige. De laatste drie datums komen
            automatisch uit offerte/Planning tenzij handmatig ingevuld — zie
            projectDates() in src/lib/project-dates.ts. */}
        <div className="mt-4 bg-white rounded-xl border border-[#DDD8D2] overflow-hidden max-w-md">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#DDD8D2] bg-[#F7F5F2] text-xs text-[#6B6560]">
                <th className="text-left px-5 py-2 font-medium">Fase</th>
                <th className="text-left px-5 py-2 font-medium">Datum</th>
                <th className="text-right px-5 py-2 font-medium">Doorlooptijd</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE9]">
              {projectPhaseRows(dates).map((row) => (
                <tr key={row.label}>
                  <td className="px-5 py-2 text-[#6B6560]">{row.label}</td>
                  <td className={`px-5 py-2 ${row.date ? 'text-[#1C1B19]' : 'text-[#9A948D]'}`}>
                    {formatProjectDate(row.date)}
                  </td>
                  <td className="px-5 py-2 text-right tabular-nums text-[#6B6560]">
                    {row.daysSincePrevious !== null ? `${row.daysSincePrevious} dagen` : '—'}
                  </td>
                </tr>
              ))}
              {/* Ligt het project stil, dan telt die tijd los mee — tot
                  vandaag, want er is geen einddatum zolang het on hold staat. */}
              {isOnHold(project) && (
                <tr>
                  <td className="px-5 py-2 text-[#C9A96E]">On hold sinds</td>
                  <td className={`px-5 py-2 ${projectRow.on_hold_since ? 'text-[#1C1B19]' : 'text-[#9A948D]'}`}>
                    {formatProjectDate(projectRow.on_hold_since)}
                  </td>
                  <td className="px-5 py-2 text-right tabular-nums text-[#6B6560]">
                    {onHoldDays(projectRow.on_hold_since) !== null ? `${onHoldDays(projectRow.on_hold_since)} dagen` : '—'}
                  </td>
                </tr>
              )}
            </tbody>
            {projectRow.first_contact_date && (
              <tfoot>
                <tr className="border-t border-[#DDD8D2] bg-[#F7F5F2]">
                  <td className="px-5 py-2 text-xs font-medium text-[#1C1B19]" colSpan={2}>
                    {dates.afronding.date ? 'Totale doorlooptijd' : 'Loopt nu'}
                  </td>
                  <td className="px-5 py-2 text-right text-xs font-medium tabular-nums text-[#1C1B19]">
                    {dates.afronding.date
                      ? `${leadTimeDays(projectRow.first_contact_date) - leadTimeDays(dates.afronding.date)} dagen`
                      : `${leadTimeDays(projectRow.first_contact_date)} dagen`}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <PortalActivityPanel activity={portalActivity} />

      <div className="mb-6">
        <EditProjectForm project={projectRow} statuses={statusList} customers={customers ?? []} />
      </div>

      <TabBar activeTab={tab} />

      {tab === 'historie' ? (
        <HistoryTab entries={historyEntries} />
      ) : tab === 'configurator' ? (
        <ConfiguratorTab
          quote={quote}
          options={configuratorOptions}
          scenarios={configuratorScenarios}
          werkbladRates={werkbladRates}
          eurolineRates={eurolineRates}
          appliances={appliances}
        />
      ) : tab === 'offerte' ? (
        <QuoteEditor projectId={id} quote={quote} items={quoteItems} downloads={quoteDownloads} appliances={appliances} defaultTexts={offerteDefaultTexts} textSnippets={quoteTextSnippets} keukenindeling={keukenindeling} />
      ) : tab === 'financieel' ? (
        <FinancieelTab
          items={financialItems}
          lines={financialLines}
          referenceNumber={projectRow.reference_number}
          moneybirdCosts={moneybirdCosts}
          moneybirdCostsError={moneybirdCostsError}
          supplierCategories={supplierCategories}
          btwPercentage={financialBtwPercentage}
          akkoordDate={dates.akkoord.date}
          afrondingDate={dates.afronding.date}
        />
      ) : tab === 'planning' ? (
        <div className="space-y-6">
          <ProjectTijdlijn
            projectId={id}
            currentPhaseLabel={phaseLabelForStatus(checklistCategories, projectRow.status_id, projectRow.status?.label ?? null)}
            items={checklistItems}
            templates={checklistTemplates}
            categories={checklistCategories}
            milestones={milestones}
            assignees={assignees}
          />
          {/* Volledige afspraken-editor (eigen afspraken toevoegen, notities)
              — ingeklapt, de tijdlijn hierboven dekt het dagelijkse werk. De
              key laat 'm opnieuw opstarten zodra de tijdlijn een mijlpaal
              wijzigt (router.refresh), anders toont hij verouderde datums. */}
          <details>
            <summary className="cursor-pointer select-none text-sm font-medium text-[#6B6560] hover:text-[#1C1B19] mb-3">
              Alle afspraken bewerken
            </summary>
            <PlanningTab
              key={milestones.map((m) => `${m.id}:${m.updated_at}:${m.date}:${m.status}`).join('|')}
              projectId={id}
              milestones={milestones}
              assignees={assignees}
            />
          </details>
        </div>
      ) : tab === 'vragenlijst' ? (
        <VragenlijstTab projectId={id} categories={questionnaireCategories} questions={questionnaireQuestions} responses={questionnaireResponses} />
      ) : tab === 'keuzes' ? (
        <KeuzesTab
          projectId={id}
          keuzes={keuzes}
          submittedAt={projectRow.keuzes_submitted_at ?? null}
          submittedBy={projectRow.keuzes_submitted_by ?? null}
          sourceProjects={keuzesSources}
        />
      ) : tab === 'maatformulier' ? (
        <MaatformulierTab projectId={id} items={maatformulierItems} signoff={maatformulierSignoff} />
      ) : tab === 'aansluitschema' ? (
        <AansluitschemaTab
          projectId={id}
          project={projectRow}
          items={connectionItems}
          schema={connectionSchema}
          vooraanzichtUrls={vooraanzichtUrls}
          defaultTexts={aansluitschemaDefaultTexts}
        />
      ) : tab === 'montage' ? (
        <MontageTab
          projectId={id}
          walls={montageWalls}
          notes={montageNotes}
          suggestions={montageSuggestions}
          quotePlattegrondUrl={montagePlattegrond}
          customPlattegrondUrl={projectRow.montage_plattegrond_url ?? null}
        />
      ) : tab === 'keuzemodule' ? (
        <KeuzemoduleTab projectId={id} customerId={(project as Project).customer_id} actief={!!(project as Project).keuzemodule_actief} />
      ) : tab === 'notities' ? (
        <NotesPanel projectId={id} />
      ) : tab === 'facturen' ? (
        <FacturenTab referenceNumber={projectRow.reference_number} invoices={salesInvoices} error={salesInvoicesError} />
      ) : tab === 'documenten' ? (
        <DocumentenTab
          projectId={id}
          downloads={documentDownloads}
          documents={projectDocuments}
          customerId={(project as Project).customer_id}
          customerType={customerType}
          standardDocuments={portalStandardDocuments}
          termsFixedOn={(akkoordQuote as { akkoord_at: string } | null)?.akkoord_at ?? null}
        />
      ) : (
        <ComingSoonTab
          moduleName={
            { klantkeuzes: 'Klantkeuzes (moodboard)', facturen: 'Facturen' }[tab] ?? 'Deze module'
          }
        />
      )}

      {tab !== 'notities' && <ProjectNotesButton projectId={id} />}
    </div>
  )
}
