import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BacktestConditionFields from '~/components/molecules/BacktestConditionFields.vue'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { buildBacktestProxy, buildBacktestRunProxy } from '../../fixtures/backtest-run'
import { buildExecution, buildPortfolio } from '../../fixtures/backtest-execution'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'

const application = new BacktestApplication(new BacktestService(buildBacktestProxy(), buildBacktestRunProxy()))

describe('BacktestConditionFields 在合約帳戶上', () => {
  it('不理會定期定額與投資組合的設定，畫的仍是合約那一張表單', async () => {
    const execution = buildExecution('dcaAccumulation', {}, buildPortfolio(['0050', '100']))
    const wrapper = mount(BacktestConditionFields, {
      props: {
        tradingSymbolApplication: buildTradingSymbolApplication(),
        timeZone: buildTimeZone(),
        aggregationIntervalOptions: [],
        positionSizingModeOptions: application.listPositionSizingModeOptions(),
        executionModeOptions: application.listExecutionModeOptions(),
        executionOverview: application.describeExecution(execution),
        replaysOnContractAccount: true,
        execution,
        symbol: 'BTCUSDT',
        aggregationInterval: '1h',
        startTime: '',
        endTime: '',
        initialCapital: '10000',
        positionSizingMode: 'allIn',
        positionSizingValue: '',
        stopLossPercentage: '',
        takeProfitPercentage: '',
        entryCostPercentage: '',
        exitCostPercentage: '',
      },
    })
    await flushPromises()

    expect([
      'backtest-initial-capital-input',
      'backtest-position-sizing-mode-select',
      'backtest-stop-loss-percentage-input',
      'backtest-take-profit-percentage-input',
      'backtest-exit-cost-percentage-input',
      'backtest-validation-start-time-input',
      'backtest-leverage-input',
    ].filter(testId => !wrapper.find(`[data-testid="${testId}"]`).exists())).toEqual([])
    expect([
      'backtest-execution-mode-select',
      'backtest-portfolio-toggle',
      'backtest-portfolio-fields',
      'dca-accumulation-fields',
    ].filter(testId => wrapper.find(`[data-testid="${testId}"]`).exists())).toEqual([])
    expect(wrapper.text()).toContain('出場')
  })
})
