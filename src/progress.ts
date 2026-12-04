export const LEVEL_STORAGE_KEY = 'screw-puzzle:level'
export const MAX_SAVED_LEVEL = 100_000

/** 저장된 레벨 번호(0부터인 인덱스)를 안전하게 파싱한다. 유효하지 않으면 0 */
export function parseSavedLevel(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_SAVED_LEVEL) return 0
  return parsed
}

/** 저장값(0부터)을 화면 표시 레벨(1부터)로 변환한다 */
export function displayLevel(savedLevel: number): number {
  const safe = Number.isFinite(savedLevel) ? Math.max(0, Math.floor(savedLevel)) : 0
  return safe + 1
}

/** 이어할 수 있는 저장 진행(레벨 2 이상, 즉 저장값 > 0)이 있는지 여부 */
export function hasSavedProgress(savedLevel: number): boolean {
  return Number.isFinite(savedLevel) && Math.floor(savedLevel) > 0
}

/** 홈 주 버튼 문구: 저장 진행이 없으면 "시작하기", 있으면 "이어하기 · 레벨 N" */
export function homeStartLabel(savedLevel: number): string {
  return hasSavedProgress(savedLevel) ? `이어하기 · 레벨 ${displayLevel(savedLevel)}` : '시작하기'
}

export function loadSavedLevel(): number {
  try {
    return parseSavedLevel(window.localStorage.getItem(LEVEL_STORAGE_KEY))
  } catch {
    return 0
  }
}

export function saveLevel(level: number): void {
  try {
    window.localStorage.setItem(LEVEL_STORAGE_KEY, String(level))
  } catch {
    // 스토리지 접근 불가 환경에서는 무시
  }
}
