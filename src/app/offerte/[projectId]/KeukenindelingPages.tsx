import type { ReactNode } from 'react'
import type { QuoteCustomerSection } from '@/lib/types'
import { isSchoon, uitgelijndePunten } from '@/lib/keuzemodule/plattegrond'
import { inbegrepenGroepen, matenTekst, offerteKasten, regelAfbeeldingen, regelVan, standaardRegel, type Keukenindeling, type OfferteKast } from '@/lib/offerte-kasten'

// Sectie Kasten met weergave "keukenindeling" (zie src/lib/offerte-kasten.ts):
// 1) voor de hele keuken, 1b) de plattegrond met nummers en breedtes over de
// hele breedte, 2) een kaartje per kast (7 × 3 per pagina), 3) "Ook inbegrepen": de overige
// groene regels uit de kastenlijst, gegroepeerd op de kopjes. Zelfde vaste
// paginamaat als de rest van de offerte (.page, 297 × 167 mm).

const KAARTJES_PER_PAGINA = 21
// Zoveel tabelregels (~18 px) passen in één kolom; een kopje telt als 1,8
// (16 px witruimte erboven), een regel die doorloopt als 2.
const INBEGREPEN_PER_KOLOM = 32

const LABEL = { fontSize: 10, letterSpacing: '0.14em', color: '#9B9591', textTransform: 'uppercase' } as const

function Plattegrond({ ki, kasten }: { ki: Keukenindeling; kasten: OfferteKast[] }) {
  const p = ki.plattegrond!
  const [kx, ky, kw, kh] = p.kader
  // Zelfde schaal als de plattegrond in het klantportaal (PlattegrondTekening).
  const e = Math.max(kw, kh) / 180
  const fs = 3.4 * e
  const getekend = kasten.filter((k) => k.vak)
  // Bovenaanzicht als afbeelding: zolang er geen rustige tekening overheen
  // is getekend (isSchoon) gewoon de afbeelding met genummerde punten; met
  // een tekening erover blijft het origineel vaag op de achtergrond.
  const schoon = isSchoon(p, kasten.map((k) => k.vak))
  const afbeelding = p.afbeelding
  const punten = getekend.filter((k) => k.vak!.punt)
  const puntPlek = uitgelijndePunten(punten.map((k) => k.vak!), p.kader)
  const onder = getekend.filter((k) => !k.boven && !k.vak!.punt)
  const boven = getekend.filter((k) => k.boven && !k.vak!.punt)

  const front = (k: OfferteKast) => {
    const v = k.vak!
    const m = 0.6 * e
    const d = 0.9 * e
    switch (v.front) {
      case 'up': return { x: v.x + m, y: v.y + m, width: v.w - 2 * m, height: d }
      case 'down': return { x: v.x + m, y: v.y + v.h - m - d, width: v.w - 2 * m, height: d }
      case 'left': return { x: v.x + m, y: v.y + m, width: d, height: v.h - 2 * m }
      case 'right': return { x: v.x + v.w - m - d, y: v.y + m, width: d, height: v.h - 2 * m }
      default: return null
    }
  }

  // Breedte (mm) buiten de kast, aan de voorkant (de dikke streep), langs
  // de breedte gedraaid.
  const breedte = (k: OfferteKast) => {
    const v = k.vak!
    if (k.maten.b == null) return null
    const cx = v.x + v.w / 2
    const cy = v.y + v.h / 2
    const af = fs * 0.55
    const [x, y, draai] =
      v.front === 'up' ? [cx, v.y - af, 0]
      : v.front === 'down' ? [cx, v.y + v.h + af, 0]
      : v.front === 'right' ? [v.x + v.w + af, cy, -90]
      : v.front === 'left' ? [v.x - af, cy, -90]
      : [cx, v.y + v.h + af, 0]
    return (
      <text x={x} y={y} transform={draai ? `rotate(${draai} ${x} ${y})` : undefined} fontSize={fs * 0.58} fill="#6B6560" textAnchor="middle" dominantBaseline="central">
        {k.maten.b}
      </text>
    )
  }

  return (
    <svg viewBox={`${kx} ${ky} ${kw} ${kh}`} style={{ display: 'block', width: '100%', height: '100%', background: afbeelding ? '#FFFFFF' : '#F0ECE7', borderRadius: 3 }}>
      {afbeelding && <image href={afbeelding} x={kx} y={ky} width={kw} height={kh} preserveAspectRatio="xMidYMid meet" opacity={schoon ? 0.22 : 1} />}
      {p.muren.map((d, i) => <path key={i} d={d} fill="#CFCAC0" fillRule="evenodd" />)}
      {onder.map((k) => {
        const v = k.vak!
        const f = front(k)
        return (
          <g key={k.key}>
            <rect x={v.x} y={v.y} width={v.w} height={v.h} rx={0.6 * e} fill="#FFFFFF" stroke="#8A8780" strokeWidth={0.45 * e} />
            {f && <rect {...f} fill="#1E1D1B" />}
            <text x={v.x + v.w / 2} y={v.y + v.h / 2} fontSize={fs} fontWeight={700} fill="#1C1B19" textAnchor="middle" dominantBaseline="central">
              {k.positie}
            </text>
            {breedte(k)}
          </g>
        )
      })}
      {punten.map((k) => (
        <g key={k.key}>
          <circle cx={puntPlek.get(k.vak!)!.lx} cy={puntPlek.get(k.vak!)!.ly} r={fs * 0.95} fill="#FFFFFF" stroke="#1C1B19" strokeWidth={0.5 * e} strokeDasharray={k.boven ? `${1.2 * e} ${0.8 * e}` : undefined} />
          <text x={puntPlek.get(k.vak!)!.lx} y={puntPlek.get(k.vak!)!.ly} fontSize={fs * 0.9} fontWeight={700} fill="#1C1B19" textAnchor="middle" dominantBaseline="central">
            {k.positie}
          </text>
        </g>
      ))}
      {boven.map((k) => {
        const v = k.vak!
        return (
          <g key={k.key}>
            <rect x={v.x} y={v.y} width={v.w} height={v.h} fill="none" stroke="#1C1B19" strokeWidth={0.6 * e} strokeDasharray={`${1.6 * e} ${1 * e}`} />
            <circle cx={v.lx} cy={v.ly} r={fs * 0.75} fill="#FFFFFF" stroke="#1C1B19" strokeWidth={0.45 * e} />
            <text x={v.lx} y={v.ly} fontSize={fs * 0.8} fontWeight={700} fill="#1C1B19" textAnchor="middle" dominantBaseline="central">
              {k.positie}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// Afbeelding helemaal in beeld (niet bijgesneden): vaste hoogte, breedte
// naar verhouding — een lange greep wordt breed, een front smal en hoog.
function Staal({ img, kleur, maat = 38, zonderWit = false }: { img?: string | null; kleur?: string | null; maat?: number; zonderWit?: boolean }) {
  const rand = { flexShrink: 0, borderRadius: 3, border: '1px solid rgba(0,0,0,0.12)' } as const
  // zonderWit: wit valt weg in de beige pagina (multiply), dus ook geen rand.
  // eslint-disable-next-line @next/next/no-img-element
  if (img && zonderWit) return <img src={img} alt="" style={{ flexShrink: 0, height: maat, width: 'auto', maxWidth: maat * 2.5, objectFit: 'contain', mixBlendMode: 'multiply' }} />
  // eslint-disable-next-line @next/next/no-img-element
  if (img) return <img src={img} alt="" style={{ ...rand, height: maat, width: 'auto', maxWidth: maat * 2.5, objectFit: 'contain', background: '#FFFFFF' }} />
  return <span style={{ ...rand, width: maat, height: maat, background: kleur || '#F1EEE8' }} />
}

function Kaartje({ k }: { k: OfferteKast }) {
  const maten = matenTekst(k.maten)
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', borderRadius: 3,
      background: k.boven ? 'transparent' : '#F1EEE8', border: k.boven ? '1.5px dashed #8A8780' : 'none',
    }}>
      <div style={{ position: 'relative', height: 80, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: k.boven ? 'transparent' : '#FFFFFF' }}>
        {k.maatwerk ? (
          // Maatwerk: geen (misleidende) afbeelding.
          <span style={{ fontSize: 10.5, lineHeight: 1.35, color: '#6B6560', textAlign: 'center', padding: '0 10px' }}>
            <b style={{ display: 'block', fontWeight: 600, color: '#1C1B19' }}>Maatwerk kast</b>
            geen afbeelding beschikbaar
          </span>
        ) : k.afbeelding ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={k.afbeelding} alt="" style={{ maxHeight: 72, maxWidth: '78%', objectFit: 'contain', mixBlendMode: 'multiply' }} />
        ) : (
          <svg viewBox="0 0 60 50" width={62} height={52} aria-hidden="true">
            {k.label?.startsWith('Op kast') ? (
              <>
                <rect x="16" y="4" width="28" height="12" fill="none" stroke="#6B6560" strokeWidth="1.2" />
                <rect x="16" y="16" width="28" height="32" fill="none" stroke="#B9B2AA" strokeWidth="1" strokeDasharray="2 2" />
              </>
            ) : k.boven ? (
              <>
                <rect x="6" y="6" width="48" height="30" fill="none" stroke="#6B6560" strokeWidth="1.2" />
                <line x1="30" y1="6" x2="30" y2="36" stroke="#6B6560" strokeWidth="1" />
                <line x1="2" y1="4" x2="58" y2="4" stroke="#B9B2AA" strokeWidth="1" />
              </>
            ) : (
              <rect x="12" y="6" width="36" height="40" fill="none" stroke="#B9B2AA" strokeWidth="1.2" />
            )}
          </svg>
        )}
        <span style={{
          position: 'absolute', top: 6, left: 6, minWidth: 22, height: 22, padding: '0 5px', borderRadius: 11,
          background: '#1C1B19', color: '#FFFFFF', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {k.positie}
        </span>
        {k.afwijkend && !k.maatwerk && (
          <span title="Indeling wijkt deels af van de afbeelding" style={{ position: 'absolute', top: 4, right: 8, fontSize: 18, fontWeight: 700, color: '#8A6A2E', lineHeight: 1 }}>*</span>
        )}
        {k.label && (
          // Onderaan de afbeelding: "Boven kast 11, 12, 13" past niet naast het nummer.
          <span style={{ position: 'absolute', bottom: 5, left: 6, maxWidth: 'calc(100% - 12px)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 9, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#8A6A2E', background: '#F3EBDD', borderRadius: 9, padding: '2px 7px' }}>
            {k.label}
          </span>
        )}
      </div>
      {/* Vaste ruimte: naam + twee regels omschrijving (MAX_OMSCHRIJVING),
          zodat de maten op elk kaartje op dezelfde plek staan. */}
      <div style={{ padding: '7px 9px 8px', display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: '#1C1B19', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k.naam}</span>
        {k.omschrijving && (
          <span style={{ fontSize: 10, color: '#6B6560', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {k.omschrijving}
          </span>
        )}
      </div>
      {maten && (
        <div style={{ borderTop: '1px solid #D8D3C9', padding: '5px 9px 6px', fontSize: 11, color: '#1C1B19', whiteSpace: 'nowrap' }}>
          {maten}
        </div>
      )}
    </div>
  )
}

export default function KeukenindelingPages({
  ki, section, showHeading, pageKey, renderInline,
}: {
  ki: Keukenindeling
  section: QuoteCustomerSection
  showHeading: boolean
  pageKey: string
  renderInline: (text: string) => ReactNode
}) {
  const kasten = offerteKasten(ki, section)
  const heleKeuken = (section.hele_keuken ?? ki.heleKeuken).filter((r) => r.tekst.trim())
  const pages: ReactNode[] = []

  // ─── 1: hele keuken ───
  // Foto's zo groot als past: twee kolommen, 631 px pagina min kop en marges.
  const rijen = Math.max(1, Math.ceil(heleKeuken.length / 2))
  const fotoMaat = Math.min(110, Math.floor((631 - (showHeading ? 200 : 110)) / rijen) - 22)
  pages.push(
    <div key={`${pageKey}-keuken`} className="page" style={{ padding: showHeading ? '64px 40px 32px' : '40px 40px 32px', display: 'flex', flexDirection: 'column' }}>
      {showHeading && (
        <>
          <div style={{ fontSize: 10, letterSpacing: '0.2em', color: '#9B9591', textTransform: 'uppercase', marginBottom: 6 }}>§ 02 · Specificaties</div>
          <h2 className="serif" style={{ fontSize: 42, fontWeight: 500, lineHeight: 1, color: '#1C1B19', marginBottom: 26 }}>Wat zit erin.</h2>
        </>
      )}
      <div style={{ ...LABEL, marginBottom: 8 }}>{renderInline(section.title)} · voor de hele keuken</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 40 }}>
        {heleKeuken.map((r, i) => (
          // Tekst links (altijd op dezelfde plek), afbeeldingen rechts ernaast.
          <div key={i} style={{ display: 'flex', gap: 18, alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid #D8D3C9' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <span style={{ ...LABEL, fontWeight: 600, color: '#6B6560' }}>{r.label}</span>
              <span style={{ fontSize: 14, color: '#1C1B19' }}>{renderInline(r.tekst)}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {regelAfbeeldingen(r, standaardRegel(ki, r)).length
                ? regelAfbeeldingen(r, standaardRegel(ki, r)).map((src, j) => <Staal key={j} img={src} maat={fotoMaat} zonderWit={section.hele_keuken_zonder_wit} />)
                : <Staal kleur={r.kleur} maat={fotoMaat} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  )

  // ─── 2: plattegrond, over de hele breedte ───
  if (ki.plattegrond && kasten.some((k) => k.vak)) {
    pages.push(
      <div key={`${pageKey}-plattegrond`} className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid #D8D3C9', paddingTop: 12 }}>
          <span style={LABEL}>{renderInline(section.title)} · plattegrond</span>
          <span style={{ fontSize: 10.5, color: '#6B6560' }}>Elk nummer is een kast; op de volgende pagina staat wat erin zit</span>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <Plattegrond ki={ki} kasten={kasten} />
        </div>
        <div style={{ fontSize: 10.5, color: '#6B6560', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          {kasten.some((k) => k.vak && !k.vak.punt) && <span>Kleine getallen: breedte in mm.</span>}
          {kasten.some((k) => k.vak && !k.vak.punt) && (
            <span><i style={{ display: 'inline-block', width: 16, height: 4, background: '#1E1D1B', verticalAlign: 'middle', marginRight: 6 }} />voorkant</span>
          )}
          {kasten.some((k) => k.boven && k.vak && !k.vak.punt) && (
            <span><i style={{ display: 'inline-block', width: 16, height: 9, border: '1.5px dashed #1C1B19', verticalAlign: 'middle', marginRight: 6 }} />hangkast of opzetkast</span>
          )}
        </div>
      </div>
    )
  }

  // ─── 3: per kast ───
  for (let i = 0; i < kasten.length; i += KAARTJES_PER_PAGINA) {
    pages.push(
      <div key={`${pageKey}-kasten-${i}`} className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid #D8D3C9', paddingTop: 12 }}>
          <span style={LABEL}>{renderInline(section.title)} · per kast{i > 0 ? ' (vervolg)' : ''}</span>
          <span style={{ fontSize: 10.5, color: '#6B6560' }}>
            Nummers zoals op de plattegrond
            {kasten.slice(i, i + KAARTJES_PER_PAGINA).some((k) => k.afwijkend && !k.maatwerk) && (
              <> · <b style={{ color: '#8A6A2E' }}>*</b> de echte indeling wijkt deels af van de afbeelding</>
            )}
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridTemplateRows: 'repeat(3, 1fr)', gap: 10 }}>
          {kasten.slice(i, i + KAARTJES_PER_PAGINA).map((k) => <Kaartje key={k.key} k={k} />)}
        </div>
      </div>
    )
  }

  // ─── 4: ook inbegrepen ───
  // Twee kolommen; per groep een tabelletje met aantal, omschrijving en de
  // maten (L, B, D) uit de tekst in vaste kolommen (regelMaten). Groepen
  // worden over pagina's en kolommen verdeeld op geschatte hoogte.
  const groepen = inbegrepenGroepen(section.lines, kasten.some((k) => k.boven)).map((g) => ({
    titel: g.titel,
    regels: g.regels.map(regelVan),
  }))
  type Groep = (typeof groepen)[number]
  const gewicht = (g: Groep) => (g.titel ? 1.8 : 0.3) + g.regels.reduce((n, r) => n + (r.tekst.length > 62 ? 2 : 1), 0)
  const paginas: Groep[][] = []
  let huidig: Groep[] = []
  let vol = 0
  for (const g of groepen) {
    if (huidig.length && vol + gewicht(g) > INBEGREPEN_PER_KOLOM * 2) {
      paginas.push(huidig)
      huidig = []
      vol = 0
    }
    huidig.push(g)
    vol += gewicht(g)
  }
  if (huidig.length) paginas.push(huidig)
  const inKolommen = (pagina: Groep[]) => {
    const totaal = pagina.reduce((n, g) => n + gewicht(g), 0)
    const links: Groep[] = []
    const rechts: Groep[] = []
    let n = 0
    for (const g of pagina) {
      // Op volgorde: zodra er een groep rechts staat, gaat de rest ook rechts.
      if (!rechts.length && n + gewicht(g) / 2 <= totaal / 2 && n + gewicht(g) <= INBEGREPEN_PER_KOLOM) links.push(g)
      else rechts.push(g)
      n += gewicht(g)
    }
    return [links, rechts]
  }
  const MAAT_TH = { width: 44, textAlign: 'right', fontWeight: 600 } as const
  const kolom = (lijst: Groep[]) => (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5, fontVariantNumeric: 'tabular-nums', color: '#1C1B19' }}>
      <tbody>
        {lijst.map((g, gi) => {
          const metMaten = g.regels.some((r) => r.l || r.b || r.d)
          const kop = { ...LABEL, fontSize: 9, fontWeight: 600, color: '#6B6560', padding: `${gi === 0 ? 4 : 16}px 0 3px`, borderBottom: '1px solid #1C1B19' } as const
          return [
            <tr key={`k${gi}`}>
              <th colSpan={2} style={{ ...kop, textAlign: 'left' }}>{g.titel ?? ''}</th>
              {(['L', 'B', 'D'] as const).map((m) => <th key={m} style={{ ...kop, ...MAAT_TH }}>{metMaten ? m : ''}</th>)}
            </tr>,
            ...g.regels.map((r, ri) => (
              <tr key={`${gi}-${ri}`}>
                <td style={{ width: 26, padding: '2px 0', borderBottom: '1px solid #D8D3C9', color: '#C9A96E', fontWeight: 600, verticalAlign: 'top' }}>{r.aantal ? `${r.aantal}×` : '—'}</td>
                <td style={{ padding: '2px 0', borderBottom: '1px solid #D8D3C9', lineHeight: 1.3, verticalAlign: 'top' }}>{renderInline(r.tekst)}</td>
                {[r.l, r.b, r.d].map((v, vi) => (
                  <td key={vi} style={{ width: 44, padding: '2px 0', borderBottom: '1px solid #D8D3C9', textAlign: 'right', color: '#3d3a37', verticalAlign: 'top' }}>{v ?? ''}</td>
                ))}
              </tr>
            )),
          ]
        })}
      </tbody>
    </table>
  )
  paginas.forEach((pagina, pi) => {
    const [links, rechts] = inKolommen(pagina)
    pages.push(
      <div key={`${pageKey}-inbegrepen-${pi}`} className="page" style={{ padding: '32px 40px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid #D8D3C9', paddingTop: 12 }}>
          <span style={LABEL}>{renderInline(section.title)} · ook inbegrepen{pi > 0 ? ' (vervolg)' : ''}</span>
          <span style={{ fontSize: 10.5, color: '#6B6560' }}>Maten in mm</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 36, alignItems: 'start' }}>
          <div>{kolom(links)}</div>
          <div>{kolom(rechts)}</div>
        </div>
        {section.disclaimer && pi === paginas.length - 1 && (
          <div style={{ marginTop: 'auto', fontSize: 9, lineHeight: 1.5, color: '#9B9591' }}>{renderInline(section.disclaimer)}</div>
        )}
      </div>
    )
  })

  return <>{pages}</>
}
