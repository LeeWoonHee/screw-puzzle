import { activeBoxes, BOX_SIZE } from '../game/engine.ts'
import { PALETTE } from '../game/palette.ts'
import type { GameState } from '../game/types.ts'

export function Boxes({ state }: { state: GameState }) {
  const active = activeBoxes(state)
  const waiting = state.def.boxes.filter((_, i) => state.boxScrews[i].length === 0).length - active.filter((i) => state.boxScrews[i].length === 0).length
  return (
    <section className="boxes" aria-label="상자">
      {active.map((i) => (
        <div key={i} className="box" style={{ borderColor: PALETTE[state.def.boxes[i]] }}>
          {Array.from({ length: BOX_SIZE }, (_, k) => (
            <span
              key={k}
              className={k < state.boxScrews[i].length ? 'dot filled' : 'dot'}
              style={{ '--c': PALETTE[state.def.boxes[i]] } as React.CSSProperties}
            />
          ))}
        </div>
      ))}
      <p className="waiting">대기 상자 {Math.max(waiting, 0)}</p>
    </section>
  )
}

export function Buffer({ state }: { state: GameState }) {
  return (
    <section className="buffer" aria-label="임시 칸">
      {Array.from({ length: state.cap }, (_, i) => {
        const id = state.buffer[i]
        return (
          <span
            key={i}
            className={id === undefined ? 'slot' : 'slot filled'}
            style={id === undefined ? undefined : ({ '--c': PALETTE[state.def.screws[id].color] } as React.CSSProperties)}
          />
        )
      })}
    </section>
  )
}
