import { TossAds } from '@apps-in-toss/web-framework'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { BANNER_AD_ENABLED } from './adConfig.ts'
import { BannerAd } from './components/BannerAd.tsx'
import { Board, ScrewMark, type ScrewOrigin } from './components/Board.tsx'
import { Home } from './components/Home.tsx'
import { Refresh } from './components/icons.tsx'
import { Boxes, Buffer, ExtraSlotSheet } from './components/Tray.tsx'
import { addSlot, createState, isPickable, pick, status } from './game/engine.ts'
import { generateLevel } from './game/generator.ts'
import { PALETTE } from './game/palette.ts'
import type { GameState, LevelDef } from './game/types.ts'
import { notifyOneStoreReady } from './onestore.ts'
import { displayLevel, loadSavedLevel, saveLevel } from './progress.ts'
import { useRewardedAd } from './useRewardedAd.ts'
import { useSafeAreaTop } from './useSafeAreaTop.ts'

const FLIGHT_MS = 420
const SETTLE_BASE_DELAY_MS = 380
const SETTLE_STAGGER_MS = 120
const MAX_LEVEL_CACHE = 2
const MAX_EXTRA_SLOTS = 3
const MAX_BUFFER_SLOTS = 6

type Screen = 'home' | 'game'

interface FlyingScrew {
  key: number
  screwId: number
  color: number
  startX: number
  startY: number
  dx: number
  dy: number
  arcX: number
  arcY: number
  size: number
  delay: number
  waitHidden?: boolean
}

interface PendingSettle {
  batchId: number
  screwId: number
  color: number
  startX: number
  startY: number
  size: number
  boxIdx: number
  slotIdx: number
}

function HomeIcon() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10.5 L12 3 L21 10.5" />
      <path d="M5.5 9.5 V20 H18.5 V9.5" />
    </svg>
  )
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function findBoxSlot(state: GameState, screwId: number): { boxIdx: number; slotIdx: number } | null {
  for (let i = 0; i < state.boxScrews.length; i++) {
    const slot = state.boxScrews[i].indexOf(screwId)
    if (slot !== -1) return { boxIdx: i, slotIdx: slot }
  }
  return null
}

function findTargetRect(next: GameState, screwId: number): DOMRect | null {
  const loc = findBoxSlot(next, screwId)
  if (loc) {
    return document.querySelector(`[data-box="${loc.boxIdx}"][data-slot="${loc.slotIdx}"]`)?.getBoundingClientRect() ?? null
  }
  const buf = next.buffer.indexOf(screwId)
  if (buf !== -1) {
    return document.querySelector(`[data-buffer="${buf}"]`)?.getBoundingClientRect() ?? null
  }
  return null
}

function collectSettledFromBuffer(prev: GameState, next: GameState, pickedId: number, batchId: number): PendingSettle[] {
  const out: PendingSettle[] = []
  for (let i = 0; i < prev.buffer.length; i++) {
    const screwId = prev.buffer[i]
    if (screwId === pickedId) continue
    const loc = findBoxSlot(next, screwId)
    if (!loc) continue
    const rect = document.querySelector(`[data-buffer="${i}"]`)?.getBoundingClientRect()
    if (!rect || rect.width <= 0) continue
    out.push({
      batchId,
      screwId,
      color: prev.def.screws[screwId].color,
      startX: rect.left + rect.width / 2,
      startY: rect.top + rect.height / 2,
      size: rect.width,
      boxIdx: loc.boxIdx,
      slotIdx: loc.slotIdx,
    })
  }
  out.sort((a, b) => a.boxIdx - b.boxIdx || a.slotIdx - b.slotIdx)
  return out
}

function cacheLevel(cache: Map<number, LevelDef>, stage: number, def: LevelDef): void {
  cache.delete(stage)
  cache.set(stage, def)
  while (cache.size > MAX_LEVEL_CACHE) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

function initialBannerVisible(): boolean {
  if (!BANNER_AD_ENABLED) return false
  try {
    return TossAds.initialize.isSupported()
  } catch {
    return false
  }
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [level, setLevel] = useState(loadSavedLevel)
  const [runId, setRunId] = useState(0)
  const [game, setGame] = useState<GameState | null>(null)
  const [flights, setFlights] = useState<FlyingScrew[]>([])
  const [pendingSettles, setPendingSettles] = useState<PendingSettle[]>([])
  const levelCacheRef = useRef(new Map<number, LevelDef>())
  const flightKeyRef = useRef(0)
  const batchKeyRef = useRef(0)
  const flightTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>())
  const rafIdsRef = useRef(new Set<number>())
  const st = useMemo(() => (game ? status(game) : 'playing'), [game])
  const pendingIds = useMemo(() => {
    const set = new Set<number>()
    for (const f of flights) set.add(f.screwId)
    for (const p of pendingSettles) set.add(p.screwId)
    return set
  }, [flights, pendingSettles])
  const showOverlay = screen === 'game' && game !== null && st !== 'playing' && flights.length === 0 && pendingSettles.length === 0
  const [extraSlots, setExtraSlots] = useState(0)
  const [showExtraSlot, setShowExtraSlot] = useState(false)
  const [hasBanner, setHasBanner] = useState(initialBannerVisible)
  const safeTop = useSafeAreaTop()
  const ad = useRewardedAd()
  const adFree = !ad.enabled
  const canOpenExtraSlot = (adFree || ad.supported) && extraSlots < MAX_EXTRA_SLOTS && (game ? game.cap < MAX_BUFFER_SLOTS : true)
  const canWatch = canOpenExtraSlot && ad.ready

  const clearFlights = useCallback(() => {
    flightTimersRef.current.forEach((timer) => clearTimeout(timer))
    flightTimersRef.current.clear()
    rafIdsRef.current.forEach((rafId) => cancelAnimationFrame(rafId))
    rafIdsRef.current.clear()
    setFlights([])
    setPendingSettles([])
  }, [])

  useEffect(() => {
    const timers = flightTimersRef.current
    const rafs = rafIdsRef.current
    return () => {
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
      rafs.forEach((rafId) => cancelAnimationFrame(rafId))
      rafs.clear()
    }
  }, [])

  // 첫 화면(홈)이 뜬 뒤 원스토어 앱에 "게임 준비 끝"을 알린다(원스토어 빌드에서만 동작, 한 번만)
  useEffect(() => {
    if (import.meta.env.MODE === 'onestore') notifyOneStoreReady()
  }, [])

  // 홈에서는 진입할 현재 레벨을, 게임에서는 다음 레벨을 유휴 시간에 프리페치(언마운트·재시작 시 취소)
  useEffect(() => {
    const targetStage = screen === 'home' ? level + 1 : level + 2
    const cache = levelCacheRef.current
    if (cache.has(targetStage)) return

    let cancelled = false
    const prefetch = () => {
      if (cancelled || cache.has(targetStage)) return
      cacheLevel(cache, targetStage, generateLevel(targetStage))
    }

    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(prefetch)
      return () => {
        cancelled = true
        window.cancelIdleCallback(idleId)
      }
    }
    const timer = window.setTimeout(prefetch, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [screen, level, runId])

  const grantSlot = () => {
    setGame((g) => (g ? addSlot(g) : g))
    setExtraSlots((n) => n + 1)
  }

  // 보상은 광고의 보상 획득 이벤트가 올 때만 준다
  const watchForSlot = () => {
    ad.show(grantSlot)
  }

  const requestExtraSlot = () => {
    if (adFree) grantSlot()
    else setShowExtraSlot(true)
  }

  const start = (i: number) => {
    clearFlights()
    setShowExtraSlot(false)
    setRunId((r) => r + 1)
    setLevel(i)
    saveLevel(i)
    const stage = i + 1
    const cache = levelCacheRef.current
    let def = cache.get(stage)
    if (!def) {
      def = generateLevel(stage)
      cacheLevel(cache, stage, def)
    }
    setGame(createState(def))
    setExtraSlots(0)
    setScreen('game')
  }

  const goHome = () => {
    clearFlights()
    setShowExtraSlot(false)
    setScreen('home')
  }

  const scheduleFlight = (flight: FlyingScrew) => {
    setFlights((prev) => [...prev, flight])
    const endTimer = setTimeout(() => {
      flightTimersRef.current.delete(endTimer)
      setFlights((prev) => prev.filter((f) => f.key !== flight.key))
    }, flight.delay + FLIGHT_MS)
    flightTimersRef.current.add(endTimer)
  }

  const onPick = (id: number, origin?: ScrewOrigin) => {
    if (!game || st !== 'playing' || showExtraSlot) return
    const next = pick(game, id)
    if (!next) {
      if (canOpenExtraSlot && isPickable(game, id)) {
        requestExtraSlot()
      }
      return
    }

    if (!prefersReducedMotion()) {
      let pickedFlew = false
      if (origin) {
        const target = findTargetRect(next, id)
        if (target && target.width > 0) {
          pickedFlew = true
          const dx = target.left + target.width / 2 - origin.x
          const dy = target.top + target.height / 2 - origin.y
          scheduleFlight({
            key: ++flightKeyRef.current,
            screwId: id,
            color: game.def.screws[id].color,
            startX: origin.x,
            startY: origin.y,
            dx,
            dy,
            arcX: -Math.sign(dx) * Math.min(Math.abs(dx) * 0.12, 18),
            arcY: dy < 0 ? -34 : -26,
            size: origin.size,
            delay: 0,
          })
        }
      }

      const batchId = ++batchKeyRef.current
      const settled = collectSettledFromBuffer(game, next, id, batchId)
      if (settled.length > 0) {
        const alreadyFlying = new Set(flights.map((f) => f.screwId))
        setPendingSettles((prev) => [...prev, ...settled])
        const baseDelay = pickedFlew ? SETTLE_BASE_DELAY_MS : 0
        const rafId = requestAnimationFrame(() => {
          rafIdsRef.current.delete(rafId)
          let idx = 0
          for (const item of settled) {
            const target = document.querySelector(`[data-box="${item.boxIdx}"][data-slot="${item.slotIdx}"]`)?.getBoundingClientRect()
            if (!target || target.width <= 0) continue
            const dx = target.left + target.width / 2 - item.startX
            const dy = target.top + target.height / 2 - item.startY
            const delay = baseDelay + idx * SETTLE_STAGGER_MS
            idx += 1
            scheduleFlight({
              key: ++flightKeyRef.current,
              screwId: item.screwId,
              color: item.color,
              startX: item.startX,
              startY: item.startY,
              dx,
              dy,
              arcX: -Math.sign(dx) * Math.min(Math.abs(dx) * 0.12, 18),
              arcY: -34,
              size: item.size,
              delay,
              waitHidden: alreadyFlying.has(item.screwId),
            })
          }
          setPendingSettles((prev) => prev.filter((p) => p.batchId !== batchId))
        })
        rafIdsRef.current.add(rafId)
      }
    }

    setGame(next)
  }

  return (
    <div
      className={hasBanner ? 'app has-banner' : 'app'}
      style={{ '--safe-top': `${safeTop}px` } as React.CSSProperties}
    >
      {screen === 'home' || !game ? (
        <Home
          savedLevel={level}
          onStart={() => start(level)}
          onRestartFromBeginning={() => start(0)}
        />
      ) : (
        <main className="game">
          <header className="top">
            <button className="icon-btn" type="button" aria-label="홈으로" onClick={goHome}>
              <HomeIcon />
            </button>
            <h1 className="level">레벨 {displayLevel(level)}</h1>
            <button className="icon-btn" type="button" aria-label="다시 하기" onClick={() => start(level)}>
              <Refresh size={20} />
            </button>
          </header>
          <Boxes key={`boxes-${runId}`} state={game} pendingIds={pendingIds} />
          <Board key={`board-${runId}`} state={game} onPick={onPick} />
          <Buffer
            state={game}
            pendingIds={pendingIds}
            onAddSlot={st === 'playing' && canOpenExtraSlot ? requestExtraSlot : undefined}
          />

      {(flights.length > 0 || pendingSettles.length > 0) && (
        <div className="flight-layer" aria-hidden="true">
          {pendingSettles
            .filter((p) => !flights.some((f) => f.screwId === p.screwId))
            .map((p) => (
              <div
                key={`pending-${p.batchId}-${p.screwId}`}
                className="flying-screw"
                style={{
                  left: `${p.startX}px`,
                  top: `${p.startY}px`,
                  marginLeft: `${-p.size / 2}px`,
                  marginTop: `${-p.size / 2}px`,
                  animation: 'none',
                }}
              >
                <div className="flying-screw-arc" style={{ animation: 'none' }}>
                  <svg width={p.size} height={p.size} viewBox="-15 -15 30 30">
                    <circle r={13} fill={PALETTE[p.color]} stroke="rgba(0,0,0,0.3)" strokeWidth={2} />
                    <ScrewMark color={p.color} />
                  </svg>
                </div>
              </div>
            ))}
          {flights.map((f) => (
            <div
              key={f.key}
              className={f.waitHidden ? 'flying-screw wait-hidden' : 'flying-screw'}
              style={
                {
                  left: `${f.startX}px`,
                  top: `${f.startY}px`,
                  marginLeft: `${-f.size / 2}px`,
                  marginTop: `${-f.size / 2}px`,
                  animationDelay: `${f.delay}ms`,
                  '--dx': `${f.dx}px`,
                  '--dy': `${f.dy}px`,
                  '--arc-x': `${f.arcX}px`,
                  '--arc-y': `${f.arcY}px`,
                } as React.CSSProperties
              }
            >
              <div className="flying-screw-arc" style={{ animationDelay: `${f.delay}ms` }}>
                <svg width={f.size} height={f.size} viewBox="-15 -15 30 30">
                  <circle r={13} fill={PALETTE[f.color]} stroke="rgba(0,0,0,0.3)" strokeWidth={2} />
                  <ScrewMark color={f.color} />
                </svg>
              </div>
            </div>
          ))}
        </div>
      )}

      {!adFree && showExtraSlot && !showOverlay && st === 'playing' && (
        <ExtraSlotSheet
          adReady={ad.ready}
          onWatch={watchForSlot}
          onClose={() => setShowExtraSlot(false)}
        />
      )}

      {showOverlay && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="sheet">
            <h2>{st === 'won' ? '클리어했어요' : '더 둘 곳이 없어요'}</h2>
            <p>{st === 'won' ? '나사를 모두 뽑았어요.' : '임시 칸이 가득 찼어요. 다시 도전해 보세요.'}</p>
            {st === 'won' ? (
              <button className="primary" type="button" onClick={() => start(level + 1)}>
                다음 레벨
              </button>
            ) : (
              <>
                {canWatch && (
                  <button className="primary" type="button" onClick={watchForSlot}>
                    광고 보고 이어하기
                  </button>
                )}
                <button
                  className={canWatch ? 'secondary' : 'primary'}
                  type="button"
                  onClick={() => start(level)}
                >
                  다시 하기
                </button>
              </>
            )}
          </div>
        </div>
      )}
        </main>
      )}
      <BannerAd onVisibleChange={setHasBanner} />
    </div>
  )
}

export default App
