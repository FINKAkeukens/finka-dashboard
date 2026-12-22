'use client'

import { useState } from 'react'
import { isSchoon, uitgelijndePunten, type Plattegrond, type Vak } from '@/lib/keuzemodule/plattegrond'

// Getekende plattegrond van de keukenmodule: muren in grijs, elke kast als
// vak met zijn positienummer, het front als donkere streep. Bovenkasten
// staan er gestippeld overheen (zoals in Winner Flex), alleen hun rand en
// nummer zijn aanklikbaar zodat de onderkast eronder bereikbaar blijft.
// Is het bovenaanzicht een geüploade afbeelding (plattegrond.afbeelding, hier
// al als te tonen link), dan staat die eronder met de kasten als genummerde
// punten — tot er muren en kastvakken overheen getekend zijn (isSchoon): dan
// is het een rustige lijnentekening met het origineel vaag op de achtergrond
// (in het dashboard iets duidelijker: onderlegger). Het dashboard tekent met
// onPlaats (klik: punt) en onTeken (slepen: rechthoek).

export interface TekenKast {
  id: string
  positie: string
  vak: Vak
  label: string // voor schermlezers
}

export interface VakKleur {
  bg: string
  border: string
  ink: string
}

export default function PlattegrondTekening({
  plattegrond, kasten, kleur, selId, onKies, onPlaats, onTeken, onVerplaats, onderlegger = false, titel = 'Plattegrond van je keuken',
}: {
  plattegrond: Plattegrond
  kasten: TekenKast[]
  kleur: (k: TekenKast) => VakKleur
  selId: string | null
  onKies?: (id: string) => void
  // Klik op de tekening (niet op een kast): plek in tekeningcoördinaten.
  onPlaats?: (x: number, y: number) => void
  // Slepen over de tekening: rechthoek in tekeningcoördinaten.
  onTeken?: (r: { x: number; y: number; w: number; h: number }) => void
  // Een genummerd punt verslepen: nieuwe plek in tekeningcoördinaten.
  onVerplaats?: (id: string, x: number, y: number) => void
  // Afbeelding ook bij een rustige tekening (vaag) tonen, om op over te trekken.
  onderlegger?: boolean
  titel?: string
}) {
  const [sleep, setSleep] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null)
  // Punt dat versleept wordt (id + huidige plek).
  const [versleep, setVersleep] = useState<{ id: string; x: number; y: number; bewogen: boolean } | null>(null)
  const [kx, ky, kw, kh] = plattegrond.kader
  // Lettergrootte en lijndikte meeschalen met de tekening, zodat ze op elk
  // scherm even groot ogen als in het ontwerp (~12 px bij 640 px breed).
  const eenheid = Math.max(kw, kh) / 180
  const fs = 3.4 * eenheid
  const punten = kasten.filter((k) => k.vak.punt)
  const puntPlek = uitgelijndePunten(punten.map((k) => k.vak), plattegrond.kader)
  const onder = kasten.filter((k) => !k.vak.wand && !k.vak.punt)
  const boven = kasten.filter((k) => k.vak.wand && !k.vak.punt)

  const schoon = isSchoon(plattegrond, kasten.map((k) => k.vak))
  // Origineel altijd zichtbaar; met een rustige tekening erover vaag (in het
  // dashboard iets minder vaag, om op over te trekken).
  const afbeeldingTonen = !!plattegrond.afbeelding
  const afbeeldingOpacity = !schoon ? 1 : onderlegger ? 0.35 : 0.22

  // Klik = punt (onPlaats), slepen = rechthoek (onTeken). Alleen beginnen
  // op de achtergrond of een muur, niet op een kast (die wordt gekozen).
  const tekent = !!(onPlaats || onTeken)
  const naarTekening = (e: React.PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM()
    return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null
  }
  const neer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!tekent || (e.target !== e.currentTarget && !(e.target as Element).hasAttribute('data-achtergrond'))) return
    const p = naarTekening(e)
    if (!p) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setSleep({ x0: p.x, y0: p.y, x: p.x, y: p.y })
  }
  const beweeg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (versleep) {
      const p = naarTekening(e)
      if (p) setVersleep({ ...versleep, x: p.x, y: p.y, bewogen: true })
      return
    }
    if (!sleep) return
    const p = naarTekening(e)
    if (p) setSleep({ ...sleep, x: p.x, y: p.y })
  }
  const los = () => {
    if (versleep) {
      const v = versleep
      setVersleep(null)
      if (v.bewogen) onVerplaats?.(v.id, v.x, v.y)
      else kies(v.id)
      return
    }
    if (!sleep) return
    const r = { x: Math.min(sleep.x0, sleep.x), y: Math.min(sleep.y0, sleep.y), w: Math.abs(sleep.x - sleep.x0), h: Math.abs(sleep.y - sleep.y0) }
    setSleep(null)
    if (onTeken && r.w > 2 * eenheid && r.h > 2 * eenheid) onTeken(r)
    else onPlaats?.(sleep.x0, sleep.y0)
  }

  const kies = (id: string) => onKies?.(id)
  const toets = (id: string) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      kies(id)
    }
  }

  const front = (v: Vak, d: number) => {
    const m = 0.6 * eenheid
    switch (v.front) {
      case 'up': return { x: v.x + m, y: v.y + m, width: v.w - 2 * m, height: d }
      case 'down': return { x: v.x + m, y: v.y + v.h - m - d, width: v.w - 2 * m, height: d }
      case 'left': return { x: v.x + m, y: v.y + m, width: d, height: v.h - 2 * m }
      case 'right': return { x: v.x + v.w - m - d, y: v.y + m, width: d, height: v.h - 2 * m }
      default: return null
    }
  }

  return (
    <svg
      viewBox={`${kx} ${ky} ${kw} ${kh}`}
      role="group"
      aria-label={titel}
      className={`block w-full h-auto rounded-[2px] ${tekent ? 'cursor-crosshair touch-none' : ''}`}
      style={{ background: afbeeldingTonen ? '#FFFFFF' : '#F0ECE7' }}
      onPointerDown={neer}
      onPointerMove={beweeg}
      onPointerUp={los}
    >
      {afbeeldingTonen && (
        <image href={plattegrond.afbeelding} x={kx} y={ky} width={kw} height={kh} preserveAspectRatio="xMidYMid meet" opacity={afbeeldingOpacity} data-achtergrond="" />
      )}
      <style>{`.kv-vak:focus-visible > :first-child { stroke: #2F5D50; stroke-width: ${1.4 * eenheid}px; }`}</style>
      {plattegrond.muren.map((d, i) => <path key={i} d={d} fill="#CFCAC0" fillOpacity={afbeeldingTonen ? 0.85 : 1} fillRule="evenodd" data-achtergrond="" />)}
      {onder.map((k) => {
        const c = kleur(k)
        const sel = k.id === selId
        const v = k.vak
        const f = front(v, 0.9 * eenheid)
        return (
          <g
            key={k.id}
            role={onKies ? 'button' : undefined}
            tabIndex={onKies ? 0 : undefined}
            aria-label={onKies ? k.label : undefined}
            aria-pressed={onKies ? sel : undefined}
            onClick={() => kies(k.id)}
            onKeyDown={toets(k.id)}
            className={onKies ? 'kv-vak cursor-pointer outline-none' : undefined}
          >
            <rect x={v.x} y={v.y} width={v.w} height={v.h} rx={0.6 * eenheid} fill={c.bg} stroke={sel ? '#1E1D1B' : c.border} strokeWidth={(sel ? 1 : 0.45) * eenheid} />
            {f && <rect {...f} fill="#1E1D1B" pointerEvents="none" />}
            <text x={v.x + v.w / 2} y={v.y + v.h / 2} fontSize={fs} fontWeight={700} fill={c.ink} textAnchor="middle" dominantBaseline="central" pointerEvents="none">
              {k.positie}
            </text>
          </g>
        )
      })}
      {punten.map((k) => {
        const c = kleur(k)
        const sel = k.id === selId
        const r = fs * 0.95
        return (
          <g
            key={k.id}
            role={onKies ? 'button' : undefined}
            tabIndex={onKies ? 0 : undefined}
            aria-label={onKies ? k.label : undefined}
            aria-pressed={onKies ? sel : undefined}
            onClick={(e) => { e.stopPropagation(); if (!onVerplaats) kies(k.id) }}
            onPointerDown={onVerplaats ? (e) => {
              e.stopPropagation()
              const svg = (e.currentTarget as SVGGElement).ownerSVGElement
              svg?.setPointerCapture(e.pointerId)
              setVersleep({ id: k.id, x: k.vak.lx, y: k.vak.ly, bewogen: false })
            } : undefined}
            onKeyDown={toets(k.id)}
            className={onKies ? `kv-vak ${onVerplaats ? 'cursor-move' : 'cursor-pointer'} outline-none` : undefined}
          >
            <circle cx={versleep?.id === k.id ? versleep.x : puntPlek.get(k.vak)!.lx} cy={versleep?.id === k.id ? versleep.y : puntPlek.get(k.vak)!.ly} r={r} fill={c.bg} stroke={sel ? '#1E1D1B' : c.border} strokeWidth={(sel ? 1 : 0.5) * eenheid} />
            <text x={versleep?.id === k.id ? versleep.x : puntPlek.get(k.vak)!.lx} y={versleep?.id === k.id ? versleep.y : puntPlek.get(k.vak)!.ly} fontSize={fs * 0.9} fontWeight={700} fill={c.ink} textAnchor="middle" dominantBaseline="central" pointerEvents="none">
              {k.positie}
            </text>
          </g>
        )
      })}
      {boven.map((k) => {
        const c = kleur(k)
        const sel = k.id === selId
        const v = k.vak
        const r = fs * 0.75
        return (
          <g
            key={k.id}
            role={onKies ? 'button' : undefined}
            tabIndex={onKies ? 0 : undefined}
            aria-label={onKies ? k.label : undefined}
            aria-pressed={onKies ? sel : undefined}
            onClick={() => kies(k.id)}
            onKeyDown={toets(k.id)}
            className={onKies ? 'kv-vak cursor-pointer outline-none' : undefined}
          >
            <rect
              x={v.x} y={v.y} width={v.w} height={v.h}
              fill="none" pointerEvents="stroke"
              stroke={sel ? '#1E1D1B' : c.border} strokeWidth={(sel ? 1 : 0.6) * eenheid} strokeDasharray={`${1.6 * eenheid} ${1 * eenheid}`}
            />
            <circle cx={v.lx} cy={v.ly} r={r} fill={c.bg} stroke={sel ? '#1E1D1B' : c.border} strokeWidth={(sel ? 0.8 : 0.45) * eenheid} />
            <text x={v.lx} y={v.ly} fontSize={fs * 0.8} fontWeight={700} fill={c.ink} textAnchor="middle" dominantBaseline="central" pointerEvents="none">
              {k.positie}
            </text>
          </g>
        )
      })}
      {sleep && (
        <rect
          x={Math.min(sleep.x0, sleep.x)} y={Math.min(sleep.y0, sleep.y)}
          width={Math.abs(sleep.x - sleep.x0)} height={Math.abs(sleep.y - sleep.y0)}
          fill="rgba(47,93,80,0.12)" stroke="#2F5D50" strokeWidth={0.5 * eenheid} strokeDasharray={`${1.2 * eenheid} ${0.8 * eenheid}`} pointerEvents="none"
        />
      )}
    </svg>
  )
}
