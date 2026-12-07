import type { SpotTradeJournalApplication } from '~/application/spot-trade-journal-application'
import type { TradingStrategyApplication } from '~/application/trading-strategy-application'
import type { SpotTradeStatisticsDto } from '~/domain/models/dto/spot-trade-statistics-dto'
import type { SpotTradeLiveComparisonDto } from '~/domain/models/dto/spot-trade-live-comparison-dto'
import type { TradingStrategyDto } from '~/domain/models/dto/trading-strategy-dto'
import type { TradeStatisticsPeriod } from '~/domain/models/vo/trade-statistics-period-vo'
import { DEFAULT_TRADE_STATISTICS_PERIOD } from '~/domain/models/vo/trade-statistics-period-vo'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'

export function useSpotTradeStatistics(
  spotTradeJournalApplication: SpotTradeJournalApplication = useNuxtApp().$spotTradeJournalApplication,
  tradingStrategyApplication: TradingStrategyApplication = useNuxtApp().$tradingStrategyApplication,
) {
  const periodOptions = spotTradeJournalApplication.listStatisticsPeriods()
  const period = ref<TradeStatisticsPeriod>(DEFAULT_TRADE_STATISTICS_PERIOD)
  const statistics = ref<SpotTradeStatisticsDto | null>(null)
  const loading = ref(false)
  const failureMessage = ref<LocalizedTextVo | null>(null)

  const tradingStrategies = ref<TradingStrategyDto[]>([])
  const selectedTradingStrategyId = ref<number | null>(null)
  const comparison = ref<SpotTradeLiveComparisonDto | null>(null)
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
      const loaded = await spotTradeJournalApplication.getStatistics(period.value, controller.signal)
      if (!controller.signal.aborted) {
        statistics.value = loaded
      }
    }
    catch (error: unknown) {
      if (error instanceof RequestAbortedError || controller.signal.aborted) {
        return
      }
      statistics.value = null
      failureMessage.value = spotTradeJournalApplication.describeFailure(error).message
    }
    finally {
      if (!controller.signal.aborted) {
        loading.value = false
      }
    }
  }

  async function loadTradingStrategies(): Promise<void> {
    try {
      tradingStrategies.value = await tradingStrategyApplication.listTradingStrategiesFollowableBy('kCandle')
    }
    catch (error: unknown) {
      comparisonFailureMessage.value = spotTradeJournalApplication.describeFailure(error).message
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
      const replayed = await spotTradeJournalApplication.getLiveComparison(tradingStrategyId, controller.signal)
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
        comparisonFailureMessage.value = spotTradeJournalApplication.describeFailure(error).message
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
