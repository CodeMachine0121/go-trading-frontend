import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { BacktestPortfolioReport } from '~/domain/models/entities/backtest-portfolio-report'
import { buildBaselineComparison } from '../../../fixtures/backtest-dca-report'
import { buildPortfolioReport } from '../../../fixtures/backtest-portfolio-report'

describe('BacktestPortfolioReportDomain', () => {
  it('每個標的一列，賺賠各有語氣', () => {
    const dto = buildPortfolioReport().toDomain().toDto()

    expect(dto.totalTradeCount).toBe(9)
    expect(dto.symbolResults).toEqual([
      expect.objectContaining({
        symbol: '0050', weight: '50.00%', finalEquity: '60500.00', totalReturnRate: '+21.00%', returnTone: 'positive',
        maximumDrawdown: '6.50%', tradeCount: 3, baselineComparison: null,
      }),
      expect.objectContaining({
        symbol: '2330', weight: '30.00%', finalEquity: '28400.50', totalReturnRate: '-5.33%', returnTone: 'negative',
        maximumDrawdown: '9.10%', tradeCount: 4,
      }),
      expect.objectContaining({
        symbol: '2454', weight: '20.00%', totalReturnRate: '0.00%', returnTone: 'neutral', tradeCount: 2,
      }),
    ])
  })

  it('相關係數寫到兩位，量不出來的寫「—」而不是零', () => {
    expect(buildPortfolioReport().toDomain().toDto().correlationRows).toEqual([
      { symbol: '0050', correlations: ['1.00', '0.84', '—'] },
      { symbol: '2330', correlations: ['0.84', '1.00', '-0.72'] },
      { symbol: '2454', correlations: ['—', '-0.72', '1.00'] },
    ])
  })

  it('矩陣少了一列時那一列沒有數字，不會壞掉', () => {
    expect(new BacktestPortfolioReport(0, ['0050'], [], []).toDomain().toDto().correlationRows)
      .toEqual([{ symbol: '0050', correlations: [] }])
  })

  it('定期定額累積時每個標的帶著自己的平均成本與成本降低', () => {
    const [first] = buildPortfolioReport(buildBaselineComparison({ strategyAverageEntryPrice: new Decimal('171.85') }))
      .toDomain().toDto().symbolResults

    expect(first?.baselineComparison?.baselineAverageEntryPrice.in('en')).toBe('175.4')
    expect(first?.baselineComparison?.strategyAverageEntryPrice.in('en')).toBe('171.85')
    expect(first?.baselineComparison?.costReduction.in('en')).toBe('+2.02%')
  })
})
