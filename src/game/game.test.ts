import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSlot, createState, isPickable, pick, plankAlive, status } from './engine.ts'
import { LAYOUTS, LEVELS, MIN_BUFFER, BOARD_H, BOARD_W } from './levels.ts'
import { minBuffer, solve } from './solver.ts'
import type { LevelDef } from './types.ts'

const play = (def: LevelDef, ids: number[]) => {
  let s = createState(def)
  for (const id of ids) {
    const n = pick(s, id)
    assert.ok(n, `screw ${id} should be pickable`)
    s = n
  }
  return s
}

test('가려진 나사는 뽑을 수 없고, 덮은 판자가 떨어지면 뽑힌다', () => {
  const def = LEVELS[0]
  const s0 = createState(def)
  const free = def.screws.filter((sc) => isPickable(s0, sc.id))
  assert.equal(free.length, 4) // 왼쪽 두 개 + 맨 위 판자의 두 개
  const top = def.screws.filter((sc) => sc.plank === 2).map((sc) => sc.id)
  const covered = def.screws.filter((sc) => !isPickable(s0, sc.id) && sc.plank !== 2)
  assert.equal(covered.length, 2)
  assert.equal(pick(s0, covered[0].id), null)
  const s1 = play(def, top)
  assert.equal(plankAlive(s1, 2), false)
  assert.ok(covered.every((sc) => isPickable(s1, sc.id)))
})

test('열린 상자와 색이 다르면 임시 칸으로, 상자가 열리면 임시 칸에서 자동으로 옮겨 간다', () => {
  const def: LevelDef = {
    planks: [{ id: 0, cx: 100, cy: 100, w: 200, h: 40, rot: 0, z: 1 }],
    // 상자 [0,1,2]: 처음에는 0·1만 열려 있다
    boxes: [0, 1, 2],
    bufferSize: 5,
    screws: [2, 0, 0, 0, 1, 1, 1, 2, 2].map((color, id) => ({ id, plank: 0, x: 10 + id * 20, y: 100, color })),
  }
  let s = pick(createState(def), 0)! // 색 2: 열린 상자 없음 → 임시 칸
  assert.deepEqual(s.buffer, [0])
  for (const id of [1, 2, 3]) s = pick(s, id)! // 색 0 상자가 차면 상자 2가 열린다
  assert.deepEqual(s.buffer, [], '임시 칸의 색 2 나사가 새로 열린 상자로 이동')
  assert.equal(s.boxScrews[2].length, 1)
})

test('임시 칸이 가득 차 더 둘 곳이 없으면 패배', () => {
  const def: LevelDef = {
    planks: [
      { id: 0, cx: 100, cy: 100, w: 200, h: 40, rot: 0, z: 1 },
      { id: 1, cx: 100, cy: 100, w: 200, h: 40, rot: 0, z: 2 },
    ],
    boxes: [0, 1, 2],
    bufferSize: 0,
    screws: [
      ...[0, 0, 0, 1, 1, 1].map((color, i) => ({ id: i, plank: 0, x: 20 + i * 30, y: 100, color })),
      ...[2, 2, 2].map((color, i) => ({ id: 6 + i, plank: 1, x: 60 + i * 30, y: 100, color })),
    ],
  }
  // 위 판자 나사는 색 2인데 열린 상자는 0·1뿐이고 임시 칸이 없다
  assert.equal(status(createState(def)), 'lost')
})

test('임시 칸을 늘리면 패배 상태에서 이어서 둘 수 있다', () => {
  const def: LevelDef = {
    planks: [
      { id: 0, cx: 100, cy: 100, w: 200, h: 40, rot: 0, z: 1 },
      { id: 1, cx: 100, cy: 100, w: 200, h: 40, rot: 0, z: 2 },
    ],
    boxes: [0, 1, 2],
    bufferSize: 0,
    screws: [
      ...[0, 0, 0, 1, 1, 1].map((color, i) => ({ id: i, plank: 0, x: 20 + i * 30, y: 100, color })),
      ...[2, 2, 2].map((color, i) => ({ id: 6 + i, plank: 1, x: 60 + i * 30, y: 100, color })),
    ],
  }
  const lost = createState(def)
  assert.equal(status(lost), 'lost')
  const s = addSlot(lost)
  assert.equal(s.cap, 1)
  assert.equal(status(s), 'playing')
  assert.equal(lost.cap, 0, '원본 상태는 바꾸지 않는다')
})

test('레벨 배치: 나사가 판자 안·보드 안에 있고 서로 겹치지 않는다', () => {
  LEVELS.forEach((def, li) => {
    for (const sc of def.screws) {
      assert.ok(sc.x >= 24 && sc.x <= BOARD_W - 24 && sc.y >= 24 && sc.y <= BOARD_H - 24, `L${li + 1} 나사 ${sc.id} 보드 밖`)
    }
    for (const a of def.screws) {
      for (const b of def.screws) {
        if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 44, `L${li + 1} 나사 ${a.id}·${b.id} 너무 가까움`)
      }
    }
    assert.equal(def.screws.length, LAYOUTS[li].planks.reduce((n, p) => n + p.ts.length, 0))
  })
})

LEVELS.forEach((def, i) => {
  test(`레벨 ${i + 1}: 풀 수 있고 난이도 하한(${MIN_BUFFER[i]}칸)을 지킨다`, () => {
    assert.equal(minBuffer(def), MIN_BUFFER[i])
    const path = solve(def, def.bufferSize)
    assert.ok(path)
    assert.equal(status(play(def, path)), 'won')
  })
})
