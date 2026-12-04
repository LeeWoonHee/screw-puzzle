import { useState } from 'react'
import { effectivePlank, hangOf, isPickable, plankAlive, type HangInfo } from '../game/engine.ts'
import { pointInPlank } from '../game/geometry.ts'
import { BOARD_H, BOARD_W } from '../game/levels.ts'
import { PALETTE } from '../game/palette.ts'
import type { GameState, Plank, Screw } from '../game/types.ts'

export interface ScrewOrigin {
  x: number
  y: number
  size: number
}

interface Props {
  state: GameState
  onPick: (screwId: number, origin?: ScrewOrigin) => void
}

const WOODS = ['#d9b382', '#cfa56f', '#c49a63', '#b98d57']
const LEGACY_STROKE = '#8a6a3f'
const LEGACY_HINT = '#6b4f2b'
const PLANK_TONES = [
  { fill: '#d6c7b2', stroke: '#93836d', hint: '#6b5c48' }, // 밝은 오크
  { fill: '#c6ad8f', stroke: '#876f53', hint: '#5f4b34' }, // 꿀색
  { fill: '#a5886c', stroke: '#6d5540', hint: '#4a3828' }, // 호두색
  { fill: '#7a6354', stroke: '#4d3c32', hint: '#e8dfd5' }, // 짙은 갈색
  { fill: '#9c938a', stroke: '#655e57', hint: '#453f3a' }, // 회갈색
  { fill: '#9d7468', stroke: '#68473e', hint: '#472e27' }, // 붉은 갈색
] as const
const COLOR_NAMES = ['빨강', '파랑', '초록', '노랑', '보라', '분홍']
const EMPTY_SET = new Set<number>()

function plankStyle(p: Plank): { fill: string; stroke: string; hint: string; rx: number } {
  const tone = p.tone === undefined ? null : PLANK_TONES[((p.tone % PLANK_TONES.length) + PLANK_TONES.length) % PLANK_TONES.length]
  const fill = tone ? tone.fill : WOODS[p.z % WOODS.length]
  const stroke = tone ? tone.stroke : LEGACY_STROKE
  const hint = tone ? tone.hint : LEGACY_HINT
  const rx =
    p.cap === undefined
      ? 10
      : p.cap === 1
        ? 3
        : p.cap === 2
          ? 4
          : Math.min(10, Math.round(p.h * 0.25))
  return { fill, stroke, hint, rx }
}

function PlankGrain({ w, h, grain, stroke }: { w: number; h: number; grain?: number; stroke: string }) {
  const hw = w / 2
  const hh = h / 2
  if (grain === undefined) {
    return (
      <>
        <line x1={-hw + 14} x2={hw - 14} y1={-6} y2={-6} stroke={stroke} strokeOpacity={0.25} strokeWidth={2} />
        <line x1={-hw + 30} x2={hw - 30} y1={8} y2={8} stroke={stroke} strokeOpacity={0.2} strokeWidth={2} />
      </>
    )
  }
  switch (grain % 4) {
    case 0:
      return (
        <>
          <line x1={-hw + 14} x2={hw - 14} y1={-hh * 0.32} y2={-hh * 0.32} stroke={stroke} strokeOpacity={0.26} strokeWidth={2} />
          <line x1={-hw + 26} x2={hw - 26} y1={hh * 0.38} y2={hh * 0.38} stroke={stroke} strokeOpacity={0.22} strokeWidth={2} />
        </>
      )
    case 1:
      return (
        <>
          <line x1={-hw + 14} x2={hw - 18} y1={-hh * 0.46} y2={-hh * 0.46} stroke={stroke} strokeOpacity={0.25} strokeWidth={1.3} />
          <line x1={-hw + 22} x2={hw - 14} y1={0} y2={0} stroke={stroke} strokeOpacity={0.2} strokeWidth={1.3} />
          <line x1={-hw + 16} x2={hw - 24} y1={hh * 0.46} y2={hh * 0.46} stroke={stroke} strokeOpacity={0.25} strokeWidth={1.3} />
        </>
      )
    case 2:
      return (
        <>
          <path
            d={`M${-hw + 14} ${-hh * 0.28} Q0 ${-hh * 0.62} ${hw - 14} ${-hh * 0.22}`}
            fill="none"
            stroke={stroke}
            strokeOpacity={0.26}
            strokeWidth={1.6}
          />
          <path
            d={`M${-hw + 20} ${hh * 0.32} Q0 ${hh * 0.04} ${hw - 20} ${hh * 0.38}`}
            fill="none"
            stroke={stroke}
            strokeOpacity={0.22}
            strokeWidth={1.6}
          />
        </>
      )
    default: {
      const knotX = Math.max(18, Math.min(hw - 26, hw * 0.38))
      return (
        <>
          <line x1={-hw + 16} x2={hw - 16} y1={hh * 0.26} y2={hh * 0.26} stroke={stroke} strokeOpacity={0.22} strokeWidth={1.6} />
          <ellipse cx={-knotX} cy={-hh * 0.28} rx={6.5} ry={Math.min(3.2, hh * 0.16)} fill="none" stroke={stroke} strokeOpacity={0.3} strokeWidth={1.4} />
          <ellipse cx={knotX} cy={-hh * 0.18} rx={4.5} ry={Math.min(2.4, hh * 0.12)} fill="none" stroke={stroke} strokeOpacity={0.26} strokeWidth={1.3} />
        </>
      )
    }
  }
}

function PlankCaps({ w, h, cap }: { w: number; h: number; cap?: number }) {
  if (cap !== 2) return null
  const hw = w / 2
  const hh = h / 2
  const bandW = 8
  const bandH = Math.max(8, h - 4)
  const rivetY = Math.max(4, hh * 0.48)
  return (
    <>
      <rect x={-hw + 2} y={-bandH / 2} width={bandW} height={bandH} rx={2} fill="#6e7785" fillOpacity={0.42} />
      <rect x={hw - bandW - 2} y={-bandH / 2} width={bandW} height={bandH} rx={2} fill="#6e7785" fillOpacity={0.42} />
      <circle cx={-hw + 2 + bandW / 2} cy={-rivetY} r={1.3} fill="#eef1f5" fillOpacity={0.7} />
      <circle cx={-hw + 2 + bandW / 2} cy={rivetY} r={1.3} fill="#eef1f5" fillOpacity={0.7} />
      <circle cx={hw - 2 - bandW / 2} cy={-rivetY} r={1.3} fill="#eef1f5" fillOpacity={0.7} />
      <circle cx={hw - 2 - bandW / 2} cy={rivetY} r={1.3} fill="#eef1f5" fillOpacity={0.7} />
    </>
  )
}

export function ScrewMark({ color }: { color: number }) {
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
  const [fallenHangs, setFallenHangs] = useState<Map<number, HangInfo>>(() => new Map())
  const [initialHung] = useState<ReadonlySet<number>>(() => {
    const set = new Set<number>()
    for (const p of state.def.planks) {
      if (hangOf(state, p.id)) set.add(p.id)
    }
    return set
  })
  const { planks, screws } = state.def
  const ordered = planks.slice().sort((a, b) => a.z - b.z)

  const hiddenByPlank = new Map<number, Set<number>>()
  for (const p of planks) {
    if (!plankAlive(state, p.id)) continue
    const eff = effectivePlank(state, p)
    for (const sc of screws) {
      if (state.removed[sc.id]) continue
      const own = planks[sc.plank]
      if (p.z > own.z && pointInPlank(eff, sc.x, sc.y)) {
        let set = hiddenByPlank.get(p.id)
        if (!set) {
          set = new Set()
          hiddenByPlank.set(p.id, set)
        }
        set.add(sc.id)
      }
    }
  }

  const hangByPlank = new Map<number, HangInfo>()
  for (const p of planks) {
    const hang = hangOf(state, p.id)
    if (hang) hangByPlank.set(p.id, hang)
  }

  const peekingPlank = peeking?.def === state.def ? peeking.plankId : null
  const activePeek = peekingPlank !== null && hiddenByPlank.has(peekingPlank) ? peekingPlank : null
  const revealed = activePeek !== null ? (hiddenByPlank.get(activePeek) ?? EMPTY_SET) : EMPTY_SET
  const stopPeek = () => setPeeking(null)

  const handlePick = (sc: Screw, el: SVGCircleElement) => {
    const currentHang = hangByPlank.get(sc.plank)
    if (currentHang) {
      setFallenHangs((prev) => {
        const next = new Map(prev)
        next.set(sc.plank, currentHang)
        return next
      })
    }
    const rect = el.getBoundingClientRect()
    const origin: ScrewOrigin | undefined =
      rect.width > 0
        ? {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            size: Math.max(22, (rect.width * 13) / 22),
          }
        : undefined
    onPick(sc.id, origin)
  }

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
        const hang = alive ? hangByPlank.get(p.id) : fallenHangs.get(p.id)
        const style = plankStyle(p)
        const plankCls = !alive
          ? 'plank fallen'
          : isPeeking
            ? 'plank peekable peeking'
            : hasHidden
              ? 'plank peekable'
              : 'plank'
        const hangCls = hang ? (alive && !initialHung.has(p.id) ? 'plank-hang' : 'plank-hung') : undefined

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
            <g transform={hang ? `translate(${hang.x} ${hang.y})` : undefined}>
              <g
                className={hangCls}
                style={hang ? ({ '--hang-deg': `${hang.deg}deg` } as React.CSSProperties) : undefined}
              >
                <g transform={hang ? `translate(${-hang.x} ${-hang.y})` : undefined}>
                  <g transform={`translate(${p.cx} ${p.cy}) rotate(${p.rot})`}>
                    <rect
                      x={-p.w / 2}
                      y={-p.h / 2}
                      width={p.w}
                      height={p.h}
                      rx={style.rx}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth={2}
                    />
                    <PlankGrain w={p.w} h={p.h} grain={p.grain} stroke={style.stroke} />
                    <PlankCaps w={p.w} h={p.h} cap={p.cap} />
                    {hasHidden && (
                      <rect
                        x={-p.w / 2 + 4}
                        y={-p.h / 2 + 4}
                        width={p.w - 8}
                        height={p.h - 8}
                        rx={Math.max(2, style.rx - 3)}
                        fill="none"
                        stroke={style.hint}
                        strokeOpacity={0.38}
                        strokeWidth={1.2}
                        strokeDasharray="4 4"
                      />
                    )}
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
        const cls = gone
          ? 'screw gone'
          : free
            ? 'screw free'
            : showCovered
              ? 'screw covered revealed'
              : 'screw covered'
        const colorName = COLOR_NAMES[sc.color] ?? `색 ${sc.color + 1}`

        return (
          <g key={sc.id} className={cls} transform={`translate(${sc.x} ${sc.y})`}>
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
                onClick={(e) => handlePick(sc, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    handlePick(sc, e.currentTarget)
                  }
                }}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}
