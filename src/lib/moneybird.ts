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
  contact: { company_name: string | null; firstname: string | null; lastname: string | null } | null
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

// Inkoopfacturen en bonnetjes waarin het projectnummer staat: in een notitie
// bij het document of in de omschrijving van een regel.
export async function purchaseDocumentsForProject(referenceNumber: string): Promise<MoneybirdPurchaseDocument[]> {
  const target = normalizeProjectNumber(referenceNumber)
  const filter = `state:all,${periodFilter()}`
  const [invoices, receipts] = await Promise.all([
    listAll<Omit<MoneybirdPurchaseDocument, 'kind'>>('documents/purchase_invoices', filter),
    listAll<Omit<MoneybirdPurchaseDocument, 'kind'>>('documents/receipts', filter),
  ])
  const mentions = (doc: Omit<MoneybirdPurchaseDocument, 'kind'>) =>
    [...(doc.notes ?? []).map((n) => n.note), ...(doc.details ?? []).map((d) => d.description)].some((text) =>
      projectNumbers(text, true).includes(target)
    )
  return [
    ...invoices.filter(mentions).map((d) => ({ ...d, kind: 'inkoopfactuur' as const })),
    ...receipts.filter(mentions).map((d) => ({ ...d, kind: 'bonnetje' as const })),
  ].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

// Wat het Financieel-tabblad (client) van een inkoopdocument nodig heeft.
export interface MoneybirdCostDocument {
  id: string
  kind: MoneybirdPurchaseDocument['kind']
  supplier: string
  reference: string | null
  // Omschrijving(en) van de factuurregels, om te zien wat erop staat.
  description: string
  date: string | null
  amountExcl: number
  paid: boolean
  paidAt: string | null
  url: string
}

export function toCostDocument(doc: MoneybirdPurchaseDocument): MoneybirdCostDocument {
  return {
    id: doc.id,
    kind: doc.kind,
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
