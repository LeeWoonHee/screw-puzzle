import { BOX_SIZE, createState, legalMoves, pick, status } from './engine.ts'
import { pointInPlank, screwPos } from './geometry.ts'
import { BOARD_H, BOARD_W, buildLevel, LAYOUTS, LEVELS } from './levels.ts'
import { PALETTE } from './palette.ts'
import { mulberry32, shuffle } from './rng.ts'
import { solve } from './solver.ts'
import type { LevelDef, Plank, Screw } from './types.ts'

const MARGIN = 24
const MIN_SCREW_DIST = 44
const MIN_SCREW_DIST_SQ = MIN_SCREW_DIST * MIN_SCREW_DIST
const EDGE_MARGIN = 15
const MAX_MIN_BUFFER_SEARCH = 4
const MAX_BUFFER_CAP = 6
const SOLVER_NODE_LIMIT = 2_200
const SIM_GAMES = 90
const SIM_EARLY_CHECK = 30
const MAX_LAYOUT_ATTEMPTS = 6
const COLOR_TRIES_PER_LAYOUT = 2

const DIAG_ANGLES = [-60, -45, -30, 30, 45, 60]

export interface GenerationMeta {
  level: LevelDef
  attempts: number
  minBuffer: number
  estimatedWinRate: number
  usedFallback: boolean
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function hashSeed(stage: number, salt: number): number {
  let h = Math.imul(stage ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul((h ^ (h >>> 13)) ^ Math.imul(salt + 1, 0xc2b2ae35), 0x27d4eb2d)
  return ((h ^ (h >>> 15)) >>> 0) || 1
}

function randInt(rand: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rand() * (hi - lo + 1))
}

function inBoard(x: number, y: number): boolean {
  return x >= MARGIN && x <= BOARD_W - MARGIN && y >= MARGIN && y <= BOARD_H - MARGIN
}

function farEnough(screws: Screw[], x: number, y: number): boolean {
  for (const sc of screws) {
    const dx = sc.x - x
    const dy = sc.y - y
    if (dx * dx + dy * dy < MIN_SCREW_DIST_SQ) return false
  }
  return true
}

function pickAngle(rand: () => number, t: number, preferOrtho: number | null): number {
  const diagProb = 0.12 + 0.68 * t
  if (rand() >= diagProb) {
    return preferOrtho !== null ? preferOrtho : rand() < 0.5 ? 0 : 90
  }
  if (rand() < 0.65) {
    return DIAG_ANGLES[Math.floor(rand() * DIAG_ANGLES.length)]
  }
  let deg = randInt(rand, -15, 15) * 5
  if (deg === 0) deg = 35
  return deg
}

function distributeCounts(rand: () => number, plankCount: number, totalScrews: number, t: number): number[] {
  const counts = Array<number>(plankCount).fill(1)
  let rem = totalScrews - plankCount
  const singleQuota = Math.min(plankCount - 2, Math.floor(plankCount * (0.1 + 0.35 * t)))
  const baseCount = Math.ceil(plankCount * 0.45)
  const topIndices = shuffle(
    Array.from({ length: plankCount - baseCount }, (_, i) => baseCount + i),
    rand,
  )
  const expandable = [
    ...Array.from({ length: baseCount }, (_, i) => i),
    ...topIndices.slice(Math.min(singleQuota, topIndices.length)),
  ]
  const fallbackOrder = [...expandable, ...topIndices.slice(0, Math.min(singleQuota, topIndices.length))]

  let guard = 0
  while (rem > 0 && guard++ < 200) {
    let placed = false
    for (const idx of expandable) {
      if (rem <= 0) break
      if (counts[idx] < 4) {
        counts[idx]++
        rem--
        placed = true
      }
    }
    if (!placed) {
      for (const idx of fallbackOrder) {
        if (rem <= 0) break
        if (counts[idx] < 4) {
          counts[idx]++
          rem--
          placed = true
        }
      }
      if (!placed) break
    }
  }
  return counts
}

function plankLengthRange(screwCount: number): [number, number] {
  switch (screwCount) {
    case 1:
      return [120, 195]
    case 2:
      return [160, 260]
    case 3:
      return [210, 290]
    default:
      return [250, 300]
  }
}

function pickScrewsOnPlank(
  plank: Plank,
  wantCount: number,
  existing: Screw[],
  rand: () => number,
): Array<{ x: number; y: number }> | null {
  const maxT = (plank.w / 2 - EDGE_MARGIN) / (plank.w / 2)
  if (maxT <= 0.05) return null

  const valid: Array<{ t: number; x: number; y: number }> = []
  const samples = wantCount === 1 ? 9 : 15
  for (let i = 0; i < samples; i++) {
    const tv = -maxT + (2 * maxT * i) / (samples - 1)
    const pos = screwPos(plank, tv)
    const x = Math.round(pos.x * 10) / 10
    const y = Math.round(pos.y * 10) / 10
    if (inBoard(x, y) && pointInPlank(plank, x, y, 0) && farEnough(existing, x, y)) {
      valid.push({ t: tv, x, y })
    }
  }
  if (valid.length < wantCount) return null

  if (wantCount === 1) {
    valid.sort((a, b) => Math.abs(a.t) - Math.abs(b.t))
    const pool = valid.slice(0, Math.min(3, valid.length))
    const chosen = pool[Math.floor(rand() * pool.length)]
    return [{ x: chosen.x, y: chosen.y }]
  }

  const ordered = rand() < 0.5 ? valid : valid.slice().reverse()
  const chosen: Array<{ x: number; y: number }> = []
  for (const pt of ordered) {
    let ok = true
    for (const c of chosen) {
      const dx = c.x - pt.x
      const dy = c.y - pt.y
      if (dx * dx + dy * dy < MIN_SCREW_DIST_SQ) {
        ok = false
        break
      }
    }
    if (ok) {
      chosen.push({ x: pt.x, y: pt.y })
      if (chosen.length === wantCount) return chosen
    }
  }
  return null
}

interface LayoutCandidate {
  planks: Plank[]
  screws: Screw[]
}

function buildRandomLayout(
  rand: () => number,
  plankCount: number,
  targetScrews: number,
  t: number,
): LayoutCandidate | null {
  const counts = distributeCounts(rand, plankCount, targetScrews, t)
  const baseCount = Math.ceil(plankCount * 0.45)
  const planks: Plank[] = []
  const screws: Screw[] = []
  const overlapProb = 0.45 + 0.35 * t

  for (let pi = 0; pi < plankCount; pi++) {
    const isBase = pi < baseCount
    let placed = false

    for (let wantCount = counts[pi]; wantCount >= 1 && !placed; wantCount--) {
      const [minW, maxW] = plankLengthRange(wantCount)
      for (let tries = 0; tries < 24; tries++) {
        const w = randInt(rand, minW, maxW)
        const h = randInt(rand, 32, 48)
        const rot = isBase ? pickAngle(rand, t * 0.65, 0) : pickAngle(rand, t, 90)

        let cx: number
        let cy: number
        if (isBase) {
          const bandY = 58 + ((BOARD_H - 116) * (pi + 0.5)) / baseCount
          cx = clamp(BOARD_W / 2 + (rand() - 0.5) * 90, 55, BOARD_W - 55)
          cy = clamp(bandY + (rand() - 0.5) * 36, 48, BOARD_H - 48)
        } else if (screws.length > 0 && rand() < overlapProb) {
          const anchor = screws[Math.floor(rand() * screws.length)]
          const rad = (rot * Math.PI) / 180
          const shift = (rand() - 0.5) * w * 0.5
          const perp = (rand() - 0.5) * h * 0.25
          cx = clamp(anchor.x + shift * Math.cos(rad) - perp * Math.sin(rad), 48, BOARD_W - 48)
          cy = clamp(anchor.y + shift * Math.sin(rad) + perp * Math.cos(rad), 52, BOARD_H - 52)
        } else {
          cx = randInt(rand, 52, BOARD_W - 52)
          cy = randInt(rand, 55, BOARD_H - 55)
        }

        const plank: Plank = {
          id: planks.length,
          cx: Math.round(cx),
          cy: Math.round(cy),
          w,
          h,
          rot,
          z: planks.length + 1,
          tone: randInt(rand, 0, 5),
          grain: randInt(rand, 0, 3),
          cap: randInt(rand, 0, 2),
        }

        const pts = pickScrewsOnPlank(plank, wantCount, screws, rand)
        if (!pts) continue

        const baseId = screws.length
        planks.push(plank)
        for (let k = 0; k < pts.length; k++) {
          screws.push({ id: baseId + k, plank: plank.id, x: pts[k].x, y: pts[k].y, color: 0 })
        }
        placed = true
        break
      }
    }
  }

  if (planks.length < 4 || screws.length < 15) return null

  const rem = screws.length % BOX_SIZE
  if (rem !== 0) {
    let trimmed = rem
    const plankScrewCounts = planks.map((p) => screws.filter((sc) => sc.plank === p.id).length)
    for (let i = screws.length - 1; i >= 0 && trimmed > 0; i--) {
      const pid = screws[i].plank
      if (plankScrewCounts[pid] > 1) {
        screws.splice(i, 1)
        plankScrewCounts[pid]--
        trimmed--
      }
    }
    if (trimmed !== 0) return null
    screws.forEach((sc, i) => {
      sc.id = i
    })
  }

  if (screws.length < 15 || screws.length % BOX_SIZE !== 0) return null
  return { planks, screws }
}

function assignColors(layout: LayoutCandidate, colorsCount: number, bufferSize: number, rand: () => number): LevelDef {
  const boxCount = layout.screws.length / BOX_SIZE
  const usedColors = Math.min(PALETTE.length, Math.max(2, Math.min(colorsCount, boxCount)))
  const boxes = shuffle(
    Array.from({ length: boxCount }, (_, i) => i % usedColors),
    rand,
  )
  const screwColors = shuffle(
    boxes.flatMap((c) => Array<number>(BOX_SIZE).fill(c)),
    rand,
  )
  const screws: Screw[] = layout.screws.map((sc, i) => ({ ...sc, color: screwColors[i] }))
  const planks: Plank[] = layout.planks.map((p) => ({ ...p }))
  return { planks, screws, boxes, bufferSize }
}

/** cap=0부터 상향 탐색해 정확한 minBuffer를 구한다. 노드 한도 초과·불능이면 -1 */
function fastMinBuffer(def: LevelDef, maxCap: number, nodeLimit: number): number {
  for (let cap = 0; cap <= maxCap; cap++) {
    try {
      if (solve(def, cap, nodeLimit)) return cap
    } catch {
      return -1
    }
  }
  return -1
}

function estimateRandomWinRate(def: LevelDef, seed: number, lo: number, hi: number, games = SIM_GAMES): number {
  const rand = mulberry32(seed)
  let wins = 0
  for (let g = 1; g <= games; g++) {
    let s = createState(def)
    for (;;) {
      const st = status(s)
      if (st !== 'playing') {
        if (st === 'won') wins++
        break
      }
      const moves = legalMoves(s)
      const next = pick(s, moves[Math.floor(rand() * moves.length)])
      if (!next) break
      s = next
    }
    if (g === SIM_EARLY_CHECK) {
      const rate = wins / g
      if (rate > hi + 0.16 || rate < lo - 0.16) {
        return rate
      }
    }
  }
  return wins / games
}

export function targetWinRange(stage: number): { target: number; lo: number; hi: number } {
  const t = clamp((stage - 5) / 45, 0, 1)
  return {
    target: 0.3 * (1 - t) + 0.075 * t,
    lo: 0.25 * (1 - t) + 0.03 * t,
    hi: 0.35 * (1 - t) + 0.12 * t,
  }
}

function candidateBuffers(minBuf: number, t: number, relaxed: boolean): number[] {
  if (relaxed) return [Math.min(MAX_BUFFER_CAP, Math.max(2, minBuf + 1))]
  if (t >= 1) return [Math.max(2, minBuf)]
  const slacks = t < 0.45 ? [1, 2] : [1, 0]
  const out: number[] = []
  for (const s of slacks) {
    const buf = Math.min(MAX_BUFFER_CAP, Math.max(2, minBuf + s))
    if (!out.includes(buf)) out.push(buf)
  }
  return out
}

function tryGenerate(
  stage: number,
  t: number,
  relaxed: boolean,
  saltOffset: number,
): { best: GenerationMeta | null; attempts: number } {
  const { target, lo, hi } = targetWinRange(stage)
  const plankLo = relaxed ? 5 : Math.round(5 + 3 * t)
  const plankHi = relaxed ? 6 : Math.round(6 + 4 * t)
  const screwLo = relaxed ? 18 : Math.round(18 + 3 * t)
  const screwHi = relaxed ? 21 : Math.round(21 + 3 * t)
  const colorsCount = relaxed ? 5 : t < 0.35 ? 5 : PALETTE.length
  const minWantedBuf = relaxed ? 0 : t < 0.3 ? 1 : 2
  const maxLayouts = relaxed ? 4 : MAX_LAYOUT_ATTEMPTS
  const colorTries = relaxed ? 2 : COLOR_TRIES_PER_LAYOUT

  let attempts = 0
  let best: GenerationMeta | null = null
  let bestErr = Number.POSITIVE_INFINITY

  for (let li = 0; li < maxLayouts; li++) {
    const layoutRand = mulberry32(hashSeed(stage, saltOffset + li * 17))
    const plankCount = randInt(layoutRand, plankLo, plankHi)
    const rawScrews = randInt(layoutRand, screwLo, screwHi)
    const targetScrews = Math.max(18, Math.round(rawScrews / BOX_SIZE) * BOX_SIZE)
    const layout = buildRandomLayout(layoutRand, plankCount, targetScrews, relaxed ? 0 : t)
    if (!layout) {
      attempts++
      continue
    }

    for (let ci = 0; ci < colorTries; ci++) {
      attempts++
      const colorSeed = hashSeed(stage, saltOffset + li * 17 + ci + 1000)
      const colorRand = mulberry32(colorSeed)
      const probe = assignColors(layout, colorsCount, MAX_MIN_BUFFER_SEARCH, colorRand)
      const minBuf = fastMinBuffer(probe, MAX_MIN_BUFFER_SEARCH, SOLVER_NODE_LIMIT)
      if (minBuf < 0) continue

      const bufs = candidateBuffers(minBuf, t, relaxed)
      for (const bufferSize of bufs) {
        const def: LevelDef = { ...probe, bufferSize }
        if (status(createState(def)) !== 'playing') continue
        // 보정된 bufferSize에서 풀리는지 방어적으로 확인 (minBuf <= bufferSize이나 minBuf=0,1 → 2 보정 포함)
        if (bufferSize !== minBuf) {
          try {
            if (!solve(def, bufferSize, SOLVER_NODE_LIMIT)) continue
          } catch {
            continue
          }
        }

        const winRate = estimateRandomWinRate(def, hashSeed(stage, saltOffset + attempts * 7 + bufferSize + 5000), lo, hi)
        const penalty = minBuf < minWantedBuf ? 0.4 : 0
        const err = Math.abs(winRate - target) + penalty
        const candidate: GenerationMeta = {
          level: def,
          attempts,
          minBuffer: minBuf,
          estimatedWinRate: winRate,
          usedFallback: relaxed,
        }

        if (err < bestErr) {
          bestErr = err
          best = candidate
        }

        const acceptLo = Math.min(target, lo + 0.01)
        const acceptHi = Math.max(target, hi - 0.01)
        if (!relaxed && minBuf >= minWantedBuf && winRate >= acceptLo && winRate <= acceptHi) {
          return { best: candidate, attempts }
        }
        if (relaxed) {
          return { best: candidate, attempts }
        }
      }
    }
  }

  return { best, attempts }
}

function buildSafetyFallback(stage: number, prevAttempts: number): GenerationMeta {
  const layout = LAYOUTS[LAYOUTS.length - 1]
  for (let offset = 0; offset < 50; offset++) {
    const seed = hashSeed(stage, 90_000 + offset)
    const base = buildLevel(layout, seed, layout.buffer)
    const styleRand = mulberry32(seed ^ 0x5a5a5a5a)
    const planks: Plank[] = base.planks.map((p) => ({
      ...p,
      tone: randInt(styleRand, 0, 5),
      grain: randInt(styleRand, 0, 3),
      cap: randInt(styleRand, 0, 2),
    }))
    const def: LevelDef = { ...base, planks }
    const minBuf = fastMinBuffer(def, def.bufferSize, SOLVER_NODE_LIMIT)
    if (minBuf >= 0 && status(createState(def)) === 'playing') {
      const winRate = estimateRandomWinRate(def, hashSeed(stage, 95_000 + offset), 0, 1)
      return {
        level: def,
        attempts: prevAttempts + offset + 1,
        minBuffer: minBuf,
        estimatedWinRate: winRate,
        usedFallback: true,
      }
    }
  }
  const l5 = LEVELS[LEVELS.length - 1]
  return {
    level: l5,
    attempts: prevAttempts + 51,
    minBuffer: l5.bufferSize,
    estimatedWinRate: 0.24,
    usedFallback: true,
  }
}

/** stage(1부터)에 해당하는 레벨을 생성한다. 1~5는 기존 고정 LEVELS를 그대로 반환한다. */
export function generateLevelWithMeta(stage: number): GenerationMeta {
  const s = Math.max(1, Math.floor(stage))
  if (s <= LEVELS.length) {
    const def = LEVELS[s - 1]
    return {
      level: def,
      attempts: 0,
      minBuffer: fastMinBuffer(def, def.bufferSize, SOLVER_NODE_LIMIT),
      estimatedWinRate: -1,
      usedFallback: false,
    }
  }

  const t = clamp((s - 5) / 45, 0, 1)
  const first = tryGenerate(s, t, false, 0)
  if (first.best) return first.best

  const second = tryGenerate(s, t, true, 50_000)
  if (second.best) {
    return { ...second.best, attempts: first.attempts + second.attempts }
  }

  return buildSafetyFallback(s, first.attempts + second.attempts)
}

export function generateLevel(stage: number): LevelDef {
  return generateLevelWithMeta(stage).level
}
