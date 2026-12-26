'use client'

import { Plus, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import OokInbegrepenEditor from './OokInbegrepenEditor'
import type { QuoteCustomerSection, QuoteExtraKast, QuoteHeleKeukenRegel, QuoteKastMaten, QuoteOpKasten } from '@/lib/types'
import { MAX_OMSCHRIJVING, inbegrepenGroepen, kastenOnder, naamZonderBreedte, offerteKasten, opLijst, regelAfbeeldingen, standaardRegel, type Keukenindeling } from '@/lib/offerte-kasten'

// Bij de sectie Kasten in de offerte-editor: kiezen tussen de lijst (zoals
// vroeger) en de keukenindeling (plattegrond + kaartje per kast), en bij de
// keukenindeling de teksten voor de hele keuken, de maten per kast en extra
// kasten aanpassen. De regels van de sectie (eronder, in QuoteEditor) komen
// dan op de pagina "Ook inbegrepen". Zie src/lib/offerte-kasten.ts.

const INPUT = 'bg-transparent border border-transparent hover:border-[#DDD8D2] rounded px-2 py-1 text-sm focus:outline-none focus:border-[#1C1B19]'

function MaatInput({ label, value, onChange }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void }) {
  return (
    <label className={`flex items-center border rounded overflow-hidden focus-within:border-[#1C1B19] ${value == null ? 'border-amber-300' : 'border-[#DDD8D2]'}`}>
      <span className="text-[10.5px] text-[#9A948D] bg-[#F7F5F2] px-1.5 py-1 border-r border-[#DDD8D2]">{label}</span>
      <input
        inputMode="numeric"
        value={value ?? ''}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '')
          onChange(digits ? Number(digits) : null)
        }}
        className="w-[52px] px-1.5 py-0.5 text-sm text-right tabular-nums focus:outline-none"
      />
    </label>
  )
}

// Boven welke kast(en) een hangkast hangt of op welke een opzetkast staat:
// meerdere nummers aan te vinken.
function OpKastenKiezer({ waarde, opties, onChange }: { waarde: string[]; opties: string[]; onChange: (op: string[]) => void }) {
  return (
    <details className="relative text-xs text-[#6B6560]">
      <summary className="cursor-pointer list-none rounded border border-[#DDD8D2] bg-white px-1.5 py-0.5 hover:border-[#1C1B19]">
        boven/op kast {waarde.length ? <span className="text-[#1C1B19]">{waarde.join(', ')}</span> : '— kiezen'} ▾
      </summary>
      <div className="absolute right-0 z-20 mt-1 grid max-h-56 w-44 grid-cols-3 gap-1 overflow-y-auto rounded-lg border border-[#DDD8D2] bg-white p-2 shadow-lg">
        {opties.map((p) => {
          const aan = waarde.includes(p)
          return (
            <label key={p} className={`flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 ${aan ? 'bg-[#F3EBDD] text-[#1C1B19]' : 'hover:bg-[#F7F5F2]'}`}>
              <input
                type="checkbox"
                checked={aan}
                onChange={() => onChange(aan ? waarde.filter((x) => x !== p) : [...waarde, p].sort((a, b) => parseFloat(a) - parseFloat(b)))}
              />
              {p}
            </label>
          )
        })}
      </div>
    </details>
  )
}

function Maten({ maten, onChange }: { maten: QuoteKastMaten; onChange: (m: QuoteKastMaten) => void }) {
  return (
    <span className="flex items-center gap-1">
      <MaatInput label="B" value={maten.b} onChange={(b) => onChange({ ...maten, b })} />
      <MaatInput label="D" value={maten.d} onChange={(d) => onChange({ ...maten, d })} />
      <MaatInput label="H" value={maten.h} onChange={(h) => onChange({ ...maten, h })} />
      <span className="text-[11px] text-[#9A948D]">mm</span>
    </span>
  )
}

export default function KastenKeukenindelingEditor({
  section,
  keukenindeling: ki,
  onChange,
  uploadAfbeelding,
}: {
  section: QuoteCustomerSection
  keukenindeling: Keukenindeling | null
  onChange: (patch: Partial<QuoteCustomerSection>) => void
  // Slaat een afbeelding op en geeft de link terug (null = mislukt).
  uploadAfbeelding: (file: File) => Promise<string | null>
}) {
  const aan = section.weergave === 'keukenindeling'
  const heleKeuken = section.hele_keuken ?? ki?.heleKeuken ?? []
  const kasten = ki ? offerteKasten(ki, section) : []
  // Kasten waar een hang- of opzetkast boven/op kan: alles behalve bovenkasten.
  const onderKasten = kasten.filter((k) => !k.boven).map((k) => k.positie)

  const zetHeleKeuken = (rijen: QuoteHeleKeukenRegel[]) => onChange({ hele_keuken: rijen })
  // Alles weggehaald: terug naar het staaltje uit de catalogus (als die er is).
  const zetAfbeeldingen = (i: number, imgs: string[]) =>
    zetHeleKeuken(heleKeuken.map((x, j) => (j === i ? { ...x, imgs: imgs.length ? imgs : undefined, img: null } : x)))
  async function voegAfbeeldingenToe(i: number, files: File[]) {
    const nieuw: string[] = []
    for (const f of files) {
      const url = await uploadAfbeelding(f)
      if (url) nieuw.push(url)
    }
    if (nieuw.length) zetAfbeeldingen(i, [...regelAfbeeldingen(heleKeuken[i], standaardRegel(ki, heleKeuken[i])), ...nieuw])
  }
  const zetKast = (id: string, patch: { maten?: QuoteKastMaten; op?: QuoteOpKasten; naam?: string; omschrijving?: string; maatwerk?: boolean; afwijkend?: boolean }) =>
    onChange({ kasten: { ...section.kasten, [id]: { ...section.kasten?.[id], ...patch } } })
  const zetExtra = (id: string, patch: Partial<QuoteExtraKast>) =>
    onChange({ extra_kasten: (section.extra_kasten ?? []).map((k) => (k.id === id ? { ...k, ...patch } : k)) })
  const voegExtraToe = () => {
    // Volgend vrij nummer; dat is meteen een unieke id.
    const positie = String(Math.floor(Math.max(0, ...kasten.map((k) => parseFloat(k.positie) || 0))) + 1)
    onChange({
      extra_kasten: [
        ...(section.extra_kasten ?? []),
        { id: `extra-${positie}`, positie, naam: 'Hangkast', omschrijving: '', soort: 'hang', maten: { b: null, d: null, h: null } },
      ],
    })
  }

  const teLang = kasten.filter((k) => k.omschrijving.length > MAX_OMSCHRIJVING).length
  const zonderMaten = kasten.filter((k) => k.maten.b == null || k.maten.d == null || k.maten.h == null).length
  const zichtbaar = inbegrepenGroepen(section.lines, kasten.some((k) => k.boven)).reduce((n, g) => n + g.regels.length, 0)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-[#EFEBE6] bg-[#FAF8F5] px-3 py-2">
        <span className="text-xs text-[#6B6560]">In de offerte tonen als</span>
        <div className="inline-flex" role="group" aria-label="Weergave in de offerte">
          {(['lijst', 'keukenindeling'] as const).map((w, i) => {
            const actief = (section.weergave ?? 'lijst') === w
            const kan = w === 'lijst' || !!ki
            return (
              <button
                key={w}
                type="button"
                disabled={!kan}
                onClick={() => onChange(w === 'keukenindeling' && !section.hele_keuken ? { weergave: w, hele_keuken: ki?.heleKeuken ?? [] } : { weergave: w })}
                className={`px-3 py-1 text-sm border ${i === 0 ? 'rounded-l-md' : 'rounded-r-md border-l-0'} ${
                  actief ? 'bg-[#1C1B19] text-white border-[#1C1B19]' : 'bg-white text-[#1C1B19] border-[#DDD8D2] hover:bg-[#F7F5F2]'
                } disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                {w === 'lijst' ? 'Lijst' : 'Keukenindeling'}
              </button>
            )
          })}
        </div>
        <span className="text-xs text-[#9A948D]">
          {ki
            ? `Plattegrond en een kaartje per kast, uit de keukenindeling van dit project (${ki.kasten.length} kasten).`
            : 'Lees eerst de keukenindeling in (tabblad Keukenindeling) om de kasten zo te tonen.'}
        </span>
      </div>

      {aan && ki && (
        <>
          <div className="space-y-1.5 border-t border-[#EFEBE6] pt-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[13px] font-semibold text-[#1C1B19]">Voor de hele keuken</p>
                <p className="text-xs text-[#6B6560]">Ingevuld vanuit de keukenindeling. Pas de tekst aan zoals de klant hem moet lezen.</p>
              </div>
              <button
                type="button"
                onClick={() => onChange({ hele_keuken_zonder_wit: !section.hele_keuken_zonder_wit })}
                title="Witte achtergrond van de afbeeldingen laten wegvallen in de pagina"
                className={`text-xs px-2 py-1 rounded-md border transition-colors ${
                  section.hele_keuken_zonder_wit
                    ? 'bg-[#1C1B19] text-white border-[#1C1B19]'
                    : 'bg-white text-[#6B6560] border-[#DDD8D2] hover:border-[#1C1B19]'
                }`}
              >
                Zonder wit
              </button>
            </div>
            {heleKeuken.map((r, i) => {
              const bron = ki.heleKeuken.find((b) => b.label === r.label)
              return (
                <div key={i} className="grid grid-cols-[auto_150px_1fr_auto] items-start gap-2">
                  <div className="mt-0.5 flex min-w-[64px] flex-wrap items-center gap-1">
                    {regelAfbeeldingen(r, standaardRegel(ki, r)).map((src, j) => (
                      <span key={j} className="group relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt="" className="h-14 w-auto max-w-[120px] rounded border border-black/10 bg-white object-contain" />
                        <button
                          type="button"
                          onClick={() => zetAfbeeldingen(i, regelAfbeeldingen(r, standaardRegel(ki, r)).filter((_, n) => n !== j))}
                          title="Afbeelding weghalen"
                          className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-white shadow group-hover:flex"
                        >
                          <X size={10} className="text-[#6B6560]" />
                        </button>
                      </span>
                    ))}
                    {!regelAfbeeldingen(r, standaardRegel(ki, r)).length && (
                      <input
                        type="color"
                        value={r.kleur || '#F1EEE8'}
                        onChange={(e) => zetHeleKeuken(heleKeuken.map((x, j) => (j === i ? { ...x, kleur: e.target.value } : x)))}
                        title="Kleur van het staaltje (of voeg een afbeelding toe)"
                        className="h-14 w-14 cursor-pointer rounded border border-black/10 p-0"
                      />
                    )}
                    <label title="Afbeelding toevoegen" className="flex h-14 w-8 cursor-pointer items-center justify-center rounded border border-dashed border-[#DDD8D2] text-[#9A948D] hover:border-[#1C1B19] hover:text-[#1C1B19]">
                      <Plus size={12} />
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          voegAfbeeldingenToe(i, Array.from(e.target.files ?? []))
                          e.target.value = ''
                        }}
                      />
                    </label>
                  </div>
                  <input
                    value={r.label}
                    onChange={(e) => zetHeleKeuken(heleKeuken.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                    className={`${INPUT} text-xs text-[#6B6560]`}
                  />
                  <div className="min-w-0">
                    <input
                      value={r.tekst}
                      onChange={(e) => zetHeleKeuken(heleKeuken.map((x, j) => (j === i ? { ...x, tekst: e.target.value } : x)))}
                      className={`${INPUT} w-full`}
                    />
                    {bron && bron.tekst !== r.tekst && (
                      <p className="flex items-center gap-1 px-2 text-[11px] text-[#9A948D]">
                        Keukenindeling: {bron.tekst}
                        <button type="button" onClick={() => zetHeleKeuken(heleKeuken.map((x, j) => (j === i ? { ...x, tekst: bron.tekst } : x)))} title="Terugzetten" className="hover:text-[#1C1B19]">
                          <RotateCcw size={11} />
                        </button>
                      </p>
                    )}
                  </div>
                  <button type="button" onClick={() => zetHeleKeuken(heleKeuken.filter((_, j) => j !== i))} title="Regel verwijderen" className="mt-1.5">
                    <X size={12} className="text-[#9A948D] hover:text-red-600" />
                  </button>
                </div>
              )
            })}
            <Button variant="outline" size="sm" onClick={() => zetHeleKeuken([...heleKeuken, { label: '', tekst: '' }])}>
              <Plus size={12} className="mr-1.5" />
              Regel
            </Button>
          </div>

          <div className="space-y-1.5 border-t border-[#EFEBE6] pt-3">
            <div>
              <p className="text-[13px] font-semibold text-[#1C1B19]">
                Kasten <span className="ml-1 rounded-full bg-[#F0EDE9] px-1.5 text-[11px] font-medium text-[#6B6560]">{kasten.length}</span>
                {zonderMaten > 0 && <span className="ml-2 text-xs font-normal text-amber-700">{zonderMaten} zonder volledige maten</span>}
                {teLang > 0 && <span className="ml-2 text-xs font-normal text-red-600">{teLang} met een te lange omschrijving (max. {MAX_OMSCHRIJVING} tekens)</span>}
              </p>
              <p className="text-xs text-[#6B6560]">
                Elke kast wordt een kaartje in de offerte, met de nummers van de plattegrond. Pas hier de omschrijving en de maten aan (breedte × diepte × hoogte in mm);
                de maten komen op het kaartje zodra alle drie zijn ingevuld. Een andere omschrijving geldt alleen voor de offerte. &ldquo;Maatwerk&rdquo; zet &ldquo;Maatwerk kast, geen afbeelding beschikbaar&rdquo; in plaats van de afbeelding; &ldquo;* Afwijkend&rdquo; geeft een sterretje: de echte indeling wijkt deels af van de afbeelding. Kasten verbergen doe je in het tabblad Keukenindeling.
              </p>
            </div>
            <div className="divide-y divide-[#F3F0EC]">
              {kasten.map((k) => {
                const extra = !k.kastId ? (section.extra_kasten ?? []).find((x) => x.id === k.key) : null
                const indelingKast = k.kastId ? ki.kasten.find((x) => x.id === k.kastId) : null
                const isOpzet = extra ? extra.soort === 'opzet' : !!k.label?.startsWith('Op kast')
                const op = extra
                  ? opLijst(extra.op)
                  : section.kasten?.[k.key] && 'op' in section.kasten[k.key]
                    ? opLijst(section.kasten[k.key].op)
                    : indelingKast ? kastenOnder(indelingKast, ki.kasten) : []
                return (
                  <div key={k.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                    <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-[#1C1B19] px-1 text-[11px] text-white tabular-nums">{k.positie}</span>
                    <span className="flex h-[30px] w-[30px] items-center justify-center">
                      {k.afbeelding ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={k.afbeelding} alt="" className="max-h-[30px] max-w-[30px]" />
                      ) : !extra ? (
                        <span title="Geen tekening in de keukenindeling" className="rounded-full bg-amber-100 px-1.5 text-[10.5px] text-amber-800">!</span>
                      ) : null}
                    </span>
                    {extra ? (
                      <>
                        <input value={extra.naam} onChange={(e) => zetExtra(extra.id, { naam: e.target.value })} placeholder="Naam" className={`${INPUT} w-[150px] font-medium`} />
                        <select
                          value={extra.soort}
                          onChange={(e) => zetExtra(extra.id, { soort: e.target.value as QuoteExtraKast['soort'] })}
                          className="rounded border border-[#DDD8D2] bg-white px-1 py-0.5 text-xs"
                        >
                          <option value="hang">Hangkast</option>
                          <option value="opzet">Opzetkast</option>
                          <option value="kast">Andere kast</option>
                        </select>
                        <input
                          value={extra.omschrijving}
                          onChange={(e) => zetExtra(extra.id, { omschrijving: e.target.value })}
                          placeholder="Wat zit erin"
                          title={extra.omschrijving.length > MAX_OMSCHRIJVING ? `Te lang voor het kaartje: ${extra.omschrijving.length} van max. ${MAX_OMSCHRIJVING} tekens` : undefined}
                          className={`${INPUT} min-w-[140px] flex-1 ${extra.omschrijving.length > MAX_OMSCHRIJVING ? '!border-red-400 text-red-600' : ''}`}
                        />
                        {extra.omschrijving.length > MAX_OMSCHRIJVING && <span className="text-[11px] text-red-600 tabular-nums">{extra.omschrijving.length}/{MAX_OMSCHRIJVING}</span>}
                      </>
                    ) : (
                      <>
                        <input
                          value={k.naam}
                          onChange={(e) => zetKast(k.key, { naam: e.target.value })}
                          placeholder="Titel"
                          aria-label={`Titel van kast ${k.positie}`}
                          className={`${INPUT} w-[150px] font-medium`}
                        />
                        {indelingKast && section.kasten?.[k.key]?.naam !== undefined && section.kasten[k.key].naam !== naamZonderBreedte(indelingKast.naam) && (
                          <button
                            type="button"
                            onClick={() => {
                              const rest = { ...section.kasten?.[k.key] }
                              delete rest.naam
                              onChange({ kasten: { ...section.kasten, [k.key]: rest } })
                            }}
                            title={`Terugzetten naar de keukenindeling: ${naamZonderBreedte(indelingKast.naam)}`}
                            className="text-[#9A948D] hover:text-[#1C1B19]"
                          >
                            <RotateCcw size={11} />
                          </button>
                        )}
                        {k.label && <span className="rounded-full bg-[#F3EBDD] px-2 text-[10.5px] text-[#8A6A2E]">{isOpzet ? 'Opzetkast' : 'Hangkast'}</span>}
                        <input
                          value={k.omschrijving}
                          onChange={(e) => zetKast(k.key, { omschrijving: e.target.value })}
                          placeholder="Wat zit erin"
                          aria-label={`Omschrijving van kast ${k.positie}`}
                          title={k.omschrijving.length > MAX_OMSCHRIJVING ? `Te lang voor het kaartje: ${k.omschrijving.length} van max. ${MAX_OMSCHRIJVING} tekens` : undefined}
                          className={`${INPUT} min-w-[140px] flex-1 ${k.omschrijving.length > MAX_OMSCHRIJVING ? '!border-red-400 text-red-600' : 'text-[#6B6560]'}`}
                        />
                        {k.omschrijving.length > MAX_OMSCHRIJVING && <span className="text-[11px] text-red-600 tabular-nums">{k.omschrijving.length}/{MAX_OMSCHRIJVING}</span>}
                        {indelingKast && section.kasten?.[k.key]?.omschrijving !== undefined && section.kasten[k.key].omschrijving !== indelingKast.omschrijving && (
                          <button
                            type="button"
                            onClick={() => {
                              const rest = { ...section.kasten?.[k.key] }
                              delete rest.omschrijving
                              onChange({ kasten: { ...section.kasten, [k.key]: rest } })
                            }}
                            title={`Terugzetten naar de keukenindeling: ${indelingKast.omschrijving || '(leeg)'}`}
                            className="text-[#9A948D] hover:text-[#1C1B19]"
                          >
                            <RotateCcw size={11} />
                          </button>
                        )}
                      </>
                    )}
                    {k.boven && (
                      <OpKastenKiezer
                        waarde={op}
                        opties={onderKasten}
                        onChange={(lijst) => (extra ? zetExtra(extra.id, { op: lijst }) : zetKast(k.key, { op: lijst }))}
                      />
                    )}
                    {([
                      ['maatwerk', 'Maatwerk', 'Op het kaartje "Maatwerk kast, geen afbeelding beschikbaar" in plaats van de afbeelding'],
                      ['afwijkend', 'Afwijkend', 'Sterretje: de echte indeling wijkt deels af van de afbeelding'],
                    ] as const).map(([veld, label, uitleg]) => (
                      <button
                        key={veld}
                        type="button"
                        onClick={() => (extra ? zetExtra(extra.id, { [veld]: !k[veld] }) : zetKast(k.key, { [veld]: !k[veld] }))}
                        title={uitleg}
                        aria-pressed={k[veld]}
                        className={`rounded border px-1.5 py-0.5 text-xs ${k[veld] ? 'border-[#C9A96E] bg-[#F3EBDD] font-semibold text-[#8A6A2E]' : 'border-[#DDD8D2] bg-white text-[#9A948D] hover:border-[#1C1B19]'}`}
                      >
                        {veld === 'afwijkend' ? '* ' : ''}{label}
                      </button>
                    ))}
                    <Maten
                      maten={k.maten}
                      onChange={(m) => (extra ? zetExtra(extra.id, { maten: m }) : zetKast(k.key, { maten: m }))}
                    />
                    {extra && (
                      <button type="button" onClick={() => onChange({ extra_kasten: (section.extra_kasten ?? []).filter((x) => x.id !== extra.id) })} title="Kast verwijderen">
                        <X size={12} className="text-[#9A948D] hover:text-red-600" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={voegExtraToe}>
                <Plus size={12} className="mr-1.5" />
                Kast toevoegen
              </Button>
              <span className="text-xs text-[#9A948D]">Voor een kast die niet in de keukenindeling staat, zoals een hangkast of opzetkast. Die staat niet op de plattegrond, wel als kaartje.</span>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#EFEBE6] pt-3">
            <div>
              <p className="text-[13px] font-semibold text-[#1C1B19]">
                Ook inbegrepen <span className="ml-1 rounded-full bg-[#F0EDE9] px-1.5 text-[11px] font-medium text-[#6B6560]">{zichtbaar}</span>
              </p>
              <p className="text-xs text-[#6B6560]">
                Komt op een eigen pagina in de offerte, in twee kolommen. Rood bolletje = niet tonen. Sleep aan het grijpicoontje om regels te verplaatsen.
              </p>
            </div>
            <OokInbegrepenEditor lines={section.lines} metBovenkasten={kasten.some((k) => k.boven)} onChange={(lines) => onChange({ lines })} />
          </div>
        </>
      )}
    </div>
  )
}
