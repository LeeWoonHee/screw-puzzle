import type { Plank } from './types.ts'

/** 나사가 판자 가장자리에 살짝 걸려도 가려진 것으로 본다 */
const COVER_MARGIN = 6

export function pointInPlank(p: Plank, x: number, y: number, margin = COVER_MARGIN): boolean {
  const a = (-p.rot * Math.PI) / 180
  const dx = x - p.cx
  const dy = y - p.cy
  const lx = dx * Math.cos(a) - dy * Math.sin(a)
  const ly = dx * Math.sin(a) + dy * Math.cos(a)
  return Math.abs(lx) <= p.w / 2 + margin && Math.abs(ly) <= p.h / 2 + margin
}

/** t(-1~1)는 판자 길이 방향 위치 */
export function screwPos(p: Plank, t: number): { x: number; y: number } {
  const a = (p.rot * Math.PI) / 180
  const d = (t * p.w) / 2
  return { x: p.cx + d * Math.cos(a), y: p.cy + d * Math.sin(a) }
}
