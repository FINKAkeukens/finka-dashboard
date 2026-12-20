'use client'

import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'

// Numerieke input voor bedragen/percentages in de offerte-generator (Offerte
// + Configurator) — vervangt het kale <input type="number"> + `value={getal}`
// + `onChange={(e) => set(Number(e.target.value))}`-patroon, dat twee
// problemen gaf:
// 1. De 0 (of elk ander bestaand getal) kon niet weggehaald worden vóórdat
//    er iets nieuws getypt was — een leeggemaakt veld parst naar NaN/0,
//    waardoor React de controlled value meteen weer op 0 terugzette.
// 2. Een komma als decimaalteken (de NL-gewoonte) wordt door een natief
//    type="number"-veld niet geaccepteerd; de waarde springt dan leeg en
//    daarmee (via hetzelfde mechanisme) terug naar 0.
// Oplossing: type="text" + inputMode="decimal" (geen browser-restricties op
// wat getypt mag worden) met een lokale tekst-state tijdens het typen, zodat
// tussenstappen ("", "-", "125,", "125.") gewoon op het scherm blijven staan
// i.p.v. meteen herschreven te worden. Er wordt pas een getal teruggemeld
// zodra de tekst geldig is; bij het verlaten van het veld (blur) wordt de
// weergave genormaliseerd naar het laatst gemelde getal.
export function NumberInput({
  value,
  onChange,
  onBlur,
  className,
  placeholder,
  min,
  disabled,
  'aria-label': ariaLabel,
}: {
  value: number
  onChange: (value: number) => void
  // Vuurt ná de interne normalisatie-logica van handleBlur — voor aanroepers
  // die bij het verlaten van het veld nog iets willen doen (bv. direct
  // opslaan), zonder zelf de tekst/parse-logica te hoeven overnemen. Krijgt
  // het definitieve getal mee: de onChange vlak ervoor is dan nog niet
  // gerenderd, dus de state van de aanroeper kan nog de vorige waarde hebben.
  onBlur?: (value: number) => void
  className?: string
  placeholder?: string
  min?: number
  disabled?: boolean
  'aria-label'?: string
}) {
  const [text, setText] = useState(() => formatForEdit(value))
  const [focused, setFocused] = useState(false)
  const [lastSyncedValue, setLastSyncedValue] = useState(value)
  const keepSelection = useRef(false)

  // Waarde-wijzigingen van buitenaf (bv. een AI-upload die cost_total zet)
  // alleen overnemen als de gebruiker niet middenin het typen zit — anders
  // overschrijft dit een net getypt tussenresultaat (zoals een net getypte
  // punt/komma of trailing nul). Rechtstreeks tijdens render bijgewerkt (het
  // "state aanpassen tijdens render"-patroon uit de React-docs) i.p.v. via
  // useEffect — een effect zou hier een extra render-cyclus ná elke
  // prop-wijziging kosten voor iets dat synchroon al vaststaat.
  if (value !== lastSyncedValue) {
    setLastSyncedValue(value)
    if (!focused) setText(formatForEdit(value))
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value
    setText(raw)
    const parsed = parseNumber(raw)
    if (parsed !== null) onChange(min !== undefined ? Math.max(min, parsed) : parsed)
  }

  function handleFocus(e: React.FocusEvent<HTMLInputElement>) {
    setFocused(true)
    // Een 0 hoeft niemand te bewaren: leeg beginnen, zodat een getypt bedrag
    // niet achter de 0 komt ("0500"). Leeg weer verlaten = gewoon weer 0.
    if (parseNumber(text) === 0) {
      setText('')
      return
    }
    e.target.select()
    // Bij aanklikken heft de mouseup die selectie anders meteen weer op,
    // waarna getypte tekens achter de waarde kwamen — zie handleMouseUp.
    keepSelection.current = true
  }

  function handleMouseUp(e: React.MouseEvent<HTMLInputElement>) {
    if (keepSelection.current) e.preventDefault()
    keepSelection.current = false
  }

  function handleBlur() {
    setFocused(false)
    // Een afsluitende punt/komma ("125,") telt bij het verlaten als "125"
    // i.p.v. als ongeldig (→ 0).
    const parsed = parseNumber(text.trim().replace(/[.,]$/, '')) ?? 0
    const clamped = min !== undefined ? Math.max(min, parsed) : parsed
    onChange(clamped)
    setText(formatForEdit(clamped))
    onBlur?.(clamped)
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      onChange={handleChange}
      onFocus={handleFocus}
      onMouseUp={handleMouseUp}
      onBlur={handleBlur}
      className={cn(
        'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        className
      )}
    />
  )
}

// Geen duizendtal-opmaak hier — dit is een edit-veld, geen weergave. Wel
// een komma als decimaalteken: dan is een punt altijd een duizendtal (zie
// parseNumber) en wordt "12.500" niet per ongeluk €12,50.
function formatForEdit(value: number): string {
  return Number.isFinite(value) ? String(value).replace('.', ',') : ''
}

// Accepteert zowel punt als komma als decimaalteken, plus NL-duizendtallen
// ("1.250,50", "12.500") — die gaven eerst €0 resp. €12,50. Een losse punt
// met precies drie cijfers erachter is een duizendtal, anders een
// decimaalteken ("0.21", "12.5"). Geeft null
// terug zolang de tekst nog geen volledig geldig getal is (lege string, "-",
// een afsluitende punt/komma tijdens het typen, etc.) — de aanroeper laat de
// weergave dan gewoon staan i.p.v. 'm te overschrijven, zodat doortypen kan.
export function parseNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(/[€\s]/g, '')
  if (trimmed === '' || trimmed === '-') return null
  const lastComma = trimmed.lastIndexOf(',')
  const lastDot = trimmed.lastIndexOf('.')
  let normalized: string
  if (lastComma !== -1 && lastDot !== -1) {
    // Beide aanwezig: het laatste teken is het decimaalteken.
    normalized = lastComma > lastDot
      ? trimmed.replace(/\./g, '').replace(',', '.')
      : trimmed.replace(/,/g, '')
  } else if ((trimmed.match(/\./g) ?? []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(trimmed)) {
    normalized = trimmed.replace(/\./g, '')
  } else if ((trimmed.match(/,/g) ?? []).length > 1) {
    normalized = trimmed.replace(/,/g, '')
  } else {
    normalized = trimmed.replace(',', '.')
  }
  if (normalized.endsWith('.') || normalized === '-.') return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}
