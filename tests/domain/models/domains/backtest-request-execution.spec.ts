import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { BacktestRequestDomain } from '~/domain/models/domains/backtest-request-domain'
import { TradingStrategyBacktestRequestDomain } from '~/domain/models/domains/trading-strategy-backtest-request-domain'
import { BacktestRequestDto } from '~/domain/models/dto/backtest-request-dto'
import { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import type { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { ParameterSweepDto } from '~/domain/models/dto/parameter-sweep-dto'
import { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import { buildExecution, buildPortfolio } from '../../../fixtures/backtest-execution'

const START_TIME = new Date('2026-01-01T00:00:00Z')
const END_TIME = new Date('2026-06-30T00:00:00Z')
const NOT_A_NUMBER = new Decimal(Number.NaN)
const NEGATIVE = new Decimal(-1)

/** 只有單一倉位問得到的每一格都填錯：藏起來的字擋下送出的話，這裡一定看得到。 */
const HIDDEN_CONDITIONS = [NOT_A_NUMBER, 'percentage', NOT_A_NUMBER, NEGATIVE, NEGATIVE] as const
/** 沒有一軸的掃描與沒填長度的滾動驗證，兩者自己都通不過。 */
const BROKEN_SWEEP = new ParameterSweepDto([])
const BROKEN_WALK_FORWARD = new WalkForwardValidationDto(true, '', '', 'winRate')
/** 晚於終點的驗證起點。 */
const BROKEN_VALIDATION_START = new Date('2027-01-01T00:00:00Z')

const REQUESTS = [
  ['重演一支腳本', (execution: BacktestExecutionDto | null, entryCost: Decimal, slippage: Decimal, symbol = '0050') =>
    new BacktestRequestDomain(new BacktestRequestDto(
      symbol, '1d', START_TIME, END_TIME, 'return indicator.Buy', 'signal', [],
      ...HIDDEN_CONDITIONS, entryCost, NEGATIVE, slippage, undefined, 'nextOpen',
      BROKEN_VALIDATION_START, BROKEN_SWEEP, BROKEN_WALK_FORWARD, execution))],
  ['重演一份交易策略', (execution: BacktestExecutionDto | null, entryCost: Decimal, slippage: Decimal, symbol = '0050') =>
    new TradingStrategyBacktestRequestDomain(new TradingStrategyBacktestRequestDto(
      7, symbol, START_TIME, END_TIME,
      ...HIDDEN_CONDITIONS, entryCost, NEGATIVE, slippage, 'nextOpen',
      BROKEN_VALIDATION_START, BROKEN_SWEEP, BROKEN_WALK_FORWARD, execution))],
] as const

describe.each(REQUESTS)('%s，照執行設定驗證', (_, requestOf) => {
  it('定期定額累積時，藏起來的條件填錯了也不擋，也不留在請求裡', () => {
    const request = requestOf(buildExecution('dcaAccumulation'), new Decimal('0.0855'), new Decimal('0.05'))

    expect(request.execution.dcaPlan?.depositAmount.toString()).toBe('10000')
    expect(request.validationStartTime).toBeNull()
    expect(request.parameterSweep).toBeNull()
    expect(request.walkForwardValidation).toBeNull()
  })

  it.each([
    ['投入金額', buildExecution('dcaAccumulation', { depositAmount: '0' }), new Decimal(0), new Decimal(0), 'depositAmount'],
    ['進場成本率', buildExecution('dcaAccumulation'), NEGATIVE, new Decimal(0), 'transactionCosts'],
    ['滑點', buildExecution('dcaAccumulation'), new Decimal(0), NEGATIVE, 'slippage'],
  ])('定期定額累積時，%s 填錯照樣拒絕', (_name, execution, entryCost, slippage, field) => {
    expect(() => requestOf(execution, entryCost, slippage)).toThrow(expect.objectContaining({ field }))
  })

  it.each([
    ['沒說怎麼操作', null],
    ['單一倉位', buildExecution('singlePosition')],
  ])('%s時照舊驗證每一格', (_name, execution) => {
    expect(() => requestOf(execution, new Decimal(0), new Decimal(0)))
      .toThrow(expect.objectContaining({ field: 'validationStartTime' }))
  })

  it('投資組合自己說有哪些標的，交易標的那一格空著也送得出去', () => {
    const request = requestOf(
      buildExecution('dcaAccumulation', {}, buildPortfolio(['0050', '50'], ['2330', '50'])), new Decimal(0), new Decimal(0), ' ')

    expect(request.execution.portfolio?.symbols).toEqual(['0050', '2330'])
  })

  it.each([
    ['沒說怎麼操作', null],
    ['定期定額累積', buildExecution('dcaAccumulation')],
  ])('%s、只重演一個標的時，交易標的不能空著', (_name, execution) => {
    expect(() => requestOf(execution, new Decimal(0), new Decimal(0), ' '))
      .toThrow(expect.objectContaining({ field: 'symbol' }))
  })

  it('投資組合填錯時先說它，再說下面的', () => {
    const execution = buildExecution('dcaAccumulation', { depositAmount: '0' }, buildPortfolio(['0050', '40']))

    expect(() => requestOf(execution, NEGATIVE, NEGATIVE)).toThrow(expect.objectContaining({ field: 'portfolioWeights' }))
  })

  it('單一倉位的投資組合不驗證藏起來的驗證起點，初始資金照樣驗證', () => {
    const execution = buildExecution('singlePosition', {}, buildPortfolio(['0050', '100']))

    expect(() => requestOf(execution, new Decimal(0), new Decimal(0)))
      .toThrow(expect.objectContaining({ field: 'initialCapital' }))
  })
})
