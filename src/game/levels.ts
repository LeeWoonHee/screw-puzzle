import { BOX_SIZE } from './engine.ts'
import { screwPos } from './geometry.ts'
import { mulberry32, shuffle } from './rng.ts'
import type { LevelDef, Plank, Screw } from './types.ts'

export const BOARD_W = 320
export const BOARD_H = 400
const PLANK_H = 40

interface PlankSpec {
  cx: number
  cy: number
  w: number
  rot: number
  z: number
  /** 판자 길이 방향 나사 위치(-1~1) */
  ts: number[]
}

export interface Layout {
  planks: PlankSpec[]
  /** 나사 색 종류 수 */
  colors: number
  /** 임시 칸 수 */
  buffer: number
}

const row = (cy: number, z: number, ts = [-0.8, 0, 0.8]): PlankSpec => ({ cx: 160, cy, w: 280, rot: 0, z, ts })
const col = (cx: number, z: number, ts: number[]): PlankSpec => ({ cx, cy: 200, w: 300, rot: 90, z, ts })

/** 가로 판자 두 장의 나사를 함께 덮는 짧은 세로 판자. 나사는 가운데 하나 */
const pair = (cx: number, cy: number, z: number): PlankSpec => ({ cx, cy, w: 150, rot: 90, z, ts: [0] })

export const LAYOUTS: Layout[] = [
  {
    colors: 2,
    buffer: 5,
    planks: [
      { cx: 160, cy: 110, w: 240, rot: 0, z: 1, ts: [-0.75, 0.75] },
      { cx: 160, cy: 290, w: 240, rot: 0, z: 2, ts: [-0.75, 0.75] },
      { cx: 250, cy: 200, w: 260, rot: 90, z: 3, ts: [-0.2, 0.2] },
    ],
  },
  {
    colors: 3,
    buffer: 4,
    planks: [
      { cx: 160, cy: 90, w: 240, rot: 0, z: 1, ts: [-0.75, 0.75] },
      { cx: 160, cy: 200, w: 240, rot: 0, z: 2, ts: [-0.75, 0.75] },
      { cx: 160, cy: 310, w: 240, rot: 0, z: 3, ts: [-0.75, 0.75] },
      { cx: 70, cy: 200, w: 300, rot: 90, z: 4, ts: [-0.37, 0.37] },
      { cx: 250, cy: 200, w: 300, rot: 90, z: 5, ts: [-0.37] },
    ],
  },
  {
    colors: 4,
    buffer: 3,
    planks: [
      row(100, 1),
      row(300, 2),
      { cx: 100, cy: 200, w: 300, rot: 60, z: 3, ts: [-0.45, 0, 0.45] },
      { cx: 220, cy: 200, w: 300, rot: -60, z: 4, ts: [-0.45, 0, 0.45] },
    ],
  },
  {
    colors: 5,
    buffer: 3,
    planks: [row(90, 1), row(200, 2), row(310, 3), col(48, 4, [-0.37, 0.37]), col(160, 5, [-0.37, 0.37]), col(272, 6, [-0.37, 0.37])],
  },
  {
    colors: 6,
    buffer: 3,
    planks: [
      row(70, 1),
      row(160, 2),
      row(250, 3),
      row(340, 4),
      ...[48, 160, 272].flatMap((x, i) => [
        pair(x, 115, 5 + i * 2),
        pair(x, 295, 6 + i * 2),
      ]),
    ],
  },
]

/** 레벨마다 색 배치 시드. scripts/simulate.ts의 시뮬레이션 승률로 난이도 곡선에 맞춰 골랐다(무작위 플레이어 승률 약 100/100/69/33/24%) */
export const SEEDS: number[] = [1, 7, 292, 77, 20]

/** SEEDS로 만든 레벨을 풀려면 최소 몇 칸이 필요한지(난이도 하한). 테스트가 검증한다 */
export const MIN_BUFFER: number[] = [0, 1, 2, 3, 3]

export function buildLevel(layout: Layout, seed: number, buffer = layout.buffer): LevelDef {
  const planks: Plank[] = []
  const screws: Screw[] = []
  layout.planks.forEach((spec, i) => {
    planks.push({ id: i, cx: spec.cx, cy: spec.cy, w: spec.w, h: PLANK_H, rot: spec.rot, z: spec.z })
    for (const t of spec.ts) {
      const { x, y } = screwPos(planks[i], t)
      screws.push({ id: screws.length, plank: i, x, y, color: 0 })
    }
  })
  if (screws.length % BOX_SIZE !== 0) throw new Error(`screw count ${screws.length} is not a multiple of ${BOX_SIZE}`)
  const boxCount = screws.length / BOX_SIZE
  const rand = mulberry32(seed)
  const boxes = shuffle(Array.from({ length: boxCount }, (_, i) => i % layout.colors), rand)
  const colors = shuffle(boxes.flatMap((c) => Array<number>(BOX_SIZE).fill(c)), rand)
  screws.forEach((sc, i) => (sc.color = colors[i]))
  return { planks, screws, boxes, bufferSize: buffer }
}

export const LEVELS: LevelDef[] = LAYOUTS.map((l, i) => buildLevel(l, SEEDS[i]))
