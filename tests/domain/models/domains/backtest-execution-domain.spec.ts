import { describe, expect, it } from 'vitest'
import { BacktestExecutionDomain } from '~/domain/models/domains/backtest-execution-domain'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { buildExecution, buildPortfolio } from '../../../fixtures/backtest-execution'

describe('BacktestExecutionDomain', () => {
  it.each([
    ['沒說怎麼操作', null],
    ['單一倉位', buildExecution('singlePosition', { depositAmount: '0' })],
  ])('%s時沒有定期定額的設定，切分與掃描都能用', (_, executionDto) => {
    const execution = new BacktestExecutionDomain(executionDto)

    expect(execution.dcaPlan).toBeNull()
    expect(execution.toOverviewDto()).toMatchObject({
      accumulates: false,
      allowsSegmentsAndSweeps: true,
      defaultFillTiming: 'close',
      asksTrancheAmount: false,
    })
  })

  it.each([
    ['固定金額', 'fixedAmount', true],
    ['剩餘預算的一半', 'halfRemainingBudget', false],
  ] as const)('定期定額累積、每次買%s', (_, orderSizingMode, asksTrancheAmount) => {
    const execution = new BacktestExecutionDomain(buildExecution('dcaAccumulation', { orderSizingMode }))

    expect(execution.dcaPlan?.depositAmount.toString()).toBe('10000')
    expect(execution.toOverviewDto()).toMatchObject({
      accumulates: true,
      allowsSegmentsAndSweeps: false,
      defaultFillTiming: 'nextOpen',
      asksTrancheAmount,
    })
  })

  it.each(['singlePosition', 'dcaAccumulation'] as const)('%s 的投資組合：切分與掃描都不能用', (mode) => {
    const execution = new BacktestExecutionDomain(
      buildExecution(mode, {}, buildPortfolio(['0050', '60'], ['2330', '30'])))

    expect(execution.portfolio?.symbols).toEqual(['0050', '2330'])
    expect(execution.toOverviewDto()).toMatchObject({
      accumulates: mode === 'dcaAccumulation',
      allowsSegmentsAndSweeps: false,
      portfolio: { totalWeightText: '90%', weightsAreBalanced: false, canAddSymbol: true },
    })
  })

  it('投資組合關著時，挑過的標的不算數', () => {
    const { holdings } = buildPortfolio(['0050', '100'])
    const execution = new BacktestExecutionDomain(
      buildExecution('singlePosition', {}, new BacktestPortfolioDto(false, holdings)))

    expect(execution.portfolio).toBeNull()
    expect(execution.toOverviewDto()).toMatchObject({ allowsSegmentsAndSweeps: true, portfolio: null })
  })
})
