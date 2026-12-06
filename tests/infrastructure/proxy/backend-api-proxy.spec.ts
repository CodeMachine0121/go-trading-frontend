import { createFetchError, type FetchContext } from 'ofetch'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AssistantConversationProxy } from '~/infrastructure/proxy/assistant-conversation-proxy'
import { BackendHealthProxy } from '~/infrastructure/proxy/backend-health-proxy'
import { BackendApiProxy, type BackendRequestOptions, DEFAULT_REQUEST_TIMEOUT_MILLISECONDS } from '~/infrastructure/proxy/backend-api-proxy'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BackendRequestTimeoutError } from '~/domain/errors/backend-request-timeout-error'
import { LocalizedError } from '~/domain/errors/localized-error'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { IndicatorCalculationProxy } from '~/infrastructure/proxy/indicator-calculation-proxy'
import { KCandleProxy } from '~/infrastructure/proxy/k-candle-proxy'
import { StrategyBotProxy } from '~/infrastructure/proxy/strategy-bot-proxy'
import { TradingStrategyProxy } from '~/infrastructure/proxy/trading-strategy-proxy'
import { IndicatorCalculationRequestDomain } from '~/domain/models/domains/indicator-calculation-request-domain'
import { IndicatorCalculationRequestDto } from '~/domain/models/dto/indicator-calculation-request-dto'
import { ObservationWindowVo } from '~/domain/models/vo/observation-window-vo'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { BackendRequestHooks } from '~/infrastructure/proxy/backend-request-hooks'

// 「畫面正在等」是在發請求的那一層報到的。這一組經由兩支真的 proxy 來問它——
// 那一層本身是抽象的，而它的行為只有透過繼承它的 proxy 才看得到。

const BASE_URL = 'http://localhost:8080'

const CONVERSATION_WIRE = { id: 5, lastActiveAt: '2026-09-23T10:00:00.000Z', messages: [] }

function rejectionOf(status: number) {
  return createFetchError({
    request: BASE_URL,
    options: {},
    response: { status, statusText: 'rejected', _data: { message: '不行' } },
  } as unknown as FetchContext)
}

/** 一次報到：`beginWaiting` 被叫到時交出去的那個「結束了」也是替身，才數得到它被叫了幾次。 */
function waitingProbe() {
  const endWaiting = vi.fn()
  const beginWaiting = vi.fn(() => endWaiting)

  return { beginWaiting, endWaiting }
}

function conversationProxy(
  beginWaiting: () => () => void,
  recoverSession: () => Promise<boolean> = async () => false,
) {
  return new AssistantConversationProxy(
    BASE_URL, signedInSessionStorage(), new BackendRequestHooks(vi.fn(), recoverSession, beginWaiting))
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('BackendApiProxy：使用者在等的那一發要報到', () => {
  it('一發送出去、還沒回來時，已經報到而且還沒結束', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    vi.stubGlobal('$fetch', vi.fn(() => new Promise(() => {})))

    void conversationProxy(beginWaiting).getConversation(5)
    await Promise.resolve()

    expect(beginWaiting).toHaveBeenCalledTimes(1)
    expect(endWaiting).not.toHaveBeenCalled()
  })

  it('那一發回來之後結束一次', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue(CONVERSATION_WIRE))

    await conversationProxy(beginWaiting).getConversation(5)

    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it('那一發失敗時照樣結束一次，而失敗照舊往上拋', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(rejectionOf(400)))

    await expect(conversationProxy(beginWaiting).getConversation(5))
      .rejects.toBeInstanceOf(BackendRequestRejectedError)
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it('過期、救回、重送成功——對使用者是同一件事，只報到一次', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    vi.stubGlobal('$fetch', vi.fn()
      .mockRejectedValueOnce(rejectionOf(401))
      .mockResolvedValueOnce(CONVERSATION_WIRE))

    await conversationProxy(beginWaiting, async () => true).getConversation(5)

    expect(beginWaiting).toHaveBeenCalledTimes(1)
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it('「是不是背景的」不是給後端的，不跟著送出去', async () => {
    const fetchMock = vi.fn().mockResolvedValue(CONVERSATION_WIRE)
    vi.stubGlobal('$fetch', fetchMock)

    await conversationProxy(vi.fn(() => () => {})).refreshConversation(5)

    expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty('background')
  })
})

describe('BackendApiProxy：連線燈的檢查是使用者在等的', () => {
  it('連線燈的檢查報到——它不定期去問，只在打開時與按下重新檢查時才問', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ status: 'Healthy' }))

    await new BackendHealthProxy(
      BASE_URL, signedInSessionStorage(), new BackendRequestHooks(vi.fn(), async () => false, beginWaiting))
      .fetchBackendHealth()

    expect(beginWaiting).toHaveBeenCalledTimes(1)
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })
})

describe('BackendApiProxy：背景的那幾發不報到', () => {
  it('助手作答中的回頭詢問不報到', async () => {
    const { beginWaiting } = waitingProbe()
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue(CONVERSATION_WIRE))

    await conversationProxy(beginWaiting).refreshConversation(5)

    expect(beginWaiting).not.toHaveBeenCalled()
  })
})

class DirectBackendProxy extends BackendApiProxy {
  send<TWire>(path: string, options?: BackendRequestOptions): Promise<TWire> {
    return this.requestBackend<TWire>(path, options)
  }
}

function abortAwareFetchMock() {
  return vi.fn((_url: string, options?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
    const signal = options?.signal
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'))
      return
    }
    signal?.addEventListener('abort', () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    }, { once: true })
  }))
}

describe('BackendApiProxy：中止、逾時與錯誤區分', () => {
  it('呼叫端送出前已中止時不發請求，立刻拋出 RequestAbortedError 並結束等待', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    const fetchMock = vi.fn()
    vi.stubGlobal('$fetch', fetchMock)
    const controller = new AbortController()
    controller.abort()
    const proxy = new DirectBackendProxy(
      BASE_URL, signedInSessionStorage(), new BackendRequestHooks(vi.fn(), async () => false, beginWaiting))

    const failure = await proxy.send('/test', { signal: controller.signal }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(RequestAbortedError)
    expect(failure).not.toBeInstanceOf(LocalizedError)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it('進行中由呼叫端中止時拋出 RequestAbortedError（不是 LocalizedError）並結束等待', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    const fetchMock = abortAwareFetchMock()
    vi.stubGlobal('$fetch', fetchMock)
    const controller = new AbortController()
    const proxy = new DirectBackendProxy(
      BASE_URL, signedInSessionStorage(), new BackendRequestHooks(vi.fn(), async () => false, beginWaiting))

    const pending = proxy.send('/test', { signal: controller.signal })
    await Promise.resolve()
    controller.abort()

    const failure = await pending.catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(RequestAbortedError)
    expect(failure).not.toBeInstanceOf(LocalizedError)
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it('超過預設時限未回應時拋出 BackendRequestTimeoutError（屬 LocalizedError）並結束等待', async () => {
    vi.useFakeTimers()
    const { beginWaiting, endWaiting } = waitingProbe()
    const fetchMock = abortAwareFetchMock()
    vi.stubGlobal('$fetch', fetchMock)
    const proxy = new DirectBackendProxy(
      BASE_URL, signedInSessionStorage(), new BackendRequestHooks(vi.fn(), async () => false, beginWaiting))

    const pending = proxy.send('/slow')
    const caught = pending.catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MILLISECONDS)

    const failure = await caught
    expect(failure).toBeInstanceOf(BackendRequestTimeoutError)
    expect(failure).toBeInstanceOf(LocalizedError)
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it('timeoutMs 與 refusalMeansSignedOut 不會跟著送進 $fetch 選項', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('$fetch', fetchMock)
    const proxy = new DirectBackendProxy(BASE_URL, signedInSessionStorage())

    await proxy.send('/test', { timeoutMs: 5_000, refusalMeansSignedOut: false })

    const passedOptions = fetchMock.mock.calls[0]?.[1]
    expect(passedOptions).not.toHaveProperty('timeoutMs')
    expect(passedOptions).not.toHaveProperty('refusalMeansSignedOut')
    expect(passedOptions).toHaveProperty('signal', expect.any(AbortSignal))
  })

  it('401 救回憑證期間若呼叫端中止，不再重送並拋出 RequestAbortedError', async () => {
    const { beginWaiting, endWaiting } = waitingProbe()
    const controller = new AbortController()
    let finishRecover: (ok: boolean) => void = () => {}
    const recoverSession = vi.fn(() => new Promise<boolean>((resolve) => {
      finishRecover = resolve
    }))
    const fetchMock = vi.fn().mockRejectedValueOnce(rejectionOf(401))
    vi.stubGlobal('$fetch', fetchMock)
    const proxy = new DirectBackendProxy(
      BASE_URL, signedInSessionStorage(), new BackendRequestHooks(vi.fn(), recoverSession, beginWaiting))

    const pending = proxy.send('/protected', { signal: controller.signal })
    await Promise.resolve()
    await Promise.resolve()
    controller.abort()
    finishRecover(true)

    await expect(pending).rejects.toBeInstanceOf(RequestAbortedError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(endWaiting).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      name: '指標計算（180s）',
      timeoutMs: 180_000,
      invoke: () => new IndicatorCalculationProxy(BASE_URL, signedInSessionStorage()).calculateIndicator(
        new IndicatorCalculationRequestDomain(new IndicatorCalculationRequestDto(
          'BTCUSDT',
          '5m',
          new ObservationWindowVo(new Date('2026-09-02T09:00:00.000Z'), null),
          'package indicator\nfunc Compute() {}',
          'float',
          [],
        )),
      ),
    },
    {
      name: '策略機器人立即運算（130s）',
      timeoutMs: 130_000,
      invoke: () => new StrategyBotProxy(BASE_URL, signedInSessionStorage()).runRoundNow(1),
    },
    {
      name: '合約交易比對（180s）',
      timeoutMs: 180_000,
      invoke: () => new TradingStrategyProxy(BASE_URL, signedInSessionStorage()).findContractTradeComparison(1),
    },
    {
      name: '現貨交易比對（180s）',
      timeoutMs: 180_000,
      invoke: () => new TradingStrategyProxy(BASE_URL, signedInSessionStorage()).findSpotTradeComparison(1),
    },
    {
      name: 'K 線補齊（120s）',
      timeoutMs: 120_000,
      invoke: () => new KCandleProxy(BASE_URL, signedInSessionStorage()).catchUpSymbol('BTCUSDT'),
    },
  ])('重型端點 $name 覆寫較長逾時上限', async ({ timeoutMs, invoke }) => {
    vi.useFakeTimers()
    vi.stubGlobal('$fetch', abortAwareFetchMock())

    let settled = false
    const caught = invoke().then(
      () => {
        settled = true
        return null
      },
      (error: unknown) => {
        settled = true
        return error
      },
    )

    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MILLISECONDS)
    expect(settled).toBe(false)

    await vi.advanceTimersByTimeAsync(timeoutMs - DEFAULT_REQUEST_TIMEOUT_MILLISECONDS)
    const failure = await caught
    expect(failure).toBeInstanceOf(BackendRequestTimeoutError)
  })
})
