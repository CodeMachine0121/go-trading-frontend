/**
 * VO：滾動驗證在每一個窗格的調參段上挑格子時看的數字，沿用交易服務的詞。
 *
 * `totalReturnRate` 是預設（挑最高）；`maximumDrawdown` 挑最低；`winRate` 挑最高。
 * 怎麼挑由交易服務決定，這一側只負責讓使用者選哪一個。
 */
export type WalkForwardSelectionMetric = 'totalReturnRate' | 'maximumDrawdown' | 'winRate'

export const WALK_FORWARD_SELECTION_METRICS: readonly WalkForwardSelectionMetric[] = [
  'totalReturnRate',
  'maximumDrawdown',
  'winRate',
]
