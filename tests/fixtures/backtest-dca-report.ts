import Decimal from 'decimal.js'
import {
  BacktestDcaReport,
  DcaBaselineComparison,
  DcaDeposit,
  DcaMonthlyStat,
  DcaOrder,
} from '~/domain/models/entities/backtest-dca-report'

/** 一年十二次、每次一萬的那一份累積報告；要驗哪一格就覆寫哪一格。 */
export function buildDcaReport(overrides: Partial<{
  timeWeightedReturnRate: number
  moneyWeightedReturnRate: number | null
  monthlyWinRate: number | null
  baselineComparison: DcaBaselineComparison | null
  monthlyStats: DcaMonthlyStat[]
  deposits: DcaDeposit[]
  orders: DcaOrder[]
}> = {}): BacktestDcaReport {
  return new BacktestDcaReport(
    new Decimal('120000'),
    overrides.timeWeightedReturnRate ?? 0.1425,
    overrides.moneyWeightedReturnRate === undefined ? 0.168 : overrides.moneyWeightedReturnRate,
    overrides.monthlyWinRate === undefined ? 0.75 : overrides.monthlyWinRate,
    overrides.baselineComparison === undefined ? buildBaselineComparison() : overrides.baselineComparison,
    overrides.monthlyStats ?? [buildMonthlyStat()],
    overrides.deposits ?? [buildDcaDeposit()],
    overrides.orders ?? [buildDcaOrder()],
  )
}

export function buildBaselineComparison(overrides: Partial<{
  baselineAverageEntryPrice: Decimal | null
  strategyAverageEntryPrice: Decimal | null
  costReductionRate: number | null
  excessUnits: Decimal
}> = {}): DcaBaselineComparison {
  return new DcaBaselineComparison(
    overrides.baselineAverageEntryPrice === undefined ? new Decimal('175.40') : overrides.baselineAverageEntryPrice,
    overrides.strategyAverageEntryPrice === undefined ? new Decimal('171.85') : overrides.strategyAverageEntryPrice,
    overrides.costReductionRate === undefined ? 0.0202 : overrides.costReductionRate,
    overrides.excessUnits ?? new Decimal('14.2'),
  )
}

export function buildMonthlyStat(averageEntryPrice: Decimal | null = new Decimal('182.5')): DcaMonthlyStat {
  return new DcaMonthlyStat(
    '2026-01', new Decimal('10000'), new Decimal('10000'), averageEntryPrice, new Decimal('10420'), 0.042)
}

export function buildDcaDeposit(symbol = '0050'): DcaDeposit {
  return new DcaDeposit(
    symbol, new Date('2026-01-02T01:00:00Z'),
    new Decimal('10000'), new Decimal('13000'), new Decimal('10000'), new Decimal('20000'))
}

export function buildDcaOrder(reason = 'signal', symbol = '0050'): DcaOrder {
  return new DcaOrder(
    symbol, new Date('2026-01-05T01:00:00Z'), reason,
    new Decimal('5000'), new Decimal('181.25'), new Decimal('27.5'), new Decimal('7.125'),
    new Decimal('8000'), new Decimal('4000'), new Decimal('181.81'))
}
