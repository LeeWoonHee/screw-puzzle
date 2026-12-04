import { useState } from 'react'
import { GAME_SUBTITLE, GAME_TITLE_EN, GAME_TITLE_KO } from '../appInfo.ts'
import { PALETTE } from '../game/palette.ts'
import { displayLevel, hasSavedProgress, homeStartLabel } from '../progress.ts'
import { ScrewMark } from './Board.tsx'
import { Close } from './icons.tsx'

interface Props {
  savedLevel: number
  onStart: () => void
  onRestartFromBeginning: () => void
}

function HeroIllustration() {
  return (
    <svg
      className="home-hero-svg"
      viewBox="0 0 240 170"
      aria-hidden="true"
      focusable="false"
    >
      {/* 바닥 가로 판자 (밝은 오크) */}
      <g transform="translate(120 56) rotate(-6)">
        <rect x={-96} y={-19} width={192} height={38} rx={10} fill="#d6c7b2" stroke="#93836d" strokeWidth={2} />
        <line x1={-80} x2={80} y1={-6} y2={-6} stroke="#93836d" strokeOpacity={0.26} strokeWidth={2} />
        <line x1={-64} x2={64} y1={7} y2={7} stroke="#93836d" strokeOpacity={0.22} strokeWidth={2} />
      </g>
      {/* 중간 가로 판자 (꿀색) */}
      <g transform="translate(122 114) rotate(5)">
        <rect x={-92} y={-18} width={184} height={36} rx={9} fill="#c6ad8f" stroke="#876f53" strokeWidth={2} />
        <path d="M-74 -5 Q0 -11 74 -4" fill="none" stroke="#876f53" strokeOpacity={0.26} strokeWidth={1.6} />
        <path d="M-66 6 Q0 1 66 7" fill="none" stroke="#876f53" strokeOpacity={0.22} strokeWidth={1.6} />
      </g>
      {/* 앞쪽 대각선 판자 (호두색 — 위쪽 나사를 축으로 살짝 흔들림) */}
      <g transform="translate(154 52)">
        <g className="home-hero-swing">
          <g transform="translate(-154 -52) translate(132 88) rotate(-52)">
            <rect x={-68} y={-17} width={136} height={34} rx={8} fill="#a5886c" stroke="#6d5540" strokeWidth={2} />
            <line x1={-54} x2={54} y1={-5} y2={-5} stroke="#6d5540" strokeOpacity={0.26} strokeWidth={1.5} />
            <line x1={-46} x2={46} y1={6} y2={6} stroke="#6d5540" strokeOpacity={0.22} strokeWidth={1.5} />
          </g>
        </g>
      </g>

      {/* 장식 나사 5개 (게임 팔레트 + ScrewMark 재사용) */}
      <g transform="translate(56 62)">
        <circle r={12} fill={PALETTE[0]} stroke="rgba(25,31,40,0.28)" strokeWidth={2} />
        <ScrewMark color={0} />
      </g>
      <g transform="translate(184 119)">
        <circle r={12} fill={PALETTE[1]} stroke="rgba(25,31,40,0.28)" strokeWidth={2} />
        <ScrewMark color={1} />
      </g>
      <g transform="translate(64 108)">
        <circle r={12} fill={PALETTE[2]} stroke="rgba(25,31,40,0.28)" strokeWidth={2} />
        <ScrewMark color={2} />
      </g>
      <g transform="translate(110 120)">
        <circle r={12} fill={PALETTE[3]} stroke="rgba(25,31,40,0.28)" strokeWidth={2} />
        <ScrewMark color={3} />
      </g>
      <g transform="translate(154 52)">
        <g className="home-hero-spin">
          <circle r={13} fill={PALETTE[4]} stroke="rgba(25,31,40,0.28)" strokeWidth={2} />
          <ScrewMark color={4} />
        </g>
      </g>
    </svg>
  )
}

export function Home({ savedLevel, onStart, onRestartFromBeginning }: Props) {
  const [confirmReset, setConfirmReset] = useState(false)
  const hasProgress = hasSavedProgress(savedLevel)
  const shownLevel = displayLevel(savedLevel)

  return (
    <main className="home">
      <section className="home-hero">
        <HeroIllustration />
        <div className="home-copy">
          <p className="home-en">{GAME_TITLE_EN}</p>
          <h1 className="home-title">{GAME_TITLE_KO}</h1>
          <p className="home-desc">{GAME_SUBTITLE}</p>
        </div>
        {hasProgress && <p className="home-progress">현재 레벨 {shownLevel}</p>}
      </section>

      <div className="home-actions">
        <button className="primary" type="button" onClick={onStart}>
          {homeStartLabel(savedLevel)}
        </button>
        {hasProgress && (
          <button className="secondary" type="button" onClick={() => setConfirmReset(true)}>
            처음부터 시작
          </button>
        )}
      </div>

      {confirmReset && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" onClick={() => setConfirmReset(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h2 id="reset-dialog-title">처음부터 시작할까요?</h2>
              <button className="icon-btn" type="button" aria-label="닫기" onClick={() => setConfirmReset(false)}>
                <Close size={20} />
              </button>
            </div>
            <p>지금까지의 레벨 기록(레벨 {shownLevel})이 사라져요.</p>
            <button
              className="danger"
              type="button"
              onClick={() => {
                setConfirmReset(false)
                onRestartFromBeginning()
              }}
            >
              처음부터 시작
            </button>
            <button className="secondary" type="button" onClick={() => setConfirmReset(false)}>
              취소
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
