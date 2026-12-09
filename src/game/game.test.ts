import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSlot, BOX_SIZE, createState, effectivePlank, hangOf, isPickable, pick, plankAlive, status } from './engine.ts'
import { generateLevel } from './generator.ts'
import { pointInPlank } from './geometry.ts'
import { LAYOUTS, LEVELS, MIN_BUFFER, BOARD_H, BOARD_W } from './levels.ts'
import { BANNER_AD_ENABLED, isValidAdGroupId, REWARDED_AD_ENABLED } from '../adConfig.ts'
import { initialBoxSlots, reconcileBoxSlots } from '../boxSlots.ts'
import { displayLevel, hasSavedProgress, homeStartLabel, MAX_SAVED_LEVEL, parseSavedLevel } from '../progress.ts'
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

test('나사 2개면 원래 위치로 덮고, 1개만 남으면 처진 위치로 덮임 판정이 바뀐다', () => {
  const def: LevelDef = {
    planks: [
      { id: 0, cx: 160, cy: 160, w: 240, h: 40, rot: 0, z: 1 },
      { id: 1, cx: 160, cy: 100, w: 200, h: 40, rot: 0, z: 2 },
    ],
    boxes: [0, 0],
    bufferSize: 5,
    screws: [
      { id: 0, plank: 1, x: 80, y: 100, color: 0 }, // 상위 판자 왼쪽(남을 축)
      { id: 1, plank: 1, x: 240, y: 100, color: 0 }, // 상위 판자 오른쪽(먼저 뽑음)
      { id: 2, plank: 0, x: 200, y: 100, color: 0 }, // 원래 덮였다가 처지면서 풀림
      { id: 3, plank: 0, x: 80, y: 200, color: 0 }, // 원래 열려 있다가 처지면서 새로 덮임
    ],
  }
  const s0 = createState(def)
  assert.equal(hangOf(s0, 1), null)
  assert.equal(isPickable(s0, 2), false, '초기에는 원래 위치에 덮여 있음')
  assert.equal(isPickable(s0, 3), true, '초기에는 덮이지 않음')

  const s1 = pick(s0, 1)!
  const h = hangOf(s1, 1)
  assert.deepEqual(h, { x: 80, y: 100, deg: 90 })
  const eff = effectivePlank(s1, def.planks[1])
  assert.ok(Math.abs(eff.cx - 80) < 1e-6 && Math.abs(eff.cy - 180) < 1e-6 && eff.rot === 90)
  assert.equal(isPickable(s1, 2), true, '처지면서 원래 덮던 나사가 풀림')
  assert.equal(isPickable(s1, 3), false, '처진 위치 아래 나사가 새로 덮임')

  const s2 = pick(s1, 0)!
  assert.equal(plankAlive(s2, 1), false)
  assert.equal(isPickable(s2, 3), true, '판자가 떨어지면 다시 풀림')
})

test('남은 나사가 판자 중심에 있으면 회전하지 않고 원래 위치로 덮는다', () => {
  const def: LevelDef = {
    planks: [
      { id: 0, cx: 160, cy: 160, w: 240, h: 40, rot: 0, z: 1 },
      { id: 1, cx: 160, cy: 120, w: 200, h: 40, rot: 0, z: 2 },
    ],
    boxes: [0, 0],
    bufferSize: 5,
    screws: [
      { id: 0, plank: 1, x: 160, y: 120, color: 0 }, // 정중앙 축
      { id: 1, plank: 1, x: 240, y: 120, color: 0 }, // 먼저 뽑음
      { id: 2, plank: 0, x: 100, y: 120, color: 0 }, // 원래 위치에 덮임
      { id: 3, plank: 0, x: 160, y: 200, color: 0 }, // 아래쪽(덮이지 않음)
    ],
  }
  const s1 = pick(createState(def), 1)!
  assert.equal(hangOf(s1, 1), null)
  assert.deepEqual(effectivePlank(s1, def.planks[1]), def.planks[1])
  assert.equal(isPickable(s1, 2), false)
  assert.equal(isPickable(s1, 3), true)
})

LEVELS.forEach((def, i) => {
  test(`레벨 ${i + 1}: 풀 수 있고 난이도 하한(${MIN_BUFFER[i]}칸)을 지킨다`, () => {
    assert.equal(minBuffer(def), MIN_BUFFER[i])
    const path = solve(def, def.bufferSize)
    assert.ok(path)
    assert.equal(status(play(def, path)), 'won')
  })
})

test('generateLevel(1..5)는 기존 고정 LEVELS와 동일하다', () => {
  for (let stage = 1; stage <= LEVELS.length; stage++) {
    assert.deepEqual(generateLevel(stage), LEVELS[stage - 1])
  }
})

test('generateLevel(6..120): 결정성·풀이 가능·배치 제약·z 고유성을 만족한다', () => {
  const stages: number[] = []
  for (let s = 6; s <= 60; s++) stages.push(s)
  for (let s = 65; s <= 120; s += 5) stages.push(s)

  for (const stage of stages) {
    const def = generateLevel(stage)
    assert.deepEqual(generateLevel(stage), def, `stage ${stage} 결정성 위반`)
    assert.ok(def.bufferSize >= 2, `stage ${stage} bufferSize < 2`)
    assert.equal(def.screws.length % BOX_SIZE, 0, `stage ${stage} 나사 수가 3의 배수 아님`)
    assert.equal(def.boxes.length, def.screws.length / BOX_SIZE, `stage ${stage} 상자 수 불일치`)
    assert.equal(new Set(def.planks.map((p) => p.z)).size, def.planks.length, `stage ${stage} 판자 z 중복`)
    assert.equal(status(createState(def)), 'playing', `stage ${stage} 시작 상태가 playing 아님`)

    for (const sc of def.screws) {
      assert.ok(
        sc.x >= 24 && sc.x <= BOARD_W - 24 && sc.y >= 24 && sc.y <= BOARD_H - 24,
        `stage ${stage} 나사 ${sc.id} 보드 밖`,
      )
      assert.ok(pointInPlank(def.planks[sc.plank], sc.x, sc.y, 0), `stage ${stage} 나사 ${sc.id} 자기 판자 밖`)
    }
    for (let i = 0; i < def.screws.length; i++) {
      for (let j = i + 1; j < def.screws.length; j++) {
        const a = def.screws[i]
        const b = def.screws[j]
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 44, `stage ${stage} 나사 ${a.id}·${b.id} 너무 가까움`)
      }
    }

    const path = solve(def, def.bufferSize)
    assert.ok(path, `stage ${stage} 풀이 실패`)
    assert.equal(status(play(def, path)), 'won', `stage ${stage} 해법 검증 실패`)
  }
})

test('parseSavedLevel: 유효한 레벨만 복원하고 잘못된 값은 0으로 폴백한다', () => {
  assert.equal(parseSavedLevel(null), 0)
  assert.equal(parseSavedLevel(''), 0)
  assert.equal(parseSavedLevel('   '), 0)
  assert.equal(parseSavedLevel('-1'), 0)
  assert.equal(parseSavedLevel('1.5'), 0)
  assert.equal(parseSavedLevel('12abc'), 0)
  assert.equal(parseSavedLevel('abc'), 0)
  assert.equal(parseSavedLevel(String(MAX_SAVED_LEVEL + 1)), 0)
  assert.equal(parseSavedLevel('999999999999999999999'), 0)
  assert.equal(parseSavedLevel('0'), 0)
  assert.equal(parseSavedLevel('5'), 5)
  assert.equal(parseSavedLevel('120'), 120)
  assert.equal(parseSavedLevel(String(MAX_SAVED_LEVEL)), MAX_SAVED_LEVEL)
})

test('홈 표시 레벨 및 버튼 문구: 저장값(0부터)을 표시 레벨(1부터)로 변환한다', () => {
  assert.equal(displayLevel(0), 1)
  assert.equal(displayLevel(5), 6)
  assert.equal(hasSavedProgress(0), false)
  assert.equal(hasSavedProgress(1), true)
  assert.equal(hasSavedProgress(5), true)
  assert.equal(homeStartLabel(0), '시작하기')
  assert.equal(homeStartLabel(1), '이어하기 · 레벨 2')
  assert.equal(homeStartLabel(5), '이어하기 · 레벨 6')
})

test('임시 칸이 가득 찬 playing 상태에서 넣을 곳 없는 나사는 isPickable이지만 pick이 null을 반환한다', () => {
  const def: LevelDef = {
    planks: [{ id: 0, cx: 160, cy: 160, w: 260, h: 40, rot: 0, z: 1 }],
    boxes: [0, 1, 2],
    bufferSize: 1,
    screws: [
      { id: 0, plank: 0, x: 40, y: 160, color: 2 }, // 먼저 뽑아 임시 칸을 채움
      { id: 1, plank: 0, x: 80, y: 160, color: 2 }, // 덮이지 않았으나 넣을 곳 없음
      { id: 2, plank: 0, x: 120, y: 160, color: 0 }, // 열린 상자 색이라 뽑을 수 있음(playing 유지)
      { id: 3, plank: 0, x: 160, y: 160, color: 0 },
      { id: 4, plank: 0, x: 200, y: 160, color: 0 },
      { id: 5, plank: 0, x: 240, y: 160, color: 2 },
    ],
  }
  const s1 = pick(createState(def), 0)!
  assert.equal(status(s1), 'playing')
  assert.equal(isPickable(s1, 1), true)
  assert.equal(pick(s1, 1), null, '열린 상자 색이 아니고 임시 칸이 가득 차서 뽑을 수 없음')
  assert.ok(pick(s1, 2), '열린 상자 색 나사는 정상적으로 뽑힘')
})

test('reconcileBoxSlots: 완료된 상자의 자리에 새 상자가 들어가고 남은 상자는 자리를 유지한다', () => {
  const s0 = initialBoxSlots([0, 1])
  assert.deepEqual(s0, [0, 1])

  // 왼쪽(0) 완료 → 2 열림: 오른쪽(1)은 자리 1 그대로, 2는 자리 0으로
  const t1 = reconcileBoxSlots(s0, [1, 2])
  assert.deepEqual(t1.slots, [2, 1])
  assert.deepEqual(t1.departed, [{ slot: 0, boxIdx: 0 }])
  assert.deepEqual(t1.entered, [{ slot: 0, boxIdx: 2 }])

  // 오른쪽(1) 완료 → 3 열림: 왼쪽(2)은 자리 0 그대로, 3은 자리 1로
  const t2 = reconcileBoxSlots(t1.slots, [2, 3])
  assert.deepEqual(t2.slots, [2, 3])
  assert.deepEqual(t2.departed, [{ slot: 1, boxIdx: 1 }])
  assert.deepEqual(t2.entered, [{ slot: 1, boxIdx: 3 }])

  // 동시 완료 → 4, 5 열림
  const t3 = reconcileBoxSlots(t2.slots, [4, 5])
  assert.deepEqual(t3.slots, [4, 5])
  assert.deepEqual(t3.departed, [
    { slot: 0, boxIdx: 2 },
    { slot: 1, boxIdx: 3 },
  ])
  assert.deepEqual(t3.entered, [
    { slot: 0, boxIdx: 4 },
    { slot: 1, boxIdx: 5 },
  ])

  // 마지막 2개 순차 완료: 남은 상자는 이동하지 않고 빈 자리는 null
  const t4 = reconcileBoxSlots(t3.slots, [5])
  assert.deepEqual(t4.slots, [null, 5])
  assert.deepEqual(t4.departed, [{ slot: 0, boxIdx: 4 }])
  assert.deepEqual(t4.entered, [])

  const t5 = reconcileBoxSlots(t4.slots, [])
  assert.deepEqual(t5.slots, [null, null])
  assert.deepEqual(t5.departed, [{ slot: 1, boxIdx: 5 }])
  assert.deepEqual(t5.entered, [])
})

test('adConfig: 출시용 광고 그룹 ID 형식 검증과 활성화 플래그가 올바르다', () => {
  assert.equal(isValidAdGroupId('ait.v2.live.7f724f4845b24270'), true)
  assert.equal(isValidAdGroupId('ait.v2.live.daec8c0473b34879'), true)
  assert.equal(isValidAdGroupId(''), false)
  assert.equal(isValidAdGroupId(undefined), false)
  assert.equal(isValidAdGroupId(null), false)
  assert.equal(isValidAdGroupId('ait-ad-test-rewarded-id'), false)
  assert.equal(isValidAdGroupId('ait.v2.live.xyz'), false)
  assert.equal(isValidAdGroupId('ait.v2.live.7f724f4845b2427'), false)
  assert.equal(REWARDED_AD_ENABLED, true)
  assert.equal(BANNER_AD_ENABLED, true)
})
