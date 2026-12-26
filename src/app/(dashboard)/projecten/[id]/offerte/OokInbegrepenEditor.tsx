'use client'

import { useState } from 'react'
import { GripVertical, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { QuoteCustomerLine } from '@/lib/types'
import { kopjeRegel, kopjeTitel, kopjeVan, regelVan, staatAlElders } from '@/lib/offerte-kasten'

// "Ook inbegrepen" bij de sectie Kasten als keukenindeling: dezelfde opbouw
// als de pagina in de offerte (groepen met een kopje, per regel aantal,
// omschrijving en L, B, D in mm). Werkt op de gewone regels van de sectie:
// een kopje is een regel "— PLINT —"; zodra je aantal, omschrijving of een
// maat aanpast wordt de regel gesplitst opgeslagen (zie QuoteCustomerLine).

type Rij = { index: number; line: QuoteCustomerLine }
type Groep = { kopIndex: number | null; titel: string | null; rijen: Rij[]; verborgen: number }

const VELD = 'min-w-0 w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm hover:border-[#DDD8D2] focus:border-[#1C1B19] focus:outline-none'
const MAAT = 'min-w-0 w-full rounded border border-[#DDD8D2] bg-white px-1.5 py-0.5 text-right text-sm tabular-nums focus:border-[#1C1B19] focus:outline-none'
const RASTER = 'grid grid-cols-[14px_14px_46px_minmax(0,1fr)_64px_64px_64px_14px] items-center gap-1.5'

export default function OokInbegrepenEditor({
  lines,
  metBovenkasten,
  onChange,
}: {
  lines: QuoteCustomerLine[]
  metBovenkasten: boolean
  onChange: (lines: QuoteCustomerLine[]) => void
}) {
  const [toonVerborgen, setToonVerborgen] = useState(false)
  const [sleep, setSleep] = useState<number | null>(null)

  // Regels indelen in groepen; wat al op een kaartje staat apart.
  const groepen: Groep[] = []
  const verborgen: Rij[] = []
  let huidig: Groep | null = null
  lines.forEach((line, index) => {
    const kop = kopjeVan(line.text)
    if (kop !== null) {
      huidig = { kopIndex: index, titel: kopjeTitel(kop), rijen: [], verborgen: 0 }
      groepen.push(huidig)
      return
    }
    if (!line.text.trim() && !line.gesplitst) return
    if (staatAlElders(line, metBovenkasten)) {
      verborgen.push({ index, line })
      if (huidig) huidig.verborgen++
      return
    }
    if (!huidig) {
      huidig = { kopIndex: null, titel: null, rijen: [], verborgen: 0 }
      groepen.push(huidig)
    }
    huidig.rijen.push({ index, line })
  })
  const zichtbaar = groepen.reduce((n, g) => n + g.rijen.filter((r) => r.line.included).length, 0)

  const zet = (index: number, patch: Partial<QuoteCustomerLine>) =>
    onChange(lines.map((l, i) => (i === index ? { ...l, ...patch } : l)))

  // Eerste aanpassing: aantal en maten los van de omschrijving bewaren.
  const pasAan = (index: number, veld: 'aantal' | 'tekst' | 'l' | 'b' | 'd', waarde: string) => {
    const line = lines[index]
    const r = regelVan(line)
    // Gesplitst: tekst zoals getypt laten (regelVan trimt, dan kan er geen spatie achteraan).
    const basis: QuoteCustomerLine = { ...line, gesplitst: true, text: line.gesplitst ? line.text : r.tekst, aantal: r.aantal, maten: { l: r.l, b: r.b, d: r.d } }
    const nieuw =
      veld === 'tekst' ? { ...basis, text: waarde }
      : veld === 'aantal' ? { ...basis, aantal: waarde.replace(/\D/g, '') || null }
      : { ...basis, maten: { ...basis.maten, [veld]: waarde.replace(/[^\d.,]/g, '') || null } }
    onChange(lines.map((l, i) => (i === index ? nieuw : l)))
  }

  const voegRegelToe = (g: Groep) => {
    const na = Math.max(g.kopIndex ?? -1, ...g.rijen.map((r) => r.index))
    const nieuw: QuoteCustomerLine = { text: '', included: true, gesplitst: true, aantal: null, maten: {} }
    onChange([...lines.slice(0, na + 1), nieuw, ...lines.slice(na + 1)])
  }
  const verwijderGroep = (g: Groep) => {
    const weg = new Set([...(g.kopIndex !== null ? [g.kopIndex] : []), ...g.rijen.map((r) => r.index)])
    onChange(lines.filter((_, i) => !weg.has(i)))
  }
  const verplaats = (van: number, naar: number) => {
    if (van === naar) return
    const kopie = [...lines]
    const [regel] = kopie.splice(van, 1)
    kopie.splice(naar, 0, regel)
    onChange(kopie)
  }

  return (
    <div className="space-y-2">
      {verborgen.length > 0 && (
        <div className="rounded-lg border border-[#EFEBE6] bg-[#FAF8F5] px-3 py-2 text-xs text-[#6B6560] space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{verborgen.length} regels uit de kastenlijst staan al op de kaartjes of bij &ldquo;voor de hele keuken&rdquo; en worden niet getoond.</span>
            <button type="button" onClick={() => setToonVerborgen(!toonVerborgen)} className="text-[#8A6A2E] underline underline-offset-2">
              {toonVerborgen ? 'Verbergen' : 'Bekijken'}
            </button>
          </div>
          {toonVerborgen && (
            <ul className="space-y-0.5">
              {verborgen.map((r) => (
                <li key={r.index} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[#9A948D]">{r.line.text}</span>
                  <button type="button" onClick={() => zet(r.index, { altijdTonen: true })} className="shrink-0 text-[#8A6A2E] underline underline-offset-2">
                    Toch tonen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <div className="min-w-[640px] space-y-3">
          {/* Een groep waarvan alles al op de kaartjes staat (Lage kasten)
              niet tonen; een nieuwe lege groep wel. */}
          {groepen.filter((g) => g.rijen.length > 0 || g.verborgen === 0).map((g, gi) => {
            const metMaten = g.rijen.some((r) => {
              const m = regelVan(r.line)
              return m.l || m.b || m.d
            })
            return (
              <div key={g.kopIndex ?? `los-${gi}`} className="border-t border-[#EFEBE6] pt-2.5 space-y-0.5">
                <div className="flex items-center gap-2 mb-1">
                  {g.kopIndex !== null ? (
                    <input
                      value={g.titel ?? ''}
                      onChange={(e) => zet(g.kopIndex!, { text: kopjeRegel(e.target.value) })}
                      placeholder="Naam van de groep"
                      aria-label="Naam van de groep"
                      className={`${VELD} flex-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#1C1B19]`}
                    />
                  ) : (
                    <span className="flex-1 px-1.5 text-xs uppercase tracking-[0.08em] text-[#9A948D]">Zonder kopje</span>
                  )}
                  <span className="text-[11px] text-[#9A948D]">{g.rijen.length} regel{g.rijen.length === 1 ? '' : 's'}</span>
                  <button type="button" onClick={() => verwijderGroep(g)} title="Groep verwijderen">
                    <X size={12} className="text-[#9A948D] hover:text-red-600" />
                  </button>
                </div>
                <div className={`${RASTER} text-[10.5px] text-[#9A948D]`}>
                  <span /><span /><span className="text-right pr-1.5">Aantal</span><span className="px-1.5">Omschrijving</span>
                  <span className="text-right pr-1.5">{metMaten ? 'L' : ''}</span>
                  <span className="text-right pr-1.5">{metMaten ? 'B' : ''}</span>
                  <span className="text-right pr-1.5">{metMaten ? 'D' : ''}</span>
                  <span />
                </div>
                {g.rijen.map((r) => {
                  const m = regelVan(r.line)
                  const uit = !r.line.included
                  return (
                    <div
                      key={r.index}
                      className={`${RASTER} ${sleep === r.index ? 'opacity-40' : ''}`}
                      onDragOver={(e) => { if (sleep !== null) e.preventDefault() }}
                      onDrop={(e) => {
                        if (sleep === null) return
                        e.preventDefault()
                        verplaats(sleep, r.index)
                        setSleep(null)
                      }}
                    >
                      <span
                        draggable
                        onDragStart={() => setSleep(r.index)}
                        onDragEnd={() => setSleep(null)}
                        title="Sleep om te verplaatsen"
                        className="cursor-grab text-[#C7C2BB] hover:text-[#6B6560] active:cursor-grabbing"
                      >
                        <GripVertical size={13} />
                      </span>
                      <button
                        type="button"
                        onClick={() => zet(r.index, { included: !r.line.included })}
                        title={uit ? 'Niet in de offerte — klik om weer te tonen' : 'In de offerte — klik om weg te laten'}
                        className="h-3.5 w-3.5 rounded-full border border-black/10"
                        style={{ backgroundColor: uit ? '#EF4444' : '#22C55E' }}
                      />
                      <input value={m.aantal ?? ''} onChange={(e) => pasAan(r.index, 'aantal', e.target.value)} placeholder="—" aria-label="Aantal"
                        inputMode="numeric" className={`${VELD} text-right font-semibold text-[#8A6A2E] ${uit ? 'line-through opacity-60' : ''}`} />
                      <input value={r.line.gesplitst ? r.line.text : m.tekst} onChange={(e) => pasAan(r.index, 'tekst', e.target.value)} placeholder="Omschrijving" aria-label="Omschrijving"
                        className={`${VELD} ${uit ? 'line-through text-[#9A948D]' : 'text-[#1C1B19]'}`} />
                      {(['l', 'b', 'd'] as const).map((veld) => (
                        <input key={veld} value={m[veld] ?? ''} onChange={(e) => pasAan(r.index, veld, e.target.value)} aria-label={veld.toUpperCase()}
                          inputMode="numeric" className={MAAT} />
                      ))}
                      <button type="button" onClick={() => onChange(lines.filter((_, i) => i !== r.index))} title="Regel verwijderen">
                        <X size={12} className="text-[#9A948D] hover:text-red-600" />
                      </button>
                    </div>
                  )
                })}
                <button
                  type="button"
                  onClick={() => voegRegelToe(g)}
                  className="ml-[34px] mt-1 inline-flex items-center rounded-md border border-dashed border-[#DDD8D2] bg-white px-2.5 py-0.5 text-xs text-[#6B6560] hover:border-[#1C1B19] hover:text-[#1C1B19]"
                >
                  <Plus size={11} className="mr-1" />
                  Regel
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onChange([...lines, { text: kopjeRegel('Nieuwe groep'), included: true }])}>
          <Plus size={12} className="mr-1.5" />
          Groep
        </Button>
        <span className="text-xs text-[#9A948D]">{zichtbaar} regels in de offerte</span>
      </div>
    </div>
  )
}
