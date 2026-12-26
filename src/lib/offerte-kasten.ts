// Kasten in de offerte, weergave "keukenindeling": de kasten uit de
// keukenindeling van het project (finka_keuzemodule_kasten) met de
// aanpassingen die in de offerte-editor bij de sectie Kasten zijn gedaan.
// Gedeeld door de offerte-editor (client) en de offertepagina (server).

import type { Plattegrond, Vak } from '@/lib/keuzemodule/plattegrond'
import type { KastSoort } from '@/lib/keuzemodule/klantlaag'
import type { QuoteCustomerLine, QuoteCustomerSection, QuoteHeleKeukenRegel, QuoteKastMaten, QuoteOpKasten } from '@/lib/types'

export interface KeukenindelingKast {
  id: string
  positie: string
  code: string
  naam: string
  omschrijving: string
  soort: KastSoort
  // cm, zoals in de keukenindeling
  breedte: number | null
  vak: Vak | null
  // Afwijkende maten uit Winner Flex (mm); wat ontbreekt volgt uit de code.
  maten: QuoteKastMaten
  // Kortlevende link naar de tekening uit de elementenlijst.
  afbeelding: string | null
}

export interface Keukenindeling {
  plattegrond: Plattegrond | null
  kasten: KeukenindelingKast[]
  // Beginwaarden voor "voor de hele keuken".
  heleKeuken: QuoteHeleKeukenRegel[]
}

// Standaard kastdiepte (mm).
export const STANDAARD_DIEPTE = 555

// Zoveel tekens past de omschrijving in twee regels op een kaartje in de
// offerte; langer duwt de maten eronder van het kaartje af. De editor kleurt
// een langere omschrijving rood (zie KastenKeukenindelingEditor).
export const MAX_OMSCHRIJVING = 44

// Wat er in de offerte van een kast getoond wordt.
export interface OfferteKast {
  key: string
  positie: string
  naam: string
  omschrijving: string
  afbeelding: string | null
  // Hangkast of opzetkast: gestippeld op de plattegrond en op het kaartje.
  boven: boolean
  // Label rechtsboven op het kaartje ("Hangkast", "Op kast 9").
  label: string | null
  maten: QuoteKastMaten
  vak: Vak | null
  // Bij kasten uit de keukenindeling: de id (voor aanpassingen in de editor).
  kastId: string | null
  // Maatwerk: op het kaartje "Maatwerk kast, geen afbeelding beschikbaar"
  // i.p.v. de afbeelding. Afwijkend: sterretje, de echte indeling wijkt deels
  // af van de afbeelding.
  maatwerk: boolean
  afwijkend: boolean
}

// "Onderkast 40 cm" → "Onderkast": de breedte staat al bij de maten.
export function naamZonderBreedte(naam: string) {
  return naam.replace(/\s+\d+([.,]\d+)?\s*cm$/i, '').trim()
}

const isBovenkast = (k: KeukenindelingKast) => k.soort === 'wand' || !!k.vak?.wand
// Hoge kasten en hoge apparatenkasten (GI/GO): daar kan een opzetkast op staan.
const isHogeKast = (k: KeukenindelingKast) => k.soort === 'hoog' || /^D?G[IO]/i.test(k.code)

// Boven welke kasten een bovenkast hangt of op welke hoge kast hij staat: de
// kasten die op de plattegrond onder hem liggen (een flink deel overlapt).
// Leeg = een hangkast waarvan we het niet weten.
export function kastenOnder(kast: KeukenindelingKast, kasten: KeukenindelingKast[]): string[] {
  const v = kast.vak
  if (!v || !isBovenkast(kast)) return []
  return kasten
    .filter((k) => {
      if (k.id === kast.id || !k.vak || isBovenkast(k)) return false
      const w = Math.min(v.x + v.w, k.vak.x + k.vak.w) - Math.max(v.x, k.vak.x)
      const h = Math.min(v.y + v.h, k.vak.y + k.vak.h) - Math.max(v.y, k.vak.y)
      if (w <= 0 || h <= 0) return false
      return w * h >= Math.min(v.w * v.h, k.vak.w * k.vak.h) * 0.3
    })
    .map((k) => k.positie)
    .sort((a, b) => parseFloat(a) - parseFloat(b))
}

export function opLijst(op: QuoteOpKasten | undefined): string[] {
  return !op ? [] : Array.isArray(op) ? op : [op]
}

// "Op kast 9" (opzetkast op een hoge kast) of "Boven kast 12, 13" (hangkast).
export function bovenLabel(op: string[], kasten: KeukenindelingKast[], soort: 'hang' | 'opzet' | null = null) {
  if (!op.length) return soort === 'opzet' ? 'Opzetkast' : 'Hangkast'
  const opHoge = op.every((p) => kasten.some((k) => k.positie === p && isHogeKast(k)))
  return `${opHoge ? 'Op' : 'Boven'} kast ${op.join(', ')}`
}

// Hoogte uit de kastcode als Winner Flex er geen bij zet: het eerste getal
// in de code × 130 mm ("UK6-120Z2-KA" → 6 × 130 = 780, "V16-060" → 2080).
export function hoogteVanCode(code: string): number | null {
  const m = code.match(/\d+/)
  return m ? Number(m[0]) * 130 : null
}

// Diepte uit het achtervoegsel van de code: -4 = 340, -5 = 455, -7 = 705 mm
// (corpusdieptes uit de catalogus); zonder achtervoegsel de standaard 555.
export function diepteVanCode(code: string): number | null {
  const m = code.trim().replace(/\s+[RL]$/i, '').match(/-([457])$/)
  return m ? { '4': 340, '5': 455, '7': 705 }[m[1] as '4' | '5' | '7'] : null
}

export function standaardMaten(kast: KeukenindelingKast): QuoteKastMaten {
  return {
    b: kast.maten?.b ?? (kast.breedte ? kast.breedte * 10 : null),
    d: kast.maten?.d ?? (isBovenkast(kast) ? null : diepteVanCode(kast.code) ?? STANDAARD_DIEPTE),
    h: kast.maten?.h ?? hoogteVanCode(kast.code),
  }
}

const metStandaard = (eigen: QuoteKastMaten | undefined, standaard: QuoteKastMaten): QuoteKastMaten => ({
  b: eigen && 'b' in eigen ? eigen.b ?? null : standaard.b ?? null,
  d: eigen && 'd' in eigen ? eigen.d ?? null : standaard.d ?? null,
  h: eigen && 'h' in eigen ? eigen.h ?? null : standaard.h ?? null,
})

export function offerteKasten(ki: Keukenindeling, section: QuoteCustomerSection): OfferteKast[] {
  const uitIndeling: OfferteKast[] = ki.kasten.map((k) => {
    const eigen = section.kasten?.[k.id]
    const boven = isBovenkast(k)
    const op = eigen && 'op' in eigen ? opLijst(eigen.op) : kastenOnder(k, ki.kasten)
    return {
      key: k.id,
      positie: k.positie,
      naam: eigen?.naam ?? naamZonderBreedte(k.naam),
      omschrijving: eigen?.omschrijving ?? k.omschrijving,
      afbeelding: k.afbeelding,
      boven,
      label: boven ? bovenLabel(op, ki.kasten) : null,
      maten: metStandaard(eigen?.maten, standaardMaten(k)),
      vak: k.vak,
      kastId: k.id,
      maatwerk: !!eigen?.maatwerk,
      afwijkend: !!eigen?.afwijkend,
    }
  })
  const extra: OfferteKast[] = (section.extra_kasten ?? []).map((k) => ({
    key: k.id,
    positie: k.positie,
    naam: naamZonderBreedte(k.naam),
    omschrijving: k.omschrijving,
    afbeelding: null,
    boven: k.soort !== 'kast',
    label: k.soort === 'kast' ? null : bovenLabel(opLijst(k.op), ki.kasten, k.soort),
    maten: k.maten ?? {},
    vak: null,
    kastId: null,
    maatwerk: !!k.maatwerk,
    afwijkend: !!k.afwijkend,
  }))
  // Op nummer, zoals op de plattegrond (2, 3, …, 10 — niet 10 vóór 2).
  uitIndeling.sort((a, b) => parseFloat(a.positie) - parseFloat(b.positie))
  return [...uitIndeling, ...extra]
}

// Breedte × diepte × hoogte; alleen als alle drie zijn ingevuld (een half
// ingevulde maat oogt in de offerte als een vergissing).
// Afbeeldingen bij een regel "voor de hele keuken": de zelf toegevoegde,
// anders het staaltje uit de catalogus. standaard = dezelfde regel zoals de
// keukenindeling hem nu geeft: zo krijgt een regel zonder eigen afbeelding
// (en zonder gekozen kleur) de foto uit de catalogus, ook nadat je je eigen
// afbeeldingen weer hebt weggehaald.
export function regelAfbeeldingen(r: QuoteHeleKeukenRegel, standaard?: QuoteHeleKeukenRegel): string[] {
  if (r.imgs?.length) return r.imgs
  if (r.img) return [r.img]
  return !r.kleur && standaard?.img ? [standaard.img] : []
}

export function standaardRegel(ki: Keukenindeling | null, r: QuoteHeleKeukenRegel) {
  return ki?.heleKeuken.find((b) => b.label === r.label)
}

export function matenTekst(m: QuoteKastMaten) {
  if (m.b == null || m.d == null || m.h == null) return null
  return `${m.b} × ${m.d} × ${m.h} mm`
}

// Kopje in de kastenlijst: "— PLINT —".
const KOPJE = /^\s*[—–-]{1,2}\s*(.+?)\s*[—–-]{1,2}\s*$/

export function isKopje(text: string) {
  return KOPJE.test(text)
}

// Wordt deze regel op "Ook inbegrepen" weggelaten omdat hij al op een
// kaartje of bij "voor de hele keuken" staat? (Tenzij altijdTonen.)
export function staatAlElders(l: QuoteCustomerLine, metBovenkasten: boolean) {
  if (l.altijdTonen) return false
  const t = l.text.trim()
  return isKastRegel(t) || (metBovenkasten && isBovenkastRegel(t))
}

// Regels voor de pagina "Ook inbegrepen", gegroepeerd onder de kopjes uit
// de lijst: alleen zichtbare regels die niet al elders staan. Een kopje
// zonder regels eronder valt weg. metBovenkasten: er staan hang-/opzetkasten
// op de kaartjes, dus die regels ook weglaten.
export function inbegrepenGroepen(lines: QuoteCustomerLine[], metBovenkasten = false) {
  const groepen: { titel: string | null; regels: QuoteCustomerLine[] }[] = []
  let huidig: { titel: string | null; regels: QuoteCustomerLine[] } | null = null
  for (const l of lines) {
    const tekst = l.text.trim()
    const kop = tekst.match(KOPJE)
    if (kop) {
      huidig = { titel: kopjeTitel(kop[1]), regels: [] }
      groepen.push(huidig)
      continue
    }
    if (!l.included || (!tekst && !l.gesplitst) || staatAlElders(l, metBovenkasten)) continue
    if (!huidig) {
      huidig = { titel: null, regels: [] }
      groepen.push(huidig)
    }
    huidig.regels.push(l)
  }
  return groepen.filter((g) => g.regels.length > 0)
}

export function kopjeTitel(ruw: string) {
  const t = ruw.trim()
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
}

export function kopjeRegel(titel: string) {
  return `— ${titel.trim()} —`
}

export function kopjeVan(text: string) {
  const m = text.trim().match(KOPJE)
  return m ? m[1] : null
}

// Regels die al op de kaartjes of bij "voor de hele keuken" staan: de
// losse kasten en de algemene uitvoering (front, corpus, lades, plint).
export function isKastRegel(text: string) {
  const t = text.trim()
  return (
    (/^\d+\s*x\s+(lage|hoge|spoel|apparaten|onder|kast voor|ladekast|voorraad)/i.test(t) && !/passtuk|paneel|front|wandplank|plint/i.test(t)) ||
    /^(Keukenlijn|Frontstijl|Frontkleur|Frontmateriaal|Corpus\w*|Lades|Plinthoogte|Plintkleur|Plintstijl|Handgrepen|Greepstijl|Werkbladhoogte|Werkhoogte)\b/i.test(t)
  )
}

export function isBovenkastRegel(text: string) {
  return /^\d+\s*x\s+(hang|wand|opzet|boven)kast/i.test(text.trim())
}

// Een regel uit "Ook inbegrepen" opgesplitst voor de tabel: aantal ("2x …"),
// de omschrijving zonder de maten, en lengte/breedte/diepte (mm) uit de
// tekst. L = "… mm lang" of "totaal … mm", anders "… mm hoog" (zijpaneel);
// staat er al een lengte, dan blijft "… mm hoog" in de tekst (plint).
// Aantal, omschrijving en maten van een regel: zoals in de editor aangepast
// (gesplitst), anders uit de tekst gehaald.
export function regelVan(l: QuoteCustomerLine): RegelMetMaten {
  if (!l.gesplitst) return regelMaten(l.text)
  return { aantal: l.aantal || null, tekst: l.text.trim(), l: l.maten?.l || null, b: l.maten?.b || null, d: l.maten?.d || null }
}

// De regel weer als één tekst (voor de gewone lijstweergave).
export function volledigeTekst(l: QuoteCustomerLine) {
  if (!l.gesplitst) return l.text
  const r = regelVan(l)
  const maten = [r.l && `L ${r.l}`, r.b && `B ${r.b}`, r.d && `D ${r.d}`].filter(Boolean).join(' × ')
  return `${r.aantal ? `${r.aantal}x ` : ''}${r.tekst}${maten ? `, ${maten} mm` : ''}`
}

export interface RegelMetMaten {
  aantal: string | null
  tekst: string
  l: string | null
  b: string | null
  d: string | null
}

export function regelMaten(regel: string): RegelMetMaten {
  let tekst = regel.trim()
  let aantal: string | null = null
  const a = tekst.match(/^(\d+)\s*x\s+(.*)$/i)
  if (a) {
    aantal = a[1]
    tekst = a[2]
  }
  const pak = (re: RegExp) => {
    const m = tekst.match(re)
    if (!m) return null
    tekst = tekst.slice(0, m.index) + tekst.slice(m.index! + m[0].length)
    return m[1]
  }
  const maat = (woord: string) => new RegExp(`,?\\s*(?:circa\\s+)?(\\d+(?:[.,]\\d+)?)\\s*mm\\s+${woord}\\b`, 'i')
  const l = pak(/,?\s*(?:circa\s+)?totaal\s+(\d+(?:[.,]\d+)?)\s*mm/i) ?? pak(maat('lang'))
  const b = pak(maat('breed'))
  const d = pak(maat('diep'))
  const lengte = l ?? pak(maat('hoog'))
  tekst = tekst.replace(/\s*,\s*,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '')
  return { aantal, tekst, l: lengte, b, d }
}
