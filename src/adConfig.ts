// 앱인토스 콘솔에서 발급받은 출시용 광고 그룹 ID (비밀값이 아니므로 코드 상수로 관리)
export const REWARDED_AD_GROUP_ID = 'ait.v2.live.7f724f4845b24270'
export const BANNER_AD_GROUP_ID = 'ait.v2.live.daec8c0473b34879'

const AD_GROUP_ID_PATTERN = /^ait\.v\d+\.live\.[0-9a-f]{16}$/

export function isValidAdGroupId(id: unknown): id is string {
  return typeof id === 'string' && AD_GROUP_ID_PATTERN.test(id)
}

export const REWARDED_AD_ENABLED = isValidAdGroupId(REWARDED_AD_GROUP_ID)
export const BANNER_AD_ENABLED = isValidAdGroupId(BANNER_AD_GROUP_ID)
