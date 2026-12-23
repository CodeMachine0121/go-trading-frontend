/** 定期定額累積那一塊的 wire 形狀與讀法；它的鍵直接攤在成績單上，單一倉位的成績單一個都沒有。 */

import Decimal from 'decimal.js'
import {
  BacktestDcaReport,
  DcaBaselineComparison,
  DcaDeposit,
  DcaMonthlyStat,
  DcaOrder,
} from '~/domain/models/entities/backtest-dca-report'

export type DcaBaselineComparisonWire = {
  baselineAvgEntryPrice: string | null
  strategyAvgEntryPrice: string | null
  costReductionPct: number | null
  excessShares: string
}

type DcaMonthlyStatWire = {
  month: string
  deposited: string
  deployed: string
  avgEntryPrice: string | null
  monthEndEquity: string
  monthlyReturnPct: number
}

type DcaDepositWire = {
  symbol: string
  time: string
  amount: string
  cashBalance: string
  currentMonthRemainingBudget: string
  totalDepositedCapital: string
}

type DcaOrderWire = {
  symbol: string
  time: string
  reason: string
  amount: string
  price: string
  units: string
  transactionCost: string
  cashBalance: string
  currentMonthRemainingBudget: string
  avgEntryPrice: string
}

export type BacktestDcaReportWire = {
  totalDepositedCapital: string
  twr: number
  xirr: number | null
  monthlyWinRate: number | null
  dcaBaselineComparison: DcaBaselineComparisonWire | null
  monthlyStats: DcaMonthlyStatWire[] | null
  deposits: DcaDepositWire[] | null
  orders: DcaOrderWire[] | null
}

/** 這一塊的鍵一起有、一起沒有。 */
function carriesDcaReport(wire: Partial<BacktestDcaReportWire>): wire is BacktestDcaReportWire {
  return wire.totalDepositedCapital !== undefined
}

export function toBacktestDcaReport(wire: Partial<BacktestDcaReportWire>): BacktestDcaReport | null {
  if (!carriesDcaReport(wire)) {
    return null
  }

  return new BacktestDcaReport(
    new Decimal(wire.totalDepositedCapital),
    wire.twr,
    wire.xirr,
    wire.monthlyWinRate,
    toDcaBaselineComparison(wire.dcaBaselineComparison),
    (wire.monthlyStats ?? []).map(monthlyStat => new DcaMonthlyStat(
      monthlyStat.month,
      new Decimal(monthlyStat.deposited),
      new Decimal(monthlyStat.deployed),
      monthlyStat.avgEntryPrice === null ? null : new Decimal(monthlyStat.avgEntryPrice),
      new Decimal(monthlyStat.monthEndEquity),
      monthlyStat.monthlyReturnPct)),
    (wire.deposits ?? []).map(deposit => new DcaDeposit(
      deposit.symbol,
      new Date(deposit.time),
      new Decimal(deposit.amount),
      new Decimal(deposit.cashBalance),
      new Decimal(deposit.currentMonthRemainingBudget),
      new Decimal(deposit.totalDepositedCapital))),
    (wire.orders ?? []).map(order => new DcaOrder(
      order.symbol,
      new Date(order.time),
      order.reason,
      new Decimal(order.amount),
      new Decimal(order.price),
      new Decimal(order.units),
      new Decimal(order.transactionCost),
      new Decimal(order.cashBalance),
      new Decimal(order.currentMonthRemainingBudget),
      new Decimal(order.avgEntryPrice))),
  )
}

/** 投資組合合起來的那一份沒有對照，單一倉位的投資組合連這個鍵都沒有。 */
export function toDcaBaselineComparison(
  wire: DcaBaselineComparisonWire | null | undefined,
): DcaBaselineComparison | null {
  if (wire === null || wire === undefined) {
    return null
  }

  return new DcaBaselineComparison(
    wire.baselineAvgEntryPrice === null ? null : new Decimal(wire.baselineAvgEntryPrice),
    wire.strategyAvgEntryPrice === null ? null : new Decimal(wire.strategyAvgEntryPrice),
    wire.costReductionPct,
    new Decimal(wire.excessShares),
  )
}
