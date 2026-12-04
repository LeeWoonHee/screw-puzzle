import { useEffect, useRef, useState } from 'react'
import { initialBoxSlots, reconcileBoxSlots, type BoxSlotIds } from '../boxSlots.ts'
import { activeBoxes, BOX_SIZE } from '../game/engine.ts'
import { PALETTE } from '../game/palette.ts'
import type { GameState } from '../game/types.ts'
import { Close, Plus } from './icons.tsx'

const CLOSE_FALLBACK_MS = 280
const BOX_HOLD_MS = 180
const BOX_HOLD_REDUCED_MS = 120
const BOX_EXIT_MS = 260

interface DepartingBox {
  slot: number
  boxIdx: number
  phase: 'hold' | 'exiting'
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function BoxCard({
  boxIdx,
  color,
  screws,
  pendingIds,
  className,
  ariaHidden,
}: {
  boxIdx: number
  color: number
  screws: readonly number[]
  pendingIds?: ReadonlySet<number>
  className: string
  ariaHidden?: boolean
}) {
  return (
    <div
      className={className}
      style={{ borderColor: PALETTE[color] }}
      aria-hidden={ariaHidden || undefined}
    >
      {Array.from({ length: BOX_SIZE }, (_, k) => {
        const screwId = screws[k]
        const filled = screwId !== undefined && !pendingIds?.has(screwId)
        return (
          <span
            key={k}
            data-box={boxIdx}
            data-slot={k}
            className={filled ? 'dot filled' : 'dot'}
            style={{ '--c': PALETTE[color] } as React.CSSProperties}
          />
        )
      })}
    </div>
  )
}

export function Boxes({ state, pendingIds }: { state: GameState; pendingIds?: ReadonlySet<number> }) {
  const active = activeBoxes(state)
  const activeKey = active.join(',')
  const [prevActiveKey, setPrevActiveKey] = useState(activeKey)
  const [slots, setSlots] = useState<BoxSlotIds>(() => initialBoxSlots(active))
  const [departing, setDeparting] = useState<DepartingBox[]>([])
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  if (activeKey !== prevActiveKey) {
    const { slots: nextSlots, departed } = reconcileBoxSlots(slots, active)
    setPrevActiveKey(activeKey)
    setSlots(nextSlots)
    if (departed.length > 0) {
      setDeparting((prev) => [
        ...prev,
        ...departed
          .filter((d) => !prev.some((p) => p.boxIdx === d.boxIdx))
          .map((d) => ({ slot: d.slot, boxIdx: d.boxIdx, phase: 'hold' as const })),
      ])
    }
  }

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
    }
  }, [])

  useEffect(() => {
    const timers = timersRef.current
    for (const item of departing) {
      const screws = state.boxScrews[item.boxIdx] ?? []
      const hasPending = screws.some((id) => pendingIds?.has(id))

      if (item.phase === 'hold' && !hasPending) {
        const key = `hold:${item.boxIdx}`
        if (!timers.has(key)) {
          const reduced = prefersReducedMotion()
          const timer = setTimeout(() => {
            timers.delete(key)
            if (reduced) {
              setDeparting((prev) => prev.filter((d) => d.boxIdx !== item.boxIdx))
            } else {
              setDeparting((prev) =>
                prev.map((d) => (d.boxIdx === item.boxIdx ? { ...d, phase: 'exiting' } : d)),
              )
            }
          }, reduced ? BOX_HOLD_REDUCED_MS : BOX_HOLD_MS)
          timers.set(key, timer)
        }
      } else if (item.phase === 'exiting') {
        const key = `exit:${item.boxIdx}`
        if (!timers.has(key)) {
          const timer = setTimeout(() => {
            timers.delete(key)
            setDeparting((prev) => prev.filter((d) => d.boxIdx !== item.boxIdx))
          }, BOX_EXIT_MS)
          timers.set(key, timer)
        }
      }
    }
  }, [departing, pendingIds, state.boxScrews])

  return (
    <section className="boxes" aria-label="상자">
      {[0, 1].map((slotIdx) => {
        const activeId = slots[slotIdx]
        const departingInSlot = departing.filter((d) => d.slot === slotIdx)
        const hasHolding = departingInSlot.some((d) => d.phase === 'hold')
        const hasExiting = departingInSlot.some((d) => d.phase === 'exiting')
        const activeCls = hasHolding
          ? 'box box-waiting'
          : hasExiting
            ? 'box box-entering'
            : 'box'

        return (
          <div key={slotIdx} className="box-slot">
            {activeId !== null && (
              <BoxCard
                key={`active-${activeId}`}
                boxIdx={activeId}
                color={state.def.boxes[activeId]}
                screws={state.boxScrews[activeId]}
                pendingIds={pendingIds}
                className={activeCls}
              />
            )}
            {departingInSlot.map((d) => {
              const screws = state.boxScrews[d.boxIdx] ?? []
              const dHasPending = screws.some((id) => pendingIds?.has(id))
              const depCls =
                d.phase === 'exiting'
                  ? 'box box-departing box-exiting'
                  : dHasPending
                    ? 'box box-departing'
                    : 'box box-departing box-complete'
              return (
                <BoxCard
                  key={`dep-${d.boxIdx}`}
                  boxIdx={d.boxIdx}
                  color={state.def.boxes[d.boxIdx]}
                  screws={screws}
                  pendingIds={pendingIds}
                  className={depCls}
                  ariaHidden
                />
              )
            })}
          </div>
        )
      })}
    </section>
  )
}

export function Buffer({
  state,
  pendingIds,
  onAddSlot,
}: {
  state: GameState
  pendingIds?: ReadonlySet<number>
  onAddSlot?: () => void
}) {
  return (
    <section className="buffer" aria-label="임시 칸">
      {Array.from({ length: state.cap }, (_, i) => {
        const id = state.buffer[i]
        const filled = id !== undefined && !pendingIds?.has(id)
        return (
          <span
            key={i}
            data-buffer={i}
            className={filled ? 'slot filled' : 'slot'}
            style={filled ? ({ '--c': PALETTE[state.def.screws[id].color] } as React.CSSProperties) : undefined}
          />
        )
      })}
      {onAddSlot && (
        <button className="buffer-add" type="button" aria-label="임시 칸 늘리기" onClick={onAddSlot}>
          <Plus size={20} />
        </button>
      )}
    </section>
  )
}

export function ExtraSlotSheet({
  adReady,
  onWatch,
  onClose,
}: {
  adReady: boolean
  onWatch: () => void
  onClose: () => void
}) {
  const [closing, setClosing] = useState(false)
  const closingRef = useRef(false)
  const doneRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    doneRef.current = false
    closingRef.current = false
    return () => {
      doneRef.current = true
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  const finishClose = () => {
    if (doneRef.current) return
    doneRef.current = true
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    onCloseRef.current()
  }

  const requestClose = () => {
    if (closingRef.current) return
    closingRef.current = true
    if (prefersReducedMotion()) {
      finishClose()
      return
    }
    setClosing(true)
    timerRef.current = setTimeout(finishClose, CLOSE_FALLBACK_MS)
  }

  const handleWatch = () => {
    if (closingRef.current || !adReady) return
    onWatch()
    requestClose()
  }

  const handleSheetAnimationEnd = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (closingRef.current && e.animationName === 'extra-slot-slide-down') {
      finishClose()
    }
  }

  return (
    <div
      className={closing ? 'overlay extra-slot-overlay is-closing' : 'overlay extra-slot-overlay'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="extra-slot-title"
      onClick={closing ? undefined : requestClose}
    >
      <div
        className={closing ? 'sheet extra-slot-sheet is-closing' : 'sheet extra-slot-sheet'}
        onClick={(e) => e.stopPropagation()}
        onAnimationEnd={handleSheetAnimationEnd}
      >
        <div className="sheet-header">
          <h2 id="extra-slot-title">임시 칸을 1칸 늘릴까요?</h2>
          <button className="icon-btn" type="button" aria-label="닫기" disabled={closing} onClick={requestClose}>
            <Close size={20} />
          </button>
        </div>
        <p>광고를 끝까지 보면 임시 칸이 1칸 늘어나요.</p>
        <button className="primary" type="button" disabled={closing || !adReady} onClick={handleWatch}>
          {adReady ? '광고 보고 늘리기' : '광고를 준비하고 있어요'}
        </button>
        <button className="secondary" type="button" disabled={closing} onClick={requestClose}>
          취소
        </button>
      </div>
    </div>
  )
}
