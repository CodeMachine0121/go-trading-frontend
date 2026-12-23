/** DTO：填投資組合時的即時說明。 */
export class BacktestPortfolioOverviewDto {
  constructor(
    /** 權重合計，已經帶著百分比符號。 */
    public readonly totalWeightText: string,
    /** 合計在交易服務收得下的範圍內。 */
    public readonly weightsAreBalanced: boolean,
    /** 還放得下另一個標的。 */
    public readonly canAddSymbol: boolean,
  ) {}
}
