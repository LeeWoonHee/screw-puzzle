import { useMemo, useState } from 'react'
import './App.css'
import { Board } from './components/Board.tsx'
import { Boxes, Buffer } from './components/Tray.tsx'
import { addSlot, createState, pick, status } from './game/engine.ts'
import { LEVELS } from './game/levels.ts'
import { useRewardedAd } from './useRewardedAd.ts'

const LEVEL_STORAGE_KEY = 'screw-puzzle:level'

function loadSavedLevel(): number {
  try {
    const raw = window.localStorage.getItem(LEVEL_STORAGE_KEY)
    if (!raw || !/^\d+$/.test(raw)) return 0
    const parsed = Number.parseInt(raw, 10)
    if (parsed < 0 || parsed >= LEVELS.length) return 0
    return parsed
  } catch {
    return 0
  }
}

function saveLevel(i: number): void {
  try {
    window.localStorage.setItem(LEVEL_STORAGE_KEY, String(i))
  } catch {
    // 스토리지 접근 불가 환경에서는 무시
  }
}

function App() {
  const [level, setLevel] = useState(loadSavedLevel)
  const [game, setGame] = useState(() => createState(LEVELS[level]))
  const st = useMemo(() => status(game), [game])
  const isLast = level === LEVELS.length - 1
  const [slotBought, setSlotBought] = useState(false)
  const ad = useRewardedAd()
  const canWatch = ad.supported && ad.ready && !slotBought

  // 보상은 광고의 보상 획득 이벤트가 올 때만 준다
  const watchForSlot = () =>
    ad.show(() => {
      setGame((g) => addSlot(g))
      setSlotBought(true)
    })

  const start = (i: number) => {
    setLevel(i)
    saveLevel(i)
    setGame(createState(LEVELS[i]))
    setSlotBought(false)
  }
  const onPick = (id: number) => {
    if (st !== 'playing') return
    const next = pick(game, id)
    if (next) setGame(next)
  }

  return (
    <main className="game">
      <header className="top">
        <div className="heading">
          <p className="title">Screw Puzzle · 나사 퍼즐</p>
          <h1 className="level">레벨 {level + 1}</h1>
        </div>
        <button className="ghost" type="button" onClick={() => start(level)}>
          다시 하기
        </button>
      </header>
      <Boxes state={game} />
      <Board state={game} onPick={onPick} />
      <Buffer state={game} />
      {st === 'playing' && !slotBought && ad.supported && (
        <button className="ad" type="button" disabled={!canWatch} onClick={watchForSlot}>
          광고 보고 임시 칸 1개 늘리기
        </button>
      )}

      {st !== 'playing' && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="sheet">
            <h2>{st === 'won' ? (isLast ? '모든 레벨을 깼어요' : '클리어했어요') : '더 둘 곳이 없어요'}</h2>
            <p>{st === 'won' ? '나사를 모두 뽑았어요.' : '임시 칸이 가득 찼어요. 다시 도전해 보세요.'}</p>
            {st === 'won' && !isLast ? (
              <button className="primary" type="button" onClick={() => start(level + 1)}>
                다음 레벨
              </button>
            ) : (
              <>
                {st === 'lost' && canWatch && (
                  <button className="primary" type="button" onClick={watchForSlot}>
                    광고 보고 이어하기
                  </button>
                )}
                <button
                  className={st === 'lost' && canWatch ? 'secondary' : 'primary'}
                  type="button"
                  onClick={() => start(st === 'won' ? 0 : level)}
                >
                  {st === 'won' ? '처음부터 다시' : '다시 하기'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

export default App
