import type { BacktestApplication } from '~/application/backtest-application'
import { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'

/**
 * 回測表單的執行設定，重演一支腳本與重演一份交易策略共用。
 *
 * 成交時點跟著它走，因為兩種模式各有自己的預設：使用者在每一種模式挑過的各記各的，
 * 沒挑過就用那個模式的預設——在單一倉位選過收盤成交，不代表定期定額累積也要。
 */
export function useBacktestExecution(backtestApplication: BacktestApplication) {
  const execution = shallowRef(backtestApplication.defaultExecution())
  const overview = computed(() => backtestApplication.describeExecution(execution.value))
  const chosenFillTimings = ref<Partial<Record<ExecutionMode, string>>>({})

  const fillTiming = computed<string>({
    get: () => chosenFillTimings.value[execution.value.executionMode] ?? overview.value.defaultFillTiming,
    set: (chosen) => {
      chosenFillTimings.value[execution.value.executionMode] = chosen
    },
  })

  function splitPortfolioEqually() {
    const { executionMode, dcaAccumulation, portfolio } = execution.value
    execution.value = new BacktestExecutionDto(
      executionMode, dcaAccumulation, backtestApplication.splitPortfolioEqually(portfolio))
  }

  return { execution, overview, fillTiming, splitPortfolioEqually }
}
