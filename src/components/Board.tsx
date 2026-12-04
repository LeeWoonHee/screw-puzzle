import { useState } from 'react'
import { isPickable, plankAlive } from '../game/engine.ts'
import { pointInPlank } from '../game/geometry.ts'
import { BOARD_H, BOARD_W } from '../game/levels.ts'
import { PALETTE } from '../game/palette.ts'
import type { GameState } from '../game/types.ts'

interface Props {
  state: GameState
  onPick: (screwId: number) => void
}

const WOODS = ['#d9b382', '#cfa56f', '#c49a63', '#b98d57']
const COLOR_NAMES = ['빨강', '파랑', '초록', '노랑', '보라', '분홍']
const EMPTY_SET = new Set<number>()

function isDiagonal(rot: number): boolean {
  const norm = ((rot % 180) + 180) % 180
  return norm !== 0 && norm !== 90
}

function ScrewMark({ color }: { color: number }) {
  const props = {
    fill: 'none',
    stroke: '#fff',
    strokeOpacity: 0.9,
    strokeWidth: 2.2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  switch (color % 6) {
    case 0:
      return <path d="M-5 0H5M0 -5V5" {...props} />
    case 1:
      return <path d="M-5.5 0H5.5" {...props} />
    case 2:
      return <path d="M0 -5.2L5 3.8H-5Z" {...props} />
    case 3:
      return <rect x={-4} y={-4} width={8} height={8} rx={1} {...props} />
    case 4:
      return <path d="M0 -5.2L5.2 0L0 5.2L-5.2 0Z" {...props} />
    default:
      return <circle r={4.2} {...props} />
  }
}

export function Board({ state, onPick }: Props) {
  const [peeking, setPeeking] = useState<{ def: GameState['def']; plankId: number } | null>(null)
  const { planks, screws } = state.def
  const ordered = planks.slice().sort((a, b) => a.z - b.z)

  const hiddenByPlank = new Map<number, Set<number>>()
  for (const p of planks) {
    if (!plankAlive(state, p.id)) continue
    for (const sc of screws) {
      if (state.removed[sc.id]) continue
      const own = planks[sc.plank]
      if (p.z > own.z && pointInPlank(p, sc.x, sc.y)) {
        let set = hiddenByPlank.get(p.id)
        if (!set) {
          set = new Set()
          hiddenByPlank.set(p.id, set)
        }
        set.add(sc.id)
      }
    }
  }

  const swingByPlank = new Map<number, { x: number; y: number; delay: string }>()
  for (const p of planks) {
    if (!isDiagonal(p.rot)) continue
    const remaining = screws.filter((sc) => sc.plank === p.id && !state.removed[sc.id])
    if (remaining.length === 0) continue
    const upper = remaining.filter((sc) => sc.y < p.cy - 1)
    if (upper.length === 0) continue
    upper.sort((a, b) => a.y - b.y)
    swingByPlank.set(p.id, {
      x: upper[0].x,
      y: upper[0].y,
      delay: `${(p.id % 3) * 0.6}s`,
    })
  }

  const peekingPlank = peeking?.def === state.def ? peeking.plankId : null
  const activePeek = peekingPlank !== null && hiddenByPlank.has(peekingPlank) ? peekingPlank : null
  const revealed = activePeek !== null ? (hiddenByPlank.get(activePeek) ?? EMPTY_SET) : EMPTY_SET
  const stopPeek = () => setPeeking(null)

  return (
    <svg
      className="board"
      viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
      role="group"
      aria-label="나사 퍼즐 판"
      onPointerUp={stopPeek}
      onPointerCancel={stopPeek}
      onPointerLeave={stopPeek}
    >
      {ordered.map((p) => {
        const alive = plankAlive(state, p.id)
        const hasHidden = alive && hiddenByPlank.has(p.id)
        const isPeeking = activePeek === p.id
        const swing = alive ? swingByPlank.get(p.id) : undefined
        const plankCls = !alive
          ? 'plank fallen'
          : isPeeking
            ? 'plank peekable peeking'
            : hasHidden
              ? 'plank peekable'
              : 'plank'

        return (
          <g
            key={p.id}
            className={plankCls}
            aria-label={hasHidden ? '누르고 있으면 가려진 나사 보기' : undefined}
            onPointerDown={hasHidden ? () => setPeeking({ def: state.def, plankId: p.id }) : undefined}
            onPointerUp={hasHidden ? stopPeek : undefined}
            onPointerCancel={hasHidden ? stopPeek : undefined}
            onPointerLeave={hasHidden ? stopPeek : undefined}
            onContextMenu={hasHidden ? (e) => e.preventDefault() : undefined}
          >
            <g transform={swing ? `translate(${swing.x} ${swing.y})` : undefined}>
              <g
                className={swing ? 'swing-arm' : undefined}
                style={swing ? { animationDelay: swing.delay } : undefined}
              >
                <g transform={swing ? `translate(${-swing.x} ${-swing.y})` : undefined}>
                  <g transform={`translate(${p.cx} ${p.cy}) rotate(${p.rot})`}>
                    <rect
                      x={-p.w / 2}
                      y={-p.h / 2}
                      width={p.w}
                      height={p.h}
                      rx={10}
                      fill={WOODS[p.z % WOODS.length]}
                      stroke="#8a6a3f"
                      strokeWidth={2}
                    />
                    {hasHidden && (
                      <rect
                        x={-p.w / 2 + 4}
                        y={-p.h / 2 + 4}
                        width={p.w - 8}
                        height={p.h - 8}
                        rx={7}
                        fill="none"
                        stroke="#6b4f2b"
                        strokeOpacity={0.35}
                        strokeWidth={1.2}
                        strokeDasharray="4 4"
                      />
                    )}
                    <line x1={-p.w / 2 + 14} x2={p.w / 2 - 14} y1={-6} y2={-6} stroke="#8a6a3f" strokeOpacity={0.25} strokeWidth={2} />
                    <line x1={-p.w / 2 + 30} x2={p.w / 2 - 30} y1={8} y2={8} stroke="#8a6a3f" strokeOpacity={0.2} strokeWidth={2} />
                  </g>
                </g>
              </g>
            </g>
          </g>
        )
      })}
      {screws.map((sc) => {
        const gone = state.removed[sc.id]
        const free = !gone && isPickable(state, sc.id)
        const showCovered = !gone && !free && revealed.has(sc.id)
        const swing = !gone ? swingByPlank.get(sc.plank) : undefined
        const cls = gone
          ? 'screw gone'
          : free
            ? 'screw free'
            : showCovered
              ? 'screw covered revealed'
              : 'screw covered'
        const colorName = COLOR_NAMES[sc.color] ?? `색 ${sc.color + 1}`

        return (
          <g key={sc.id} transform={swing ? `translate(${swing.x} ${swing.y})` : undefined}>
            <g
              className={swing ? 'swing-arm' : undefined}
              style={swing ? { animationDelay: swing.delay } : undefined}
            >
              <g transform={swing ? `translate(${-swing.x} ${-swing.y})` : undefined}>
                <g className={cls} transform={`translate(${sc.x} ${sc.y})`}>
                  <g className="screw-head">
                    <circle r={13} fill={PALETTE[sc.color]} stroke="rgba(0,0,0,0.3)" strokeWidth={2} />
                    <ScrewMark color={sc.color} />
                  </g>
                  {free && (
                    <circle
                      className="screw-hit"
                      r={22}
                      fill="transparent"
                      tabIndex={0}
                      role="button"
                      aria-label={`${colorName} 나사 뽑기`}
                      onClick={() => onPick(sc.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onPick(sc.id)
                        }
                      }}
                    />
                  )}
                </g>
              </g>
            </g>
          </g>
        )
      })}
    </svg>
  )
}
