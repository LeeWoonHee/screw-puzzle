// 사용: node scripts/simulate.ts [시드 상한] [판 수]
// 시드마다 시뮬레이션 플레이어의 승률을 출력한다. 사람의 실력은 무작위와 최적 사이로 본다.
//  - random: 둘 수 있는 나사 중 아무거나
//  - smart : 열린 상자에 바로 들어가는 나사가 있으면 그것 먼저, 없으면 아무거나
import { createState, isPickable, legalMoves, pick, status } from '../src/game/engine.ts'
import { buildLevel, LAYOUTS } from '../src/game/levels.ts'
import { mulberry32 } from '../src/game/rng.ts'
import { minBuffer } from '../src/game/solver.ts'
import type { GameState, LevelDef } from '../src/game/types.ts'

const SEEDS = Number(process.argv[2] ?? 60)
const GAMES = Number(process.argv[3] ?? 400)

function playOnce(def: LevelDef, smart: boolean, rand: () => number): boolean {
  let s: GameState = createState(def)
  for (;;) {
    const st = status(s)
    if (st !== 'playing') return st === 'won'
    const moves = legalMoves(s)
    let pool = moves
    if (smart) {
      const direct = moves.filter((id) => {
        const color = def.screws[id].color
        const probe = createState(def, 0) // 임시 칸 0이면 상자로 갈 때만 합법
        probe.removed = s.removed
        probe.buffer = s.buffer
        probe.boxScrews = s.boxScrews
        return isPickable(probe, id) && pick(probe, id) !== null && color >= 0
      })
      if (direct.length) pool = direct
    }
    s = pick(s, pool[Math.floor(rand() * pool.length)])!
  }
}

function rate(def: LevelDef, smart: boolean, seed: number): number {
  const rand = mulberry32(seed * 7919 + (smart ? 1 : 2))
  let w = 0
  for (let i = 0; i < GAMES; i++) if (playOnce(def, smart, rand)) w++
  return w / GAMES
}

const CAPS = (process.argv[4] ?? '').split(',').filter(Boolean).map(Number)

LAYOUTS.forEach((layout, li) => {
  for (const cap of CAPS.length ? CAPS : [layout.buffer]) {
  console.log(`--- L${li + 1} cap=${cap}`)
  for (let seed = 1; seed <= SEEDS; seed++) {
    const def = buildLevel(layout, seed, cap)
    let m: number
    try { m = minBuffer(def) } catch { continue }
    if (m < 0) continue
    console.log(`seed ${seed}\tmin=${m}\trandom=${(rate(def, false, seed) * 100).toFixed(0)}%\tsmart=${(rate(def, true, seed) * 100).toFixed(0)}%`)
  }
  }
})
