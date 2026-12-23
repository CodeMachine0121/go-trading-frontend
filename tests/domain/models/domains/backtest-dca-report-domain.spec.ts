import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import {
  buildBaselineComparison,
  buildDcaOrder,
  buildDcaReport,
  buildMonthlyStat,
} from '../../../fixtures/backtest-dca-report'

const FINAL_EQUITY = new Decimal('132000')

function reportDtoOf(overrides: Parameters<typeof buildDcaReport>[0] = {}) {
  return buildDcaReport(overrides).toDomain().toDto(FINAL_EQUITY)
}

describe('BacktestDcaReportDomain 現金流績效', () => {
  it('五個數字照成績單的寫法', () => {
    const dto = reportDtoOf()

    expect(dto.totalDepositedCapital).toBe('120000.00')
    expect(dto.finalEquity).toBe('132000.00')
    expect(dto.timeWeightedReturnRate).toBe('+14.25%')
    expect(dto.timeWeightedReturnTone).toBe('positive')
    expect(dto.moneyWeightedReturnRate.in('en')).toBe('+16.80%')
    expect(dto.moneyWeightedReturnTone).toBe('positive')
    expect(dto.monthlyWinRate.in('en')).toBe('75.0%')
  })

  it('資金加權年化報酬率算不出來就照實說，不是 0%', () => {
    const dto = reportDtoOf({ moneyWeightedReturnRate: null })

    expect(dto.moneyWeightedReturnRate.in('en')).toBe('cannot be computed')
    expect(dto.moneyWeightedReturnRate.in('zh-TW')).toBe('無法計算')
    expect(dto.moneyWeightedReturnTone).toBe('neutral')
  })

  it('一個完整月份都沒有，月勝率是不適用', () => {
    const dto = reportDtoOf({ monthlyWinRate: null, monthlyStats: [] })

    expect(dto.monthlyWinRate.in('en')).toBe('N/A')
    expect(dto.monthlyWinRate.in('zh-TW')).toBe('不適用')
    expect(dto.monthlyStats).toEqual([])
  })
})

describe('BacktestDcaReportDomain 月初定期定額對照', () => {
  it('買得比較便宜：平均成本降低是賺的顏色', () => {
    const comparison = reportDtoOf().baselineComparison!

    expect(comparison.baselineAverageEntryPrice.in('en')).toBe('175.4')
    expect(comparison.strategyAverageEntryPrice.in('en')).toBe('171.85')
    expect(comparison.costReduction.in('en')).toBe('+2.02%')
    expect(comparison.costReductionTone).toBe('positive')
    expect(comparison.excessUnits).toBe('+14.2')
  })

  it('買貴了是賠的顏色', () => {
    const comparison = reportDtoOf({
      baselineComparison: buildBaselineComparison({ costReductionRate: -0.015, excessUnits: new Decimal('-3.5') }),
    }).baselineComparison!

    expect(comparison.costReduction.in('en')).toBe('-1.50%')
    expect(comparison.costReductionTone).toBe('negative')
    expect(comparison.excessUnits).toBe('-3.5')
  })

  it('一次都沒買成：策略成本與成本降低都是不適用', () => {
    const comparison = reportDtoOf({
      baselineComparison: buildBaselineComparison({ strategyAverageEntryPrice: null, costReductionRate: null }),
    }).baselineComparison!

    expect(comparison.baselineAverageEntryPrice.in('en')).toBe('175.4')
    expect(comparison.strategyAverageEntryPrice.in('en')).toBe('N/A')
    expect(comparison.costReduction.in('en')).toBe('N/A')
    expect(comparison.costReductionTone).toBe('neutral')
  })

  it('連對照都沒買成，對照成本也是不適用', () => {
    const comparison = reportDtoOf({
      baselineComparison: buildBaselineComparison({ baselineAverageEntryPrice: null }),
    }).baselineComparison!

    expect(comparison.baselineAverageEntryPrice.in('zh-TW')).toBe('不適用')
  })

  it('投資組合合起來的那一份沒有對照', () => {
    expect(reportDtoOf({ baselineComparison: null }).baselineComparison).toBeNull()
  })
})

describe('BacktestDcaReportDomain 每月結算、買進與入金', () => {
  it('一個月一列', () => {
    const monthlyStat = reportDtoOf().monthlyStats[0]!

    expect(monthlyStat.month).toBe('2026-01')
    expect(monthlyStat.depositedAmount).toBe('10000.00')
    expect(monthlyStat.deployedAmount).toBe('10000.00')
    expect(monthlyStat.averageEntryPrice.in('en')).toBe('182.5')
    expect(monthlyStat.monthEndEquity).toBe('10420.00')
    expect(monthlyStat.returnRate).toBe('+4.20%')
    expect(monthlyStat.returnTone).toBe('positive')
  })

  it('沒有買進的那個月，平均成本是不適用', () => {
    expect(reportDtoOf({ monthlyStats: [buildMonthlyStat(null)] }).monthlyStats[0]!.averageEntryPrice.in('en'))
      .toBe('N/A')
  })

  it.each([
    { reason: 'signal', english: 'buy signal', chinese: '買入信號' },
    { reason: 'forceDeployAtPeriodEnd', english: 'forced period-end purchase', chinese: '期末強制買進' },
    // 較新的交易服務說出這裡不認得的原因，照它的原話寫。
    { reason: 'somethingNew', english: 'somethingNew', chinese: 'somethingNew' },
  ])('買進原因 $reason 寫成 $english', ({ reason, english, chinese }) => {
    const order = reportDtoOf({ orders: [buildDcaOrder(reason)] }).orders[0]!

    expect(order.reasonLabel.in('en')).toBe(english)
    expect(order.reasonLabel.in('zh-TW')).toBe(chinese)
  })

  it('一筆買進的每一格', () => {
    const order = reportDtoOf().orders[0]!

    expect(order).toMatchObject({
      symbol: '0050',
      time: new Date('2026-01-05T01:00:00Z'),
      amount: '5000.00',
      price: '181.25',
      units: '27.5',
      transactionCost: '7.13',
      cashBalance: '8000.00',
      remainingBudget: '4000.00',
      averageEntryPrice: '181.81',
    })
  })

  it('一次入金的每一格', () => {
    expect(reportDtoOf().deposits[0]).toMatchObject({
      symbol: '0050',
      time: new Date('2026-01-02T01:00:00Z'),
      amount: '10000.00',
      cashBalance: '13000.00',
      remainingBudget: '10000.00',
      totalDepositedCapital: '20000.00',
    })
  })
})
