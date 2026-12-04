import { pointInPlank } from './geometry.ts'
import type { GameState, LevelDef, Status } from './types.ts'

export const BOX_SIZE = 3
const ACTIVE_BOXES = 2

export function createState(def: LevelDef, cap = def.bufferSize): GameState {
  return {
    def,
    removed: def.screws.map(() => false),
    buffer: [],
    boxScrews: def.boxes.map(() => []),
    cap,
  }
}

export function activeBoxes(s: GameState): number[] {
  const out: number[] = []
  for (let i = 0; i < s.def.boxes.length && out.length < ACTIVE_BOXES; i++) {
    if (s.boxScrews[i].length < BOX_SIZE) out.push(i)
  }
  return out
}

export function plankAlive(s: GameState, plankId: number): boolean {
  return s.def.screws.some((sc) => sc.plank === plankId && !s.removed[sc.id])
}

export function isPickable(s: GameState, screwId: number): boolean {
  if (s.removed[screwId]) return false
  const sc = s.def.screws[screwId]
  const own = s.def.planks[sc.plank]
  return !s.def.planks.some(
    (q) => q.z > own.z && plankAlive(s, q.id) && pointInPlank(q, sc.x, sc.y),
  )
}

function boxFor(s: GameState, color: number): number {
  return activeBoxes(s).find((i) => s.def.boxes[i] === color && s.boxScrews[i].length < BOX_SIZE) ?? -1
}

function hasPlace(s: GameState, color: number): boolean {
  return boxFor(s, color) !== -1 || s.buffer.length < s.cap
}

/** 임시 칸의 나사를 열린 상자로 옮긴다. 상자가 차면 다음 상자가 열리므로 변화가 없을 때까지 반복한다 */
function settle(s: GameState): void {
  let moved = true
  while (moved) {
    moved = false
    for (let k = 0; k < s.buffer.length; k++) {
      const id = s.buffer[k]
      const box = boxFor(s, s.def.screws[id].color)
      if (box !== -1) {
        s.boxScrews[box].push(id)
        s.buffer.splice(k, 1)
        moved = true
        break
      }
    }
  }
}

export function legalMoves(s: GameState): number[] {
  return s.def.screws
    .filter((sc) => isPickable(s, sc.id) && hasPlace(s, sc.color))
    .map((sc) => sc.id)
}

export function status(s: GameState): Status {
  if (s.removed.every(Boolean)) return 'won'
  return legalMoves(s).length === 0 ? 'lost' : 'playing'
}

/** 나사를 뽑는다. 뽑을 수 없으면 null */
export function pick(s: GameState, screwId: number): GameState | null {
  if (!isPickable(s, screwId)) return null
  const color = s.def.screws[screwId].color
  if (!hasPlace(s, color)) return null
  const next: GameState = {
    ...s,
    removed: s.removed.slice(),
    buffer: s.buffer.slice(),
    boxScrews: s.boxScrews.map((b) => b.slice()),
  }
  next.removed[screwId] = true
  const box = boxFor(next, color)
  if (box !== -1) next.boxScrews[box].push(screwId)
  else next.buffer.push(screwId)
  settle(next)
  return next
}

/** 임시 칸을 한 칸 늘린다(보상형 광고 보상) */
export function addSlot(s: GameState): GameState {
  return { ...s, cap: s.cap + 1 }
}
