import { SafeAreaInsets } from '@apps-in-toss/web-framework'
import { useEffect, useState } from 'react'

function sanitizeTop(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function readSafeAreaTop(): number {
  try {
    return sanitizeTop(SafeAreaInsets.get().top)
  } catch {
    return 0
  }
}

/** 앱인토스 Safe Area 상단 inset(px)을 읽고 변경을 구독한다. 미지원·오류 환경에서는 0 */
export function useSafeAreaTop(): number {
  const [top, setTop] = useState(readSafeAreaTop)

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    try {
      unsubscribe = SafeAreaInsets.subscribe({
        onEvent: (insets) => {
          if (active) setTop(sanitizeTop(insets.top))
        },
      })
    } catch {
      // 미지원·mock 환경에서는 구독을 생략하고 0 유지
    }
    return () => {
      active = false
      try {
        unsubscribe?.()
      } catch {
        // 정리 오류 무시
      }
    }
  }, [])

  return top
}
