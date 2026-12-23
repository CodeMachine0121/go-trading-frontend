import type Decimal from 'decimal.js'
import { BacktestDcaReportDomain } from '~/domain/models/domains/backtest-dca-report-domain'
import { DcaBaselineComparisonDomain } from '~/domain/models/domains/dca-baseline-comparison-domain'

/** Entity：同樣的入金改在每期第一個交易日全額買進的對照，原樣。`null` 是一次都沒買成，算不出來。 */
export class DcaBaselineComparison {
  constructor(
    public readonly baselineAverageEntryPrice: Decimal | null,
    public readonly strategyAverageEntryPrice: Decimal | null,
    /** 比例：0.0202 是平均成本低了 2.02%，負的是買貴了。 */
    public readonly costReductionRate: number | null,
    public readonly excessUnits: Decimal,
  ) {}

  toDomain(): DcaBaselineComparisonDomain {
    return new DcaBaselineComparisonDomain(this)
  }
}

/** Entity：一個完整交易月份的結算。頭尾不完整的月份交易服務不會給。 */
export class DcaMonthlyStat {
  constructor(
    /** 市場自己的月份，例如 `2026-01`。 */
    public readonly month: string,
    public readonly depositedAmount: Decimal,
    public readonly deployedAmount: Decimal,
    /** 那個月沒有買進、或好幾個標的合在一起時是 `null`。 */
    public readonly averageEntryPrice: Decimal | null,
    public readonly monthEndEquity: Decimal,
    public readonly returnRate: number,
  ) {}
}

/** Entity：一次定期入金，以及入金之後的現金與預算。 */
export class DcaDeposit {
  constructor(
    public readonly symbol: string,
    public readonly time: Date,
    public readonly amount: Decimal,
    public readonly cashBalance: Decimal,
    public readonly remainingBudget: Decimal,
    public readonly totalDepositedCapital: Decimal,
  ) {}
}

/** Entity：一筆買進。 */
export class DcaOrder {
  constructor(
    public readonly symbol: string,
    public readonly time: Date,
    /** 交易服務說的原因，原樣——較新的服務可能說出這裡還不認得的。 */
    public readonly reason: string,
    public readonly amount: Decimal,
    public readonly price: Decimal,
    public readonly units: Decimal,
    public readonly transactionCost: Decimal,
    public readonly cashBalance: Decimal,
    public readonly remainingBudget: Decimal,
    public readonly averageEntryPrice: Decimal,
  ) {}
}

/** Entity：定期定額累積的成績單多出的那一塊，原樣。 */
export class BacktestDcaReport {
  constructor(
    public readonly totalDepositedCapital: Decimal,
    public readonly timeWeightedReturnRate: number,
    /** 找不到讓入金與期末市值平衡的報酬率時是 `null`，不是零。 */
    public readonly moneyWeightedReturnRate: number | null,
    /** 一個完整月份都沒有時是 `null`，不是零。 */
    public readonly monthlyWinRate: number | null,
    /** 投資組合合起來的那一份沒有：不同標的的股數加不起來。 */
    public readonly baselineComparison: DcaBaselineComparison | null,
    public readonly monthlyStats: readonly DcaMonthlyStat[],
    public readonly deposits: readonly DcaDeposit[],
    public readonly orders: readonly DcaOrder[],
  ) {}

  toDomain(): BacktestDcaReportDomain {
    return new BacktestDcaReportDomain(this)
  }
}
