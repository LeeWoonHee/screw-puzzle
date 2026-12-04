export type BoxSlotIds = [number | null, number | null]

export interface BoxSlotEvent {
  slot: number
  boxIdx: number
}

export interface BoxTransition {
  slots: BoxSlotIds
  departed: BoxSlotEvent[]
  entered: BoxSlotEvent[]
}

/** 초기 활성 상자(최대 2개)를 왼쪽(0)·오른쪽(1) 고정 자리에 배치한다 */
export function initialBoxSlots(active: readonly number[]): BoxSlotIds {
  return [active[0] ?? null, active[1] ?? null]
}

/**
 * 이전 2자리 배치(prevSlots)와 현재 열린 상자(active)를 비교해
 * 기존 상자는 자기 자리를 유지하고, 완료된 상자는 departed로 기록하며,
 * 새로 열린 상자를 빈 자리에 배정한다.
 */
export function reconcileBoxSlots(prevSlots: BoxSlotIds, active: readonly number[]): BoxTransition {
  const activeSet = new Set(active)
  const slots: BoxSlotIds = [prevSlots[0], prevSlots[1]]
  const departed: BoxSlotEvent[] = []
  const entered: BoxSlotEvent[] = []

  for (let s = 0; s < 2; s++) {
    const id = slots[s]
    if (id !== null && !activeSet.has(id)) {
      departed.push({ slot: s, boxIdx: id })
      slots[s] = null
    }
  }

  for (const id of active) {
    if (slots[0] === id || slots[1] === id) continue
    const emptySlot = slots[0] === null ? 0 : slots[1] === null ? 1 : -1
    if (emptySlot !== -1) {
      slots[emptySlot] = id
      entered.push({ slot: emptySlot, boxIdx: id })
    }
  }

  return { slots, departed, entered }
}
