import { describe, expect, it } from 'vitest'
import { BacktestExecutionDomain } from '~/domain/models/domains/backtest-execution-domain'
import { buildExecution } from '../../../fixtures/backtest-execution'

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
})
