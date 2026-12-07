// @vitest-environment nuxt
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { ContractTradeJournalApplication } from '~/application/contract-trade-journal-application'
import { TradingStrategyApplication } from '~/application/trading-strategy-application'
import { ContractTradeJournalService } from '~/domain/service/contract-trade-journal-service'
import { TradingStrategyService } from '~/domain/service/trading-strategy-service'
import type { IContractTradeRecordProxy } from '~/domain/interface/i-contract-trade-record-proxy'
import type { ITradingStrategyProxy } from '~/domain/interface/i-trading-strategy-proxy'
import type { IKCandleContractProxy } from '~/domain/interface/i-k-candle-contract-proxy'
import type { TradeStatisticsPeriod } from '~/domain/models/vo/trade-statistics-period-vo'
import { ContractTradeLiveComparison } from '~/domain/models/entities/contract-trade-live-comparison'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { TradingStrategyNotFoundError } from '~/domain/errors/trading-strategy-not-found-error'
import { buildStatistics, contractTradeRecordProxyMock, kCandleContractProxyMock, tradingStrategyProxyMock } from '../fixtures/contract-trade-journal'

const recordProxy = contractTradeRecordProxyMock()
const tradingStrategyProxy = tradingStrategyProxyMock()

function statisticsUnderTest() {
  return useContractTradeStatistics(
    new ContractTradeJournalApplication(new ContractTradeJournalService(
      recordProxy as unknown as IContractTradeRecordProxy,
      tradingStrategyProxy as unknown as ITradingStrategyProxy,
      kCandleContractProxyMock() as unknown as IKCandleContractProxy)),
    new TradingStrategyApplication(new TradingStrategyService(tradingStrategyProxy as unknown as ITradingStrategyProxy)),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  recordProxy.findStatistics.mockResolvedValue(buildStatistics())
  tradingStrategyProxy.listTradingStrategies.mockResolvedValue([])
})

describe('useContractTradeStatistics', () => {
  it('預設最近 30 天', async () => {
    const { period, periodOptions, loadStatistics, statistics } = statisticsUnderTest()

    await loadStatistics()

    expect(period.value).toBe('30d')
    expect(periodOptions.map(option => option.label.in('zh-TW'))).toEqual(['最近 7 天', '最近 30 天', '最近 90 天', '全部期間'])
    expect(statistics.value?.periodLabel.in('zh-TW')).toBe('最近 30 天')
  })

  it('換期間就重讀', async () => {
    const { period } = statisticsUnderTest()

    period.value = '7d'
    await nextTick()

    await vi.waitFor(() => expect(recordProxy.findStatistics).toHaveBeenCalledWith('7d', expect.any(AbortSignal)))
  })

  it('讀不到統計時說原因', async () => {
    recordProxy.findStatistics.mockRejectedValue(new BackendUnreachableError('http://x'))
    const { loadStatistics, failureMessage, statistics } = statisticsUnderTest()

    await loadStatistics()

    expect(statistics.value).toBeNull()
    expect(failureMessage.value?.in('zh-TW')).toContain('連不上')
  })

  it('挑了策略才重演，重演中看得出來', async () => {
    let finishReplay: (value: ContractTradeLiveComparison) => void = () => {}
    tradingStrategyProxy.findContractTradeComparison.mockReturnValue(new Promise((resolve) => {
      finishReplay = resolve
    }))
    const { selectedTradingStrategyId, replaying, comparison } = statisticsUnderTest()

    selectedTradingStrategyId.value = 5
    await nextTick()
    expect(replaying.value).toBe(true)

    finishReplay(new ContractTradeLiveComparison('BTC 趨勢跟隨', false, []))
    await vi.waitFor(() => expect(replaying.value).toBe(false))
    expect(comparison.value?.notice?.in('zh-TW')).toBe('還沒有已平倉的實單可以對照')
  })

  it('取消挑選就清掉對照；重演失敗時說原因', async () => {
    tradingStrategyProxy.findContractTradeComparison.mockRejectedValue(new TradingStrategyNotFoundError('找不到識別碼為 9 的交易策略'))
    const { selectedTradingStrategyId, comparison, comparisonFailureMessage } = statisticsUnderTest()

    selectedTradingStrategyId.value = 9
    await vi.waitFor(() => expect(comparisonFailureMessage.value?.in('zh-TW')).toBe('找不到識別碼為 9 的交易策略'))
    selectedTradingStrategyId.value = null
    await nextTick()

    expect(comparison.value).toBeNull()
  })

  it('讀進合約交易策略清單；讀不到時說原因', async () => {
    const { loadTradingStrategies, tradingStrategies, comparisonFailureMessage } = statisticsUnderTest()
    await loadTradingStrategies()
    expect(tradingStrategies.value).toEqual([])

    tradingStrategyProxy.listTradingStrategies.mockRejectedValue(new BackendUnreachableError('http://x'))
    await loadTradingStrategies()

    expect(comparisonFailureMessage.value?.in('zh-TW')).toContain('連不上')
  })
})

/** 一發不會自己回來的請求：記下它收到的中止訊號；被中止時照真的 proxy 那樣拒絕。 */
function pendingRequest<TResult>() {
  const request: { signal: AbortSignal | undefined, resolve: (result: TResult) => void }
    = { signal: undefined, resolve: () => {} }
  const start = (_argument: unknown, signal?: AbortSignal) => {
    request.signal = signal

    return new Promise<TResult>((resolve, reject) => {
      request.resolve = resolve
      signal?.addEventListener('abort', () => reject(new RequestAbortedError()), { once: true })
    })
  }

  return { request, start }
}

describe('useContractTradeStatistics 一次只有一發算數', () => {
  it('連換幾次期間，晚回來的舊期間不蓋掉最後選的那一個', async () => {
    const allPeriod = pendingRequest<ReturnType<typeof buildStatistics>>()
    recordProxy.findStatistics.mockImplementation((period: TradeStatisticsPeriod, signal?: AbortSignal) => period === 'all'
      ? allPeriod.start(period, signal)
      : Promise.resolve(buildStatistics({ period })))
    const { period, statistics, loadStatistics, failureMessage, loading } = statisticsUnderTest()
    await loadStatistics()

    period.value = 'all'
    await nextTick()
    period.value = '7d'
    await nextTick()
    await flushPromises()
    allPeriod.request.resolve(buildStatistics({ period: 'all' }))
    await flushPromises()

    expect(allPeriod.request.signal?.aborted).toBe(true)
    expect(statistics.value?.periodLabel.in('zh-TW')).toBe('最近 7 天')
    expect(failureMessage.value).toBeNull()
    expect(loading.value).toBe(false)
  })

  it('換了策略就中止上一個策略的重演', async () => {
    const firstReplay = pendingRequest<ContractTradeLiveComparison>()
    tradingStrategyProxy.findContractTradeComparison
      .mockImplementationOnce(firstReplay.start)
      .mockResolvedValueOnce(new ContractTradeLiveComparison('第二個', false, []))
    const { selectedTradingStrategyId, comparison, comparisonFailureMessage, replaying } = statisticsUnderTest()

    selectedTradingStrategyId.value = 5
    await nextTick()
    selectedTradingStrategyId.value = 6
    await nextTick()
    await flushPromises()

    expect(firstReplay.request.signal?.aborted).toBe(true)
    expect(comparisonFailureMessage.value).toBeNull()
    expect(comparison.value).not.toBeNull()
    expect(replaying.value).toBe(false)
  })

  it('離開這一頁時中止還在路上的統計與重演', async () => {
    const statisticsRequest = pendingRequest<ReturnType<typeof buildStatistics>>()
    const replay = pendingRequest<ContractTradeLiveComparison>()
    recordProxy.findStatistics.mockImplementation(statisticsRequest.start)
    tradingStrategyProxy.findContractTradeComparison.mockImplementation(replay.start)
    const scope = effectScope()
    const page = scope.run(() => statisticsUnderTest())

    const loading = page?.loadStatistics()
    if (page !== undefined) {
      page.selectedTradingStrategyId.value = 5
    }
    await nextTick()
    scope.stop()
    await loading
    await flushPromises()

    expect(statisticsRequest.request.signal?.aborted).toBe(true)
    expect(replay.request.signal?.aborted).toBe(true)
    expect(page?.failureMessage.value).toBeNull()
    expect(page?.comparisonFailureMessage.value).toBeNull()
  })
})
