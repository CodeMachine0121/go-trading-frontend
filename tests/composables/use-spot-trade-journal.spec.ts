// @vitest-environment nuxt
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { SpotTradeJournalApplication } from '~/application/spot-trade-journal-application'
import { SpotTradeJournalService } from '~/domain/service/spot-trade-journal-service'
import type { ISpotTradeRecordProxy } from '~/domain/interface/i-spot-trade-record-proxy'
import type { ITradingStrategyProxy } from '~/domain/interface/i-trading-strategy-proxy'
import type { IKCandleProxy } from '~/domain/interface/i-k-candle-proxy'
import { SpotTradeListQueryDto } from '~/domain/models/dto/spot-trade-list-query-dto'
import { SpotTradeRecordPage } from '~/domain/models/entities/spot-trade-record-page'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { tradingStrategyProxyMock } from '../fixtures/contract-trade-journal'
import { buildSpotRecord, kCandleProxyMock, spotStatistics, spotTradeRecordProxyMock } from '../fixtures/spot-trade-journal'

const recordProxy = spotTradeRecordProxyMock()

function journalUnderTest() {
  return useSpotTradeJournal(new SpotTradeJournalApplication(new SpotTradeJournalService(
    recordProxy as unknown as ISpotTradeRecordProxy,
    tradingStrategyProxyMock() as unknown as ITradingStrategyProxy,
    kCandleProxyMock() as unknown as IKCandleProxy)))
}

const RECENT_TRADES = [
  buildSpotRecord({ id: 1 }),
  buildSpotRecord({ id: 2, symbol: 'BTCUSDT', market: 'crypto', status: 'open', closedAt: null, tradingStrategyId: 7 }),
]

/** 一發不會自己回來的請求：記下它收到的中止訊號，由測試決定它何時、怎麼結束。 */
function pendingListRequest() {
  const request: {
    signal: AbortSignal | undefined
    resolve: (page: SpotTradeRecordPage) => void
  } = { signal: undefined, resolve: () => {} }
  recordProxy.listTrades.mockImplementationOnce((_query: SpotTradeListQueryDto, signal?: AbortSignal) => {
    request.signal = signal

    return new Promise((resolve, reject) => {
      request.resolve = resolve
      signal?.addEventListener('abort', () => reject(new RequestAbortedError()), { once: true })
    })
  })

  return request
}

beforeEach(() => {
  vi.clearAllMocks()
  recordProxy.listTrades.mockReset()
  recordProxy.listTrades.mockResolvedValue(new SpotTradeRecordPage(RECENT_TRADES, 2))
  recordProxy.findStatistics.mockResolvedValue(spotStatistics())
})

describe('useSpotTradeJournal 進頁', () => {
  it('讀一次最近 200 筆與 30 天統計，畫出列表與依市場的摘要', async () => {
    const { list, loadTrades, loading } = journalUnderTest()

    await loadTrades()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(1)
    expect(recordProxy.listTrades).toHaveBeenCalledWith(new SpotTradeListQueryDto(null, null, null, 200), expect.any(AbortSignal))
    expect(recordProxy.findStatistics).toHaveBeenCalledTimes(1)
    expect(recordProxy.findStatistics).toHaveBeenCalledWith('30d', expect.any(AbortSignal))
    expect(list.value?.rows.map(row => row.id)).toEqual([1, 2])
    expect(list.value?.marketSummaries.map(summary => summary.marketLabel.in('zh-TW'))).toEqual(['台股'])
    expect(loading.value).toBe(false)
  })

  it('連不上時說原因，不呈現列表', async () => {
    recordProxy.listTrades.mockRejectedValue(new BackendUnreachableError('http://x'))
    const { list, loadTrades, failureMessage } = journalUnderTest()

    await loadTrades()

    expect(list.value).toBeNull()
    expect(failureMessage.value?.in('zh-TW')).toContain('連不上')
    expect(failureMessage.value?.in('en')).toContain('Cannot reach the trading service')
  })
})

describe('useSpotTradeJournal 換篩選', () => {
  it.each([
    ['狀態', 'statusFilter', 'open', [2]],
    ['來源', 'sourceFilter', 'linked', [2]],
    ['市場', 'marketFilter', 'crypto', [2]],
    ['標的', 'symbolFilter', '2330', [1]],
  ] as const)('最近那一頁就是全部時，換%s只在手上挑，不打後端、頁首不動', async (_name, filterName, value, expectedIds) => {
    const journal = journalUnderTest()
    await journal.loadTrades()
    const header = journal.list.value

    journal[filterName].value = value
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(1)
    expect(recordProxy.findStatistics).toHaveBeenCalledTimes(1)
    expect(journal.list.value?.rows.map(row => row.id)).toEqual(expectedIds)
    expect(journal.list.value?.pendingReviewCount).toBe(header?.pendingReviewCount)
    expect(journal.list.value?.symbolOptions).toEqual(header?.symbolOptions)
    expect(journal.list.value?.tradeCountsLabel.in('zh-TW')).toBe(header?.tradeCountsLabel.in('zh-TW'))
  })

  it('待檢討只列出已平倉的', async () => {
    const { list, loadTrades, showPendingReview, statusFilter } = journalUnderTest()
    await loadTrades()

    showPendingReview()
    await nextTick()
    await flushPromises()

    expect(statusFilter.value).toBe('closed')
    expect(list.value?.rows.map(row => row.id)).toEqual([1])
  })

  it('最近那一頁裝不下時，市場篩選只補讀列表；之後換來源、回到全部都不再打後端', async () => {
    recordProxy.listTrades.mockResolvedValueOnce(new SpotTradeRecordPage(RECENT_TRADES, 250))
    const journal = journalUnderTest()
    await journal.loadTrades()
    const header = journal.list.value
    recordProxy.listTrades.mockResolvedValueOnce(new SpotTradeRecordPage([
      buildSpotRecord({ id: 2, symbol: 'BTCUSDT', market: 'crypto', status: 'open', closedAt: null, tradingStrategyId: 7 }),
      buildSpotRecord({ id: 8, symbol: 'ETHUSDT', market: 'crypto' }),
    ], 2))

    journal.marketFilter.value = 'crypto'
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(2)
    expect(recordProxy.listTrades).toHaveBeenLastCalledWith(new SpotTradeListQueryDto(null, null, 'crypto', 200), expect.any(AbortSignal))
    expect(recordProxy.findStatistics).toHaveBeenCalledTimes(1)
    expect(journal.list.value?.rows.map(row => row.id)).toEqual([2, 8])
    expect(journal.list.value?.symbolOptions).toEqual(header?.symbolOptions)
    expect(journal.list.value?.tradeCountsLabel.in('zh-TW')).toBe(header?.tradeCountsLabel.in('zh-TW'))

    journal.sourceFilter.value = 'linked'
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(2)
    expect(journal.list.value?.rows.map(row => row.id)).toEqual([2])

    journal.marketFilter.value = 'all'
    journal.sourceFilter.value = 'all'
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(2)
    expect(journal.list.value?.rows.map(row => row.id)).toEqual([1, 2])
  })
})

describe('useSpotTradeJournal 一次只有一發算數', () => {
  it('重讀時中止上一發；上一發晚回來也不蓋掉新的', async () => {
    const stale = pendingListRequest()
    const { list, loadTrades, failureMessage } = journalUnderTest()

    const first = loadTrades()
    await loadTrades()
    stale.resolve(new SpotTradeRecordPage([buildSpotRecord({ id: 9 })], 1))
    await first

    expect(stale.signal?.aborted).toBe(true)
    expect(list.value?.rows.map(row => row.id)).toEqual([1, 2])
    expect(failureMessage.value).toBeNull()
  })

  it('補讀還沒回來又換了篩選：上一發被中止，不顯示錯誤', async () => {
    recordProxy.listTrades.mockResolvedValueOnce(new SpotTradeRecordPage(RECENT_TRADES, 250))
    const journal = journalUnderTest()
    await journal.loadTrades()
    const stale = pendingListRequest()
    recordProxy.listTrades.mockResolvedValueOnce(new SpotTradeRecordPage([buildSpotRecord({ id: 1 })], 1))

    journal.marketFilter.value = 'crypto'
    await nextTick()
    journal.marketFilter.value = 'taiwanStock'
    await nextTick()
    await flushPromises()

    expect(stale.signal?.aborted).toBe(true)
    expect(journal.failureMessage.value).toBeNull()
    expect(journal.list.value?.rows.map(row => row.id)).toEqual([1])
    expect(journal.loading.value).toBe(false)
  })

  it('離開這一頁時中止還在路上的那一發', async () => {
    const stale = pendingListRequest()
    const scope = effectScope()
    const journal = scope.run(() => journalUnderTest())

    const loading = journal?.loadTrades()
    scope.stop()
    await loading

    expect(stale.signal?.aborted).toBe(true)
    expect(journal?.failureMessage.value).toBeNull()
    expect(journal?.list.value).toBeNull()
  })
})
