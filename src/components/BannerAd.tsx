import { TossAds } from '@apps-in-toss/web-framework'
import { useEffect, useRef, useState } from 'react'

/**
 * 하단 배너 광고 그룹 ID. 개발·QR 테스트는 테스트 ID를 쓴다.
 * 출시 빌드에는 콘솔에서 발급받은 ID를 VITE_BANNER_AD_GROUP_ID로 넣는다(코드에 적지 않는다).
 */
const TEST_BANNER_AD_GROUP_ID = 'ait-ad-test-banner-id'
const BANNER_AD_GROUP_ID: string = import.meta.env.VITE_BANNER_AD_GROUP_ID || TEST_BANNER_AD_GROUP_ID

let initPromise: Promise<boolean> | null = null

function isBannerAdSupported(): boolean {
  try {
    return TossAds.initialize.isSupported()
  } catch {
    return false
  }
}

function ensureTossAdsInitialized(): Promise<boolean> {
  if (initPromise) return initPromise
  if (!isBannerAdSupported()) {
    initPromise = Promise.resolve(false)
    return initPromise
  }
  initPromise = new Promise<boolean>((resolve) => {
    try {
      TossAds.initialize({
        callbacks: {
          onInitialized: () => resolve(true),
          onInitializationFailed: () => resolve(false),
        },
      })
    } catch {
      resolve(false)
    }
  })
  return initPromise
}

interface Props {
  onVisibleChange?: (visible: boolean) => void
}

export function BannerAd({ onVisibleChange }: Props) {
  const [visible, setVisible] = useState(isBannerAdSupported)
  const slotRef = useRef<HTMLDivElement>(null)
  const onVisibleChangeRef = useRef(onVisibleChange)

  useEffect(() => {
    onVisibleChangeRef.current = onVisibleChange
  }, [onVisibleChange])

  useEffect(() => {
    if (!isBannerAdSupported()) {
      onVisibleChangeRef.current?.(false)
      return
    }

    let cancelled = false
    let attached: { destroy: () => void } | null = null

    const destroyAttached = () => {
      if (!attached) return
      const target = attached
      attached = null
      try {
        target.destroy()
      } catch {
        // 이미 해제되었거나 mock 환경 오류는 무시
      }
    }

    const hide = () => {
      destroyAttached()
      if (!cancelled) {
        setVisible(false)
        onVisibleChangeRef.current?.(false)
      }
    }

    void ensureTossAdsInitialized().then((ok) => {
      if (cancelled) return
      const el = slotRef.current
      if (!ok || !el) {
        hide()
        return
      }
      try {
        if (!TossAds.attachBanner.isSupported()) {
          hide()
          return
        }
        attached = TossAds.attachBanner(BANNER_AD_GROUP_ID, el, {
          theme: 'auto',
          tone: 'blackAndWhite',
          variant: 'expanded',
          callbacks: {
            onNoFill: hide,
            onAdFailedToRender: hide,
          },
        })
      } catch {
        hide()
      }
    })

    return () => {
      cancelled = true
      destroyAttached()
    }
  }, [])

  if (!visible) return null

  return (
    <aside className="banner-dock" aria-label="광고">
      <div ref={slotRef} className="banner-slot" />
    </aside>
  )
}
