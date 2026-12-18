import Decimal from 'decimal.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BacktestProxy } from '~/infrastructure/proxy/backtest-proxy'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { queuedRunWire } from '../../fixtures/backtest-run'
import { BacktestRunProxy } from '~/infrastructure/proxy/backtest-run-proxy'
import { BacktestRequestDomain } from '~/domain/models/domains/backtest-request-domain'
import { BacktestRequestDto } from '~/domain/models/dto/backtest-request-dto'
import { TradingStrategyBacktestRequestDomain } from '~/domain/models/domains/trading-strategy-backtest-request-domain'
import { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import { ContractBacktestTermsDomain } from '~/domain/models/domains/contract-backtest-terms-domain'
import { ContractBacktestTermsDto } from '~/domain/models/dto/contract-backtest-terms-dto'
import type { ContractTradingMode } from '~/domain/models/vo/contract-trading-mode-vo'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'

const BASE_URL = 'http://localhost:8080'
const START_TIME = new Date('2026-08-06T00:00:00Z')
const END_TIME = new Date('2026-09-04T23:59:59Z')

function scriptRequest(slippagePercentage = '0'): BacktestRequestDomain {
  return new BacktestRequestDomain(new BacktestRequestDto(
    'BTCUSDT', '1h', START_TIME, END_TIME, 'return indicator.Buy', 'signal', [],
    new Decimal('10000'), 'allIn', new Decimal(0),
    new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(slippagePercentage)))
}

function tradingStrategyRequest(slippagePercentage = '0'): TradingStrategyBacktestRequestDomain {
  return new TradingStrategyBacktestRequestDomain(new TradingStrategyBacktestRequestDto(
    7, 'BTCUSDT', START_TIME, END_TIME, new Decimal('10000'), 'allIn', new Decimal(0),
    new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(slippagePercentage)))
}

function termsOf(leverage: string, tradingMode: ContractTradingMode | null): ContractBacktestTermsDomain {
  return new ContractBacktestTermsDomain(new ContractBacktestTermsDto(new Decimal(leverage), tradingMode))
}

/** 一次合約重演回來的樣子：一筆被強平的五倍空單。 */
function contractWire() {
  return {
    symbol: 'BTCUSDT',
    interval: '1h',
    tradingMode: 'shortOnly',
    leverage: '5',
    startTime: '2026-08-06T00:00:00Z',
    endTime: '2026-09-04T23:00:00Z',
    usedCandleCount: 2,
    summary: {
      initialCapital: '10000',
      finalEquity: '0',
      totalReturnRate: -1,
      maximumDrawdown: 1,
      winRate: 0,
      positionOpenCount: 1,
      stopLossExitCount: 0,
      takeProfitExitCount: 0,
      totalTransactionCost: '0',
      conflictedCandleCount: 0,
      liquidationExitCount: 1,
      totalFundingFee: '-5',
      longTradeCount: 0,
      longWinRate: null,
      shortTradeCount: 1,
      shortWinRate: 0,
      blockedOpeningCount: 2,
      maintenanceMarginBasis: { kind: 'tiers', confirmedAt: '2026-09-01T00:00:00Z' },
    },
    closedTrades: [{
      direction: 'short',
      entryTime: '2026-08-06T00:00:00Z',
      entryPrice: '100',
      exitTime: '2026-08-06T01:00:00Z',
      exitPrice: '119.5',
      leverage: '5',
      quantity: '500',
      margin: '10000',
      entryCost: '0',
      exitCost: '0',
      fundingFee: '-5',
      profit: '-10000',
      exitReason: 'liquidation',
    }],
    equityCurve: [{ openTime: '2026-08-06T00:00:00Z', equity: '10000' }],
  }
}

/**
 * 一份成績單在線上的樣子，透過「看一筆輪次」讀回來。
 * 送出回測已經不當場回成績單了——成績單只從完成的那一筆輪次拿得到。
 */
async function replayedRun(resultWire: unknown, kind = 'spotScript') {
  vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ ...queuedRunWire({ kind, status: 'succeeded' }), result: resultWire }))

  const run = await new BacktestRunProxy(BASE_URL, signedInSessionStorage()).getRun(40)

  return run.result!
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('BacktestProxy 的合約重演', () => {
  it('一支合約策略腳本送到合約重演的入口，帶著槓桿、滑點與交易模式', async () => {
    const fetchMock = vi.fn().mockResolvedValue(queuedRunWire())
    vi.stubGlobal('$fetch', fetchMock)

    await new BacktestProxy(BASE_URL, signedInSessionStorage())
      .submitContractBacktest(scriptRequest('0.1'), termsOf('5', 'longOnly'))

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE_URL}/contract-backtests`,
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          symbol: 'BTCUSDT',
          aggregationInterval: '1h',
          leverage: '5',
          slippagePercentage: '0.1',
          tradingMode: 'longOnly',
        }),
      }))
  })

  it('留白的槓桿與滑點不上線——交易服務讀成一倍、不計滑點', async () => {
    const fetchMock = vi.fn().mockResolvedValue(queuedRunWire())
    vi.stubGlobal('$fetch', fetchMock)

    await new BacktestProxy(BASE_URL, signedInSessionStorage())
      .submitContractBacktest(scriptRequest(), termsOf('0', 'longShort'))

    const body = fetchMock.mock.calls[0]![1].body
    expect(body).not.toHaveProperty('leverage')
    expect(body).not.toHaveProperty('slippagePercentage')
    expect(body.tradingMode).toBe('longShort')
  })

  it('一份合約交易策略送到它自己底下的合約重演入口，帶著這一次挑的交易模式', async () => {
    const fetchMock = vi.fn().mockResolvedValue(queuedRunWire())
    vi.stubGlobal('$fetch', fetchMock)

    await new BacktestProxy(BASE_URL, signedInSessionStorage())
      .submitContractTradingStrategyBacktest(tradingStrategyRequest(), termsOf('3', 'shortOnly'))

    expect(fetchMock.mock.calls[0]![0]).toBe(`${BASE_URL}/trading-strategies/7/contract-backtests`)
    const body = fetchMock.mock.calls[0]![1].body
    expect(body.leverage).toBe('3')
    expect(body.tradingMode).toBe('shortOnly')
    expect(body).not.toHaveProperty('aggregationInterval')
  })

  it('一份合約交易策略的滑點與現貨同一格送出', async () => {
    const fetchMock = vi.fn().mockResolvedValue(queuedRunWire())
    vi.stubGlobal('$fetch', fetchMock)

    await new BacktestProxy(BASE_URL, signedInSessionStorage())
      .submitContractTradingStrategyBacktest(tradingStrategyRequest('0.05'), termsOf('3', 'shortOnly'))

    expect(fetchMock.mock.calls[0]![1].body.slippagePercentage).toBe('0.05')
  })

  it('合約那幾格讀進領域：保證金、槓桿、數量、資金費用與強平', async () => {
    const backtest = await replayedRun(contractWire(), 'contractScript')

    const closedTrade = backtest.closedTrades[0]!
    expect(closedTrade.stake.toString()).toBe('10000')
    expect(closedTrade.exitReason).toBe('liquidation')
    expect(closedTrade.contractFigures?.leverage.toString()).toBe('5')
    expect(closedTrade.contractFigures?.quantity.toString()).toBe('500')
    expect(closedTrade.contractFigures?.fundingFee.toString()).toBe('-5')
    expect(backtest.contractFigures?.tradingMode).toBe('shortOnly')
    expect(backtest.contractFigures?.liquidationExitCount).toBe(1)
    expect(backtest.contractFigures?.blockedOpeningCount).toBe(2)
    expect(backtest.contractFigures?.longWinRate).toBeNull()
    expect(backtest.contractFigures?.maintenanceMarginBasisKind).toBe('tiers')
    expect(backtest.contractFigures?.maintenanceMarginConfirmedAt?.toISOString())
      .toBe('2026-09-01T00:00:00.000Z')
  })

  it.each([
    { field: 'leverage', message: '這個合約標的最高只能開 125 倍槓桿' },
    { field: 'tradingMode', message: '交易模式只有多空反手、只做多、只做空三種' },
    { field: 'slippage', message: '滑點不得為負' },
  ])('交易服務指名 $field 那一格時，那句話落在那一格', async ({ field, message }) => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(Object.assign(new Error(message), {
      response: { status: 400 },
      data: { message, field },
    })))

    const failure = await new BacktestProxy(BASE_URL, signedInSessionStorage())
      .submitContractBacktest(scriptRequest(), termsOf('5', 'longShort'))
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(BacktestFieldError)
    expect((failure as BacktestFieldError).field).toBe(field)
    expect((failure as BacktestFieldError).message).toContain(message)
  })

  it('合約交易策略重演被拒絕時，同一套分流照樣把話落在那一格', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(Object.assign(new Error('交易模式只有多空反手、只做多、只做空三種'), {
      response: { status: 400 },
      data: { message: '交易模式只有多空反手、只做多、只做空三種', field: 'tradingMode' },
    })))

    const failure = await new BacktestProxy(BASE_URL, signedInSessionStorage())
      .submitContractTradingStrategyBacktest(tradingStrategyRequest(), termsOf('3', 'longOnly'))
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(BacktestFieldError)
    expect((failure as BacktestFieldError).field).toBe('tradingMode')
  })
})
