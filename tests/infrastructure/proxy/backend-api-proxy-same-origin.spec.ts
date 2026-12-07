import { afterEach, describe, expect, it, vi } from 'vitest'
import { BackendHealthProxy } from '~/infrastructure/proxy/backend-health-proxy'
import { TradingSymbolProxy } from '~/infrastructure/proxy/trading-symbol-proxy'
import { ConnectorAuthorizationProxy } from '~/infrastructure/proxy/connector-authorization-proxy'
import { SIGNED_IN_HEADERS, signedInSessionStorage } from '../../fixtures/session-storage'

/**
 * 部署版把後端位址烤成同一個網域底下的 /api(由叢集的路由轉給交易服務)。
 * 這裡釘住的是那次切換所依賴的事:相對位址照樣接成同網域的路徑、照樣帶著這一段登入,
 * 而且不會冒出 `//`——那會讓請求落到別的路由去。
 */
const SAME_ORIGIN_BASE = '/api'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('部署版走同一個網域的 /api', () => {
  it.each([
    {
      request: '查後端是否健康',
      wire: { status: 'Healthy' },
      send: () => new BackendHealthProxy(SAME_ORIGIN_BASE, signedInSessionStorage()).fetchBackendHealth(),
      expectedAddress: '/api/health',
      expectedOptions: {},
    },
    {
      request: '列出可交易的標的',
      wire: [],
      send: () => new TradingSymbolProxy(SAME_ORIGIN_BASE, signedInSessionStorage()).findTradingSymbols(),
      expectedAddress: '/api/trading-symbols',
      expectedOptions: { headers: SIGNED_IN_HEADERS },
    },
    {
      request: '同意外掛的授權請求',
      wire: { redirectTo: 'http://127.0.0.1:33418/callback?code=x&state=y' },
      send: () => new ConnectorAuthorizationProxy(SAME_ORIGIN_BASE, signedInSessionStorage())
        .approveAuthorizationRequest('abc'),
      expectedAddress: '/api/oauth/authorization-requests/abc/approval',
      expectedOptions: { method: 'POST', headers: SIGNED_IN_HEADERS },
    },
  ])('$request時送到同網域的 $expectedAddress', async ({ wire, send, expectedAddress, expectedOptions }) => {
    const fetchStub = vi.fn().mockResolvedValue(wire)
    vi.stubGlobal('$fetch', fetchStub)

    await send()

    expect(fetchStub).toHaveBeenCalledWith(expectedAddress, expect.objectContaining(expectedOptions))
    const address = String(fetchStub.mock.calls[0]?.[0])
    expect(address).not.toMatch(/\/\//)
  })
})
