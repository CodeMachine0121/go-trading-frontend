import type { ContractTradeJournalApplication } from '~/application/contract-trade-journal-application'
import type { TradingStrategyApplication } from '~/application/trading-strategy-application'
import type { ContractTradeStatisticsDto } from '~/domain/models/dto/contract-trade-statistics-dto'
import type { ContractTradeLiveComparisonDto } from '~/domain/models/dto/contract-trade-live-comparison-dto'
import type { TradingStrategyDto } from '~/domain/models/dto/trading-strategy-dto'
import type { TradeStatisticsPeriod } from '~/domain/models/vo/trade-statistics-period-vo'
import { DEFAULT_TRADE_STATISTICS_PERIOD } from '~/domain/models/vo/trade-statistics-period-vo'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'

export function useContractTradeStatistics(
  contractTradeJournalApplication: ContractTradeJournalApplication = useNuxtApp().$contractTradeJournalApplication,
  tradingStrategyApplication: TradingStrategyApplication = useNuxtApp().$tradingStrategyApplication,
) {
  const periodOptions = contractTradeJournalApplication.listStatisticsPeriods()
  const period = ref<TradeStatisticsPeriod>(DEFAULT_TRADE_STATISTICS_PERIOD)
  const statistics = ref<ContractTradeStatisticsDto | null>(null)
  const loading = ref(false)
  const failureMessage = ref<LocalizedTextVo | null>(null)

  const tradingStrategies = ref<TradingStrategyDto[]>([])
  const selectedTradingStrategyId = ref<number | null>(null)
  const comparison = ref<ContractTradeLiveComparisonDto | null>(null)
  const replaying = ref(false)
  const comparisonFailureMessage = ref<LocalizedTextVo | null>(null)

  // 換期間、換策略或離開這一頁時，上一發還沒回來的就中止：晚回來的答案不能蓋掉新選的那一個。
  let statisticsController: AbortController | null = null
  let comparisonController: AbortController | null = null

  async function loadStatistics(): Promise<void> {
    statisticsController?.abort()
    const controller = new AbortController()
    statisticsController = controller
    loading.value = true
    failureMessage.value = null

    try {
      const loaded = await contractTradeJournalApplication.getStatistics(period.value, controller.signal)
      if (!controller.signal.aborted) {
        statistics.value = loaded
      }
    }
    catch (error: unknown) {
      if (error instanceof RequestAbortedError || controller.signal.aborted) {
        return
      }
      statistics.value = null
      failureMessage.value = contractTradeJournalApplication.describeFailure(error).message
    }
    finally {
      if (!controller.signal.aborted) {
        loading.value = false
      }
    }
  }

  async function loadTradingStrategies(): Promise<void> {
    try {
      tradingStrategies.value = await tradingStrategyApplication.listTradingStrategiesFollowableBy('contractKCandle')
    }
    catch (error: unknown) {
      comparisonFailureMessage.value = contractTradeJournalApplication.describeFailure(error).message
    }
  }

  async function compareWithBacktest(): Promise<void> {
    comparisonController?.abort()
    comparisonController = null
    const tradingStrategyId = selectedTradingStrategyId.value
    if (tradingStrategyId === null) {
      comparison.value = null
      replaying.value = false

      return
    }

    const controller = new AbortController()
    comparisonController = controller
    replaying.value = true
    comparisonFailureMessage.value = null

    try {
      const replayed = await contractTradeJournalApplication.getLiveComparison(tradingStrategyId, controller.signal)
      if (!controller.signal.aborted && selectedTradingStrategyId.value === tradingStrategyId) {
        comparison.value = replayed
      }
    }
    catch (error: unknown) {
      if (error instanceof RequestAbortedError || controller.signal.aborted) {
        return
      }
      if (selectedTradingStrategyId.value === tradingStrategyId) {
        comparison.value = null
        comparisonFailureMessage.value = contractTradeJournalApplication.describeFailure(error).message
      }
    }
    finally {
      if (!controller.signal.aborted) {
        replaying.value = false
      }
    }
  }

  watch(period, () => {
    void loadStatistics()
  })

  watch(selectedTradingStrategyId, () => {
    void compareWithBacktest()
  })

  onScopeDispose(() => {
    statisticsController?.abort()
    comparisonController?.abort()
  })

  return {
    periodOptions,
    period,
    statistics,
    loading,
    failureMessage,
    tradingStrategies,
    selectedTradingStrategyId,
    comparison,
    replaying,
    comparisonFailureMessage,
    loadStatistics,
    loadTradingStrategies,
  }
}
