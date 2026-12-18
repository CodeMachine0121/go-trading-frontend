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
import { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import type { WalkForwardSelectionMetric } from '~/domain/models/vo/walk-forward-selection-metric-vo'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { queuedRunWire } from '../../fixtures/backtest-run'

const BASE_URL = 'http://localhost:8080'
const START_TIME = new Date('2025-01-01T00:00:00Z')
const END_TIME = new Date('2025-12-31T23:59:00Z')
/** 落在期間之內的驗證起點：滾動驗證開著時它不該上線。 */
const VALIDATION_START = new Date('2025-10-01T00:00:00Z')

const SWEEP = new ParameterSweepDto([
  new ParameterSweepAxisDto('stopLossPercentage', '', '', 'list', '', '', '', '1, 2, 3, 4'),
])

function walkForward(enabled = true, selectionMetric: WalkForwardSelectionMetric = 'totalReturnRate') {
  return new WalkForwardValidationDto(enabled, '180', '30', selectionMetric)
}

function scriptRequestOf(
  parameterSweep: ParameterSweepDto | null, walkForwardValidation: WalkForwardValidationDto | null,
): BacktestRequestDomain {
  return new BacktestRequestDomain(new BacktestRequestDto(
    'BTCUSDT', '1h', START_TIME, END_TIME, 'return indicator.Buy', 'signal', [],
    new Decimal('10000'), 'percentage', new Decimal('50'),
    new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0),
    undefined, 'close', VALIDATION_START, parameterSweep, walkForwardValidation))
}

function tradingStrategyRequestOf(
  parameterSweep: ParameterSweepDto | null, walkForwardValidation: WalkForwardValidationDto | null,
): TradingStrategyBacktestRequestDomain {
  return new TradingStrategyBacktestRequestDomain(new TradingStrategyBacktestRequestDto(
    7, 'BTCUSDT', START_TIME, END_TIME, new Decimal('10000'), 'percentage', new Decimal('50'),
    new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), new Decimal(0), 'close',
    VALIDATION_START, parameterSweep, walkForwardValidation))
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

const SUBMITS = [
  {
    name: '現貨腳本',
    submit: (wf: WalkForwardValidationDto | null, sweep: ParameterSweepDto | null = SWEEP) =>
      proxy().submitBacktest(scriptRequestOf(sweep, wf)),
  },
  {
    name: '合約腳本',
    submit: (wf: WalkForwardValidationDto | null, sweep: ParameterSweepDto | null = SWEEP) =>
      proxy().submitContractBacktest(scriptRequestOf(sweep, wf), TERMS),
  },
  {
    name: '現貨交易策略',
    submit: (wf: WalkForwardValidationDto | null, sweep: ParameterSweepDto | null = SWEEP) =>
      proxy().submitTradingStrategyBacktest(tradingStrategyRequestOf(sweep, wf)),
  },
  {
    name: '合約交易策略',
    submit: (wf: WalkForwardValidationDto | null, sweep: ParameterSweepDto | null = SWEEP) =>
      proxy().submitContractTradingStrategyBacktest(tradingStrategyRequestOf(sweep, wf), TERMS),
  },
]

describe('BacktestProxy 滾動驗證', () => {
  it.each(SUBMITS)('$name：帶著兩段長度（數字）與選優指標、帶著參數掃描，不帶驗證起點', async ({ submit }) => {
    const fetchMock = stubbedFetch()

    await submit(walkForward())

    const body = fetchMock.mock.calls[0]![1].body
    expect(body.walkForwardValidation).toEqual({
      tuningStretchDays: 180, validationStretchDays: 30, selectionMetric: 'totalReturnRate',
    })
    expect(Object.keys(body)).toContain('parameterSweep')
    expect(Object.keys(body)).not.toContain('validationStartTime')
  })

  it.each(SUBMITS)('$name 開關沒開：根本沒有 walkForwardValidation 這個鍵，驗證起點照送', async ({ submit }) => {
    const fetchMock = stubbedFetch()

    await submit(walkForward(false))

    const body = fetchMock.mock.calls[0]![1].body
    expect(Object.keys(body)).not.toContain('walkForwardValidation')
    expect(body.validationStartTime).toBe(VALIDATION_START.toISOString())
  })

  it.each(SUBMITS)('$name 沒有掃描軸：開關開著也不送滾動驗證', async ({ submit }) => {
    const fetchMock = stubbedFetch()

    await submit(walkForward(), null)

    expect(Object.keys(fetchMock.mock.calls[0]![1].body)).not.toContain('walkForwardValidation')
  })

  it('選了最大回撤：選優指標照送', async () => {
    const fetchMock = stubbedFetch()

    await proxy().submitBacktest(scriptRequestOf(SWEEP, walkForward(true, 'maximumDrawdown')))

    expect(fetchMock.mock.calls[0]![1].body.walkForwardValidation.selectionMetric).toBe('maximumDrawdown')
  })

  it('交易服務以試算上限拒絕：原話照帶回，不當成某一格的問題', async () => {
    const message = 'walk-forward validation invalid: 試算最多 100 次（窗格數 × 每次掃描的格數），這次是 125 次（5 個窗格 × 25 格）'
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(Object.assign(new Error(message), {
      response: { status: 400 }, data: { message },
    })))

    const failure = await proxy().submitBacktest(scriptRequestOf(SWEEP, walkForward())).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(BackendRequestRejectedError)
    expect(failure).not.toBeInstanceOf(BacktestFieldError)
    expect((failure as BackendRequestRejectedError).localizedMessage.in('zh-TW'))
      .toContain('試算最多 100 次（窗格數 × 每次掃描的格數），這次是 125 次（5 個窗格 × 25 格）')
  })
})
