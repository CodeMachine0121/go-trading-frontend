import { describe, expect, it } from 'vitest'
import { BacktestRiskAdjustedReturn } from '~/domain/models/entities/backtest'
import { BacktestRiskAdjustedReturnDomain } from '~/domain/models/domains/backtest-risk-adjusted-return-domain'

describe('BacktestRiskAdjustedReturnDomain', () => {
  it.each([
    ['寫到兩位小數', 1.23456, '1.23'],
    ['負值照寫負號', -0.5, '-0.50'],
    ['零是真的數字', 0, '0.00'],
  ])('%s', (_, ratio, expected) => {
    const riskAdjustedReturn = new BacktestRiskAdjustedReturnDomain(
      new BacktestRiskAdjustedReturn(ratio, ratio, ratio)).toDto()

    expect(riskAdjustedReturn.sharpeRatio.in('zh-TW')).toBe(expected)
    expect(riskAdjustedReturn.sortinoRatio.in('zh-TW')).toBe(expected)
    expect(riskAdjustedReturn.calmarRatio.in('zh-TW')).toBe(expected)
  })

  it.each([
    ['夏普比率', new BacktestRiskAdjustedReturn(null, 1, 1), 'sharpeRatio'],
    ['索提諾比率', new BacktestRiskAdjustedReturn(1, null, 1), 'sortinoRatio'],
    ['卡瑪比率', new BacktestRiskAdjustedReturn(1, 1, null), 'calmarRatio'],
  ] as const)('算不出來的%s寫不適用，其他兩格照寫', (_, riskAdjustedReturn, notApplicable) => {
    const riskAdjustedReturnDto = new BacktestRiskAdjustedReturnDomain(riskAdjustedReturn).toDto()

    for (const ratioName of ['sharpeRatio', 'sortinoRatio', 'calmarRatio'] as const) {
      const expectedZh = ratioName === notApplicable ? '不適用' : '1.00'
      const expectedEn = ratioName === notApplicable ? 'N/A' : '1.00'
      expect(riskAdjustedReturnDto[ratioName].in('zh-TW')).toBe(expectedZh)
      expect(riskAdjustedReturnDto[ratioName].in('en')).toBe(expectedEn)
    }
  })
})
