import { MontageNote, MontageWall } from '@/lib/types'

const isPinned = (n: MontageNote) => n.x != null && n.y != null
const byCreated = (a: MontageNote, b: MontageNote) => a.created_at.localeCompare(b.created_at)

// Per wand eerst de punten op het vooraanzicht, dan de opmerkingen voor de
// hele wand, elk op volgorde van aanmaken — zo staan ze ook van boven naar
// beneden in het tabblad en de PDF, en die volgorde bepaalt de code (zie
// noteCodes).
export function wallNotes(notes: MontageNote[], wallId: string) {
  const own = notes.filter((n) => n.wall_id === wallId).sort(byCreated)
  const pinned = own.filter(isPinned)
  const whole = own.filter((n) => !isPinned(n))
  return { all: [...pinned, ...whole], whole, pinned }
}

export function generalNotes(notes: MontageNote[]) {
  return notes.filter((n) => !n.wall_id && !isPinned(n)).sort(byCreated)
}

// Opmerkingen op de plattegrond.
export function planNotes(notes: MontageNote[]) {
  return notes.filter((n) => !n.wall_id && isPinned(n)).sort(byCreated)
}

// Elke opmerking een eigen code: Z1, Z2 … algemeen, P1, P2 … op de
// plattegrond, A1, A2 … bij wand A (eerst de punten, dan de hele wand).
export const GENERAL_PREFIX = 'Z'
export const PLAN_PREFIX = 'P'

export function noteCodes(notes: MontageNote[], walls: MontageWall[]): Map<string, string> {
  const codes = new Map<string, string>()
  const add = (list: MontageNote[], prefix: string) => list.forEach((n, i) => codes.set(n.id, `${prefix}${i + 1}`))
  add(generalNotes(notes), GENERAL_PREFIX)
  add(planNotes(notes), PLAN_PREFIX)
  walls.forEach((w, i) => add(wallNotes(notes, w.id).all, wallLetter(i)))
  return codes
}

// Vaste kleur per wand (op volgorde), voor het vak op de plattegrond en de
// wandletter — rood blijft vrij voor "let op".
const WALL_COLORS = ['#2563EB', '#16A34A', '#EA580C', '#9333EA', '#0891B2', '#DB2777', '#CA8A04', '#4B5563']

export function wallColor(index: number) {
  return WALL_COLORS[index % WALL_COLORS.length]
}

// Wanden heten A, B, C, … op volgorde, zonder P en Z (die zijn voor de
// plattegrond en algemeen); daarna AA, AB, …
const WALL_LETTERS = 'ABCDEFGHIJKLMNOQRSTUVWXY'

export function wallLetter(index: number): string {
  const n = WALL_LETTERS.length
  const letter = WALL_LETTERS[index % n]
  return index < n ? letter : wallLetter(Math.floor(index / n) - 1) + letter
}
