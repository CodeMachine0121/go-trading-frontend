import Decimal from 'decimal.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BacktestProxy } from '~/infrastructure/proxy/backtest-proxy'
import { BacktestRequestDomain } from '~/domain/models/domains/backtest-request-domain'
import { BacktestRequestDto } from '~/domain/models/dto/backtest-request-dto'
import { TradingStrategyBacktestRequestDomain } from '~/domain/models/domains/trading-strategy-backtest-request-domain'
import { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import { ContractBacktestTermsDomain } from '~/domain/models/domains/contract-backtest-terms-domain'
import { ContractBacktestTermsDto } from '~/domain/models/dto/contract-backtest-terms-dto'
import { ParameterSweepDto } from '~/domain/models/dto/parameter-sweep-dto'
import { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { queuedRunWire } from '../../fixtures/backtest-run'

const BASE_URL = 'http://localhost:8080'
const START_TIME = new Date('2026-08-06T00:00:00Z')
const END_TIME = new Date('2026-09-04T23:59:59Z')

const MOVING_AVERAGE_RANGE = new ParameterSweepAxisDto('strategyScriptParameter', '均線週期', '', 'range', '10', '30', '10', '')
const STOP_LOSS_LIST = new ParameterSweepAxisDto('stopLossPercentage', '', '', 'list', '', '', '', '1, 2')
const TWO_AXES = new ParameterSweepDto([MOVING_AVERAGE_RANGE, STOP_LOSS_LIST])

function scriptRequestOf(parameterSweep: ParameterSweepDto | null): BacktestRequestDomain {
  return new BacktestRequestDomain(new BacktestRequestDto(
    'BTCUSDT', '1h', START_TIME, END_TIME, 'return indicator.Buy', 'signal', [],
    new Decimal('10000'), 'percentage', new Decimal('50'),
    new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0),
    undefined, 'close', null, parameterSweep))
}

function tradingStrategyRequestOf(parameterSweep: ParameterSweepDto | null): TradingStrategyBacktestRequestDomain {
  return new TradingStrategyBacktestRequestDomain(new TradingStrategyBacktestRequestDto(
    7, 'BTCUSDT', START_TIME, END_TIME, new Decimal('10000'), 'percentage', new Decimal('50'),
    new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), 'close', null, parameterSweep))
}

const TERMS = new ContractBacktestTermsDomain(new ContractBacktestTermsDto(new Decimal(0), 'longShort'))

function stubbedFetch() {
  const fetchMock = vi.fn().mockResolvedValue(queuedRunWire())
  vi.stubGlobal('$fetch', fetchMock)

  return fetchMock
}

function proxy() {
  return new BacktestProxy(BASE_URL, signedInSessionStorage())
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const EXPECTED_TWO_AXES = {
  axes: [
    { field: 'strategyScriptParameter', strategyScriptParameterName: '均線週期', from: '10', to: '30', step: '10' },
    { field: 'stopLossPercentage', values: ['1', '2'] },
  ],
}

describe('BacktestProxy 參數掃描', () => {
  it.each([
    { name: '現貨腳本', submit: () => proxy().submitBacktest(scriptRequestOf(null)) },
    { name: '合約腳本', submit: () => proxy().submitContractBacktest(scriptRequestOf(null), TERMS) },
    { name: '現貨交易策略', submit: () => proxy().submitTradingStrategyBacktest(tradingStrategyRequestOf(null)) },
    { name: '合約交易策略', submit: () => proxy().submitContractTradingStrategyBacktest(tradingStrategyRequestOf(null), TERMS) },
  ])('$name 沒有軸：送出去的根本沒有 parameterSweep 這個鍵', async ({ submit }) => {
    const fetchMock = stubbedFetch()

    await submit()

    expect(Object.keys(fetchMock.mock.calls[0]![1].body)).not.toContain('parameterSweep')
  })

  it.each([
    { name: '現貨腳本', submit: () => proxy().submitBacktest(scriptRequestOf(TWO_AXES)) },
    { name: '合約腳本', submit: () => proxy().submitContractBacktest(scriptRequestOf(TWO_AXES), TERMS) },
    { name: '現貨交易策略', submit: () => proxy().submitTradingStrategyBacktest(tradingStrategyRequestOf(TWO_AXES)) },
    { name: '合約交易策略', submit: () => proxy().submitContractTradingStrategyBacktest(tradingStrategyRequestOf(TWO_AXES), TERMS) },
  ])('$name 兩軸：範圍帶起點終點間距、列出帶每一個值，數字是字串', async ({ submit }) => {
    const fetchMock = stubbedFetch()

    await submit()

    expect(fetchMock.mock.calls[0]![1].body.parameterSweep).toEqual(EXPECTED_TWO_AXES)
  })

  it('交易策略的腳本參數帶著它的信號來源', async () => {
    const fetchMock = stubbedFetch()

    await proxy().submitTradingStrategyBacktest(tradingStrategyRequestOf(new ParameterSweepDto([
      new ParameterSweepAxisDto('strategyScriptParameter', '均線週期', '趨勢', 'list', '', '', '', '10 20'),
    ])))

    expect(fetchMock.mock.calls[0]![1].body.parameterSweep).toEqual({
      axes: [{ field: 'strategyScriptParameter', strategyScriptParameterName: '均線週期', signalSourceLabel: '趨勢', values: ['10', '20'] }],
    })
  })

  it('交易服務以格數上限拒絕：原話照帶回，不當成某一格的問題', async () => {
    const message = 'parameter sweep invalid: 一次參數掃描最多 100 格，這次是 110 格'
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(Object.assign(new Error(message), {
      response: { status: 400 }, data: { message },
    })))

    const failure = await proxy().submitBacktest(scriptRequestOf(TWO_AXES)).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(BackendRequestRejectedError)
    expect(failure).not.toBeInstanceOf(BacktestFieldError)
    expect((failure as BackendRequestRejectedError).localizedMessage.in('zh-TW')).toContain('一次參數掃描最多 100 格，這次是 110 格')
  })

  it('填錯的掃描在送出之前就被擋下', () => {
    expect(() => scriptRequestOf(new ParameterSweepDto([
      new ParameterSweepAxisDto('stopLossPercentage', '', '', 'range', '30', '10', '10', ''),
    ]))).toThrow(BacktestFieldError)
    expect(() => tradingStrategyRequestOf(new ParameterSweepDto([
      new ParameterSweepAxisDto('stopLossPercentage', '', '', 'range', '10', '30', '0', ''),
    ]))).toThrow(BacktestFieldError)
  })
})
