import { CATEGORIES, UPPER, type Category, type GameView, type SheetView } from './types'

const UPPER_FACE: Partial<Record<Category, number>> = {
  ONES: 1,
  TWOS: 2,
  THREES: 3,
  FOURS: 4,
  FIVES: 5,
  SIXES: 6,
}

const FIXED: Partial<Record<Category, number>> = {
  FULL_HOUSE: 25,
  SMALL_STRAIGHT: 30,
  LARGE_STRAIGHT: 40,
  YAMS: 50,
}

/** The one score a box can take besides 0 (Full House, straights, Yams), else null. */
export function fixedPoints(category: Category): number | null {
  return FIXED[category] ?? null
}

/** Points a box accepts, ascending; 0 is crossing the box out. */
export function allowedPoints(category: Category): number[] {
  const face = UPPER_FACE[category]
  if (face !== undefined) return [0, 1, 2, 3, 4, 5].map((n) => n * face)
  const fixed = FIXED[category]
  if (fixed !== undefined) return [0, fixed]
  // Three of a kind, four of a kind and chance: the sum of five dice.
  return [0, ...Array.from({ length: 26 }, (_, i) => i + 5)]
}

export function isAllowed(category: Category, points: number): boolean {
  return allowedPoints(category).includes(points)
}

/** The typed text as a score the box accepts, else null. */
export function parseAllowed(category: Category, raw: string): number | null {
  const points = parsePoints(raw)
  return points !== null && isAllowed(category, points) ? points : null
}

/** A plain non-negative integer (surrounding spaces and leading zeros tolerated), else null. */
export function parsePoints(raw: string): number | null {
  const text = raw.trim()
  return /^\d+$/.test(text) ? Number(text) : null
}

export function bonusState(sheet: SheetView): 'reached' | 'pending' | 'missed' {
  if (sheet.upperTotal >= 63) return 'reached'
  return UPPER.every((c) => sheet.boxes[c] !== undefined) ? 'missed' : 'pending'
}

export function emptyCategories(sheet: SheetView): Category[] {
  return CATEGORIES.filter((c) => sheet.boxes[c] === undefined)
}

/** Extra Yams needs Yams = 50, none used yet, and another empty box to cross out. */
export function canExtraYams(sheet: SheetView): boolean {
  return sheet.boxes.YAMS === 50 && sheet.extraYams === null && emptyCategories(sheet).length > 0
}

/** The number of the newest move, or 0 when there is none; move numbers start at 1. */
export function latestMove(view: GameView): number {
  return view.moves.at(-1)?.number ?? 0
}

export type CorrectionMode = 'free' | 'deleteOnly' | 'locked'

/**
 * What may be done to a filled box. The box an extra Yams crossed out can only be emptied (which removes the
 * extra Yams), and the Yams box it depends on cannot be touched meanwhile.
 */
export function correctionMode(sheet: SheetView, category: Category): CorrectionMode {
  if (sheet.extraYams?.crossOut === category) return 'deleteOnly'
  return category === 'YAMS' && sheet.extraYams !== null ? 'locked' : 'free'
}
