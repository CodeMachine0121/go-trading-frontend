import type { WalkForwardSelectionMetric } from '~/domain/models/vo/walk-forward-selection-metric-vo'

/**
 * DTO：使用者在參數掃描底下填的滾動驗證，原字串。
 *
 * 開關也在裡面：關掉再打開，填過的兩段長度還在——使用者本來就沒有改過它們。
 * 兩段長度留字串，與掃描軸同一個理由：「要是正整數天」要在驗證那一刻才說，不是在打字的那一刻。
 */
export class WalkForwardValidationDto {
  constructor(
    public readonly enabled: boolean,
    public readonly tuningStretchDays: string,
    public readonly validationStretchDays: string,
    public readonly selectionMetric: WalkForwardSelectionMetric,
  ) {}
}
