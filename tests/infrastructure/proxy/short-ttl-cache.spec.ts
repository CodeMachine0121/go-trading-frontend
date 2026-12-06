import { createFetchError, type FetchContext } from 'ofetch'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ShortTtlCache } from '~/infrastructure/proxy/short-ttl-cache'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { KCandleProxy } from '~/infrastructure/proxy/k-candle-proxy'
import { AssistantConversationProxy } from '~/infrastructure/proxy/assistant-conversation-proxy'
import { SessionStorageProxy } from '~/infrastructure/proxy/session-storage-proxy'
import { StrategyScriptProxy } from '~/infrastructure/proxy/strategy-script-proxy'
import { UserProxy } from '~/infrastructure/proxy/user-proxy'
import { BackendRequestHooks } from '~/infrastructure/proxy/backend-request-hooks'
import { KCandleIdentityVo } from '~/domain/models/vo/k-candle-identity-vo'
import { signedInSessionStorage } from '../../fixtures/session-storage'

describe('ShortTtlCache', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('有效時間內直接命中快取，到期後重新載入', async () => {
    const cache = new ShortTtlCache<string>(30_000)
    const loader = vi.fn()
      .mockResolvedValueOnce('first')
      .mockResolvedValueOnce('second')

    expect(await cache.getOrLoad(loader)).toBe('first')
    await vi.advanceTimersByTimeAsync(29_999)
    expect(await cache.getOrLoad(loader)).toBe('first')
    expect(loader).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(await cache.getOrLoad(loader)).toBe('second')
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('同時到達的多個請求共用同一次載入', async () => {
    const cache = new ShortTtlCache<string>(30_000)
    let resolveLoad: (value: string) => void = () => {}
    const loader = vi.fn(() => new Promise<string>((resolve) => {
      resolveLoad = resolve
    }))

    const first = cache.getOrLoad(loader)
    const second = cache.getOrLoad(loader)
    resolveLoad('shared')

    expect(await first).toBe('shared')
    expect(await second).toBe('shared')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('載入失敗時不快取，下一次重試會重新載入', async () => {
    const cache = new ShortTtlCache<string>(30_000)
    const loader = vi.fn()
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce('recovered')

    await expect(cache.getOrLoad(loader)).rejects.toThrow('temporary failure')
    expect(await cache.getOrLoad(loader)).toBe('recovered')
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('在途期間若發生失效，過期回應不會寫回快取，且後續讀取立即重新發送', async () => {
    const cache = new ShortTtlCache<string>(30_000)
    let resolveStale: (value: string) => void = () => {}
    let resolveFresh: (value: string) => void = () => {}
    const loader = vi.fn()
      .mockImplementationOnce(() => new Promise<string>((resolve) => {
        resolveStale = resolve
      }))
      .mockImplementationOnce(() => new Promise<string>((resolve) => {
        resolveFresh = resolve
      }))

    const stalePromise = cache.getOrLoad(loader)
    cache.invalidate()
    const freshPromise = cache.getOrLoad(loader)

    expect(loader).toHaveBeenCalledTimes(2)

    resolveStale('stale')
    expect(await stalePromise).toBe('stale')

    resolveFresh('fresh')
    expect(await freshPromise).toBe('fresh')

    // 快取保留的是 fresh，沒有被 stale 汙染。
    expect(await cache.getOrLoad(loader)).toBe('fresh')
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('呼叫端送入前已中止時立刻拒絕 RequestAbortedError，不觸發載入', async () => {
    const cache = new ShortTtlCache<string>(30_000)
    const loader = vi.fn().mockResolvedValue('ok')
    const controller = new AbortController()
    controller.abort()

    await expect(cache.getOrLoad(loader, controller.signal)).rejects.toBeInstanceOf(RequestAbortedError)
    expect(loader).not.toHaveBeenCalled()
  })
})

describe('跨 Proxy 與身分變更快取失效回呼', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('KCandleProxy.deleteKCandle 與 catchUpSymbol 成功後觸發標的快取失效', async () => {
    vi.stubGlobal('$fetch', vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ symbolReports: [{ storedCount: 2 }] }))
    const invalidate = vi.fn()
    const proxy = new KCandleProxy('http://localhost:8080', signedInSessionStorage(), new BackendRequestHooks(), invalidate)

    await proxy.deleteKCandle(new KCandleIdentityVo('BTCUSDT', new Date('2026-08-30T10:00:00.000Z')))
    await proxy.catchUpSymbol('BTCUSDT')

    expect(invalidate).toHaveBeenCalledTimes(2)
  })

  it('AssistantConversationProxy.confirmPendingRevision 成功後觸發快取失效', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      id: 1,
      subjectKind: 'strategyScript',
      subjectName: '均線',
      content: 'ok',
      status: 'confirmed',
      proposedAt: '2026-10-01T00:00:00.000Z',
    }))
    const invalidate = vi.fn()
    const proxy = new AssistantConversationProxy(
      'http://localhost:8080', signedInSessionStorage(), new BackendRequestHooks(), invalidate)

    await proxy.confirmPendingRevision(1)

    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('UserProxy.signIn、registerUser、changePassword 與 revokeSession 會觸發快取失效', async () => {
    vi.stubGlobal('$fetch', vi.fn()
      .mockResolvedValueOnce({
        accessToken: 'a',
        expiresAt: '2026-10-10T00:00:00.000Z',
        refreshToken: 'r',
        refreshTokenExpiresAt: '2026-11-10T00:00:00.000Z',
      })
      .mockResolvedValueOnce({ id: 1, email: 'a@example.com', isEnabled: true })
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('network error')))
    const invalidate = vi.fn()
    const proxy = new UserProxy('http://localhost:8080', signedInSessionStorage(), new BackendRequestHooks(), invalidate)

    await proxy.signIn('a@example.com', 'password123')
    await proxy.registerUser('a@example.com', 'password123')
    await proxy.changePassword('old-password', 'new-password')
    await expect(proxy.revokeSession('r')).rejects.toThrow()

    expect(invalidate).toHaveBeenCalledTimes(4)
  })

  it('401 recoverSession 與 SessionStorageProxy.clearSession 皆會清除快取，避免跨帳號殘留', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        mine: [{ id: 1, name: 'User A Private', script: 'x', resultType: 'float' }],
        adopted: [],
      })
      .mockRejectedValueOnce(createFetchError({
        request: 'http://localhost:8080/k-candles/backfill',
        options: {},
        response: { status: 401, statusText: 'Unauthorized', _data: { message: 'expired' } },
      } as unknown as FetchContext))
      .mockResolvedValueOnce({ symbolReports: [{ storedCount: 0 }] })
      .mockResolvedValueOnce({
        mine: [{ id: 2, name: 'User B Private', script: 'y', resultType: 'float' }],
        adopted: [],
      })
      .mockResolvedValueOnce({
        mine: [{ id: 3, name: 'After Clear', script: 'z', resultType: 'float' }],
        adopted: [],
      })
    vi.stubGlobal('$fetch', fetchMock)

    const sessionStorageProxy = new SessionStorageProxy(() => strategyScriptProxy.invalidateCache())
    const hooks = new BackendRequestHooks(
      () => strategyScriptProxy.invalidateCache(),
      async () => {
        strategyScriptProxy.invalidateCache()
        return true
      },
    )
    const strategyScriptProxy = new StrategyScriptProxy('http://localhost:8080', sessionStorageProxy, hooks)
    const kCandleProxy = new KCandleProxy('http://localhost:8080', sessionStorageProxy, hooks)

    // User A 載入並寫入短 TTL 快取。
    expect((await strategyScriptProxy.listAvailableStrategyScripts()).mine[0]?.name).toBe('User A Private')

    // 另一分頁切換帳號後，本分頁遇到 401 觸發 recoverSession -> 快取立刻失效。
    await kCandleProxy.catchUpSymbol('BTCUSDT')
    expect((await strategyScriptProxy.listAvailableStrategyScripts()).mine[0]?.name).toBe('User B Private')

    // forgetSession / 空儲存登出走 clearSession -> 快取立刻失效。
    sessionStorageProxy.clearSession()
    expect((await strategyScriptProxy.listAvailableStrategyScripts()).mine[0]?.name).toBe('After Clear')
  })
})
