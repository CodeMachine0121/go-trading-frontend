import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveKCandleProxy } from '~/infrastructure/proxy/live-k-candle-proxy'
import { BackendRequestHooks } from '~/infrastructure/proxy/backend-request-hooks'
import type { LiveKCandleUpdate } from '~/domain/models/entities/live-k-candle-update'
import type { ISessionStorageProxy } from '~/domain/interface/i-session-storage-proxy'
import { signedInSessionStorage, signedOutSessionStorage } from '../../fixtures/session-storage'

const RECONNECT_DELAY_MILLISECONDS = 3000
const MAX_RECONNECT_DELAY_MILLISECONDS = 30_000
const JITTER_RATIO = 0.2
const HIDDEN_PAUSE_GRACE_MILLISECONDS = 30_000

/**
 * 後端那一端的串流。測試只寫進原始的位元組，proxy 怎麼切成一則一則是它自己的事——
 * 從外面看到的仍然是「送進什麼、往內傳出什麼」。
 */
function anOpenStream() {
  const channel = new TransformStream<Uint8Array, Uint8Array>()
  const writer = channel.writable.getWriter()
  const encoder = new TextEncoder()

  return {
    response: new Response(channel.readable, {
      status: 200, headers: { 'Content-Type': 'text/event-stream' },
    }),
    writeRaw: (text: string) => writer.write(encoder.encode(text)),
    send: (body: string) => writer.write(encoder.encode(`data: ${body}\n\n`)),
    drop: () => writer.abort(new Error('連線掉了')),
  }
}

function aWireUpdate(status: string, overrides: Record<string, string | null> = {}) {
  return JSON.stringify({
    symbol: 'BTCUSDT',
    status,
    kCandle: {
      symbol: 'BTCUSDT',
      openTime: '2026-09-03T10:00:00Z',
      open: '100.5',
      high: '120',
      low: '90',
      close: '118.25',
      volume: '12.5',
      quoteVolume: '1400.75',
      takerBuyBaseVolume: '7.25',
      takerBuyQuoteVolume: '800.5',
      ...overrides,
    },
  })
}

const fetchMock = vi.fn<typeof fetch>()

/** 每一則開過的跟盤。結束時一律停掉，免得上一則的跟盤聽到下一則切分頁。 */
const followings: (() => void)[] = []

function requestAt(index: number) {
  const call = fetchMock.mock.calls[index]
  if (call === undefined) {
    throw new Error(`沒有第 ${index + 1} 次連線`)
  }

  return { url: String(call[0]), init: call[1] ?? {} }
}

function follow(
  options: {
    followRoute?: string
    sessionStorage?: ISessionStorageProxy
    hooks?: BackendRequestHooks
    random?: () => number
  } = {},
) {
  const received: LiveKCandleUpdate[] = []
  const onResume = vi.fn<(pausedSince: Date) => void>()
  const stop = new LiveKCandleProxy(
    'http://backend.test',
    options.followRoute ?? '/k-candles/live',
    options.sessionStorage ?? signedInSessionStorage(),
    options.hooks,
    RECONNECT_DELAY_MILLISECONDS,
    MAX_RECONNECT_DELAY_MILLISECONDS,
    JITTER_RATIO,
    // 0.5 是浮動的正中間：間隔不多不少，就是那一步本身。
    options.random ?? vi.fn().mockReturnValue(0.5),
    HIDDEN_PAUSE_GRACE_MILLISECONDS,
  ).followKCandles('BTCUSDT', update => received.push(update), onResume)
  followings.push(stop)

  return { received, stop, onResume }
}

async function followAnOpenStream() {
  const stream = anOpenStream()
  fetchMock.mockResolvedValueOnce(stream.response)
  const following = follow()
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

  return { ...following, stream }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

/** 分頁在不在前景。測試要切的時候才切；每一則結束時切回前景。 */
let tabHidden = false

function switchTab(hidden: boolean) {
  tabHidden = hidden
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  tabHidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => tabHidden })
  Object.defineProperty(document, 'visibilityState', {
    configurable: true, get: () => (tabHidden ? 'hidden' : 'visible'),
  })
})

afterEach(() => {
  for (const stop of followings.splice(0)) {
    stop()
  }
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'hidden')
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('跟一個交易標的', () => {
  it('跟的是被指名的那一檔，並帶著這一段登入', async () => {
    await followAnOpenStream()

    const { url, init } = requestAt(0)
    expect(url).toBe('http://backend.test/k-candles/live?symbol=BTCUSDT')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer a-proof')
  })

  it('沒有記著任何一段登入時不帶身分，而不是帶一個空的', async () => {
    fetchMock.mockResolvedValueOnce(anOpenStream().response)

    follow({ sessionStorage: signedOutSessionStorage() })

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(new Headers(requestAt(0).init.headers).has('Authorization')).toBe(false)
  })

  it('回傳的就是怎麼停：停了之後連線被收掉，也不再說它停了', async () => {
    const { stop, received } = await followAnOpenStream()

    stop()

    expect(requestAt(0).init.signal?.aborted).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(received).toHaveLength(0)
  })
})

describe('把送來的一則收乾淨再往內傳', () => {
  it('數字一律轉成精確小數，時間轉成時刻', async () => {
    const { received, stream } = await followAnOpenStream()

    await stream.send(aWireUpdate('forming'))

    await vi.waitFor(() => expect(received).toHaveLength(1))
    const update = received[0]
    expect(update?.status).toBe('forming')
    expect(update?.kCandle?.openTime.toISOString()).toBe('2026-09-03T10:00:00.000Z')
    expect(update?.kCandle?.open.toString()).toBe('100.5')
    expect(update?.kCandle?.close.toString()).toBe('118.25')
    expect(update?.kCandle?.volume.toString()).toBe('12.5')
    expect(update?.kCandle?.takerBuyQuoteVolume?.toString()).toBe('800.5')
  })

  it('一則被切成兩段送到時，仍然只往內傳一則完整的', async () => {
    const { received, stream } = await followAnOpenStream()
    const body = aWireUpdate('forming')

    await stream.writeRaw(`data: ${body.slice(0, 20)}`)
    await stream.writeRaw(`${body.slice(20)}\n\n`)
    await stream.send(aWireUpdate('closed'))

    await vi.waitFor(() => expect(received).toHaveLength(2))
    expect(received.map(update => update.status)).toEqual(['forming', 'closed'])
  })

  it('一段裡同時送到好幾則時，一則一則依序往內傳', async () => {
    const { received, stream } = await followAnOpenStream()

    await stream.writeRaw(`data: ${aWireUpdate('forming')}\n\ndata: ${aWireUpdate('closed')}\n\n`)

    await vi.waitFor(() => expect(received).toHaveLength(2))
    expect(received.map(update => update.status)).toEqual(['forming', 'closed'])
  })

  it('換行用 \\r\\n、而且剛好斷在 \\r 與 \\n 之間時，不會多切出一則', async () => {
    const { received, stream } = await followAnOpenStream()
    const body = aWireUpdate('forming')

    await stream.writeRaw(`data: ${body.slice(0, 20)}\r`)
    await stream.writeRaw(`\ndata: ${body.slice(20)}\r\n\r\n`)
    await stream.send(aWireUpdate('closed'))

    // 切錯的話，那兩行會變成兩則各自讀不懂的半截而被略過，只剩後面那一則。
    await vi.waitFor(() => expect(received).toHaveLength(2))
    expect(received.map(update => update.status)).toEqual(['forming', 'closed'])
  })

  it('走完的那一根照樣往內傳，狀態如實保留', async () => {
    const { received, stream } = await followAnOpenStream()

    await stream.send(aWireUpdate('closed'))

    await vi.waitFor(() => expect(received[0]?.status).toBe('closed'))
  })

  it('說即時已停止的那一則沒有 K 線可談', async () => {
    const { received, stream } = await followAnOpenStream()

    await stream.send(JSON.stringify({ symbol: 'BTCUSDT', status: 'stalled' }))

    await vi.waitFor(() => expect(received[0]?.status).toBe('stalled'))
    expect(received[0]?.kCandle).toBeNull()
  })

  it('認不得的狀態一律當成即時已停止', async () => {
    // 認不得就是不知道它是不是活的，而「假裝還活著」是這裡唯一不能犯的錯。
    const { received, stream } = await followAnOpenStream()

    await stream.send(aWireUpdate('somethingNew'))

    await vi.waitFor(() => expect(received[0]?.status).toBe('stalled'))
  })

  it('讀不懂的那一則就當作沒發生', async () => {
    // 把半根 K 線往內傳，比少一則更糟。
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { received, stream } = await followAnOpenStream()

    await stream.send('這根本不是一則更新')
    await stream.send(aWireUpdate('forming'))

    await vi.waitFor(() => expect(received).toHaveLength(1))
    expect(received[0]?.status).toBe('forming')
  })
})

describe('即時通道對這個市場不報的數字', () => {
  it('後端不帶那一項時原樣傳成沒有值，不換成零', async () => {
    // 換成 0 的話，「這個市場不報它」與「這五分鐘沒有成交」就再也分不開了。
    const { received, stream } = await followAnOpenStream()

    await stream.send(aWireUpdate('forming', {
      quoteVolume: null,
      takerBuyBaseVolume: null,
      takerBuyQuoteVolume: null,
      volume: '0',
    }))

    await vi.waitFor(() => expect(received).toHaveLength(1))
    const update = received[0]
    expect(update?.kCandle?.quoteVolume).toBeNull()
    expect(update?.kCandle?.takerBuyBaseVolume).toBeNull()
    expect(update?.kCandle?.takerBuyQuoteVolume).toBeNull()
    // 成交量真的是零：它有值，只是那個值是零。
    expect(update?.kCandle?.volume.toString()).toBe('0')
  })

  it('這一檔沒有即時更新可給時，那一則沒有 K 線可談', async () => {
    // 它與「停了」是不同的兩件事：這一種不會自己好。
    const { received, stream } = await followAnOpenStream()

    await stream.send(aWireUpdate('unavailable'))

    await vi.waitFor(() => expect(received[0]?.status).toBe('unavailable'))
    expect(received[0]?.kCandle).toBeNull()
  })

  it('市場收盤的那一則原樣帶進來，不被當成認不得而說成停了', async () => {
    // 認不得的狀態會被當成「停了」。收盤若落進那一條路，畫面就會承諾一個
    // 要等到明天才會發生的恢復。
    const { received, stream } = await followAnOpenStream()

    await stream.send(aWireUpdate('marketClosed'))

    await vi.waitFor(() => expect(received[0]?.status).toBe('marketClosed'))
    expect(received[0]?.kCandle).toBeNull()
  })
})

describe('LiveKCandleProxy 跟的是它被交代的那一條', () => {
  it('合約那一條連的是合約的通道，送來的更新照同一份形狀讀', async () => {
    const stream = anOpenStream()
    fetchMock.mockResolvedValueOnce(stream.response)
    const { received } = follow({ followRoute: '/contract-k-candles/live' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await stream.send(aWireUpdate('forming'))

    expect(requestAt(0).url).toBe('http://backend.test/contract-k-candles/live?symbol=BTCUSDT')
    await vi.waitFor(() => expect(received[0]?.status).toBe('forming'))
    expect(received[0]?.kCandle?.close.toString()).toBe('118.25')
  })
})

describe('LiveKCandleProxy 分得出停了與結束了', () => {
  it('連線掉了說停了，之後帶著當下那一份登入重接', async () => {
    vi.useFakeTimers()
    const sessionStorage = signedInSessionStorage('a-proof')
    const first = anOpenStream()
    const second = anOpenStream()
    fetchMock.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response)
    const { received } = follow({ sessionStorage })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await first.drop()
    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['stalled']))
    // 跟了一陣子，登入憑證已經換過一輪。
    vi.mocked(sessionStorage.readSession).mockReturnValue(
      signedInSessionStorage('a-renewed-proof').readSession())
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(new Headers(requestAt(1).init.headers).get('Authorization')).toBe('Bearer a-renewed-proof')
    await second.send(aWireUpdate('forming'))
    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['stalled', 'forming']))
  })

  it('連不上後端也說停了，之後再試', async () => {
    vi.useFakeTimers()
    fetchMock.mockRejectedValueOnce(new TypeError('連不上')).mockResolvedValueOnce(anOpenStream().response)
    const { received } = follow()

    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['stalled']))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('停了之後就不再重接', async () => {
    vi.useFakeTimers()
    const stream = anOpenStream()
    fetchMock.mockResolvedValueOnce(stream.response)
    const { stop, received } = follow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await stream.drop()
    await vi.waitFor(() => expect(received).toHaveLength(1))

    stop()
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS * 2)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([404, 409, 503])('通道一開始就被拒絕（%i）時說結束了，不再重試', async (status) => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(new Response(null, { status }))
    const { received } = follow()

    await vi.waitFor(() => expect(received).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS * 2)

    expect(received.map(update => update.status)).toEqual(['ended'])
    expect(received[0]?.kCandle).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('LiveKCandleProxy 不把別人的錯當成自己斷線', () => {
  it('畫面處理一則時出了錯，略過那一則，通道照樣開著、不重接', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stream = anOpenStream()
    fetchMock.mockResolvedValueOnce(stream.response)
    const received: string[] = []
    followings.push(new LiveKCandleProxy('http://backend.test', '/k-candles/live', signedInSessionStorage(),
      undefined, RECONNECT_DELAY_MILLISECONDS)
      .followKCandles('BTCUSDT', (update) => {
        if (update.status === 'forming') {
          throw new Error('畫面那一邊壞了')
        }
        received.push(update.status)
      }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await stream.send(aWireUpdate('forming'))
    await stream.send(aWireUpdate('closed'))

    await vi.waitFor(() => expect(received).toEqual(['closed']))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('回覆不是事件串流時（例如前面那一層代答的錯誤頁）說結束了，不一再重接', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(new Response('<html>維護中</html>', {
      status: 200, headers: { 'Content-Type': 'text/html' },
    }))
    const { received } = follow()

    await vi.waitFor(() => expect(received).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS * 2)

    expect(received.map(update => update.status)).toEqual(['ended'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('停了之後不留下等著重接的計時', async () => {
    vi.useFakeTimers()
    const stream = anOpenStream()
    fetchMock.mockResolvedValueOnce(stream.response)
    const { stop, received } = follow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await stream.drop()
    await vi.waitFor(() => expect(received).toHaveLength(1))

    stop()

    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('LiveKCandleProxy 遇到登入過期', () => {
  it('救得回這一段登入時，帶著新的那一份再接一次，不說結束了', async () => {
    const sessionStorage = signedInSessionStorage('an-expired-proof')
    const recoverSession = vi.fn(async () => {
      vi.mocked(sessionStorage.readSession).mockReturnValue(
        signedInSessionStorage('a-renewed-proof').readSession())
      return true
    })
    const stream = anOpenStream()
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(stream.response)
    const { received } = follow({ sessionStorage, hooks: new BackendRequestHooks(undefined, recoverSession) })

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    await stream.send(aWireUpdate('forming'))

    expect(recoverSession).toHaveBeenCalledTimes(1)
    expect(new Headers(requestAt(1).init.headers).get('Authorization')).toBe('Bearer a-renewed-proof')
    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['forming']))
  })

  it('救不回來時說結束了，並與其他打後端的路一樣把人登出', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
    const sessionStorage = signedInSessionStorage()
    const onSignedOut = vi.fn()
    const recoverSession = vi.fn(async () => false)
    const { received } = follow({
      sessionStorage, hooks: new BackendRequestHooks(onSignedOut, recoverSession),
    })

    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['ended']))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sessionStorage.clearSession).toHaveBeenCalledTimes(1)
    expect(onSignedOut).toHaveBeenCalledTimes(1)
  })

  it('救回來之後仍被拒絕時說結束了並登出，不再無限地救', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
    const onSignedOut = vi.fn()
    const recoverSession = vi.fn(async () => true)
    const { received } = follow({ hooks: new BackendRequestHooks(onSignedOut, recoverSession) })

    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['ended']))
    expect(recoverSession).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onSignedOut).toHaveBeenCalledTimes(1)
  })

  it('跟了一陣子、斷線重接時才遇到過期，也一樣先救回來', async () => {
    vi.useFakeTimers()
    const first = anOpenStream()
    const second = anOpenStream()
    fetchMock
      .mockResolvedValueOnce(first.response)
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(second.response)
    const recoverSession = vi.fn(async () => true)
    const { received } = follow({ hooks: new BackendRequestHooks(undefined, recoverSession) })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await first.drop()
    await vi.waitFor(() => expect(received).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(recoverSession).toHaveBeenCalledTimes(1)
    await second.send(aWireUpdate('forming'))
    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['stalled', 'forming']))
  })

  it('還在救的時候就停了，救完也不再接、不登出', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
    const onSignedOut = vi.fn()
    const recovery = Promise.withResolvers<boolean>()
    const recoverSession = vi.fn(() => recovery.promise)
    const { stop, received } = follow({ hooks: new BackendRequestHooks(onSignedOut, recoverSession) })
    await vi.waitFor(() => expect(recoverSession).toHaveBeenCalledTimes(1))

    stop()
    recovery.resolve(false)
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onSignedOut).not.toHaveBeenCalled()
    expect(received).toHaveLength(0)
  })
})

describe('LiveKCandleProxy 接連重接失敗時越等越久', () => {
  it('每失敗一次間隔加倍，到三十秒為止', async () => {
    vi.useFakeTimers()
    fetchMock.mockRejectedValue(new TypeError('連不上'))
    follow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    for (const [attempt, delay] of [3000, 6000, 12_000, 24_000, 30_000, 30_000].entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(fetchMock).toHaveBeenCalledTimes(attempt + 1)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchMock).toHaveBeenCalledTimes(attempt + 2)
    }
  })

  it.each([
    { random: 0, delay: 2400 },
    { random: 1, delay: 3600 },
  ])('間隔上下浮動兩成（亂數 $random → $delay 毫秒）', async ({ random, delay }) => {
    vi.useFakeTimers()
    fetchMock.mockRejectedValue(new TypeError('連不上'))
    follow({ random: () => random })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('連線收到過任何一行（包括保活註解）才算接上：之後再斷，從頭等起', async () => {
    vi.useFakeTimers()
    const first = anOpenStream()
    const second = anOpenStream()
    const third = anOpenStream()
    fetchMock
      .mockResolvedValueOnce(first.response)
      .mockResolvedValueOnce(second.response)
      .mockResolvedValueOnce(third.response)
    const { received } = follow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    // 第一條什麼都沒收到就斷：下一次等三秒，再下一次就要等六秒。
    await first.drop()
    await vi.waitFor(() => expect(received).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // 第二條只收到一行保活註解就斷：那也是接上了，所以又回到三秒。
    await second.writeRaw(': ping\n\n')
    await second.drop()
    await vi.waitFor(() => expect(received).toHaveLength(2))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('接上就斷、一行都沒收到時，間隔照樣加長', async () => {
    vi.useFakeTimers()
    const first = anOpenStream()
    const second = anOpenStream()
    fetchMock.mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response)
      .mockResolvedValueOnce(anOpenStream().response)
    const { received } = follow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    await first.drop()
    await vi.waitFor(() => expect(received).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)
    await second.drop()
    await vi.waitFor(() => expect(received).toHaveLength(2))
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(RECONNECT_DELAY_MILLISECONDS)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('後端的保活註解不是一則更新：不往內傳，也不被當成讀不懂', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { received, stream } = await followAnOpenStream()

    await stream.writeRaw(': ping\n\n')
    await stream.send(aWireUpdate('forming'))

    await vi.waitFor(() => expect(received).toHaveLength(1))
    expect(received[0]?.status).toBe('forming')
    expect(warn).not.toHaveBeenCalled()
  })

  it('斷了又接、接了又斷很多次，也不在任何訊號上累積等著的收尾，停了之後不留計時', async () => {
    vi.useFakeTimers()
    const addEventListener = vi.spyOn(AbortSignal.prototype, 'addEventListener')
    fetchMock.mockRejectedValue(new TypeError('連不上'))
    const { stop, received } = follow()

    for (let cycle = 0; cycle < 20; cycle += 1) {
      await vi.advanceTimersByTimeAsync(MAX_RECONNECT_DELAY_MILLISECONDS)
    }
    expect(received.length).toBeGreaterThanOrEqual(20)
    expect(addEventListener.mock.calls.filter(([type]) => type === 'abort')).toHaveLength(0)

    stop()

    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('LiveKCandleProxy 在背景分頁裡暫停', () => {
  it('切到背景不到寬限就回來：連線一直都在，也不說停了', async () => {
    vi.useFakeTimers()
    const { received, stream } = await followAnOpenStream()

    switchTab(true)
    await vi.advanceTimersByTimeAsync(HIDDEN_PAUSE_GRACE_MILLISECONDS - 1)
    switchTab(false)
    await vi.advanceTimersByTimeAsync(HIDDEN_PAUSE_GRACE_MILLISECONDS)

    expect(requestAt(0).init.signal?.aborted).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await stream.send(aWireUpdate('forming'))
    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['forming']))
  })

  it('在背景待滿寬限就收掉連線，不說停了、不重接；回到前景立刻接回並說從何時暫停', async () => {
    vi.useFakeTimers()
    const second = anOpenStream()
    fetchMock.mockResolvedValueOnce(anOpenStream().response).mockResolvedValueOnce(second.response)
    const { received, onResume } = follow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    switchTab(true)
    await vi.advanceTimersByTimeAsync(HIDDEN_PAUSE_GRACE_MILLISECONDS)
    const pausedAt = new Date()

    expect(requestAt(0).init.signal?.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(MAX_RECONNECT_DELAY_MILLISECONDS * 4)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(received).toHaveLength(0)
    expect(onResume).not.toHaveBeenCalled()

    switchTab(false)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onResume).toHaveBeenCalledTimes(1)
    expect(onResume.mock.calls[0]?.[0].getTime()).toBe(pausedAt.getTime())
    await second.send(aWireUpdate('forming'))
    await vi.waitFor(() => expect(received.map(update => update.status)).toEqual(['forming']))
  })

  it('一開始就在背景：先不接，回到前景才接，並說一次從何時暫停', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(anOpenStream().response)
    tabHidden = true
    const startedAt = new Date()
    const { onResume } = follow()
    await vi.advanceTimersByTimeAsync(HIDDEN_PAUSE_GRACE_MILLISECONDS * 2)

    expect(fetchMock).not.toHaveBeenCalled()

    switchTab(false)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onResume).toHaveBeenCalledTimes(1)
    expect(onResume.mock.calls[0]?.[0].getTime()).toBe(startedAt.getTime())
  })

  it('停了之後不再理會分頁切換', async () => {
    const removeEventListener = vi.spyOn(document, 'removeEventListener')
    const { stop } = await followAnOpenStream()

    stop()

    expect(removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    switchTab(true)
    switchTab(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
