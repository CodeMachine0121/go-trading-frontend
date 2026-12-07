import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveKCandleProxy } from '~/infrastructure/proxy/live-k-candle-proxy'
import { signedInSessionStorage } from '../../fixtures/session-storage'

/** 後端那一端一條開著、但什麼都還沒送的串流——這裡只關心連線開在哪裡。 */
function anOpenStream() {
  const channel = new TransformStream<Uint8Array, Uint8Array>()

  return new Response(channel.readable, {
    status: 200, headers: { 'Content-Type': 'text/event-stream' },
  })
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('部署版的跟盤也走同一個網域的 /api', () => {
  it.each([
    { market: '現貨', followRoute: '/k-candles/live', symbol: 'BTCUSDT', expectedAddress: '/api/k-candles/live?symbol=BTCUSDT' },
    { market: '合約', followRoute: '/contract-k-candles/live', symbol: 'BTCUSDT', expectedAddress: '/api/contract-k-candles/live?symbol=BTCUSDT' },
    { market: '帶斜線標的的現貨', followRoute: '/k-candles/live', symbol: 'BTC/USDT', expectedAddress: '/api/k-candles/live?symbol=BTC%2FUSDT' },
  ])('跟$market時連到 $expectedAddress，並帶著這一段登入', async ({ followRoute, symbol, expectedAddress }) => {
    fetchMock.mockResolvedValueOnce(anOpenStream())

    const stop = new LiveKCandleProxy('/api', followRoute, signedInSessionStorage())
      .followKCandles(symbol, () => {})
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    stop()

    const [address, init] = fetchMock.mock.calls[0] ?? []
    expect(String(address)).toBe(expectedAddress)
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer a-proof')
  })
})
