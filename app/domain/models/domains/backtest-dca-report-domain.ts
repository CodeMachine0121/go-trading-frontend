import type Decimal from 'decimal.js'
import type { BacktestDcaReport } from '~/domain/models/entities/backtest-dca-report'
import { BacktestFigureDomain } from '~/domain/models/domains/backtest-figure-domain'
import { BacktestDcaReportDto } from '~/domain/models/dto/backtest-dca-report-dto'
import { DcaDepositDto } from '~/domain/models/dto/dca-deposit-dto'
import { DcaMonthlyStatDto } from '~/domain/models/dto/dca-monthly-stat-dto'
import { DcaOrderDto } from '~/domain/models/dto/dca-order-dto'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

const NOT_APPLICABLE = new LocalizedTextVo('不適用', 'N/A')
const CANNOT_BE_COMPUTED = new LocalizedTextVo('無法計算', 'cannot be computed')

/** 勝率天生是幾分之幾，寫到小數點後一位就夠。 */
const WIN_RATE_FRACTION_DIGITS = 1

const ORDER_REASON_LABELS: ReadonlyMap<string, LocalizedTextVo> = new Map([
  ['signal', new LocalizedTextVo('買入信號', 'buy signal')],
  ['forceDeployAtPeriodEnd', new LocalizedTextVo('期末強制買進', 'forced period-end purchase')],
])

/** Domain Model：定期定額累積多出的那一塊，變成可以直接畫的樣子。每個數字都是交易服務算好的，這裡只決定寫法。 */
export class BacktestDcaReportDomain {
  constructor(private readonly report: BacktestDcaReport) {}

  /** 期末市值住在成績單本體，這一塊把它與投入的本金並排，所以由外面給。 */
  toDto(finalEquity: Decimal): BacktestDcaReportDto {
    const timeWeightedReturn = new BacktestFigureDomain(this.report.timeWeightedReturnRate)
    const moneyWeightedReturn = this.report.moneyWeightedReturnRate === null
      ? null
      : new BacktestFigureDomain(this.report.moneyWeightedReturnRate)

    return new BacktestDcaReportDto(
      new BacktestFigureDomain(this.report.totalDepositedCapital).amount(),
      new BacktestFigureDomain(finalEquity).amount(),
      timeWeightedReturn.signedPercentage(),
      timeWeightedReturn.tone(),
      moneyWeightedReturn === null
        ? CANNOT_BE_COMPUTED
        : new UntranslatedTextVo(moneyWeightedReturn.signedPercentage()),
      moneyWeightedReturn === null ? 'neutral' : moneyWeightedReturn.tone(),
      this.report.monthlyWinRate === null
        ? NOT_APPLICABLE
        : new UntranslatedTextVo(
            new BacktestFigureDomain(this.report.monthlyWinRate).percentage(WIN_RATE_FRACTION_DIGITS)),
      this.report.baselineComparison === null ? null : this.report.baselineComparison.toDomain().toDto(),
      this.report.monthlyStats.map((monthlyStat) => {
        const monthlyReturn = new BacktestFigureDomain(monthlyStat.returnRate)

        return new DcaMonthlyStatDto(
          monthlyStat.month,
          new BacktestFigureDomain(monthlyStat.depositedAmount).amount(),
          new BacktestFigureDomain(monthlyStat.deployedAmount).amount(),
          monthlyStat.averageEntryPrice === null
            ? NOT_APPLICABLE
            : new UntranslatedTextVo(new BacktestFigureDomain(monthlyStat.averageEntryPrice).price()),
          new BacktestFigureDomain(monthlyStat.monthEndEquity).amount(),
          monthlyReturn.signedPercentage(),
          monthlyReturn.tone())
      }),
      this.report.orders.map(order => new DcaOrderDto(
        order.symbol,
        order.time,
        ORDER_REASON_LABELS.get(order.reason) ?? new UntranslatedTextVo(order.reason),
        new BacktestFigureDomain(order.amount).amount(),
        new BacktestFigureDomain(order.price).price(),
        new BacktestFigureDomain(order.units).price(),
        new BacktestFigureDomain(order.transactionCost).amount(),
        new BacktestFigureDomain(order.cashBalance).amount(),
        new BacktestFigureDomain(order.remainingBudget).amount(),
        new BacktestFigureDomain(order.averageEntryPrice).price())),
      this.report.deposits.map(deposit => new DcaDepositDto(
        deposit.symbol,
        deposit.time,
        new BacktestFigureDomain(deposit.amount).amount(),
        new BacktestFigureDomain(deposit.cashBalance).amount(),
        new BacktestFigureDomain(deposit.remainingBudget).amount(),
        new BacktestFigureDomain(deposit.totalDepositedCapital).amount())),
    )
  }
}
