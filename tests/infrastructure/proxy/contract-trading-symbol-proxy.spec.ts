import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContractTradingSymbolProxy } from '~/infrastructure/proxy/contract-trading-symbol-proxy'
import { signedInSessionStorage, SIGNED_IN_HEADERS } from '../../fixtures/session-storage'

const BASE_URL = 'http://localhost:8080'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ContractTradingSymbolProxy', () => {
  it('問的是合約那一邊的標的清單，順序原樣', async () => {
    const fetchMock = vi.fn().mockResolvedValue([
      { symbol: 'BTCUSDT', isWatched: true, tradingSpecification: null },
      { symbol: '1000SHIBUSDT', isWatched: false, tradingSpecification: null },
    ])
    vi.stubGlobal('$fetch', fetchMock)

    const contractTradingSymbols
      = await new ContractTradingSymbolProxy(BASE_URL, signedInSessionStorage())
        .findContractTradingSymbols()

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8080/contract-trading-symbols',
      expect.objectContaining({
        headers: SIGNED_IN_HEADERS,
      }),
    )
    expect(contractTradingSymbols.map(contract => [contract.symbol, contract.isWatched]))
      .toEqual([['BTCUSDT', true], ['1000SHIBUSDT', false]])
  })

  it('60 秒內命中短 TTL 快取，過期或失效後重新向後端讀取', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce([{ symbol: 'BTCUSDT', isWatched: true }])
      .mockResolvedValueOnce([{ symbol: 'ETHUSDT', isWatched: true }])
      .mockResolvedValueOnce([{ symbol: 'SOLUSDT', isWatched: false }])
    vi.stubGlobal('$fetch', fetchMock)
    const proxy = new ContractTradingSymbolProxy(BASE_URL, signedInSessionStorage())

    expect((await proxy.findContractTradingSymbols()).map(one => one.symbol)).toEqual(['BTCUSDT'])
    await vi.advanceTimersByTimeAsync(59_000)
    expect((await proxy.findContractTradingSymbols()).map(one => one.symbol)).toEqual(['BTCUSDT'])
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1_000)
    expect((await proxy.findContractTradingSymbols()).map(one => one.symbol)).toEqual(['ETHUSDT'])
    expect(fetchMock).toHaveBeenCalledTimes(2)

    proxy.invalidateCache()
    expect((await proxy.findContractTradingSymbols()).map(one => one.symbol)).toEqual(['SOLUSDT'])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
