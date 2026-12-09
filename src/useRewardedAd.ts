import { loadFullScreenAd, showFullScreenAd } from '@apps-in-toss/web-framework'
import { useCallback, useEffect, useRef, useState } from 'react'
import { REWARDED_AD_ENABLED, REWARDED_AD_GROUP_ID } from './adConfig.ts'

function checkAdSupported(): boolean {
  try {
    return loadFullScreenAd.isSupported() && showFullScreenAd.isSupported()
  } catch {
    return false
  }
}

/** 광고를 미리 불러 두고, 끝까지 시청해 보상 이벤트가 오면 onReward를 한 번 부른다 */
export function useRewardedAd() {
  const enabled = REWARDED_AD_ENABLED
  const [supported] = useState(() => enabled && checkAdSupported())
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
        options: { adGroupId: REWARDED_AD_GROUP_ID },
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
          options: { adGroupId: REWARDED_AD_GROUP_ID },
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

  return { enabled, supported, ready, show }
}
