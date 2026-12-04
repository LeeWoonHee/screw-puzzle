import { loadFullScreenAd, showFullScreenAd } from '@apps-in-toss/web-framework'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 보상형 광고 그룹 ID. 개발·QR 테스트는 테스트 ID를 쓴다.
 * 출시 빌드에는 콘솔에서 발급받은 ID를 VITE_REWARDED_AD_GROUP_ID로 넣는다(코드에 적지 않는다).
 */
const TEST_AD_GROUP_ID = 'ait-ad-test-rewarded-id'
const AD_GROUP_ID: string = import.meta.env.VITE_REWARDED_AD_GROUP_ID || TEST_AD_GROUP_ID

function checkAdSupported(): boolean {
  try {
    return loadFullScreenAd.isSupported() && showFullScreenAd.isSupported()
  } catch {
    return false
  }
}

/** 광고를 미리 불러 두고, 끝까지 시청해 보상 이벤트가 오면 onReward를 한 번 부른다 */
export function useRewardedAd() {
  const [supported] = useState(checkAdSupported)
  const [ready, setReady] = useState(false)
  const unregisters = useRef(new Set<() => void>())
  const alive = useRef(true)

  const load = useCallback(() => {
    if (!alive.current || !supported) return
    let off: (() => void) | undefined
    let finished = false
    const cleanup = () => {
      if (finished) return
      finished = true
      if (off) {
        unregisters.current.delete(off)
        off()
        off = undefined
      }
    }
    try {
      const unregister = loadFullScreenAd({
        options: { adGroupId: AD_GROUP_ID },
        onEvent: (event) => {
          if (event.type === 'loaded') {
            cleanup()
            if (alive.current) setReady(true)
          }
        },
        onError: () => {
          cleanup()
          if (alive.current) setReady(false)
        },
      })
      if (finished) unregister()
      else {
        off = unregister
        unregisters.current.add(unregister)
      }
    } catch {
      cleanup()
      // 광고를 못 불러오면 ready는 false로 남아 버튼이 비활성화된다
    }
  }, [supported])

  useEffect(() => {
    alive.current = true
    const registered = unregisters.current
    load()
    return () => {
      alive.current = false
      registered.forEach((off) => off())
      registered.clear()
    }
  }, [load])

  const show = useCallback(
    (onReward: () => void) => {
      if (!ready) return
      setReady(false)
      let granted = false
      let off: (() => void) | undefined
      let finished = false
      const cleanup = () => {
        if (finished) return
        finished = true
        if (off) {
          unregisters.current.delete(off)
          off()
          off = undefined
        }
      }
      const reloadOnce = (() => {
        let done = false
        return () => {
          cleanup()
          if (!done) {
            done = true
            load()
          }
        }
      })()
      try {
        const unregister = showFullScreenAd({
          options: { adGroupId: AD_GROUP_ID },
          onEvent: (event) => {
            if (event.type === 'userEarnedReward' && !granted) {
              granted = true
              onReward()
            } else if (event.type === 'dismissed' || event.type === 'failedToShow') {
              reloadOnce()
            }
          },
          onError: reloadOnce,
        })
        if (finished) unregister()
        else {
          off = unregister
          unregisters.current.add(unregister)
        }
      } catch {
        reloadOnce()
      }
    },
    [ready, load],
  )

  return { supported, ready, show }
}
