import Decimal from 'decimal.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BacktestProxy } from '~/infrastructure/proxy/backtest-proxy'
import { BacktestRequestDomain } from '~/domain/models/domains/backtest-request-domain'
import { TradingStrategyBacktestRequestDomain } from '~/domain/models/domains/trading-strategy-backtest-request-domain'
import { BacktestRequestDto } from '~/domain/models/dto/backtest-request-dto'
import { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import type { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import type { FillTiming } from '~/domain/models/vo/fill-timing-vo'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { queuedRunWire } from '../../fixtures/backtest-run'
import { buildExecution } from '../../fixtures/backtest-execution'

const BASE_URL = 'http://localhost:8080'
const START_TIME = new Date('2026-01-01T00:00:00Z')
const END_TIME = new Date('2026-06-30T00:00:00Z')
/** 初始資金、押多少、止損、止盈、進場成本、出場成本、滑點——每一格都填了。 */
const CONDITIONS = [
  new Decimal('10000'), 'allIn', new Decimal('50'), new Decimal('5'), new Decimal('8'),
  new Decimal('0.0855'), new Decimal('0.3'), new Decimal('0.05'),
] as const

/** 兩個入口共用的那一段，與腳本那一邊自己多帶的那幾格。 */
const STRETCH = { symbol: '0050', startTime: START_TIME.toISOString(), endTime: END_TIME.toISOString() }
const SCRIPT_PART = { aggregationInterval: '1d', script: 'return indicator.Buy', parameters: [], parameterValues: [] }

const ENTRANCES = [
  ['重演一支腳本', '/backtests', SCRIPT_PART,
    (proxy: BacktestProxy, execution: BacktestExecutionDto | null, fillTiming: FillTiming) =>
      proxy.submitBacktest(new BacktestRequestDomain(new BacktestRequestDto(
        '0050', '1d', START_TIME, END_TIME, 'return indicator.Buy', 'signal', [],
        ...CONDITIONS, undefined, fillTiming, null, null, null, execution)))],
  ['重演一份交易策略', '/trading-strategies/7/backtests', {},
    (proxy: BacktestProxy, execution: BacktestExecutionDto | null, fillTiming: FillTiming) =>
      proxy.submitTradingStrategyBacktest(new TradingStrategyBacktestRequestDomain(new TradingStrategyBacktestRequestDto(
        7, '0050', START_TIME, END_TIME, ...CONDITIONS, fillTiming, null, null, null, execution)))],
] as const

afterEach(() => {
  vi.unstubAllGlobals()
})

describe.each(ENTRANCES)('%s的執行設定', (_, endpoint, ownPart, submit) => {
  async function submittedBody(execution: BacktestExecutionDto | null, fillTiming: FillTiming) {
    const fetchMock = vi.fn().mockResolvedValue(queuedRunWire())
    vi.stubGlobal('$fetch', fetchMock)
    await submit(new BacktestProxy(BASE_URL, signedInSessionStorage()), execution, fillTiming)
    expect(fetchMock.mock.calls[0]![0]).toContain(endpoint)

    return fetchMock.mock.calls[0]![1].body
  }

  it('定期定額累積只送它自己的那幾格，期末天數是數字，金額是字串', async () => {
    expect(await submittedBody(buildExecution('dcaAccumulation'), 'nextOpen')).toEqual({
      ...STRETCH,
      ...ownPart,
      executionMode: 'dcaAccumulation',
      allowScaleIn: true,
      recurringDeposit: {
        amount: '10000', interval: 'monthly', depositDay: 'firstTradingDay', forceDeployDaysBeforeEnd: 2,
      },
      orderSizing: { mode: 'fixedAmount', value: '5000' },
      entryCostPercentage: '0.0855',
      slippagePercentage: '0.05',
      fillTiming: 'nextOpen',
    })
  })

  it('定期定額累積選收盤成交時明說，不靠省略', async () => {
    expect((await submittedBody(buildExecution('dcaAccumulation'), 'close')).fillTiming).toBe('close')
  })

  it('每週投入、買剩餘預算的一半、不加碼、不強制買完', async () => {
    const body = await submittedBody(buildExecution('dcaAccumulation', {
      depositInterval: 'weekly', orderSizingMode: 'halfRemainingBudget', allowsScaleIn: false, forceDeployDaysBeforeEnd: '',
    }), 'nextOpen')

    expect(body.recurringDeposit).toEqual({
      amount: '10000', interval: 'weekly', depositDay: 'firstTradingDay', forceDeployDaysBeforeEnd: 0,
    })
    expect(body.orderSizing).toEqual({ mode: 'halfRemainingBudget' })
    expect(body.allowScaleIn).toBe(false)
  })

  it.each([
    ['沒說怎麼操作', null],
    ['單一倉位', buildExecution('singlePosition')],
  ])('%s時送出去的與執行模式出現以前一字不差', async (_name, execution) => {
    expect(await submittedBody(execution, 'close')).toEqual({
      ...STRETCH,
      ...ownPart,
      initialCapital: '10000',
      positionSizingMode: 'allIn',
      positionSizingValue: '50',
      stopLossPercentage: '5',
      takeProfitPercentage: '8',
      entryCostPercentage: '0.0855',
      exitCostPercentage: '0.3',
      slippagePercentage: '0.05',
    })
  })

  it.each([
    ['executionMode', 'executionMode'],
    ['allowScaleIn', 'executionMode'],
    ['recurringDeposit', 'depositAmount'],
    ['recurringDeposit.amount', 'depositAmount'],
    ['recurringDeposit.interval', 'depositAmount'],
    ['recurringDeposit.depositDay', 'depositAmount'],
    ['recurringDeposit.forceDeployDaysBeforeEnd', 'forceDeployDaysBeforeEnd'],
    ['orderSizing', 'orderSizingValue'],
    ['orderSizing.mode', 'orderSizingValue'],
    ['orderSizing.value', 'orderSizingValue'],
  ])('交易服務拒絕 %s 時，那句話標在 %s', async (field, expectedField) => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(Object.assign(new Error('拒絕'), {
      response: { status: 400 }, data: { message: '這一格不行', field },
    })))

    const rejection = submit(new BacktestProxy(BASE_URL, signedInSessionStorage()), buildExecution('dcaAccumulation'), 'nextOpen')

    await expect(rejection).rejects.toBeInstanceOf(BacktestFieldError)
    await expect(rejection).rejects.toMatchObject({ field: expectedField, message: '這一格不行' })
  })
})
