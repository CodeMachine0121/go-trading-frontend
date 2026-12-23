import type Decimal from 'decimal.js'
import type { DcaBaselineComparison } from '~/domain/models/entities/backtest-dca-report'
import { BacktestPortfolioReportDomain } from '~/domain/models/domains/backtest-portfolio-report-domain'

/** Entity：投資組合裡一個標的自己的那一份，只留一列看得到的那幾格。 */
export class PortfolioSymbolResult {
  constructor(
    public readonly symbol: string,
    /** 比例：0.5 是 50%。 */
    public readonly weight: Decimal,
    public readonly finalEquity: Decimal,
    public readonly totalReturnRate: number,
    public readonly maximumDrawdown: number,
    public readonly tradeCount: number,
    /** 定期定額累積才有。 */
    public readonly baselineComparison: DcaBaselineComparison | null,
  ) {}
}

/** Entity：投資組合的成績單多出的那一塊，原樣。 */
export class BacktestPortfolioReport {
  constructor(
    /** 所有標的合起來開了幾次倉（累積時是買了幾次）。 */
    public readonly totalTradeCount: number,
    /** 相關係數矩陣兩邊的順序。 */
    public readonly symbols: readonly string[],
    /** 量不出來的那一格是 `null`，不是零。 */
    public readonly correlationMatrix: readonly (readonly (number | null)[])[],
    public readonly symbolResults: readonly PortfolioSymbolResult[],
  ) {}

  toDomain(): BacktestPortfolioReportDomain {
    return new BacktestPortfolioReportDomain(this)
  }
}
