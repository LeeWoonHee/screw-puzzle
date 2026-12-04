export interface Plank {
  id: number
  cx: number
  cy: number
  w: number
  h: number
  /** 도(degree). 0이면 가로 */
  rot: number
  /** 클수록 위에 놓인다 */
  z: number
}

export interface Screw {
  id: number
  plank: number
  x: number
  y: number
  color: number
}

export interface LevelDef {
  planks: Plank[]
  screws: Screw[]
  /** 상자 대기열. 앞에서부터 최대 2개가 열려 있다 */
  boxes: number[]
  bufferSize: number
}

export interface GameState {
  def: LevelDef
  removed: boolean[]
  /** 임시 칸에 들어 있는 나사 id */
  buffer: number[]
  /** boxes[i]에 담긴 나사 id */
  boxScrews: number[][]
  cap: number
}

export type Status = 'playing' | 'won' | 'lost'
