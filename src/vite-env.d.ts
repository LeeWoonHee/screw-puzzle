/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 콘솔에서 발급받은 보상형 광고 그룹 ID. 없으면 테스트 ID를 쓴다 */
  readonly VITE_REWARDED_AD_GROUP_ID?: string
  /** 콘솔에서 발급받은 하단 배너 광고 그룹 ID. 없으면 테스트 ID를 쓴다 */
  readonly VITE_BANNER_AD_GROUP_ID?: string
}
