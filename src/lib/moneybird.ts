// Moneybird-koppeling (alleen lezen, alleen op de server): verkoopfacturen en
// inkoopdocumenten die bij een project horen. Token en administratie staan in
// MONEYBIRD_API_TOKEN / MONEYBIRD_ADMINISTRATION_ID (persoonlijke API-token met
// de rechten Verkoopfacturen en Documenten). Moneybird staat ±150 verzoeken per
// paar minuten toe, dus de lijsten worden 5 minuten gecachet (tag 'moneybird')
// en per project gefilterd i.p.v. per project opnieuw opgevraagd. Eerder
// verversen: de webhook (api/moneybird/webhook) of de knop "Vernieuwen".

const BASE = 'https://moneybird.com/api/v2'
const CACHE_SECONDS = 300
// Facturen vanaf vorig jaar t/m volgend jaar — ruim genoeg voor lopende projecten.
const MAX_PAGES = 20

export interface MoneybirdSalesInvoice {
  id: string
  invoice_id: string | null
  reference: string | null
  invoice_date: string | null
  due_date: string | null
  state: string
  total_price_incl_tax: string
  total_price_excl_tax: string
  total_paid: string
  total_unpaid: string
  paid_at: string | null
  url: string
  contact: { company_name: string | null; firstname: string | null; lastname: string | null } | null
}

export interface MoneybirdPurchaseDocument {
  id: string
  kind: 'inkoopfactuur' | 'bonnetje'
  reference: string | null
  date: string | null
  due_date: string | null
  state: string
  paid_at: string | null
  total_price_incl_tax: string
  total_price_excl_tax: string
  contact_id: string | null
  contact: {
    company_name: string | null
    firstname: string | null
    lastname: string | null
    email?: string | null
    phone?: string | null
  } | null
  notes: { note: string | null }[]
  details: { description: string | null }[]
}

export function moneybirdConfigured() {
  return !!process.env.MONEYBIRD_API_TOKEN && !!process.env.MONEYBIRD_ADMINISTRATION_ID
}

export function moneybirdUrl(path: string) {
  return `https://moneybird.com/${process.env.MONEYBIRD_ADMINISTRATION_ID}/${path}`
}

function periodFilter() {
  const year = new Date().getFullYear()
  return `period:${year - 1}0101..${year + 1}1231`
}

async function listAll<T>(path: string, filter: string): Promise<T[]> {
  const all: T[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${BASE}/${process.env.MONEYBIRD_ADMINISTRATION_ID}/${path}.json?per_page=100&page=${page}&filter=${encodeURIComponent(filter)}`
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.MONEYBIRD_API_TOKEN}` },
      next: { revalidate: CACHE_SECONDS, tags: ['moneybird'] },
    })
    if (!res.ok) throw new Error(`Moneybird gaf een fout (${res.status}) bij ${path}`)
    const batch = (await res.json()) as T[]
    all.push(...batch)
    if (batch.length < 100) break
  }
  return all
}

// Projectnummer zoals in het dashboard: FP-2026-0123. In Moneybird staat het
// soms zonder "FP-" of met minder cijfers (2026-0118, FP-2026-007); die
// varianten tellen ook. Bij inkoopdocumenten is de FP- verplicht: daar staan
// ook factuurnummers van leveranciers die op 2026-0040 kunnen lijken.
const PROJECT_RE = /(?:^|[^\w-])(FP-?)?(20\d{2})-0*(\d{1,4})(?![\w-])/gi

function projectNumbers(text: string | null | undefined, requirePrefix: boolean): string[] {
  if (!text) return []
  return [...text.matchAll(PROJECT_RE)]
    .filter((m) => !requirePrefix || m[1])
    .map((m) => `FP-${m[2]}-${m[3].padStart(4, '0')}`)
}

export function normalizeProjectNumber(ref: string) {
  return projectNumbers(ref, false)[0] ?? ref.trim().toUpperCase()
}

export async function salesInvoicesForProject(referenceNumber: string): Promise<MoneybirdSalesInvoice[]> {
  const target = normalizeProjectNumber(referenceNumber)
  const invoices = await listAll<MoneybirdSalesInvoice>('sales_invoices', `state:all,${periodFilter()}`)
  return invoices
    .filter((inv) => projectNumbers(inv.reference, false).includes(target))
    .sort((a, b) => (b.invoice_date ?? '').localeCompare(a.invoice_date ?? ''))
}

async function allPurchaseDocuments(): Promise<MoneybirdPurchaseDocument[]> {
  const filter = `state:all,${periodFilter()}`
  const [invoices, receipts] = await Promise.all([
    listAll<Omit<MoneybirdPurchaseDocument, 'kind'>>('documents/purchase_invoices', filter),
    listAll<Omit<MoneybirdPurchaseDocument, 'kind'>>('documents/receipts', filter),
  ])
  return [
    ...invoices.map((d) => ({ ...d, kind: 'inkoopfactuur' as const })),
    ...receipts.map((d) => ({ ...d, kind: 'bonnetje' as const })),
  ]
}

// Inkoopfacturen en bonnetjes waarin het projectnummer staat: in een notitie
// bij het document of in de omschrijving van een regel.
export async function purchaseDocumentsForProject(referenceNumber: string): Promise<MoneybirdPurchaseDocument[]> {
  const target = normalizeProjectNumber(referenceNumber)
  return (await allPurchaseDocuments())
    .filter((doc) => mentionedProjects(doc).includes(target))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

// Projectnummer → ID's van de inkoopdocumenten waarin het staat (voor het
// overzicht op /financieel).
export async function purchaseDocumentIdsByProject(): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  for (const doc of await allPurchaseDocuments()) {
    for (const project of mentionedProjects(doc)) map.set(project, [...(map.get(project) ?? []), doc.id])
  }
  return map
}

// Wat het Financieel-tabblad (client) van een inkoopdocument nodig heeft.
export interface MoneybirdCostDocument {
  id: string
  kind: MoneybirdPurchaseDocument['kind']
  supplierId: string | null
  supplier: string
  reference: string | null
  // Omschrijving(en) van de factuurregels, om te zien wat erop staat.
  description: string
  date: string | null
  amountExcl: number
  // Andere projectnummers die in het document staan (factuur voor meerdere
  // projecten), en wat daar al van is toegevoegd.
  otherProjects: string[]
  elsewhere: { project: string; amount: number }[]
  paid: boolean
  paidAt: string | null
  url: string
}

// Alle projectnummers (met FP-) in de notities en regelomschrijvingen.
function mentionedProjects(doc: Pick<MoneybirdPurchaseDocument, 'notes' | 'details'>) {
  const texts = [...(doc.notes ?? []).map((n) => n.note), ...(doc.details ?? []).map((d) => d.description)]
  return [...new Set(texts.flatMap((t) => projectNumbers(t, true)))]
}

export function toCostDocument(
  doc: MoneybirdPurchaseDocument,
  referenceNumber: string,
  elsewhere: { project: string; amount: number }[] = []
): MoneybirdCostDocument {
  const self = normalizeProjectNumber(referenceNumber)
  return {
    otherProjects: mentionedProjects(doc).filter((p) => p !== self),
    elsewhere,
    id: doc.id,
    kind: doc.kind,
    supplierId: doc.contact_id,
    supplier: contactName(doc.contact),
    reference: doc.reference,
    description: (doc.details ?? []).map((d) => d.description).filter(Boolean).join(' · '),
    date: doc.date,
    amountExcl: Number(doc.total_price_excl_tax ?? 0),
    paid: doc.state === 'paid',
    paidAt: doc.paid_at ? doc.paid_at.slice(0, 10) : null,
    url: moneybirdUrl(`documents/${doc.id}`),
  }
}

// Leveranciers = de contacten van inkoopfacturen en bonnetjes (zo staan er
// geen klanten tussen), op naam gesorteerd — voor "Nieuwe leverancier".
export interface MoneybirdSupplier {
  id: string
  name: string
  email: string | null
  phone: string | null
}

export async function purchaseSuppliers(): Promise<MoneybirdSupplier[]> {
  const docs = await allPurchaseDocuments()
  const byId = new Map<string, MoneybirdSupplier>()
  for (const d of docs) {
    if (!d.contact_id || byId.has(d.contact_id)) continue
    byId.set(d.contact_id, {
      id: d.contact_id,
      name: contactName(d.contact) || 'Onbekend',
      email: d.contact?.email || null,
      phone: d.contact?.phone || null,
    })
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl'))
}

// Koppelt een Moneybird-leverancier op naam aan een leverancier in het
// dashboard: zonder accenten/hoofdletters/leestekens moet de dashboardnaam in
// de Moneybird-naam staan ("Cebin" ↔ "Cébin B.V.", "Sachsen" ↔
// "Sachsenküchen H.-J. Ebert GmbH"). Bij meerdere treffers wint de langste naam.
const simplify = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

export function supplierForMoneybirdName<T extends { name: string }>(moneybirdName: string, suppliers: T[]): T | undefined {
  const target = simplify(moneybirdName)
  if (!target) return undefined
  return suppliers
    .filter((s) => simplify(s.name) && target.includes(simplify(s.name)))
    .sort((a, b) => simplify(b.name).length - simplify(a.name).length)[0]
}

export function contactName(contact: MoneybirdSalesInvoice['contact']) {
  if (!contact) return ''
  return contact.company_name || [contact.firstname, contact.lastname].filter(Boolean).join(' ')
}

export const SALES_STATE_LABELS: Record<string, string> = {
  draft: 'Concept',
  scheduled: 'Ingepland',
  open: 'Open',
  pending_payment: 'Wacht op betaling',
  reminded: 'Herinnerd',
  late: 'Te laat',
  paid: 'Betaald',
  uncollectible: 'Oninbaar',
}

export const PURCHASE_STATE_LABELS: Record<string, string> = {
  new: 'Nieuw',
  saved: 'Opgeslagen',
  open: 'Open',
  late: 'Te laat',
  pending_payment: 'Wacht op betaling',
  paid: 'Betaald',
}
