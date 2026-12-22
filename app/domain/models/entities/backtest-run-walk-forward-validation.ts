/**
 * Entity：一筆輪次是滾動驗證時，它怎麼切、切出幾個窗格，以及完成後的兩個總結數字（沒完成或算不出來是 `null`）。
 * 列表上就讀得到，不必點開。
 */
export class BacktestRunWalkForwardValidation {
  constructor(
    public readonly tuningStretchDays: number,
    public readonly validationStretchDays: number,
    public readonly selectionMetric: string,
    public readonly windowCount: number,
    public readonly walkForwardEfficiency: number | null,
    public readonly combinedValidationReturnRate: number | null,
  ) {}
}
