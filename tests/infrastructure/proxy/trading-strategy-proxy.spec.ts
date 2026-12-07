import { createFetchError, type FetchContext } from 'ofetch'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { TradingStrategyProxy } from '~/infrastructure/proxy/trading-strategy-proxy'
import { signedInSessionStorage, SIGNED_IN_HEADERS } from '../../fixtures/session-storage'
import { TradingStrategyWriteDomain } from '~/domain/models/domains/trading-strategy-write-domain'
import { TradingStrategyConditionDto } from '~/domain/models/dto/trading-strategy-condition-dto'
import { TradingStrategySignalSourceDto } from '~/domain/models/dto/trading-strategy-signal-source-dto'
import { TradingStrategyWriteDto } from '~/domain/models/dto/trading-strategy-write-dto'
import { TradingStrategyBotRunningError } from '~/domain/errors/trading-strategy-bot-running-error'
import { TradingStrategyInUseError } from '~/domain/errors/trading-strategy-in-use-error'
import { TradingStrategyNameConflictError } from '~/domain/errors/trading-strategy-name-conflict-error'
import { TradingStrategyNotFoundError } from '~/domain/errors/trading-strategy-not-found-error'
import { StrategyScriptNotFoundError } from '~/domain/errors/strategy-script-not-found-error'

const BASE_URL = 'http://localhost:8080'

function tradingStrategyWire(overrides: Record<string, unknown> = {}) {
  return {
    id: 3,
    name: '黃金交叉',
    signalSources: [{
      label: 'A', strategyScriptId: 9, aggregationInterval: '1h',
      parameterValues: [{ name: '回看根數', value: 20 }],
    }],
    buyCondition: {
      operator: 'and',
      conditions: [
        { sourceLabel: 'A', signal: 'buy' },
        { sourceLabel: 'B', signal: 'buy' },
      ],
    },
    sellCondition: { sourceLabel: 'A', signal: 'sell' },
    ...overrides,
  }
}

function writeDomainOf(id?: number) {
  return new TradingStrategyWriteDomain(new TradingStrategyWriteDto(
    id, '黃金交叉',
    [new TradingStrategySignalSourceDto('A', 9, '1h', [])],
    new TradingStrategyConditionDto('n1', 'and', [
      new TradingStrategyConditionDto('n2', null, [], 'A', 'buy'),
      new TradingStrategyConditionDto('n3', null, [], 'A', 'sell'),
    ], '', ''),
    new TradingStrategyConditionDto('n4', null, [], 'A', 'sell'),
  ))
}

/** 用真正的 FetchError 當替身：它連不上時照樣有 response 屬性，只是值為 undefined。 */
function buildFetchError(failure: { status?: number, message?: string }) {
  const context = failure.status === undefined
    ? { request: BASE_URL, options: {}, error: new Error('fetch failed') }
    : {
        request: BASE_URL,
        options: {},
        response: {
          status: failure.status,
          statusText: 'rejected',
          _data: failure.message === undefined ? undefined : { message: failure.message },
        },
      }

  return createFetchError(context as unknown as FetchContext)
}

function proxy() {
  return new TradingStrategyProxy(BASE_URL, signedInSessionStorage())
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('TradingStrategyProxy 讀回來的樣子', () => {
  it('把後端給的一份收成領域看得懂的形狀，條件的巢狀原樣留著', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue([tradingStrategyWire()]))

    const tradingStrategies = await proxy().listTradingStrategies()

    expect(tradingStrategies).toHaveLength(1)
    expect(tradingStrategies[0]?.name).toBe('黃金交叉')
    expect(tradingStrategies[0]?.signalSources[0]?.aggregationInterval).toBe('1h')
    expect(tradingStrategies[0]?.signalSources[0]?.parameterValues[0]?.value).toBe(20)
    expect(tradingStrategies[0]?.buyCondition?.operator).toBe('and')
    expect(tradingStrategies[0]?.buyCondition?.conditions).toHaveLength(2)
    expect(tradingStrategies[0]?.sellCondition?.sourceLabel).toBe('A')
  })

  it('一份都沒有是空陣列，不是錯誤', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue([]))

    expect(await proxy().listTradingStrategies()).toEqual([])
  })

  it('打的是交易策略端點', async () => {
    const fetchMock = vi.fn().mockResolvedValue([])
    vi.stubGlobal('$fetch', fetchMock)

    await proxy().listTradingStrategies()

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8080/trading-strategies',
      expect.objectContaining({ headers: SIGNED_IN_HEADERS }),
    )
  })

  it('什麼都沒有的那一個條件讀成「沒有條件」', async () => {
    // 留著它的話，畫面會畫出一個既不能編也不能刪的空框。
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue([tradingStrategyWire({ buyCondition: {} })]))

    const tradingStrategies = await proxy().listTradingStrategies()

    expect(tradingStrategies[0]?.buyCondition).toBeNull()
  })
})

describe('TradingStrategyProxy 送出去的樣子', () => {
  it('條件送出去時不帶畫面用的節點識別碼', async () => {
    // 那個識別碼只活在這一側。順手送過去的話，它會變成一份沒有人宣告過、
    // 卻兩邊都在傳的資料。
    const fetchMock = vi.fn().mockResolvedValue(tradingStrategyWire())
    vi.stubGlobal('$fetch', fetchMock)

    await proxy().createTradingStrategy(writeDomainOf())

    const sentBody = fetchMock.mock.calls[0]?.[1]?.body
    expect(JSON.stringify(sentBody)).not.toContain('nodeId')
    expect(sentBody.buyCondition.operator).toBe('and')
    expect(sentBody.buyCondition.conditions).toHaveLength(2)
    expect(sentBody.sellCondition.sourceLabel).toBe('A')
  })

  it('送出去的那一份沒有交易標的，也沒有觸發間隔', async () => {
    // 那兩樣是機器的事。帶出去的話，同一份規則就再也不能被兩台機器人共用。
    const fetchMock = vi.fn().mockResolvedValue(tradingStrategyWire())
    vi.stubGlobal('$fetch', fetchMock)

    await proxy().createTradingStrategy(writeDomainOf())

    const sentBody = fetchMock.mock.calls[0]?.[1]?.body
    expect(sentBody).not.toHaveProperty('symbol')
    expect(sentBody).not.toHaveProperty('triggerIntervalMinutes')
  })

  it('新增打 POST、改寫打 PUT 那一份', async () => {
    const fetchMock = vi.fn().mockResolvedValue(tradingStrategyWire())
    vi.stubGlobal('$fetch', fetchMock)

    await proxy().createTradingStrategy(writeDomainOf())
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://localhost:8080/trading-strategies')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')

    await proxy().updateTradingStrategy(writeDomainOf(3))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://localhost:8080/trading-strategies/3')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PUT')
  })
})

describe('TradingStrategyProxy 把拒絕翻成該做什麼', () => {
  it.each([
    ['看不到那一份', 404, '找不到識別碼為 3 的交易策略', TradingStrategyNotFoundError],
    ['看不到那一支策略腳本', 404, '找不到識別碼為 9 的策略腳本', StrategyScriptNotFoundError],
    ['名稱撞了', 409, '交易策略名稱「黃金交叉」已被使用', TradingStrategyNameConflictError],
    ['還有機器人在用它', 409, '還有 1 台機器人正在用它', TradingStrategyInUseError],
    ['有機器人在跑', 409, '這幾台機器人正在用它跑：幣安盯盤，請先停止它們', TradingStrategyBotRunningError],
  ])('%s', async (_situation, status, message, expectedError) => {
    // 五種分開，是因為它們要使用者做的事完全不同：改名字、換一支腳本、
    // 去處理幾台機器人、去停一台機器人。合成一句「請求被拒絕」就沒有人知道該往哪走。
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(buildFetchError({ status, message })))

    await expect(proxy().getTradingStrategy(3)).rejects.toBeInstanceOf(expectedError)
  })

  it.each([
    [404, '找不到識別碼為 3 的交易策略'],
    [409, '交易策略名稱「黃金交叉」已被使用'],
    [409, '還有 1 台機器人正在用它'],
  ])('後端說的那一句（%s）不論顯示語言都原樣呈現', async (status, message) => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(buildFetchError({ status, message })))

    const failure = await proxy().getTradingStrategy(3).catch((error: unknown) => error)

    expect(failure instanceof TradingStrategyNotFoundError
      || failure instanceof TradingStrategyNameConflictError
      || failure instanceof TradingStrategyInUseError
      ? failure.localizedMessage.in('en')
      : null).toBe(message)
  })

  it('其餘的拒絕照原樣往上丟', async () => {
    // 一個猜錯的翻譯，比一句原話更難查。
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(buildFetchError({ status: 500 })))

    await expect(proxy().getTradingStrategy(3)).rejects.not.toBeInstanceOf(
      TradingStrategyNotFoundError)
  })
})

// 一份交易策略不再記著它是寫給哪一種帳戶的，所以那一格既不送出去、也不讀回來。
//
// 斷言寫成缺席：這是它會悄悄回來的樣子——後端仍然回著那個欄位，而這一側順手讀了它。
describe('TradingStrategyProxy 不再帶著交易模式進出', () => {
  it('新增與改寫都不送那一格', async () => {
    const fetchMock = vi.fn().mockResolvedValue(tradingStrategyWire({}))
    vi.stubGlobal('$fetch', fetchMock)

    await proxy().createTradingStrategy(writeDomainOf())
    await proxy().updateTradingStrategy(writeDomainOf(3))

    // 改寫是整份改寫，所以沒有哪個欄位只在其中一條路上送得出去。
    expect(fetchMock.mock.calls[0]![1].body).not.toHaveProperty('tradingMode')
    expect(fetchMock.mock.calls[1]![1].body).not.toHaveProperty('tradingMode')
    // 還在的那幾格照樣送得出去，所以這不是因為整個 body 空了才過的。
    expect(fetchMock.mock.calls[0]![1].body.name).toBe('黃金交叉')
  })

  it('後端就算還回了交易模式，讀回來的交易策略也沒有這一項', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue(
      tradingStrategyWire({ marketDataKind: 'contractKCandle', tradingMode: 'longShort' })))

    const tradingStrategyDto = (await proxy().getTradingStrategy(3)).toDomain().toDto()

    expect(tradingStrategyDto).not.toHaveProperty('tradingMode')
    expect(tradingStrategyDto).not.toHaveProperty('tradingModeLabel')
    expect(tradingStrategyDto.name).toBe('黃金交叉')
  })
})

describe('TradingStrategyProxy 的行情種類', () => {
  it('新增一份合約交易策略時送出行情種類，不送交易模式', async () => {
    const fetchMock = vi.fn().mockResolvedValue(tradingStrategyWire({}))
    vi.stubGlobal('$fetch', fetchMock)

    await proxy().createTradingStrategy(new TradingStrategyWriteDomain(new TradingStrategyWriteDto(
      undefined, '費率反轉',
      [new TradingStrategySignalSourceDto('A', 21, '1h', [])],
      new TradingStrategyConditionDto('n1', null, [], 'A', 'buy'),
      new TradingStrategyConditionDto('n2', null, [], 'A', 'sell'),
      'contractKCandle')))

    const body = fetchMock.mock.calls[0]![1].body
    expect(body.marketDataKind).toBe('contractKCandle')
    expect(body).not.toHaveProperty('tradingMode')
  })

  it('讀回一份合約交易策略：行情種類與它的中文', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue(
      tradingStrategyWire({ marketDataKind: 'contractKCandle' })))

    const tradingStrategyDto = (await proxy().getTradingStrategy(3)).toDomain().toDto()

    expect(tradingStrategyDto.marketDataKind).toBe('contractKCandle')
    expect(tradingStrategyDto.marketDataKindLabel.in('zh-TW')).toBe('合約行情')
    expect(tradingStrategyDto.replaysOnContractAccount).toBe(true)
  })

  it('舊版後端沒說行情種類時就是 K 線', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue(tradingStrategyWire({})))

    const tradingStrategyDto = (await proxy().getTradingStrategy(3)).toDomain().toDto()

    expect(tradingStrategyDto.marketDataKind).toBe('kCandle')
    expect(tradingStrategyDto.marketDataKindLabel.in('zh-TW')).toBe('K 線')
    expect(tradingStrategyDto.replaysOnContractAccount).toBe(false)
  })
})

describe('TradingStrategyProxy.findContractTradeComparison', () => {
  it('每個標的一列，重演失敗的那一列沒有回測數字但帶著原因', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      tradingStrategyName: 'BTC 趨勢跟隨',
      tradingStrategyDeleted: false,
      averageEntrySlippagePercentage: 0.07,
      entrySlippageTradeCount: 5,
      rows: [
        {
          symbol: 'BTCUSDT',
          live: { closedTradeCount: 12, winRate: 0.54, longWinRate: 0.54, averageEntrySlippagePercentage: 0.07, entrySlippageTradeCount: 5 },
          backtest: { closedTradeCount: 30, winRate: 0.52, longWinRate: 0.52, shortWinRate: null },
        },
        { symbol: 'ETHUSDT', live: { closedTradeCount: 3 }, backtest: null, backtestUnavailableReason: '合約行情不夠' },
      ],
    })
    vi.stubGlobal('$fetch', fetchMock)

    const comparison = await new TradingStrategyProxy(BASE_URL, signedInSessionStorage()).findContractTradeComparison(5)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE_URL}/trading-strategies/5/contract-trade-comparison`)
    expect(comparison.tradingStrategyName).toBe('BTC 趨勢跟隨')
    expect(comparison.rows[0]?.live).toMatchObject({ closedTradeCount: 12, winRate: 0.54, shortWinRate: null })
    expect(comparison.rows[0]?.backtest?.winRate).toBe(0.52)
    expect(comparison.rows[0]?.backtestFailureReason).toBeNull()
    expect(comparison.rows[1]?.live.winRate).toBeNull()
    expect(comparison.rows[1]?.backtest).toBeNull()
    expect(comparison.rows[1]?.backtestFailureReason).toBe('合約行情不夠')
    expect(comparison.averageEntrySlippagePercentage?.toString()).toBe('0.07')
    expect(comparison.entrySlippageTradeCount).toBe(5)
    expect(comparison.rows[0]?.live.averageEntrySlippagePercentage?.toString()).toBe('0.07')
    expect(comparison.rows[0]?.live.entrySlippageTradeCount).toBe(5)
    expect(comparison.rows[0]?.backtest?.averageEntrySlippagePercentage).toBeNull()
  })

  it('後端省略的欄位給預設；沒有回測欄也當作沒有回測', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ rows: [{ symbol: 'BTCUSDT', live: { closedTradeCount: 1 } }] }))

    const comparison = await new TradingStrategyProxy(BASE_URL, signedInSessionStorage()).findContractTradeComparison(5)

    expect(comparison.tradingStrategyName).toBe('')
    expect(comparison.tradingStrategyDeleted).toBe(false)
    expect(comparison.rows[0]?.backtest).toBeNull()
    expect(comparison.averageEntrySlippagePercentage).toBeNull()
    expect(comparison.entrySlippageTradeCount).toBe(0)
    expect(comparison.rows[0]?.live).toMatchObject({ averageEntrySlippagePercentage: null, entrySlippageTradeCount: 0 })
  })

  it('沒有列時是空清單；看不到的策略翻成找不到', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ tradingStrategyName: 'x', tradingStrategyDeleted: true })
      .mockRejectedValueOnce(createFetchError({
        request: BASE_URL,
        options: {},
        response: { status: 404, statusText: 'rejected', _data: { message: '找不到識別碼為 9 的交易策略' } },
      } as unknown as FetchContext))
    vi.stubGlobal('$fetch', fetchMock)
    const subject = new TradingStrategyProxy(BASE_URL, signedInSessionStorage())

    expect((await subject.findContractTradeComparison(5)).rows).toEqual([])
    await expect(subject.findContractTradeComparison(9)).rejects.toBeInstanceOf(TradingStrategyNotFoundError)
  })
})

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

describe('TradingStrategyProxy 中止實盤對照', () => {
  it.each([
    ['合約', (signal: AbortSignal) => proxy().findContractTradeComparison(5, signal)],
    ['現貨', (signal: AbortSignal) => proxy().findSpotTradeComparison(5, signal)],
  ])('%s：呼叫端中止進行中的重演時拋出 RequestAbortedError', async (_label, compare) => {
    vi.stubGlobal('$fetch', abortAwareFetchMock())
    const controller = new AbortController()

    const pending = compare(controller.signal).catch((error: unknown) => error)
    await Promise.resolve()
    controller.abort()

    expect(await pending).toBeInstanceOf(RequestAbortedError)
  })

  it.each([
    ['合約', (signal: AbortSignal) => proxy().findContractTradeComparison(5, signal)],
    ['現貨', (signal: AbortSignal) => proxy().findSpotTradeComparison(5, signal)],
  ])('%s：已經中止的訊號不發請求', async (_label, compare) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('$fetch', fetchMock)
    const controller = new AbortController()
    controller.abort()

    await expect(compare(controller.signal)).rejects.toBeInstanceOf(RequestAbortedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
