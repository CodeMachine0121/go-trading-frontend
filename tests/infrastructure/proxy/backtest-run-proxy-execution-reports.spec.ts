import Decimal from 'decimal.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BacktestRunProxy } from '~/infrastructure/proxy/backtest-run-proxy'
import type { Backtest } from '~/domain/models/entities/backtest'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { queuedRunWire } from '../../fixtures/backtest-run'

const PLAIN_RESULT = {
  symbol: '0050', interval: '1d', startTime: '2026-01-02T01:00:00Z', endTime: '2026-12-30T01:00:00Z', usedCandleCount: 240,
  summary: {
    initialCapital: '0', finalEquity: '132000', totalReturnRate: 0.1425, maximumDrawdown: 0.05, winRate: null, positionOpenCount: 1,
  },
  closedTrades: [], equityCurve: [], fillTiming: 'nextOpen',
}

const DCA_BLOCK = {
  totalDepositedCapital: '120000',
  twr: 0.1425,
  xirr: 0.168,
  monthlyWinRate: 0.75,
  dcaBaselineComparison: {
    baselineAvgEntryPrice: '175.40', strategyAvgEntryPrice: '171.85', costReductionPct: 0.0202, excessShares: '14.2',
  },
  monthlyStats: [{
    month: '2026-01', deposited: '10000', deployed: '9000', avgEntryPrice: '182.5', monthEndEquity: '10420', monthlyReturnPct: 0.042,
  }],
  deposits: [{
    symbol: '0050', time: '2026-01-02T01:00:00Z', amount: '10000', cashBalance: '13000',
    currentMonthRemainingBudget: '9999', totalDepositedCapital: '20000',
  }],
  orders: [{
    symbol: '0050', time: '2026-01-05T01:00:00Z', reason: 'forceDeployAtPeriodEnd', amount: '5000', price: '181.25', units: '27.5',
    transactionCost: '7.125', cashBalance: '8000', currentMonthRemainingBudget: '4000', avgEntryPrice: '181.81',
  }],
}

async function readResult(result: Record<string, unknown>): Promise<Backtest> {
  vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ ...queuedRunWire({ status: 'succeeded' }), result }))

  return (await new BacktestRunProxy('http://localhost:8080', signedInSessionStorage()).getRun(40)).result!
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('BacktestRunProxy 定期定額累積的成績單', () => {
  it('每一格都讀進來，金額不失精度', async () => {
    const report = (await readResult({ ...PLAIN_RESULT, ...DCA_BLOCK })).dcaReport!

    expect(report.totalDepositedCapital).toEqual(new Decimal('120000'))
    expect(report.timeWeightedReturnRate).toBe(0.1425)
    expect(report.moneyWeightedReturnRate).toBe(0.168)
    expect(report.monthlyWinRate).toBe(0.75)
    expect(report.baselineComparison).toEqual(expect.objectContaining({
      baselineAverageEntryPrice: new Decimal('175.40'),
      strategyAverageEntryPrice: new Decimal('171.85'),
      costReductionRate: 0.0202,
      excessUnits: new Decimal('14.2'),
    }))
    expect(report.monthlyStats).toEqual([expect.objectContaining({
      month: '2026-01',
      depositedAmount: new Decimal('10000'),
      deployedAmount: new Decimal('9000'),
      averageEntryPrice: new Decimal('182.5'),
      monthEndEquity: new Decimal('10420'),
      returnRate: 0.042,
    })])
    expect(report.deposits).toEqual([expect.objectContaining({
      symbol: '0050',
      time: new Date('2026-01-02T01:00:00Z'),
      amount: new Decimal('10000'),
      cashBalance: new Decimal('13000'),
      remainingBudget: new Decimal('9999'),
      totalDepositedCapital: new Decimal('20000'),
    })])
    expect(report.orders).toEqual([expect.objectContaining({
      symbol: '0050',
      time: new Date('2026-01-05T01:00:00Z'),
      reason: 'forceDeployAtPeriodEnd',
      amount: new Decimal('5000'),
      price: new Decimal('181.25'),
      units: new Decimal('27.5'),
      transactionCost: new Decimal('7.125'),
      cashBalance: new Decimal('8000'),
      remainingBudget: new Decimal('4000'),
      averageEntryPrice: new Decimal('181.81'),
    })])
  })

  it('算不出來的那幾格讀成 null，不是零', async () => {
    const report = (await readResult({
      ...PLAIN_RESULT,
      ...DCA_BLOCK,
      xirr: null,
      monthlyWinRate: null,
      dcaBaselineComparison: {
        baselineAvgEntryPrice: null, strategyAvgEntryPrice: null, costReductionPct: null, excessShares: '0',
      },
      monthlyStats: [{ ...DCA_BLOCK.monthlyStats[0], avgEntryPrice: null }],
    })).dcaReport!

    expect(report.moneyWeightedReturnRate).toBeNull()
    expect(report.monthlyWinRate).toBeNull()
    expect(report.baselineComparison!.baselineAverageEntryPrice).toBeNull()
    expect(report.baselineComparison!.strategyAverageEntryPrice).toBeNull()
    expect(report.baselineComparison!.costReductionRate).toBeNull()
    expect(report.monthlyStats[0]!.averageEntryPrice).toBeNull()
  })

  it('沒有對照、清單是 null：讀成沒有對照與空清單', async () => {
    const report = (await readResult({
      ...PLAIN_RESULT, ...DCA_BLOCK, dcaBaselineComparison: null, monthlyStats: null, deposits: null, orders: null,
    })).dcaReport!

    expect(report.baselineComparison).toBeNull()
    expect(report.monthlyStats).toEqual([])
    expect(report.deposits).toEqual([])
    expect(report.orders).toEqual([])
  })

  it('單一倉位的成績單沒有這一塊', async () => {
    expect((await readResult(PLAIN_RESULT)).dcaReport).toBeNull()
  })
})

const CLOSED_TRADE = {
  direction: 'long', entryTime: '2026-01-05T01:00:00Z', entryPrice: '1000', exitTime: '2026-02-05T01:00:00Z', exitPrice: '1100',
  stake: '5000', profit: '500',
}

const PORTFOLIO_BLOCK = {
  portfolio: { symbols: ['0050', '2330'], weights: ['0.6', '0.4'] },
  totalTradeCount: 7,
  correlationMatrix: [[1, null], [null, 1]],
  symbolResults: [
    {
      symbol: '0050', weight: '0.6',
      summary: { finalEquity: '60500.123456789012345678', totalReturnRate: 0.21, maximumDrawdown: 0.065, positionOpenCount: 3 },
    },
    {
      symbol: '2330', weight: '0.4',
      summary: { finalEquity: '38400', totalReturnRate: 0.28, maximumDrawdown: 0.091, positionOpenCount: 4 },
      dcaBaselineComparison: DCA_BLOCK.dcaBaselineComparison,
    },
  ],
}

describe('BacktestRunProxy 投資組合的成績單', () => {
  it('每一格都讀進來，金額與權重不失精度', async () => {
    const report = (await readResult({ ...PLAIN_RESULT, ...PORTFOLIO_BLOCK })).portfolioReport!

    expect(report.totalTradeCount).toBe(7)
    expect(report.symbols).toEqual(['0050', '2330'])
    expect(report.correlationMatrix).toEqual([[1, null], [null, 1]])
    expect(report.symbolResults).toEqual([
      expect.objectContaining({
        symbol: '0050',
        weight: new Decimal('0.6'),
        finalEquity: new Decimal('60500.123456789012345678'),
        totalReturnRate: 0.21,
        maximumDrawdown: 0.065,
        tradeCount: 3,
        baselineComparison: null,
      }),
      expect.objectContaining({
        symbol: '2330', baselineComparison: expect.objectContaining({ strategyAverageEntryPrice: new Decimal('171.85') }),
      }),
    ])
  })

  it('清單是 null 時讀成空的', async () => {
    const report = (await readResult({
      ...PLAIN_RESULT, ...PORTFOLIO_BLOCK, correlationMatrix: null, symbolResults: null,
    })).portfolioReport!

    expect(report.correlationMatrix).toEqual([])
    expect(report.symbolResults).toEqual([])
  })

  it('每一筆交易帶著它的標的；一個標的的成績單不說，也沒有這一塊', async () => {
    const portfolio = await readResult({
      ...PLAIN_RESULT, ...PORTFOLIO_BLOCK, closedTrades: [{ ...CLOSED_TRADE, symbol: '2330' }],
    })
    const single = await readResult({ ...PLAIN_RESULT, closedTrades: [CLOSED_TRADE] })

    expect(portfolio.closedTrades[0]!.symbol).toBe('2330')
    expect(single.closedTrades[0]!.symbol).toBeNull()
    expect(single.portfolioReport).toBeNull()
  })
})

describe('BacktestRunProxy 輪次的執行模式', () => {
  it.each([
    [{ executionMode: 'dcaAccumulation' }, 'dcaAccumulation'],
    [{ executionMode: 'singlePosition' }, 'singlePosition'],
    [{}, 'singlePosition'],
  ])('交易服務給 %o 時讀成 %s', async (declared, executionMode) => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ ...queuedRunWire(declared), result: null }))

    expect((await new BacktestRunProxy('http://localhost:8080', signedInSessionStorage()).getRun(40)).executionMode)
      .toBe(executionMode)
  })
})
