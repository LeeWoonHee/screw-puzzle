// 사용: node scripts/gen-report.ts [최대 스테이지=150] [시뮬레이션 판 수=300]
// stage 1~N을 생성해 생성 시간(ms), 시도 횟수, 판자/나사/색 수, minBuffer, bufferSize, 무작위/스마트 승률 및 요약을 출력한다.
import { performance } from 'node:perf_hooks'
import { createState, isPickable, legalMoves, pick, status } from '../src/game/engine.ts'
import { generateLevelWithMeta, targetWinRange } from '../src/game/generator.ts'
import { mulberry32 } from '../src/game/rng.ts'
import type { GameState, LevelDef } from '../src/game/types.ts'

const MAX_STAGE = Number(process.argv[2] ?? 150)
const GAMES = Number(process.argv[3] ?? 300)

function playOnce(def: LevelDef, smart: boolean, rand: () => number): boolean {
  let s: GameState = createState(def)
  for (;;) {
    const st = status(s)
    if (st !== 'playing') return st === 'won'
    const moves = legalMoves(s)
    let pool = moves
    if (smart) {
      const direct = moves.filter((id) => {
        const probe = createState(def, 0)
        probe.removed = s.removed
        probe.buffer = s.buffer
        probe.boxScrews = s.boxScrews
        return isPickable(probe, id) && pick(probe, id) !== null
      })
      if (direct.length) pool = direct
    }
    s = pick(s, pool[Math.floor(rand() * pool.length)])!
  }
}

function simRate(def: LevelDef, smart: boolean, stage: number): number {
  const rand = mulberry32(stage * 7919 + (smart ? 1 : 2))
  let wins = 0
  for (let i = 0; i < GAMES; i++) if (playOnce(def, smart, rand)) wins++
  return wins / GAMES
}

function targetBand(stage: number): [number, number] | null {
  if (stage <= 5) return null
  const { lo, hi } = targetWinRange(stage)
  return [lo, hi]
}

console.log('stage\tms\ttries\tplanks\tscrews\tcolors\tminBuf\tbuf\trandom\tsmart\tfb')

const genTimes: number[] = []
let outOfBand = 0
let fallbackCount = 0

for (let stage = 1; stage <= MAX_STAGE; stage++) {
  const t0 = performance.now()
  const meta = generateLevelWithMeta(stage)
  const ms = performance.now() - t0
  const def = meta.level
  const colors = new Set(def.screws.map((sc) => sc.color)).size
  const randRate = simRate(def, false, stage)
  const smartRate = simRate(def, true, stage)

  if (stage >= 6) {
    genTimes.push(ms)
    if (meta.usedFallback) fallbackCount++
    const band = targetBand(stage)
    if (band && (randRate < band[0] || randRate > band[1])) outOfBand++
  }

  console.log(
    `${stage}\t${ms.toFixed(1)}\t${meta.attempts}\t${def.planks.length}\t${def.screws.length}\t${colors}\t${meta.minBuffer}\t${def.bufferSize}\t${(randRate * 100).toFixed(1)}%\t${(smartRate * 100).toFixed(1)}%\t${meta.usedFallback ? 'Y' : ''}`,
  )
}

genTimes.sort((a, b) => a - b)
const avg = genTimes.reduce((a, b) => a + b, 0) / (genTimes.length || 1)
const p95 = genTimes[Math.min(genTimes.length - 1, Math.floor(genTimes.length * 0.95))] ?? 0
const max = genTimes[genTimes.length - 1] ?? 0
const over100 = genTimes.filter((v) => v > 100).length

console.log('--- 요약 (stage 6+ 생성 기준) ---')
console.log(`총 생성 레벨: ${genTimes.length}개`)
console.log(`생성 시간: 평균 ${avg.toFixed(1)}ms | p95 ${p95.toFixed(1)}ms | 최대 ${max.toFixed(1)}ms (100ms 초과: ${over100}개)`)
console.log(`목표 승률 밴드 미달/초과: ${outOfBand}개 | 안전망(fallback) 사용: ${fallbackCount}개`)
