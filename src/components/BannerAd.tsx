import { TossAds } from '@apps-in-toss/web-framework'
import { useEffect, useRef, useState } from 'react'
import { BANNER_AD_ENABLED, BANNER_AD_GROUP_ID } from '../adConfig.ts'

let initPromise: Promise<boolean> | null = null

function isBannerAdSupported(): boolean {
  if (!BANNER_AD_ENABLED) return false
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
