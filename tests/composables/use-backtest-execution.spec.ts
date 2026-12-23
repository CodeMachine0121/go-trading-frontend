import { describe, expect, it, vi } from 'vitest'
import { useBacktestExecution } from '~/composables/use-backtest-execution'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { buildBacktestRunProxy } from '../fixtures/backtest-run'

function buildState() {
  const state = useBacktestExecution(new BacktestApplication(new BacktestService({
    submitBacktest: vi.fn(),
    submitTradingStrategyBacktest: vi.fn(),
    submitContractBacktest: vi.fn(),
    submitContractTradingStrategyBacktest: vi.fn(),
  }, buildBacktestRunProxy())))

  return {
    ...state,
    choose: (mode: ExecutionMode) => {
      state.execution.value = new BacktestExecutionDto(mode, state.execution.value.dcaAccumulation)
    },
  }
}

describe('useBacktestExecution', () => {
  it('從單一倉位開始，定期定額的那幾格已經填好', () => {
    const { execution, overview, fillTiming } = buildState()

    expect(execution.value).toEqual({
      executionMode: 'singlePosition',
      dcaAccumulation: {
        depositAmount: '10000',
        depositInterval: 'monthly',
        forceDeployDaysBeforeEnd: '',
        allowsScaleIn: true,
        orderSizingMode: 'fixedAmount',
        orderSizingValue: '5000',
      },
    })
    expect(overview.value.accumulates).toBe(false)
    expect(fillTiming.value).toBe('close')
  })

  it('沒挑過成交時點時，每一種模式用自己的預設', () => {
    const { fillTiming, choose } = buildState()

    choose('dcaAccumulation')
    expect(fillTiming.value).toBe('nextOpen')

    choose('singlePosition')
    expect(fillTiming.value).toBe('close')
  })

  it('每一種模式各記各的成交時點', () => {
    const { fillTiming, choose } = buildState()

    fillTiming.value = 'nextOpen'
    choose('dcaAccumulation')
    fillTiming.value = 'close'
    choose('singlePosition')
    expect(fillTiming.value).toBe('nextOpen')

    choose('dcaAccumulation')
    expect(fillTiming.value).toBe('close')
  })
})
