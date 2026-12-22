import type { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { WalkForwardValidationResultDomain } from '~/domain/models/domains/walk-forward-validation-result-domain'

/**
 * Entity：滾動驗證的一個窗格，原樣——調參段與驗證段的起訖、挑中的那一格每一軸的值（沒挑到是空的）、
 * 調參段上那一格的選優數字、兩段成績單（沒有是 `null`）、有沒有可選的旋鈕值、失敗的原因（沒失敗是空字串）。
 *
 * 成績單只留純量欄位，與參數掃描的格子同一個讀法。
 */
export class WalkForwardValidationWindow {
  constructor(
    public readonly tuningStartTime: Date,
    public readonly tuningEndTime: Date,
    public readonly validationStartTime: Date,
    public readonly validationEndTime: Date,
    public readonly chosenValues: readonly string[],
    public readonly tuningSelectionFigure: number | null,
    public readonly tuningSummary: Readonly<Record<string, number | string | null>> | null,
    public readonly validationSummary: Readonly<Record<string, number | string | null>> | null,
    public readonly noSelectableValues: boolean,
    public readonly failureReason: string,
  ) {}
}

/** Entity：一次完成的滾動驗證交回來的結果，原樣。兩個總結數字由交易服務算好，算不出來是 `null`。 */
export class WalkForwardValidationResult {
  constructor(
    public readonly selectionMetric: string,
    public readonly axes: readonly ParameterSweepAxis[],
    public readonly windows: readonly WalkForwardValidationWindow[],
    public readonly combinedValidationReturnRate: number | null,
    public readonly walkForwardEfficiency: number | null,
  ) {}

  toDomain(): WalkForwardValidationResultDomain {
    return new WalkForwardValidationResultDomain(this)
  }
}
