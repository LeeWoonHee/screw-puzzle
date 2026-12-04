import { createState, legalMoves, pick, status } from './engine.ts'
import type { GameState, LevelDef } from './types.ts'

function key(s: GameState): string {
  return s.removed.map((r) => (r ? 1 : 0)).join('') + ':' + s.buffer.slice().sort((a, b) => a - b).join(',')
}

/** 임시 칸이 cap개일 때 클리어까지 뽑는 순서(나사 id). 풀 수 없으면 null. 깊이 우선 탐색 */
export function solve(def: LevelDef, cap: number, nodeLimit = 3_000_000): number[] | null {
  const seen = new Set<string>()
  let nodes = 0
  const path: number[] = []
  const dfs = (s: GameState): boolean => {
    const st = status(s)
    if (st === 'won') return true
    if (st === 'lost') return false
    const k = key(s)
    if (seen.has(k)) return false
    seen.add(k)
    if (++nodes > nodeLimit) throw new Error('solver node limit exceeded')
    for (const id of legalMoves(s)) {
      const n = pick(s, id)
      if (!n) continue
      path.push(id)
      if (dfs(n)) return true
      path.pop()
    }
    return false
  }
  return dfs(createState(def, cap)) ? path : null
}

/** 풀 수 있는 가장 작은 임시 칸 수. def.bufferSize로도 못 풀면 -1 */
export function minBuffer(def: LevelDef): number {
  for (let cap = 0; cap <= def.bufferSize; cap++) {
    if (solve(def, cap)) return cap
  }
  return -1
}
