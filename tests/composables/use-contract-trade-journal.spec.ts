// @vitest-environment nuxt
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { ContractTradeJournalApplication } from '~/application/contract-trade-journal-application'
import { ContractTradeJournalService } from '~/domain/service/contract-trade-journal-service'
import type { IContractTradeRecordProxy } from '~/domain/interface/i-contract-trade-record-proxy'
import type { ITradingStrategyProxy } from '~/domain/interface/i-trading-strategy-proxy'
import type { IKCandleContractProxy } from '~/domain/interface/i-k-candle-contract-proxy'
import { ContractTradeListQueryDto } from '~/domain/models/dto/contract-trade-list-query-dto'
import type { ContractTradeRecordPage } from '~/domain/models/entities/contract-trade-record-page'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import {
  buildPage, buildStatistics, buildSummary, contractTradeRecordProxyMock, kCandleContractProxyMock, tradingStrategyProxyMock,
} from '../fixtures/contract-trade-journal'

const recordProxy = contractTradeRecordProxyMock()

function journalUnderTest() {
  return useContractTradeJournal(new ContractTradeJournalApplication(new ContractTradeJournalService(
    recordProxy as unknown as IContractTradeRecordProxy,
    tradingStrategyProxyMock() as unknown as ITradingStrategyProxy,
    kCandleContractProxyMock() as unknown as IKCandleContractProxy)))
}

const RECENT_TRADES = [
  buildSummary({ id: 1, status: 'closed', symbol: 'BTCUSDT' }),
  buildSummary({ id: 2, status: 'open', symbol: 'ETHUSDT' }),
  buildSummary({ id: 3, status: 'reviewed', symbol: 'BTCUSDT', tradingStrategyId: null }),
]

/** 一發不會自己回來的請求：記下它收到的中止訊號，由測試決定它何時、怎麼結束。 */
function pendingListRequest() {
  const request: {
    signal: AbortSignal | undefined
    resolve: (page: ContractTradeRecordPage) => void
  } = { signal: undefined, resolve: () => {} }
  recordProxy.listTrades.mockImplementationOnce((_query: ContractTradeListQueryDto, signal?: AbortSignal) => {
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
  recordProxy.listTrades.mockResolvedValue(buildPage(RECENT_TRADES))
  recordProxy.findStatistics.mockResolvedValue(buildStatistics())
})

describe('useContractTradeJournal 進頁', () => {
  it('讀一次最近 200 筆與 30 天統計，畫出列表與頁首', async () => {
    const { list, loadTrades, loading } = journalUnderTest()

    await loadTrades()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(1)
    expect(recordProxy.listTrades).toHaveBeenCalledWith(new ContractTradeListQueryDto(null, null, 200), expect.any(AbortSignal))
    expect(recordProxy.findStatistics).toHaveBeenCalledTimes(1)
    expect(recordProxy.findStatistics).toHaveBeenCalledWith('30d', expect.any(AbortSignal))
    expect(list.value?.rows.map(row => row.id)).toEqual([1, 2, 3])
    expect(list.value?.pendingReviewCount).toBe(1)
    expect(loading.value).toBe(false)
  })

  it('連不上時整塊說明連不上，不呈現空的列表', async () => {
    recordProxy.listTrades.mockRejectedValue(new BackendUnreachableError('http://x'))
    const { list, loadTrades, failureMessage } = journalUnderTest()

    await loadTrades()

    expect(list.value).toBeNull()
    expect(failureMessage.value?.in('zh-TW')).toContain('連不上交易服務')
  })
})

describe('useContractTradeJournal 換篩選', () => {
  it.each([
    ['狀態', 'statusFilter', 'closed', [1]],
    ['來源', 'sourceFilter', 'selfJudged', [3]],
    ['標的', 'symbolFilter', 'BTCUSDT', [1, 3]],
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

  it('最近那一頁裝不下時，狀態篩選只補讀列表；之後換來源、回到全部都不再打後端', async () => {
    recordProxy.listTrades.mockResolvedValueOnce(buildPage(RECENT_TRADES, 250))
    const journal = journalUnderTest()
    await journal.loadTrades()
    const header = journal.list.value
    recordProxy.listTrades.mockResolvedValueOnce(buildPage([
      buildSummary({ id: 2, status: 'open', symbol: 'ETHUSDT' }),
      buildSummary({ id: 7, status: 'open', symbol: 'SOLUSDT' }),
    ], 2))

    journal.statusFilter.value = 'open'
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(2)
    expect(recordProxy.listTrades).toHaveBeenLastCalledWith(new ContractTradeListQueryDto('open', null, 200), expect.any(AbortSignal))
    expect(recordProxy.findStatistics).toHaveBeenCalledTimes(1)
    expect(journal.list.value?.rows.map(row => row.id)).toEqual([2, 7])
    expect(journal.list.value?.symbolOptions).toEqual(header?.symbolOptions)
    expect(journal.list.value?.pendingReviewCount).toBe(header?.pendingReviewCount)
    expect(journal.list.value?.tradeCountsLabel.in('zh-TW')).toBe(header?.tradeCountsLabel.in('zh-TW'))

    journal.sourceFilter.value = 'selfJudged'
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(2)
    expect(journal.list.value?.emptyMessage?.in('zh-TW')).toBe('沒有符合篩選的交易')

    journal.statusFilter.value = 'all'
    journal.sourceFilter.value = 'all'
    await nextTick()
    await flushPromises()

    expect(recordProxy.listTrades).toHaveBeenCalledTimes(2)
    expect(journal.list.value?.rows.map(row => row.id)).toEqual([1, 2, 3])
  })
})

describe('useContractTradeJournal 一次只有一發算數', () => {
  it('重讀時中止上一發；上一發晚回來也不蓋掉新的', async () => {
    const stale = pendingListRequest()
    const { list, loadTrades, failureMessage } = journalUnderTest()

    const first = loadTrades()
    await loadTrades()
    stale.resolve(buildPage([buildSummary({ id: 99 })]))
    await first

    expect(stale.signal?.aborted).toBe(true)
    expect(list.value?.rows.map(row => row.id)).toEqual([1, 2, 3])
    expect(failureMessage.value).toBeNull()
  })

  it('補讀還沒回來又換了篩選：上一發被中止，不顯示錯誤', async () => {
    recordProxy.listTrades.mockResolvedValueOnce(buildPage(RECENT_TRADES, 250))
    const journal = journalUnderTest()
    await journal.loadTrades()
    const stale = pendingListRequest()
    recordProxy.listTrades.mockResolvedValueOnce(buildPage([buildSummary({ id: 1, status: 'closed', symbol: 'BTCUSDT' })], 1))

    journal.statusFilter.value = 'open'
    await nextTick()
    journal.statusFilter.value = 'closed'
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
