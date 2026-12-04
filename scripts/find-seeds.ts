// 사용: node scripts/find-seeds.ts  — 레벨별로 시드마다 필요한 최소 임시 칸 분포를 출력한다
import { buildLevel, LAYOUTS } from '../src/game/levels.ts'
import { minBuffer } from '../src/game/solver.ts'

const TRIES = Number(process.argv[2] ?? 60)
LAYOUTS.forEach((layout, i) => {
  const dist: Record<string, number[]> = {}
  for (let seed = 1; seed <= TRIES; seed++) {
    let m: string
    try {
      m = String(minBuffer(buildLevel(layout, seed, 5)))
    } catch {
      m = 'limit'
    }
    ;(dist[m] ??= []).push(seed)
  }
  console.log(`L${i + 1}`, Object.entries(dist).map(([k, v]) => `min=${k}: ${v.slice(0, 6).join(',')} (${v.length})`).join(' | '))
})
