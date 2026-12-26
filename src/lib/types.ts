export type CustomerStatus = 'prospect' | 'actief' | 'afgerond' | 'on-hold'
// B2C/B2B — bepaalt o.a. welke algemene voorwaarden de klant in het portaal
// ziet (zie StandardDocument.audience). Migratie-sectie 81.
export type CustomerType = 'consument' | 'bedrijf'
export type ApplianceCategory = 'budget' | 'midden' | 'premium'
export type ApplianceType = 'kookplaat' | 'oven' | 'vaatwasser' | 'afzuigkap' | 'koelkast' | 'koelvries' | 'vriezer' | 'wijnklimaatkast' | 'combi-oven' | 'magnetron' | 'kokendwaterkraan' | 'kraan' | 'spoelbak' | 'anders'
export type OvenSubtype = 'solo' | 'combi-magnetron' | 'stoom'
// Huidige EU-energielabelschaal (A = zuinigst, G = minst zuinig).
export type EnergyLabel = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G'
export type ProductLine = 'Studioline' | 'Accentline'
export type EmailStatus = 'pending' | 'processing' | 'processed' | 'skipped'

export interface Customer {
  id: string
  reference_number: string
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  address: string | null
  city: string | null
  notes: string | null
  status: CustomerStatus
  customer_type: CustomerType
  // Gekoppeld Supabase Auth-account voor het klantportaal (/portaal) — NULL
  // zolang de klant nog niet is uitgenodigd. Zie src/lib/portal.ts.
  auth_user_id: string | null
  created_at: string
  updated_at: string
  // Gearchiveerd = verborgen uit het klantenoverzicht, niet verwijderd (zie ArchiveCustomerButton).
  archived_at: string | null
}

export interface Supplier {
  id: string
  name: string
  email: string | null
  phone: string | null
  notes: string | null
  // Onderdeel waarbij een inkoopfactuur uit Moneybird standaard klaarstaat
  // (tabblad Financieel → Kosten uit Moneybird) — migratie-sectie 118.
  default_cost_category?: CostCategoryKey | null
  created_at: string
}

// Stalen onder Gereedschap → Samples — migratie-sectie 91.
// Sleutel uit de soortenlijst in Sample instellingen (standaard front,
// werkblad, greep, kleur, anders) en maat uit de matenlijst daar.
export type SampleCategory = string
export type SampleSize = string

export interface Sample {
  id: string
  name: string
  category: SampleCategory
  supplier_id: string | null
  code: string | null
  // Vrije tekst; bij een leverancier + soort met een modellenlijst
  // (SampleModel) gekozen uit die lijst.
  model: string | null
  // Prijsgroep (PG) van de leverancier — vrije tekst, bv. "3".
  price_group: string | null
  color: string | null
  finish: string | null
  size: SampleSize | null
  // Keuze uit de materialenlijst (Sample instellingen) of zelf ingevuld via
  // "Anders" — dat komt daarna vanzelf in die lijst.
  material: string | null
  // Uitvoering — alleen bij materiaal Fineer.
  veneer_execution: string | null
  photo_url: string | null
  storage_path: string | null
  notes: string | null
  // Aantal exemplaren (migratie 109); zoveel kunnen er tegelijk uitstaan.
  quantity?: number
  created_at: string
  updated_at: string
}

// Modellenlijst per leverancier + soort, bv. de Sachsen-fronten met hun PG.
export interface SampleModel {
  id: string
  supplier_id: string
  category: SampleCategory
  name: string
  price_group: string | null
  catalog_page: string | null
  created_at: string
}

// returned_at NULL = de staal ligt nog uit. Hoort bij een project of, zonder
// project, bij een losse naam (borrower_name).
export interface SampleLoan {
  id: string
  sample_id: string
  project_id: string | null
  borrower_name: string | null
  lent_at: string
  due_date: string | null
  returned_at: string | null
  notes: string | null
  created_by: string | null
  created_at: string
}

export interface PriceQuote {
  price: number
  date: string | null
  supplier_name: string | null
  email_subject: string | null
}

export interface Appliance {
  id: string
  type: ApplianceType
  supplier_id: string | null
  brand: string
  model: string
  price: number | null
  category: ApplianceCategory | null
  specs: ApplianceSpecs
  price_history: PriceQuote[]
  notes: string | null
  source_email_subject: string | null
  quote_date: string | null
  created_at: string
  supplier?: Supplier
  // Wanneer type/maten/specs voor het laatst tegen officiële bronnen zijn
  // gecontroleerd (migratie-sectie 84) — null = staat nog op de lijst
  // "Nog te controleren". Zetten gebeurt handmatig in het bewerkscherm of
  // via een controle-ronde in Claude Code.
  verified_at?: string | null
  verification?: ApplianceVerificationMeta | null
  // Zelf geschreven kernspec-regel (migratie-sectie 94); ingevuld gaat hij
  // voor de automatische regel uit getSpecSummary.
  spec_summary_override?: string | null
}

export interface ApplianceVerificationMeta {
  method?: 'handmatig' | 'claude-code'
  confidence: 'hoog' | 'middel' | 'laag'
  official_name?: string
  description?: string
  sources: string[]
}

export interface ApplianceSpecs {
  // Kookplaat
  energy_type?: 'inductie' | 'gas' | 'keramisch'
  zones?: number
  watt?: number
  // Oven / Combi-oven / Magnetron
  pyrolysis?: boolean
  steam?: boolean
  capacity_liters?: number
  oven_subtype?: OvenSubtype
  // Vaatwasser
  integration?: 'volledig' | 'half' | 'vrijstaand'
  db_sound?: number
  capacity_sets?: number
  hinge?: 'standaard' | 'vario'
  // Kookplaat met afzuiging
  integrated_hood?: boolean
  hood_mode?: 'afvoer' | 'recirculatie'
  // Afzuigkap
  capacity_m3h?: number
  afzuig_type?: 'wand' | 'eiland' | 'inbouw' | 'plafond' | 'onderbouw' | 'werkblad'
  // Koelkast / koelvries / vriezer / wijnklimaatkast
  fridge_liters?: number
  freezer?: boolean
  freezer_liters?: number
  bottles?: number
  installation?: 'inbouw' | 'onderbouw' | 'vrijstaand'
  door_mounting?: 'sleepdeur' | 'deur-op-deur'
  // Kokendwaterkraan (Quooker e.a.)
  functions_count?: number  // 2-in-1, 3-in-1, 4-in-1, 5-in-1
  has_sparkling?: boolean
  tank_liters?: number
  finish?: string
  tap_model?: string
  component?: 'kraan' | 'reservoir' | 'set'
  // Spoelbak
  material?: string
  bowls?: 'enkel' | 'anderhalf' | 'dubbel'
  bowl_width_mm?: number
  bowl_length_mm?: number
  mounting?: 'onderbouw' | 'vlakinbouw' | 'opbouw'
  // Algemeen — maten. niche_* = inbouwnis (zoals leveranciers het noemen:
  // koelkast "nis 178", oven "nis 45/60", vaatwasser "nis 81,5/86,5");
  // width/height/depth_cm = het apparaat zelf. Altijd in cm.
  niche_height_cm?: number
  niche_width_cm?: number
  niche_depth_cm?: number
  width_cm?: number
  height_cm?: number
  depth_cm?: number
  color?: string
  energy_label?: EnergyLabel
  product_line?: ProductLine
  // Merk-specifieke productserie, vrije tekst (bv. "iQ300", "iQ700", "Serie 8", "Mastery").
  series?: string
  [key: string]: unknown
}

export interface EmailQueueItem {
  id: string
  gmail_message_id: string
  subject: string
  sender: string
  received_at: string
  body_preview: string
  has_attachments: boolean
  status: EmailStatus
  ai_extracted: AiExtracted | null
  created_at: string
}

export interface AiExtracted {
  appliances: Partial<Appliance>[]
  supplier_name?: string
  supplier_email?: string
  quote_date?: string
  notes?: string
}

export type OfferStatus = 'concept' | 'verstuurd' | 'geaccepteerd'

export interface InspirationImage {
  url: string
  caption?: string
}

export interface OfferSpecs {
  fronten: string[]
  werkblad: string[]
  klimuur: string[]
  kookeiland: string[]
  apparatuur: string[]
  maatwerk: string[]
  [key: string]: string[]
}

export interface OfferAttachment {
  name: string
  url: string
  size?: number
  // Moment van uploaden (ISO) — o.a. bij de Winner Flex-uitdraai in de
  // configurator. Ontbreekt bij oudere bijlagen.
  uploaded_at?: string
}

export interface Offer {
  id: string
  customer_id: string
  status: OfferStatus
  render_image_url: string | null
  sfeerfoto_url: string | null
  cover_image_url: string | null
  cover_images: InspirationImage[]
  subtitle: string | null
  intro_text: string | null
  inspiration_images: InspirationImage[]
  bezinken_text: string | null
  specs: OfferSpecs
  total_price: number | null
  attachments: OfferAttachment[]
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Fase 1 — projecten, nieuwe offertebouwer, facturen, klantportaal-moodboard
// ---------------------------------------------------------------------------

// IN = handmatig ingevoerd, AUTO = automatisch berekend, DEF = standaardwaarde.
// Zodra een gebruiker een AUTO/DEF-veld met de hand aanpast, wordt de source 'in'.
export type FieldSource = 'in' | 'auto' | 'def'

export interface ProjectStatus {
  id: string
  label: string
  sort_order: number
  color: string
}

export interface Project {
  id: string
  customer_id: string
  // Keuzemodule (feedback per kast) zichtbaar in het klantportaal — migratie-sectie 101.
  keuzemodule_actief?: boolean
  // Eigen plattegrond voor het tabblad Montage — migratie-sectie 113.
  montage_plattegrond_url?: string | null
  reference_number: string
  title: string
  status_id: string | null
  // Datum van het eerste klantcontact — basis voor de doorlooptijd
  // (vandaag - first_contact_date), zie leadTimeDays() in src/lib/planning.ts.
  first_contact_date: string | null
  // Handmatige overschrijving van de mijlpaaldatums; NULL = automatisch
  // afleiden uit de offerte (akkoord) resp. de mijlpalen montage_start /
  // oplevering. Zie projectDates() in src/lib/project-dates.ts.
  akkoord_date: string | null
  montage_date: string | null
  afronding_date: string | null
  // Sinds wanneer dit project stilligt; automatisch gezet/gewist bij het
  // wisselen van/naar de status On hold. NULL zodra het weer loopt.
  on_hold_since: string | null
  archived_at: string | null
  // Keuzes (tabblad Keuzes / portaal) definitief verstuurd door de klant.
  keuzes_submitted_at?: string | null
  keuzes_submitted_by?: string | null
  created_at: string
  updated_at: string
  customer?: Customer
  status?: ProjectStatus
}

export type QuoteStatus = 'concept' | 'verstuurd' | 'akkoord'
export type QuoteItemType = 'apparaat' | 'accessoire' | 'product' | 'dienst' | 'maatwerk'

export type CostCategoryKey =
  | 'keukenkastjes'
  | 'apparatuur'
  | 'werkblad'
  | 'accessoires'
  | 'maatwerk'
  | 'inmeten'
  | 'opslag'
  | 'levering'
  | 'installatie'
  | 'service'

export type EurolineWerkbladLevering = 'geen' | 'multiplex' | 'composiet'

// ---------------------------------------------------------------------------
// Financieel (project-tabblad) — begroot vs. werkelijk per kostencategorie.
// begroot_bedrag wordt automatisch vastgelegd zodra de offerte voor het
// eerst op 'akkoord' wordt gezet (snapshot van cost_breakdown op dat
// moment, zie QuoteEditor's handleSave) en blijft daarna staan, ook als de
// offerte later nog wijzigt. werkelijk_bedrag vult staff zelf in zodra de
// echte kosten bekend zijn (na levering/montage).
// ---------------------------------------------------------------------------

export interface ProjectFinancialItem {
  id: string
  project_id: string
  category: CostCategoryKey
  begroot_bedrag: number
  // Marge% zoals die in de kostprijs-opbouw stond op het moment van
  // accorderen — samen met begroot_bedrag bepaalt dit de (vaste) prijs die
  // de klant per categorie betaalt: prijs_klant = begroot_bedrag * (1 + marge_percentage/100).
  marge_percentage: number
  // Staat standaard al gelijk aan begroot_bedrag (zie migratie/upsert bij
  // accorderen) — handmatig overschrijfbaar zodra de echte kosten bekend
  // zijn. Telt pas mee als "echt werkelijk" in de totalen/marge-berekening
  // zodra `betaald` is aangevinkt.
  werkelijk_bedrag: number | null
  betaald: boolean
  // Datum waarop "betaald" is aangevinkt (standaard die dag), daarna vrij aan
  // te passen. NULL zolang het vinkje uit staat — uitvinken wist de datum.
  betaald_op: string | null
  created_at: string
  updated_at: string
}

// Eén betaling binnen een kostencategorie (migratie-sectie 114). Heeft een
// categorie betalingen, dan is werkelijk_bedrag de som ervan.
export interface ProjectFinancialLine {
  id: string
  financial_id: string
  project_id: string
  omschrijving: string
  bedrag: number
  betaald: boolean
  // Betaaldatum: gezet bij aanvinken, gewist bij uitvinken (migratie-sectie 115).
  datum: string | null
  // Gekoppelde inkoopfactuur/bonnetje in Moneybird (migratie-sectie 116).
  moneybird_document_id?: string | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Winst- en verliesrekening (/financieel) — bedrijfskosten die niet aan één
// project hangen (huur, personeel, ...), plus het belastingpercentage om
// door te rekenen naar nettowinst. category is bewust vrije tekst zonder
// CHECK-constraint, zie src/lib/operating-expenses.ts voor de standaardlijst.
// ---------------------------------------------------------------------------

export interface OperatingExpense {
  id: string
  expense_date: string
  category: string
  label: string | null
  bedrag: number
  // Wie de kosten (persoonlijk) voorgeschoten heeft — MilestoneAssignee
  // hergebruikt (zelfde mensen-lijst als Planning), null = nog niet
  // toegewezen/rechtstreeks door het bedrijf betaald.
  betaald_door: MilestoneAssignee | null
  ingeboekt_moneybird: boolean
  verrekend: boolean
  created_at: string
  updated_at: string
}

// Vaste activa (laptops, inventaris, ...) — zelfde velden als
// OperatingExpense, maar bewust een losse tabel: activa horen niet als
// kosten in de winst-en-verliesrekening, maar op de balans (zie
// src/lib/assets.ts voor de standaardcategorieën).
export interface Asset {
  id: string
  purchase_date: string
  category: string
  label: string | null
  bedrag: number
  betaald_door: MilestoneAssignee | null
  ingeboekt_moneybird: boolean
  verrekend: boolean
  created_at: string
  updated_at: string
}

// Eén rij (singleton) met bedrijfsbrede financiële instellingen.
export interface FinancialSettings {
  id: string
  belasting_percentage: number
  updated_at: string
}

// Losse disclaimer-tekst per paginatype (klantversie) — de prijspagina
// (customer_disclaimer_text) en aansluitingenpagina
// (customer_connections_disclaimer) hadden dit al als los veld, dit dekt de
// overige vaste pagina's. "wat zit erin" heeft dit NIET hier — dat is per
// sectie ingesteld (zie QuoteCustomerSection.disclaimer hieronder), omdat
// elke sectie daar zijn eigen pagina kan worden. "ontwerp" kan over meerdere
// gegenereerde pagina's uitwaaieren — dezelfde tekst herhaalt dan op elke
// pagina van die groep.
export type PageDisclaimerKey =
  | 'voorpagina'
  | 'toelichting'
  | 'kosten'
  | 'ontwerp'
  | 'vervolg'
  | 'afsluiting'

export interface EurolineInputs {
  montage_meters: number
  installatie_buitengebied: boolean
  opslag_extra_weken: number
  levering_groter: boolean
  levering_niet_begane_grond: boolean
  levering_verhuislift: boolean
  levering_buiten_werkgebied: boolean
  levering_extra_lostijd_halfuren: number
  werkblad_levering: EurolineWerkbladLevering
  // Extra verpakking van het werkblad (vast bedrag). Ontbreekt bij oudere
  // opties — behandel dat als false (zie DEFAULT_EUROLINE_INPUTS).
  werkblad_extra_verpakt: boolean
  service_uren: number
  // Inmeten is geen Euroline-post maar een eigen vaste kostenrij; hij hoort
  // hier omdat hij in dezelfde Configurator-optie (Opslag, levering en
  // montage) aan/uit gezet wordt. Ontbreekt bij oudere opties — behandel dat
  // als false (zie DEFAULT_EUROLINE_INPUTS).
  inmeten: boolean
  // Brandstoftoeslag: percentage over het leveringsbedrag, los aan/uit te
  // zetten per project. Staat standaard aan (DEFAULT_EUROLINE_INPUTS); bij
  // oudere opties ontbreekt de sleutel en geldt diezelfde standaard.
  brandstoftoeslag: boolean
  // Aangevinkte eigen tarieven (EurolineRates.custom_rates, op id). Ontbreekt
  // bij oudere opties — behandel dat als [] (zie DEFAULT_EUROLINE_INPUTS).
  custom_rate_ids: string[]
  // Per project ingevulde bedragen voor variabele tarieven — op kolomnaam
  // (vast tarief) of id (eigen tarief). Ontbreekt = het voorstel uit de
  // instellingen.
  rate_overrides?: Record<string, number>
}

// Los instelbare Euroline-tarieven (§ Instellingen) — één rij, overal
// vandaan gelezen zodat een tariefwijziging direct doorrekent in elke
// offerte i.p.v. hardcoded constanten per plek.
export interface EurolineRates {
  id: string
  opslag_base: number
  opslag_per_week_extra: number
  levering_base: number
  levering_groter_toeslag: number
  levering_niet_begane_grond: number
  levering_verhuislift: number
  levering_extra_lostijd_per_halfuur: number
  levering_buiten_werkgebied: number
  werkblad_multiplex: number
  werkblad_composiet: number
  installatie_per_m1: number
  installatie_buitengebied_per_m1: number
  service_tarief_per_uur: number
  service_minimum: number
  inmeten_tarief: number
  werkblad_extra_verpakking: number
  // Percentage (bv. 8 = 8%) — geen euro's, anders dan alle tarieven
  // hierboven. Grondslag: zie computeEurolineTotals.
  brandstoftoeslag_percentage: number
  // Rekent Euroline de brandstoftoeslag ook over montage? Op de factuur van
  // 10-10-2026 stond geen montage, dus nog onbekend — standaard uit.
  brandstoftoeslag_over_installatie: boolean
  // Zelf toegevoegde tarieven (Instellingen → Euroline-tarieven). Tellen
  // alleen mee als ze per project aangevinkt zijn (custom_rate_ids).
  // Kan null zijn zolang migratie-sectie 93 niet gedraaid is.
  custom_rates: EurolineCustomRate[] | null
  rate_settings: Partial<Record<EurolineRateKey, EurolineRateSetting>> | null
  updated_at: string
}

// Kostenrijen waar een eigen tarief in kan — zie EUROLINE_CUSTOM_RATE_CATEGORIES.
export type EurolineCustomRateCategory = Extract<CostCategoryKey, 'maatwerk' | 'inmeten' | 'opslag' | 'levering' | 'installatie' | 'service'>

export interface EurolineCustomRate {
  id: string
  name: string
  // Bij een variabel tarief: het voorstel waarmee een project begint.
  amount: number
  category: EurolineCustomRateCategory
  // true = per project aan te passen (EurolineInputs.rate_overrides).
  variable?: boolean
}

// Vaste tarieven = de getal-kolommen van EurolineRates.
export type EurolineRateKey = Exclude<
  keyof EurolineRates,
  'id' | 'updated_at' | 'brandstoftoeslag_over_installatie' | 'brandstoftoeslag_percentage' | 'custom_rates' | 'rate_settings'
>

// Per vast tarief: eigen naam en of het per project aan te passen is
// (migratie-sectie 97).
export interface EurolineRateSetting {
  name?: string
  variable?: boolean
}

// Los instelbare standaardteksten (§ Instellingen → Standaardteksten) —
// vertrekpunt voor een nieuwe offerte/aansluitschema, zie QuoteEditor.tsx en
// AansluitschemaTab.tsx. Wijzigt niet met terugwerkende kracht: een al
// aangemaakte offerte/aansluitschema heeft haar eigen, los opgeslagen tekst.
export interface DefaultTexts {
  id: string
  offerte_closing_quote: string
  offerte_disclaimer_text: string
  offerte_connections_disclaimer: string
  aansluitschema_let_op_notities: string
  aansluitschema_intro: string
  updated_at: string
}

// Bibliotheek met kant-en-klare teksten per invulveld van de offerte
// (§ Instellingen → Standaardteksten) — anders dan DefaultTexts hierboven
// geen automatisch vertrekpunt, maar keuzes die staff via het knopje
// "Standaardtekst" bij een veld in QuoteEditor.tsx zelf invoegt. Velden:
// QUOTE_TEXT_FIELDS in src/lib/quote-text-snippets.ts.
export interface QuoteTextSnippet {
  id: string
  field_key: string
  title: string
  body: string
  // Alleen WhatsApp-berichten: meervoudige versie naast body (enkelvoud).
  body_plural?: string
  sort_order: number
  created_at: string
}

export interface WerkbladMaterial {
  id: string
  name: string
  price_per_m2: number
  // Leverancier los van de naam (filter in Instellingen → Werkbladprijzen).
  supplier?: string
  // true = prijs per project aan te passen in de rekentool (rate_overrides).
  variable?: boolean
}

export interface WerkbladThickness {
  mm: number
  surcharge: number
  variable?: boolean
}

// Uitsparing met bewerkbare naam (migratie-sectie 98); id "kookplaat",
// "spoelbak" en "kraan" voor de oorspronkelijke drie.
export interface WerkbladCutout {
  id: string
  name: string
  amount: number
  variable?: boolean
}

export type WerkbladServiceKey = 'hoekverbinding' | 'inmeten' | 'montage' | 'transport'

export interface WerkbladServiceSetting {
  name?: string
  variable?: boolean
}

export interface WerkbladCutoutPrices {
  kookplaat: number
  spoelbak: number
  kraan: number
}

// Los instelbare werkblad-richtprijzen (§ Instellingen) — voedt de
// zelf-rekentool binnen een offerte en de losstaande /gereedschap/werkblad-pagina.
export interface WerkbladRates {
  id: string
  materials: WerkbladMaterial[]
  cutouts: WerkbladCutoutPrices
  thicknesses: WerkbladThickness[]
  hoekverbinding: number
  inmeten: number
  montage: number
  transport: number
  // Extra onderdelen met vaste prijs (migratie-sectie 96), per werkblad-optie
  // aan te vinken in de Configurator. Null zolang de migratie niet gedraaid is.
  extras: WerkbladExtra[] | null
  // Migratie-sectie 98 — null/leeg zolang die niet gedraaid is.
  cutout_list: WerkbladCutout[] | null
  service_settings: Partial<Record<WerkbladServiceKey, WerkbladServiceSetting>> | null
  updated_at: string
}

export interface WerkbladExtra {
  id: string
  name: string
  // Bij een variabel onderdeel: het voorstel waarmee een project begint.
  amount: number
  // true = per project aan te passen (WerkbladOptionData.extra_amounts);
  // false/ontbreekt = vast tarief.
  variable?: boolean
}

// Aangevinkte uitsparingen per deel, op id van WerkbladCutout.
export type WerkbladPartCutouts = Record<string, boolean>

export interface WerkbladPart {
  id: string
  material_id: string
  length: number
  depth: number
  thickness: number
  cutouts: WerkbladPartCutouts
}

// Bewaarde invoer van de rekentool — los van de richtprijzen zelf, zodat een
// concept-berekening (delen + gekozen marge/btw) per offerte bewaard blijft.
export interface WerkbladCalcInputs {
  parts: WerkbladPart[]
  marge_percentage: number
  btw_enabled: boolean
  btw_percentage: number
  // Per project ingevulde prijzen voor variabele tarieven: "material:<id>",
  // "cutout:<id>", "thickness:<mm>" of een dienst ("transport", ...).
  rate_overrides?: Record<string, number>
}

export interface CostBreakdownItem {
  key: CostCategoryKey
  label: string
  werkelijke_kosten: number
  werkelijke_kosten_source: FieldSource
  marge_percentage: number
  marge_percentage_source: FieldSource
  // Deel van werkelijke_kosten dat uit eigen Euroline-tarieven komt (bij rijen
  // die verder door een ander onderdeel gevuld worden, bv. Keukenkastjes) —
  // zodat opnieuw toepassen het oude bedrag eerst aftrekt i.p.v. stapelt.
  // Zie applyEurolineExtra.
  euroline_extra?: number
}

export interface QuoteDiscount {
  description: string
  amount: number
}

// Zelf benoemde set apparaten uit de bibliotheek — zie /apparatuur
// (PackagesManager) en "Pakket toevoegen" in ApparatuurOptionEditor.
export interface AppliancePackage {
  id: string
  name: string
  appliance_ids: string[]
  created_at: string
  updated_at: string
}

export interface Quote {
  id: string
  project_id: string
  version: number
  status: QuoteStatus
  plattegrond_url: string | null
  // Vooraanzicht(en) van de kastenwand (bv. Winner Flex-uitdraai) — apart van
  // plattegrond_url (aanzicht van bovenaf): het aansluitschema heeft dit
  // vooraanzicht nodig om kastbreedtes/artikelcodes/posities af te lezen.
  // Meerdere mogelijk (bv. hoofdwand + kookeiland van 2 kanten) — elk wordt
  // in het aansluitschema gekoppeld aan een eigen "wand".
  vooraanzicht_urls: string[]
  render_urls: string[]
  standaard_afbeeldingen: string[]
  cover_image_url: string | null
  technical_attachments: OfferAttachment[]
  werkblad_attachments: OfferAttachment[]
  apparatuur_attachments: OfferAttachment[]
  cost_breakdown: CostBreakdownItem[]
  euroline_inputs: EurolineInputs | null
  werkblad_calc_inputs: WerkbladCalcInputs | null
  subtotal: number
  subtotal_source: FieldSource
  korting_percentage: number
  korting_percentage_source: FieldSource
  // Kortingsregels, bedrag incl. BTW — al afgetrokken van total_price (zie
  // QuoteEditor) en in de klantversie per regel met omschrijving getoond.
  discounts: QuoteDiscount[] | null
  btw_percentage: number
  total_price: number
  total_price_source: FieldSource
  // Moment waarop de status voor het eerst op 'akkoord' werd gezet — voor
  // omzet-rapportage (zie /financieel). Wordt automatisch gezet in
  // QuoteEditor's handleSave, nooit met terugwerkende kracht overschreven
  // als de status daarna weer wijzigt.
  akkoord_at: string | null
  // Klantversie — losstaand van de interne regels/prijzen hierboven.
  // Niets hiervan wordt automatisch gevuld vanuit interne data; alles wordt
  // expliciet door staff toegevoegd/bewerkt (zie include_in_customer_view).
  customer_document_label: string
  customer_headline: string | null
  customer_subtitle: string | null
  customer_sections: QuoteCustomerSection[]
  customer_cost_lines: CustomerCostLine[]
  connections_image_url: string | null
  customer_connections_intro: string | null
  customer_connections_disclaimer: string | null
  customer_connections: ConnectionRow[]
  include_aansluitschema_bijlage: boolean
  customer_intro_text: string | null
  customer_closing_heading: string | null
  customer_closing_text: string | null
  customer_closing_quote: string | null
  customer_disclaimer_text: string | null
  page_disclaimers: Partial<Record<PageDisclaimerKey, string>> | null
  customer_price: number | null
  customer_price_source: FieldSource
  archived_at: string | null
  created_at: string
  updated_at: string
  items?: QuoteItem[]
}

// ---------------------------------------------------------------------------
// Configurator — per onderdeel meerdere vergelijkbare "opties" (bv. apparatuur
// van merk A vs. merk B), gegroepeerd in "kostenoverzichten" die telkens één
// optie per onderdeel combineren. Zie het Configurator-tabblad.
// ---------------------------------------------------------------------------

// 'accessoires' werkt precies als 'apparatuur' (zelfde ApparatuurOptionData),
// maar voedt de kostenrij 'accessoires' en levert offerteregels van type
// 'accessoire'. Kranen/spoelbakken zitten in die sectie, de rest bij
// apparatuur — zie ACCESSOIRE_APPLIANCE_TYPES in src/lib/appliance-utils.ts.
export type ConfiguratorSection = 'kasten' | 'apparatuur' | 'accessoires' | 'werkblad' | 'maatwerk' | 'opslag'

// JSONB-vorm per sectie — vrij van vorm zodat "Dupliceren" gewoon een
// deep-copy van `data` is. Elke sectie krijgt zijn eigen data-interface;
// deze union dekt ze allemaal.
export interface KastenOptionData {
  attachments: OfferAttachment[]
  summary_lines: string[]
  // Kostprijs vóór de standaardkortingen (zie KASTEN_DISCOUNTS in
  // src/lib/configurator.ts) + welke daarvan zijn aangevinkt. De
  // uiteindelijke, ná-korting kostprijs staat in ConfiguratorOption.cost_total
  // — dat veld voedt de rest van de Configurator/Offerte-berekening al overal,
  // dus die blijft ongewijzigd de bron van waarheid voor prijsberekeningen.
  gross_cost_total: number
  discount_keys: string[]
}

export interface WerkbladOptionData {
  attachments: OfferAttachment[]
  summary_lines: string[]
  calc_inputs: WerkbladCalcInputs | null
  // Aangevinkte extra onderdelen (WerkbladRates.extras, op id) en het bedrag
  // dat daarvoor in cost_total zit — cost_total = basisprijs (PDF, rekentool
  // of handmatig) + extras_total. Ontbreekt bij oudere opties → [] / 0.
  extra_ids?: string[]
  extras_total?: number
  // Per project ingevuld bedrag voor variabele onderdelen (op id).
  extra_amounts?: Record<string, number>
}

export interface ApparatuurOptionItem {
  id: string
  appliance_id: string | null
  description: string
  brand: string | null
  model: string | null
  unit_price: number
  quantity: number
  include_in_customer_view: boolean
}

export interface ApparatuurOptionData {
  items: ApparatuurOptionItem[]
  // Voor apparatuur die niet uit de eigen bibliotheek komt — zelfde flow als
  // voorheen in Offerte (leveranciersofferte uploaden, AI destilleert een
  // samenvatting + bedrag).
  attachments: OfferAttachment[]
  summary_lines: string[]
}

// Maatwerk (timmerwerk, kasten op maat, wandpanelen e.d.): leveranciers-
// offerte uploaden (AI destilleert samenvatting + bedrag) of zelf invullen.
export interface MaatwerkOptionData {
  attachments: OfferAttachment[]
  summary_lines: string[]
}

export interface OpslagOptionData {
  euroline_inputs: EurolineInputs
}

export type ConfiguratorOptionData = KastenOptionData | WerkbladOptionData | ApparatuurOptionData | MaatwerkOptionData | OpslagOptionData

export interface ConfiguratorOption {
  id: string
  quote_id: string
  section: ConfiguratorSection
  name: string
  sort_order: number
  data: ConfiguratorOptionData
  cost_total: number
  created_at: string
  updated_at: string
}

export interface ConfiguratorScenario {
  id: string
  quote_id: string
  name: string
  sort_order: number
  kasten_option_id: string | null
  apparatuur_option_id: string | null
  // Ontbreekt (NULL) bij kostenoverzichten van vóór de accessoires-sectie —
  // die tellen dan gewoon geen accessoires mee.
  accessoires_option_id: string | null
  werkblad_option_id: string | null
  // NULL bij kostenoverzichten van vóór de maatwerk-sectie (migratie 95).
  maatwerk_option_id: string | null
  opslag_option_id: string | null
  created_at: string
  updated_at: string
}

// Eén rij per keer dat de klant-PDF is gedownload (zie
// src/app/api/offerte/[projectId]/pdf/route.ts + src/lib/quote-download-diff.ts).
export interface QuoteDownload {
  id: string
  quote_id: string
  downloaded_at: string
  downloaded_by: string | null
  snapshot: QuoteDownloadSnapshot
  changes: string[]
  // De daadwerkelijk gegenereerde PDF van dit downloadmoment, opgeslagen in de
  // 'offerte-pdfs' bucket — zodat 'm terugvinden kan via het
  // "Documenten"-tabblad. Null bij downloads van vóór deze functionaliteit,
  // of als de upload destijds onverwacht mislukte (best-effort, zie route).
  pdf_url: string | null
  // "Titel - Klantnaam - Datum - vN" — opgebouwd op het moment van downloaden
  // (zie buildQuoteFilename in de PDF-route), dus onafhankelijk van latere
  // wijzigingen aan bv. customer_document_label. Null bij downloads van vóór
  // deze functionaliteit.
  filename: string | null
  // Oog-knop op het Documenten-tabblad (zelfde patroon als
  // ChecklistItem.visible_to_customer) — standaard false, staff moet een
  // download expliciet zichtbaar maken voor het klantenportaal.
  visible_to_customer: boolean
  // Staff geeft hiermee aan dat de klant dit document officieel moet
  // accorderen in het portaal (bv. bij een offerte). approved_at/approved_by
  // worden gezet zodra de klant daar op "Akkoord geven" klikt — zie
  // /api/portaal/documenten/akkoord/route.ts, die bij goedkeuring ook de
  // gekoppelde offerte op status 'akkoord' zet (voor de omzet-rapportage).
  approval_required: boolean
  approved_at: string | null
  approved_by: string | null
}

// Alles van een download behalve `snapshot`. Die snapshot is een volledige
// kopie van de offerte op het downloadmoment (~10KB per rij) en wordt alleen
// gebruikt om de vólgende download tegen te diffen — in de PDF-route dus, en
// nergens in de UI. De schermen halen daarom bewust deze smallere vorm op,
// zodat er niet elke keer honderden KB's aan JSON overheen gaat.
export type QuoteDownloadMeta = Omit<QuoteDownload, 'snapshot'>

// De kolommen van QuoteDownloadMeta, klaar om aan .select() mee te geven.
export const QUOTE_DOWNLOAD_META_COLUMNS =
  'id, quote_id, downloaded_at, downloaded_by, changes, pdf_url, filename, visible_to_customer, approval_required, approved_at, approved_by'

// Compacte kopie van een interne regel (finka_quote_items), alleen de velden
// die relevant zijn om een kostprijs-wijziging tussen twee downloads te
// herkennen — geen quote_id/sort_order/etc.
export interface QuoteDownloadItemSnapshot {
  id: string
  description: string
  quantity: number
  unit_price: number
  line_total: number
}

// De klant-zichtbare velden van een Quote (de subset die daadwerkelijk op de
// PDF/klantpagina verschijnt) plus de interne kostprijs-opbouw (cost_breakdown,
// de losse regels en de interne totalen) — samen gebruikt om twee downloads
// te vergelijken, zowel wat de klant ziet als wat het intern kost.
export interface QuoteDownloadSnapshot {
  status: QuoteStatus
  customer_document_label: string
  customer_headline: string | null
  customer_subtitle: string | null
  customer_intro_text: string | null
  customer_sections: QuoteCustomerSection[]
  customer_cost_lines: CustomerCostLine[]
  customer_connections_intro: string | null
  customer_connections_disclaimer: string | null
  customer_connections: ConnectionRow[]
  customer_closing_heading: string | null
  customer_closing_text: string | null
  customer_closing_quote: string | null
  customer_disclaimer_text: string | null
  page_disclaimers: Partial<Record<PageDisclaimerKey, string>> | null
  price: number
  cost_breakdown: CostBreakdownItem[]
  internal_subtotal: number
  internal_total_price: number
  items: QuoteDownloadItemSnapshot[]
  plattegrond_url: string | null
  render_urls: string[]
  standaard_afbeeldingen: string[]
  cover_image_url: string | null
  connections_image_url: string | null
}

export type QuoteCustomerCategory = 'kasten' | 'werkblad' | 'apparatuur' | 'accessoires' | 'maatwerk' | 'overig'

export interface QuoteCustomerLine {
  text: string
  // Blijft altijd zichtbaar in de interne editor — bepaalt alleen of de regel
  // meegaat naar de daadwerkelijke klantofferte (groen) of niet (rood).
  included: boolean
  // Sectie Kasten als keukenindeling, pagina "Ook inbegrepen": na aanpassen
  // in de editor staan aantal en maten (mm) los en is text alleen nog de
  // omschrijving (gesplitst). Zonder gesplitst worden ze uit text gehaald.
  gesplitst?: boolean
  aantal?: string | null
  maten?: { l?: string | null; b?: string | null; d?: string | null }
  // Ook tonen als de regel al op een kaartje of bij de hele keuken staat.
  altijdTonen?: boolean
}

export interface CustomerCostLine {
  label: string
  description: string
  // Bij excl_btw: bedrag incl. marge, excl. BTW (de klantversie telt de BTW
  // er onderaan bij op). Oudere regels zonder excl_btw zijn incl. BTW.
  amount: number
  // Posten uit het kostenoverzicht waar deze regel het bedrag van optelt —
  // leeg/afwezig = handmatig ingevuld bedrag.
  keys?: CostCategoryKey[]
  excl_btw?: boolean
}

export interface ConnectionRow {
  kast: string
  aansluitingen: string
}

export type SectionImagePosition = 'boven' | 'rechts' | 'onder'
export type SectionImageSize = 'klein' | 'medium' | 'groot'

// De vaste bouwstenen van de klant-PDF, in hun eigen (nooit onderling te
// wijzigen) volgorde — zie offerte/[projectId]/page.tsx. Een sectie "plakt"
// vóór één van deze blokken via QuoteCustomerSection.anchor; de voorpagina
// zelf staat hier niet in, die is altijd absoluut eerst.
export const QUOTE_PAGE_ANCHORS = ['toelichting', 'kosten', 'aansluitingen', 'prijs', 'tekening', 'vervolg', 'afsluiting'] as const
export type QuotePageAnchor = typeof QUOTE_PAGE_ANCHORS[number]

export interface QuoteCustomerSection {
  category: QuoteCustomerCategory
  title: string
  lines: QuoteCustomerLine[]
  images?: string[]
  // Ontbreekt bij oudere secties — behandel dat als 'rechts' (zie
  // offerte/[projectId]/page.tsx), niet als 'onder'.
  imagePosition?: SectionImagePosition
  // Ontbreekt bij oudere secties — behandel dat als 'medium'.
  imageSize?: SectionImageSize
  // Losse disclaimer-tekst, onderaan deze sectie in de klantversie —
  // ontbreekt meestal, alleen expliciet door staff toegevoegd.
  disclaimer?: string
  // Welk vast blok deze sectie in de klant-PDF direct voorafgaat — bepaalt
  // de positie t.o.v. Toelichting/Kosten/Aansluitingen/Prijs/Tekening/
  // Vervolg/Afsluiting. Ontbreekt bij oudere secties — behandel dat als
  // 'kosten' (het bestaande gedrag: alle secties samen vóór Kosten, na
  // Toelichting). Secties met dezelfde anchor renderen samen, in hun
  // onderlinge customer_sections-array-volgorde (moveSection in
  // QuoteEditor.tsx) — dát blijft ongewijzigd, de anchor bepaalt alleen
  // tussen welke vaste blokken die groep terechtkomt.
  anchor?: QuotePageAnchor
  // Witte achtergrond van de foto's laten wegvallen in de beige pagina
  // (mix-blend-mode: multiply) — voor tekeningen/opstellingen op wit.
  zonderWit?: boolean
  // Alleen bij de sectie Kasten: 'keukenindeling' toont de kasten zoals in de
  // keukenindeling (plattegrond + een kaartje per kast) en de regels hierboven
  // op een eigen pagina "Ook inbegrepen". Ontbreekt = 'lijst' (zoals vroeger).
  weergave?: 'lijst' | 'keukenindeling'
  hele_keuken?: QuoteHeleKeukenRegel[]
  // Witte achtergrond van de afbeeldingen bij "voor de hele keuken" laten
  // wegvallen in de pagina (zoals zonderWit bij de foto's van een sectie).
  hele_keuken_zonder_wit?: boolean
  // Per kast uit de keukenindeling (sleutel = finka_keuzemodule_kasten.id):
  // aangepaste maten, omschrijving (alleen voor de offerte) en, bij een
  // opzetkast, de kast waar hij op staat.
  // maatwerk: tekst "Maatwerk kast" i.p.v. de afbeelding; afwijkend: sterretje,
  // de echte indeling wijkt deels af van de afbeelding.
  kasten?: Record<string, { maten?: QuoteKastMaten; op?: QuoteOpKasten; naam?: string; omschrijving?: string; maatwerk?: boolean; afwijkend?: boolean }>
  // Kasten die niet in de keukenindeling staan (bv. een hangkast).
  extra_kasten?: QuoteExtraKast[]
}

// Bij een hang- of opzetkast: de kast(en) eronder (positienummers). Oudere
// offertes hebben één nummer als tekst; zie opLijst in offerte-kasten.ts.
export type QuoteOpKasten = string[] | string | null

// Maten in mm: breedte, diepte, hoogte. null = leeg laten.
export interface QuoteKastMaten {
  b?: number | null
  d?: number | null
  h?: number | null
}

export interface QuoteHeleKeukenRegel {
  label: string
  tekst: string
  // Staaltje: een afbeelding uit de catalogus of anders een kleur.
  img?: string | null
  // Zelf toegevoegde afbeeldingen (één of meer, bv. twee soorten grepen);
  // vervangen img. Zie regelAfbeeldingen in src/lib/offerte-kasten.ts.
  imgs?: string[]
  kleur?: string | null
}

export interface QuoteExtraKast {
  id: string
  positie: string
  naam: string
  omschrijving: string
  soort: 'kast' | 'hang' | 'opzet'
  op?: QuoteOpKasten
  maten?: QuoteKastMaten
  maatwerk?: boolean
  afwijkend?: boolean
}

export interface QuoteItem {
  id: string
  quote_id: string
  type: QuoteItemType
  appliance_id: string | null
  description: string
  brand: string | null
  model: string | null
  quantity: number
  unit_price: number
  unit_price_source: FieldSource
  line_total: number
  line_total_source: FieldSource
  sort_order: number
  include_in_customer_view: boolean
}

export type InvoiceStatus = 'open' | 'betaald'

export interface Invoice {
  id: string
  project_id: string
  invoice_number: string | null
  amount: number
  status: InvoiceStatus
  invoice_date: string | null
  notes: string | null
  archived_at: string | null
  created_at: string
}

export interface MoodboardCategory {
  id: string
  project_id: string
  name: string
  sort_order: number
  options?: MoodboardOption[]
  selection?: MoodboardSelection
}

export interface MoodboardOption {
  id: string
  category_id: string
  image_url: string | null
  name: string
  price_indication: string | null
  sort_order: number
}

export interface MoodboardSelection {
  id: string
  category_id: string
  chosen_option_id: string | null
  customer_comment: string | null
  approved_at: string | null
}

export interface ProjectNote {
  id: string
  project_id: string
  body: string
  // Prio-uitroepteken: bovenaan en in rood (migratie 110).
  priority?: boolean
  created_by: string | null
  created_at: string
}

export interface PortalToken {
  id: string
  project_id: string
  token: string
  created_at: string
  revoked_at: string | null
}

// 'custom' = vrij toegevoegd item naast de 5 vaste mijlpalen — heeft dan een
// eigen label (zie ProjectMilestone.label), de 5 vaste hebben een vast label
// (zie MILESTONE_LABELS in src/lib/planning.ts).
export type MilestoneKey =
  | 'kennismaking'
  | 'meting'
  | 'bespreken_eerste_offerte'
  | 'bespreken_finale_offerte'
  | 'bestelling'
  | 'levering'
  | 'montage_start'
  | 'oplevering'
  | 'custom'
export type MilestoneStatus = 'nog_doen' | 'gepland' | 'bevestigd' | 'bezig' | 'klaar'
// Naam uit finka_assignees (beheerd via Instellingen > Draaiboek) — vrije
// tekst, geen vaste set meer: er kunnen personen/partijen bij komen.
export type MilestoneAssignee = string

export type AssigneeKind = 'persoon' | 'bedrijf' | 'partij'

export interface Assignee {
  id: string
  name: string
  kind: AssigneeKind
  // Verborgen = niet meer te kiezen, bestaande toewijzingen blijven staan.
  hidden: boolean
  sort_order: number
  created_at: string
}

// Planning-mijlpalen — elk project krijgt automatisch 5 vaste (zie
// migratie-trigger create_default_milestones), zodat de projecttab en de
// bedrijfsbrede tijdlijn op /planning overal dezelfde basisstructuur tonen.
// Staff kan daarnaast losse 'custom'-items toevoegen per project.
export interface ProjectMilestone {
  id: string
  // NULL = algemene taak, niet gekoppeld aan een project (zie /planning).
  project_id: string | null
  milestone_key: MilestoneKey
  sort_order: number
  date: string | null
  status: MilestoneStatus
  label: string | null
  notes: string | null
  assigned_to: MilestoneAssignee | null
  // Prio: bovenaan /planning, ongeacht de datum.
  priority: boolean
  // Alleen bij project_id NULL: true = algemene afspraak (weekagenda op
  // /planning), false = to do van FINKA intern — migratie 107.
  is_afspraak?: boolean
  // Tijden ("10:00:00") en de koppeling met Google Agenda — migratie 100.
  start_time?: string | null
  end_time?: string | null
  in_google_calendar?: boolean
  with_meet?: boolean
  invite_customer?: boolean
  google_event_id?: string | null
  meet_link?: string | null
  google_sync_error?: string | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Checklist — voortgangschecklist per project (verkoop t/m afronding). Een
// project heeft initieel géén checklist: die wordt bewust aangemaakt via een
// knop op het Checklist-tabblad, die op dat moment een kopie maakt van de
// instellingen in finka_checklist_categories/finka_checklist_templates (zie
// hieronder, beheerd via /instellingen/checklist). Staff kan daarnaast per
// project losse eigen punten toevoegen per categorie.
// ---------------------------------------------------------------------------

export interface ChecklistItem {
  id: string
  project_id: string
  // NULL = vrij toegevoegd item, of gekopieerd vanuit een template (die
  // zelf al een eigen label meebrengt). Historisch (vóór het templatemodel)
  // kwam hier één van een vaste hardcoded sleutelset in te staan — vrije
  // tekst i.p.v. een vaste union + CHECK-constraint (zelfde aanpak als
  // ConnectionItem.standard_key) voorkomt dat de database-constraint uit de
  // pas loopt.
  item_key: string | null
  // Losse tekst, geen FK — een kopie/snapshot van het kopje-label op het
  // moment van "Checklist aanmaken" (of, voor rijen van vóór dit model, een
  // oude vaste sleutel — zie categoryLabel() in src/lib/checklist.ts).
  // Kopjes hernoemen/verwijderen in Instellingen raakt deze kopie dus niet.
  category: string
  label: string | null
  checked: boolean
  // Gezet op het moment dat checked op true gaat, weer NULL zodra het
  // vinkje uit gaat — geen geschiedenis, alleen de laatste afvinkdatum.
  checked_at: string | null
  // Bepaalt of dit punt meetelt op de klantportaal-statuspagina
  // (/portaal/projecten/[id]) — interne stappen (bv. "Kasten betaald")
  // hoeven klanten niet te zien. Startwaarde komt van het sjabloon-item op
  // het moment van "Checklist aanmaken", los aan/uit te zetten per project.
  visible_to_customer: boolean
  sort_order: number
  // Draaiboek (migratie-sectie 86, zie src/lib/draaiboek.ts): de sjabloonstap
  // waar dit punt van afstamt (NULL bij oude of vrij toegevoegde punten —
  // die hebben geen voorgangers en zijn dus altijd zichtbaar).
  template_id: string | null
  // "Niet van toepassing" — telt als afgerond, maar zonder afvinkdatum.
  nvt: boolean
  status: string | null
  assigned_to: MilestoneAssignee | null
  // Deadline (datum zonder tijd, yyyy-MM-dd).
  due_date: string | null
  notes: string | null
  // Wanneer de stap voor het eerst zichtbaar werd (alle voorgangers klaar,
  // of handmatig vrijgegeven via "Vrijgeven").
  unlocked_at: string | null
  // Prio: bovenaan /planning en bovenaan z'n fase.
  priority: boolean
  created_at: string
  updated_at: string
}

// Instellingen-versie van een checklist-kopje (categorie) — beheerd via
// /instellingen/checklist, hernoembaar/toevoegbaar/verwijderbaar. Een
// project-checklist neemt bij aanmaken alleen het label over (zie
// ChecklistItem.category); deze rij zelf leeft alleen in de instellingen.
export interface ChecklistCategoryItem {
  id: string
  label: string
  // De projectstatus die bij deze fase hoort (migratie 86) — los van de
  // naam, zodat een fase hernoemd kan worden zonder de status te raken.
  status_id: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

// Instellingen-versie van een checklist-item binnen een kopje: het
// aanpasbare standaardlijstje waarvan een project-checklist een kopie is op
// het moment van aanmaken. Geen project_id/checked — dit is een sjabloon,
// geen projectdata.
export interface ChecklistTemplateItem {
  id: string
  category_id: string
  label: string
  // Startwaarde voor ChecklistItem.visible_to_customer — zie daar.
  visible_to_customer: boolean
  sort_order: number
  // Draaiboek: sjabloonstappen die eerst klaar/n.v.t. moeten zijn voordat
  // deze stap verschijnt, de termijn in dagen vanaf dat moment, de
  // standaardpersoon en een eventuele gekoppelde vaste mijlpaal.
  depends_on: string[]
  due_days: number | null
  default_assignee: MilestoneAssignee | null
  milestone_key: Exclude<MilestoneKey, 'custom'> | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Vragenlijst (klantportaal) — anders dan de checklist GEEN snapshot: een
// project-antwoord verwijst rechtstreeks naar het sjabloon-item. Zie
// migratie-sectie 49 voor de reden.
// ---------------------------------------------------------------------------

export type QuestionnaireQuestionType = 'tekst' | 'lange_tekst' | 'multi_select' | 'bestand'

// Kopje/sectie binnen de vragenlijst (bv. "Wensen en voorkeuren") — puur
// instellingen, geen snapshot per project (zie QuestionnaireTemplateQuestion).
export interface QuestionnaireCategoryItem {
  id: string
  label: string
  sort_order: number
  created_at: string
  updated_at: string
}

export interface QuestionnaireTemplateQuestion {
  id: string
  category_id: string
  question: string
  type: QuestionnaireQuestionType
  // Alleen relevant bij type === 'multi_select' — de aan te vinken opties.
  options: string[]
  sort_order: number
  created_at: string
  updated_at: string
}

export interface QuestionnaireResponse {
  id: string
  project_id: string
  question_id: string
  // Bij type 'tekst'/'lange_tekst' gewoon de tekst; bij 'multi_select' een
  // JSON-array van gekozen opties (bv. '["Oven","Vriezer"]'); bij 'bestand'
  // een JSON-array van {url, name} — één kolom i.p.v. een aparte tabel/
  // kolom per vraagtype.
  answer: string | null
  // Staff kan een vraag per project verbergen voor de klant — anders dan
  // bij ChecklistItem.visible_to_customer is dit hier geen sjabloon-
  // snapshot (vragen zijn live/gedeeld, zie QuestionnaireTemplateQuestion),
  // maar staat op de project+vraag-koppeling zelf.
  hidden: boolean
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Aansluitschema — checklist (leidingwerk/elektra) + visuele vooraanzicht-
// tekening per project. Zie src/lib/aansluitschema.ts voor de vaste
// standaardlijst en render-helpers.
// ---------------------------------------------------------------------------

export type ConnectionCategory = 'water_afvoer' | 'elektra' | 'overig'

// Eén regel uit de checklist (bv. "Warm water aansluiting spoelbak"). Elk
// project start met de vaste standaardregels (standard_key gezet); staff kan
// daarnaast eigen regels toevoegen (standard_key = null).
export interface ConnectionItem {
  id: string
  project_id: string
  category: ConnectionCategory
  standard_key: string | null
  sort_order: number
  omschrijving: string
  van_toepassing: boolean
  aantal: string | null
  // Vrije tekst i.p.v. numeriek: het brondocument gebruikt ook "vloer"/"p.m."
  hoogte_cm: string | null
  positie_toelichting: string | null
  created_at: string
  updated_at: string
}

export type PinType = 'warm_water' | 'koud_water' | 'afvoer' | 'elektra'

// Eén aansluitpunt, geplaatst als bolletje bovenop de brontekening zelf
// (Merels eigen uitgedraaide aanzicht, mét maatlat). connection_item_id
// koppelt 'm optioneel aan een checklistregel — dat levert het vaste
// volgnummer (zie itemNumber() in aansluitschema.ts) en de omschrijving
// voor de legenda; een pin zonder koppeling gebruikt zijn eigen label.
export interface ConnectionPin {
  id: string
  connection_item_id: string | null
  x: number // 0-1 fractie van de breedte van de afbeelding, vanaf links
  y: number // 0-1 fractie van de hoogte van de afbeelding, vanaf boven
  type: PinType
  label: string
  hoogte_cm: string
}

// Eén kastblok in de kastenrij-tekening, van links naar rechts.
export interface ConnectionCabinet {
  id: string
  sort_order: number
  breedte_mm: number
  artikelcode: string
  label: string | null
  is_aansluitzone: boolean
}

export interface ConnectionSectionBlock {
  titel: string
  tekst: string
}

// Eén vooraanzicht-tekening met zijn eigen aansluitpunten — een project kan
// er meerdere hebben (bv. hoofdwand + kookeiland van 2 kanten). Elke wand
// heeft een eigen brontekening (bron_afbeelding_url, meestal een van Quote.
// vooraanzicht_urls of een losse upload) — de tekening zelf bevat Merels
// eigen maatlat/kastindeling al, dus de pins worden er gewoon bovenop
// geplaatst i.p.v. herberekend uit cabinets. wand_hoogte_mm/plint_hoogte_mm/
// cabinets zijn ongebruikt gelaten uit een eerdere opzet (zie git-historie)
// en staan hier alleen nog voor bestaande data.
export interface ConnectionWand {
  id: string
  label: string
  bron_afbeelding_url: string | null
  wand_hoogte_mm: number
  plint_hoogte_mm: number
  cabinets: ConnectionCabinet[]
  pins: ConnectionPin[]
}

// Documentmetadata + vrije tekst + de wanden (elk met eigen tekening), één
// rij per project. De checklistregels zelf staan los in finka_connection_items
// en zijn wand-onafhankelijk (een aansluiting geldt projectbreed, alleen de
// visuele positie verschilt per wand).
export interface ConnectionSchema {
  project_id: string
  klant_referentie: string | null
  adres: string | null
  opsteller: string | null
  behorend_bij_tekening: string | null
  versie: number
  groepenverdeling_tekst: string | null
  extra_secties: ConnectionSectionBlock[]
  let_op_notities: string | null
  wanden: ConnectionWand[]
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Klantportaal-activiteit — wat de klant zelf heeft gedaan (vragenlijst
// bijgewerkt, document geaccordeerd). Alleen geschreven door de portaal-
// API-routes; zie migratie-sectie 63 en src/lib/portal-activity.ts.
// ---------------------------------------------------------------------------

export type PortalActivityType = 'vragenlijst' | 'document_akkoord' | 'maatformulier' | 'keuzemodule' | 'keuzes'

export interface PortalActivity {
  id: string
  project_id: string
  type: PortalActivityType
  // Het tabblad waar de klant iets deed ('vragenlijst' / 'maatformulier' /
  // 'documenten') — samen met type uniek per project, zodat alle
  // bewerkingen binnen dat tabblad één melding blijven (migratie-sectie 66).
  reference: string
  description: string
  created_at: string
  // NULL = nog niet door staff gezien (het groene bolletje).
  seen_at: string | null
}

// Zelf geüpload document bij een project (tekening, schema, factuur, ...) —
// naast de automatisch bewaarde offerte-PDF's in finka_quote_downloads. Zie
// migratie-sectie 64.
export interface ProjectDocument {
  id: string
  project_id: string
  filename: string
  file_url: string
  uploaded_by: string | null
  uploaded_at: string
  visible_to_customer: boolean
  approval_required: boolean
  approved_at: string | null
  approved_by: string | null
}

// Standaarddocument dat bij élk project in het klantenportaal staan (algemene
// voorwaarden, onderhoudsinstructies, ...) — beheerd op Instellingen →
// Standaarddocumenten. Migratie-sectie 81.
export type StandardDocumentAudience = 'iedereen' | CustomerType
export interface StandardDocument {
  id: string
  title: string
  audience: StandardDocumentAudience
  filename: string
  file_url: string
  storage_path: string | null
  active: boolean
  sort_order: number
  // Versies van hetzelfde document (bv. AV consumenten v2026-3 en v2026-4)
  // delen een series_id; valid_from is de ingangsdatum (YYYY-MM-DD, NULL =
  // geldt al vanaf het begin). Zie standardDocumentsFor + migratie-sectie 82.
  series_id: string
  valid_from: string | null
  // Bovenaan het portaal, boven de tabbladen (bv. de algemene voorwaarden).
  featured: boolean
  updated_by: string | null
  created_at: string
  updated_at: string
}

// Mappenstructuur + documenten per leverancier (los van de apparatuur-
// koppeling op Supplier hierboven). Zie migratie-sectie 71.
export interface SupplierFolder {
  id: string
  supplier_id: string
  parent_folder_id: string | null
  name: string
  created_at: string
}

export interface SupplierDocument {
  id: string
  supplier_id: string
  folder_id: string | null
  filename: string
  file_url: string
  size_bytes: number | null
  uploaded_by: string | null
  uploaded_at: string
}

// ---------------------------------------------------------------------------
// Formulier "Ruimte gereed" — de klant bevestigt via het portaal de maten en
// afspraken van de keukenruimte en tekent daarvoor. Zelfde sjabloon-opzet
// als de checklist: instellingen → kopie per project. Zie migratie-sectie 65.
// ---------------------------------------------------------------------------

export type MaatformulierFieldType = 'ja_nee' | 'ja_nee_nvt' | 'tekst' | 'getal' | 'keuze' | 'afspraak'

export interface MaatformulierCategoryItem {
  id: string
  label: string
  sort_order: number
  created_at: string
  updated_at: string
}

export interface MaatformulierTemplateItem {
  id: string
  category_id: string
  label: string
  type: MaatformulierFieldType
  // Alleen bij type 'keuze' — de opties waaruit de klant kiest.
  options: string[]
  // Alleen bij type 'getal', bv. 'cm'.
  unit: string | null
  // Sub-vraag: verschijnt alleen als de ouder-vraag met show_when_answer is
  // beantwoord (zie migratie-sectie 67). NULL = gewone vraag op hoofdniveau.
  parent_id: string | null
  show_when_answer: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface MaatformulierItem {
  id: string
  project_id: string
  // Label-snapshot van het kopje, net als bij ChecklistItem.category.
  category: string
  label: string
  type: MaatformulierFieldType
  options: string[]
  unit: string | null
  // Het antwoord van de klant; bij type 'afspraak' altijd leeg.
  answer: string | null
  visible_to_customer: boolean
  // Sub-vraag: verschijnt alleen als de ouder-vraag met show_when_answer is
  // beantwoord (zie migratie-sectie 67). NULL = gewone vraag op hoofdniveau.
  parent_id: string | null
  show_when_answer: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface MaatformulierSignoff {
  project_id: string
  signed_at: string
  signed_by: string
}

export type DeliveryTimeBrand = 'artego' | 'sachsen'

export interface DeliveryTime {
  brand: DeliveryTimeBrand
  summary: string
  source_email_date: string | null
  updated_at: string
}

// ---------------------------------------------------------------------------
// FINKA intern (/intern) — niet projectgebonden: aantekeningen en
// inspiratie. De to do's daar zijn de algemene taken (ProjectMilestone met
// project_id NULL). Zie migratie-sectie 87.
// ---------------------------------------------------------------------------
export interface InternalNote {
  id: string
  title: string
  body: string
  pinned: boolean
  created_at: string
  updated_at: string
}

export type InspirationKind = 'afbeelding' | 'bestand' | 'link'

export interface InternalInspiration {
  id: string
  kind: InspirationKind
  title: string
  note: string | null
  // Bij 'link' de webadres; bij een upload file_url (publieke-URL-vorm, open
  // via fileHref) + storage_path in de bucket 'intern'.
  url: string | null
  file_url: string | null
  storage_path: string | null
  created_at: string
}

// Keuzes per project (migratie-sectie 101): de klant kiest per vraag één
// optie (of "weet ik nog niet") in het portaal, staff zet de vragen klaar.
export interface KeuzeOption {
  id: string
  label: string
  photo_url: string | null
  link: string | null
  // Meerprijs incl. btw; null = geen bedrag tonen.
  price: number | null
}

export const KEUZE_WEET_NIET = 'weet_niet'

export interface ProjectKeuze {
  id: string
  project_id: string
  sort_order: number
  title: string
  description: string | null
  options: KeuzeOption[]
  visible_to_customer: boolean
  // De klant mag meerdere opties aanvinken (migratie-sectie 104); choice is
  // dan een komma-gescheiden lijst optie-id's.
  multiple: boolean
  choice: string | null
  comment: string | null
  answered_at: string | null
  created_at: string
  updated_at: string
}

// Restvoorraad (Gereedschap → Restvoorraad): spullen die over zijn, bijv.
// van montages van andere keukens — migratie 108. target_project_id = het
// project waarvoor het gereserveerd is of waarbij het gebruikt is.
export type StockStatus = 'beschikbaar' | 'gereserveerd' | 'gebruikt'

export interface StockItem {
  id: string
  name: string
  category: string | null
  quantity: string | null
  dimensions: string | null
  location: string | null
  photo_url: string | null
  notes: string | null
  source_project_id: string | null
  status: StockStatus
  target_project_id: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

// Montage-instructies (tabblad Montage) — migratie-sectie 111.
export interface MontageWall {
  id: string
  project_id: string
  label: string
  image_url: string | null
  // Gemarkeerd vak op de plattegrond, als fracties (0-1) — migratie-sectie 112.
  plan_rect?: PlanRect | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface PlanRect {
  x: number
  y: number
  w: number
  h: number
}

// wall_id null = algemene notitie, of met x/y een punt op de plattegrond;
// bij een wand: x/y null = hele wand, anders de plek op het vooraanzicht —
// x/y als fractie (0-1) van breedte/hoogte.
export interface MontageNote {
  id: string
  project_id: string
  wall_id: string | null
  x: number | null
  y: number | null
  kast: string | null
  body: string
  priority: boolean
  created_at: string
  updated_at: string
}
