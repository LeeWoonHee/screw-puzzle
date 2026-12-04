import { pointInPlank } from './geometry.ts'
import type { GameState, LevelDef, Plank, Screw, Status } from './types.ts'

export const BOX_SIZE = 3
const ACTIVE_BOXES = 2

export interface HangInfo {
  x: number
  y: number
  deg: number
}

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

/** 판자에 남은 나사가 정확히 1개일 때, 그 나사를 축으로 무게중심이 아래로 처지는 회전 정보 */
export function hangOf(s: GameState, plankId: number): HangInfo | null {
  let pivot: Screw | null = null
  for (const sc of s.def.screws) {
    if (sc.plank !== plankId || s.removed[sc.id]) continue
    if (pivot) return null
    pivot = sc
  }
  if (!pivot) return null
  const p = s.def.planks[plankId]
  const dx = p.cx - pivot.x
  const dy = p.cy - pivot.y
  if (Math.hypot(dx, dy) < 1) return null
  const curDeg = (Math.atan2(dy, dx) * 180) / Math.PI
  let deg = ((((90 - curDeg + 180) % 360) + 360) % 360) - 180
  if (deg <= -179) deg = 180
  if (Math.abs(deg) < 0.5) return null
  return { x: pivot.x, y: pivot.y, deg }
}

/** 처짐이 반영된 판자의 실제 판정 위치 */
export function effectivePlank(s: GameState, p: Plank): Plank {
  const h = hangOf(s, p.id)
  if (!h) return p
  const rad = (h.deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = p.cx - h.x
  const dy = p.cy - h.y
  return {
    ...p,
    cx: h.x + dx * cos - dy * sin,
    cy: h.y + dx * sin + dy * cos,
    rot: p.rot + h.deg,
  }
}

export function isPickable(s: GameState, screwId: number): boolean {
  if (s.removed[screwId]) return false
  const sc = s.def.screws[screwId]
  const own = s.def.planks[sc.plank]
  return !s.def.planks.some(
    (q) => q.z > own.z && plankAlive(s, q.id) && pointInPlank(effectivePlank(s, q), sc.x, sc.y),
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
  const effPlanks: Plank[] = []
  for (const q of s.def.planks) {
    if (plankAlive(s, q.id)) effPlanks.push(effectivePlank(s, q))
  }
  const hasBufSpace = s.buffer.length < s.cap
  const active = hasBufSpace ? null : activeBoxes(s)
  const out: number[] = []
  for (const sc of s.def.screws) {
    if (s.removed[sc.id]) continue
    if (!hasBufSpace && !active!.some((i) => s.def.boxes[i] === sc.color && s.boxScrews[i].length < BOX_SIZE)) continue
    const ownZ = s.def.planks[sc.plank].z
    let covered = false
    for (const q of effPlanks) {
      if (q.z > ownZ && pointInPlank(q, sc.x, sc.y)) {
        covered = true
        break
      }
    }
    if (!covered) out.push(sc.id)
  }
  return out
}

export function status(s: GameState): Status {
  if (s.removed.every(Boolean)) return 'won'
  const effPlanks: Plank[] = []
  for (const q of s.def.planks) {
    if (plankAlive(s, q.id)) effPlanks.push(effectivePlank(s, q))
  }
  const hasBufSpace = s.buffer.length < s.cap
  const active = hasBufSpace ? null : activeBoxes(s)
  for (const sc of s.def.screws) {
    if (s.removed[sc.id]) continue
    if (!hasBufSpace && !active!.some((i) => s.def.boxes[i] === sc.color && s.boxScrews[i].length < BOX_SIZE)) continue
    const ownZ = s.def.planks[sc.plank].z
    let covered = false
    for (const q of effPlanks) {
      if (q.z > ownZ && pointInPlank(q, sc.x, sc.y)) {
        covered = true
        break
      }
    }
    if (!covered) return 'playing'
  }
  return 'lost'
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
