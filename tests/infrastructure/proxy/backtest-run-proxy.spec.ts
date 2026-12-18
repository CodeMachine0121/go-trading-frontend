import { afterEach, describe, expect, it, vi } from 'vitest'
import { BacktestRunProxy } from '~/infrastructure/proxy/backtest-run-proxy'
import { BacktestRunListQueryDomain } from '~/domain/models/domains/backtest-run-list-query-domain'
import { BacktestRunListQueryDto } from '~/domain/models/dto/backtest-run-list-query-dto'
import { BacktestRunAlreadyEndedError } from '~/domain/errors/backtest-run-already-ended-error'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BackendRequestHooks } from '~/infrastructure/proxy/backend-request-hooks'
import { signedInSessionStorage } from '../../fixtures/session-storage'
import { queuedRunWire } from '../../fixtures/backtest-run'

const BASE_URL = 'http://localhost:8080'

function proxyUnderTest(hooks?: BackendRequestHooks) {
  return new BacktestRunProxy(BASE_URL, signedInSessionStorage(), hooks)
}

function rejectionOf(status: number, message: string) {
  return Object.assign(new Error(message), { response: { status }, data: { message } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('BacktestRunProxy 列出', () => {
  it('把狀態、來源與筆數都放進查詢字串', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ runs: [queuedRunWire()], totalCount: 25 })
    vi.stubGlobal('$fetch', fetchMock)

    const page = await proxyUnderTest().listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto('failed', 9, null, 20)), false)

    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/backtest-runs`, expect.objectContaining({
      method: 'GET',
      query: { status: 'failed', strategyScriptId: '9', limit: '20' },
    }))
    expect(page.totalCount).toBe(25)
    expect(page.runs[0]?.id).toBe(40)
    expect(page.runs[0]?.result).toBeNull()
  })

  it('沒有輪次時後端給 null 也收成空清單', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ runs: null, totalCount: 0 }))

    const page = await proxyUnderTest().listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    expect(page.runs).toEqual([])
  })

  it('背景那一發不讓頂端的進度條亮', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ runs: [], totalCount: 0 }))
    const beginWaiting = vi.fn(() => () => {})

    await proxyUnderTest(new BackendRequestHooks(() => {}, async () => false, beginWaiting)).listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), true)

    expect(beginWaiting).not.toHaveBeenCalled()
  })

  it('使用者自己按的那一發算在等', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ runs: [], totalCount: 0 }))
    const beginWaiting = vi.fn(() => () => {})

    await proxyUnderTest(new BackendRequestHooks(() => {}, async () => false, beginWaiting)).listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    expect(beginWaiting).toHaveBeenCalledTimes(1)
  })
})

describe('BacktestRunProxy 看一筆', () => {
  it('讀回輪次的每一格，槓桿不失精度', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      ...queuedRunWire({
        kind: 'contractScript', status: 'running', progressPercent: 40, leverage: '2.5', tradingMode: 'longOnly',
        strategyScriptId: 9, totalReturnRate: null,
      }),
      result: null,
    }))

    const run = await proxyUnderTest().getRun(40)

    expect(run.id).toBe(40)
    expect(run.status).toBe('running')
    expect(run.progressPercent).toBe(40)
    expect(run.leverage?.toString()).toBe('2.5')
    expect(run.tradingMode).toBe('longOnly')
    expect(run.strategyScriptId).toBe(9)
    expect(run.submittedAt).toEqual(new Date('2026-10-10T02:00:00Z'))
    expect(run.result).toBeNull()
  })

  it('完成的那一筆帶著結束時間與摘要', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      ...queuedRunWire({
        status: 'succeeded', finishedAt: '2026-10-10T02:05:00Z',
        totalReturnRate: 0.255, maximumDrawdown: 0.101, tradeCount: 4,
      }),
      result: null,
    }))

    const run = await proxyUnderTest().getRun(40)

    expect(run.finishedAt).toEqual(new Date('2026-10-10T02:05:00Z'))
    expect(run.totalReturnRate).toBe(0.255)
    expect(run.tradeCount).toBe(4)
  })
})

describe('BacktestRunProxy 取消', () => {
  it('打的是那一筆底下的取消入口，回的是改過狀態的那一筆', async () => {
    const fetchMock = vi.fn().mockResolvedValue(queuedRunWire({ id: 41, status: 'cancelled' }))
    vi.stubGlobal('$fetch', fetchMock)

    const run = await proxyUnderTest().cancelRun(41)

    expect(fetchMock.mock.calls[0]![0]).toBe(`${BASE_URL}/backtest-runs/41/cancel`)
    expect(fetchMock.mock.calls[0]![1]).toEqual(expect.objectContaining({ method: 'POST' }))
    expect(run.status).toBe('cancelled')
  })

  it('已經結束的那一筆自成一類，原話帶回', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(rejectionOf(409, '這一筆已經結束了')))

    const failure = await proxyUnderTest().cancelRun(42).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(BacktestRunAlreadyEndedError)
    expect((failure as BacktestRunAlreadyEndedError).localizedMessage.in('en')).toBe('這一筆已經結束了')
  })

  it('別的拒絕仍是一般的拒絕', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(rejectionOf(404, '找不到')))

    const failure = await proxyUnderTest().cancelRun(42).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(BackendRequestRejectedError)
  })
})

describe('BacktestRunProxy 參數掃描', () => {
  const sweepWire = {
    axes: [
      { label: '趨勢／均線週期', field: 'strategyScriptParameter', strategyScriptParameterName: '均線週期', signalSourceLabel: '趨勢', values: ['10', '20', '30'] },
      { label: '回測止損距離', field: 'stopLossPercentage', strategyScriptParameterName: '', signalSourceLabel: '', values: ['1', '2'] },
    ],
    cellCount: 6,
  }

  it('列表上的那一筆帶著它掃了哪幾軸、共幾格', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      runs: [queuedRunWire({ parameterSweep: sweepWire })], totalCount: 1,
    }))

    const page = await proxyUnderTest().listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    const sweep = page.runs[0]!.parameterSweep!
    expect(sweep.cellCount).toBe(6)
    expect(sweep.axes.map(axis => [axis.field, axis.strategyScriptParameterName, axis.signalSourceLabel, axis.values])).toEqual([
      ['strategyScriptParameter', '均線週期', '趨勢', ['10', '20', '30']],
      ['stopLossPercentage', '', '', ['1', '2']],
    ])
  })

  it('一般回測不帶這個鍵，讀成 null', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ runs: [queuedRunWire()], totalCount: 1 }))

    const page = await proxyUnderTest().listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    expect(page.runs[0]!.parameterSweep).toBeNull()
  })

  it('一般回測把這個鍵寫成 null，也讀成 null', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ runs: [queuedRunWire({ parameterSweep: null })], totalCount: 1 }))

    const page = await proxyUnderTest().listRuns(
      new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    expect(page.runs[0]!.parameterSweep).toBeNull()
  })

  it('點開完成的參數掃描：result 是矩陣，不是一張成績單；成績單只留純量欄位', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      ...queuedRunWire({ kind: 'contractScript', status: 'succeeded', parameterSweep: sweepWire }),
      result: {
        axes: sweepWire.axes,
        cells: [
          {
            values: ['10', '1'],
            summary: { totalReturnRate: 0.1, finalEquity: '11000', winRate: null, maintenanceMarginBasis: { tier: 1 }, flagged: true },
            inSampleSummary: null,
            validationSummary: null,
            failureReason: '',
          },
          { values: ['10', '2'], summary: null, inSampleSummary: null, validationSummary: null, failureReason: '保證金不足' },
        ],
      },
    }))

    const run = await proxyUnderTest().getRun(40)

    expect(run.result).toBeNull()
    const matrix = run.parameterSweepMatrix!
    expect(matrix.axes.map(axis => axis.field)).toEqual(['strategyScriptParameter', 'stopLossPercentage'])
    expect(matrix.cells[0]!.summary).toEqual({ totalReturnRate: 0.1, finalEquity: '11000', winRate: null })
    expect(matrix.cells[0]!.values).toEqual(['10', '1'])
    expect(matrix.cells[1]!.summary).toBeNull()
    expect(matrix.cells[1]!.failureReason).toBe('保證金不足')
  })

  it('有驗證起點的格子帶著調參段與驗證段的成績單', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      ...queuedRunWire({ status: 'succeeded', parameterSweep: sweepWire }),
      result: {
        axes: [sweepWire.axes[1]],
        cells: [{
          values: ['1'],
          summary: { totalReturnRate: 0.1 },
          inSampleSummary: { totalReturnRate: 0.2 },
          validationSummary: { totalReturnRate: -0.1 },
          failureReason: '',
        }],
      },
    }))

    const cell = (await proxyUnderTest().getRun(40)).parameterSweepMatrix!.cells[0]!

    expect(cell.inSampleSummary).toEqual({ totalReturnRate: 0.2 })
    expect(cell.validationSummary).toEqual({ totalReturnRate: -0.1 })
  })

  it('一般回測的明細照舊：一張成績單，沒有矩陣', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      ...queuedRunWire({ status: 'succeeded' }),
      result: {
        symbol: 'BTCUSDT', interval: '1h', startTime: '2026-08-06T00:00:00Z', endTime: '2026-09-04T23:00:00Z',
        usedCandleCount: 2,
        summary: { initialCapital: '10000', finalEquity: '12500', totalReturnRate: 0.25, maximumDrawdown: 0.1, winRate: 0.75, positionOpenCount: 4 },
        closedTrades: [], equityCurve: [],
      },
    }))

    const run = await proxyUnderTest().getRun(40)

    expect(run.result).not.toBeNull()
    expect(run.parameterSweepMatrix).toBeNull()
  })
})

describe('BacktestRunProxy 滾動驗證', () => {
  const walkForwardSummary = {
    tuningStretchDays: 180, validationStretchDays: 30, selectionMetric: 'totalReturnRate',
    windowCount: 6, walkForwardEfficiency: 0.5, combinedValidationReturnRate: 0.045,
  }
  const sweepSummary = {
    axes: [{ label: '均線週期', field: 'strategyScriptParameter', strategyScriptParameterName: '均線週期', signalSourceLabel: '', values: ['10', '20'] }],
    cellCount: 2,
  }

  it('列表上的滾動驗證帶著它怎麼切與兩個總結數字', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      runs: [queuedRunWire({ parameterSweep: sweepSummary, walkForwardValidation: walkForwardSummary })], totalCount: 1,
    }))

    const page = await proxyUnderTest().listRuns(new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    const walkForward = page.runs[0]!.walkForwardValidation
    expect(walkForward?.windowCount).toBe(6)
    expect(walkForward?.walkForwardEfficiency).toBe(0.5)
    expect(walkForward?.combinedValidationReturnRate).toBe(0.045)
    expect(walkForward?.tuningStretchDays).toBe(180)
  })

  it.each([
    { name: '沒有這個鍵', wire: queuedRunWire() },
    { name: '寫成 null', wire: queuedRunWire({ walkForwardValidation: null }) },
  ])('其他輪次（$name）：讀成不是滾動驗證', async ({ wire }) => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ runs: [wire], totalCount: 1 }))

    const page = await proxyUnderTest().listRuns(new BacktestRunListQueryDomain(new BacktestRunListQueryDto()), false)

    expect(page.runs[0]!.walkForwardValidation).toBeNull()
  })

  it('點開完成的滾動驗證：result 有 windows 就讀成每窗格的結果，不是矩陣、不是成績單', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      ...queuedRunWire({ status: 'succeeded', parameterSweep: sweepSummary, walkForwardValidation: walkForwardSummary }),
      result: {
        selectionMetric: 'totalReturnRate',
        axes: sweepSummary.axes,
        windows: [
          {
            tuningStartTime: '2025-01-01T00:00:00Z',
            tuningEndTime: '2025-06-29T23:59:59.999999999Z',
            validationStartTime: '2025-06-30T00:00:00Z',
            validationEndTime: '2025-07-29T23:59:59.999999999Z',
            chosenValues: ['20'],
            tuningSelectionFigure: 0.18,
            tuningSummary: { totalReturnRate: 0.18, maintenanceMarginBasis: { tier: 1 } },
            validationSummary: { totalReturnRate: 0.04, maximumDrawdown: 0.02, winRate: 0.5, positionOpenCount: 2 },
            noSelectableValues: false,
            failureReason: '',
          },
          {
            tuningStartTime: '2025-01-31T00:00:00Z',
            tuningEndTime: '2025-07-29T23:59:59.999999999Z',
            validationStartTime: '2025-07-30T00:00:00Z',
            validationEndTime: '2025-08-28T23:59:59.999999999Z',
            chosenValues: null,
            tuningSelectionFigure: null,
            tuningSummary: null,
            validationSummary: null,
            noSelectableValues: true,
            failureReason: '',
          },
        ],
        combinedValidationReturnRate: 0.045,
        walkForwardEfficiency: 0.5,
      },
    }))

    const run = await proxyUnderTest().getRun(40)

    const result = run.walkForwardValidationResult!
    expect(run.parameterSweepMatrix).toBeNull()
    expect(run.result).toBeNull()
    expect(result.windows).toHaveLength(2)
    expect(result.windows[0]!.tuningEndTime).toEqual(new Date('2025-06-29T23:59:59.999Z'))
    expect(result.windows[0]!.chosenValues).toEqual(['20'])
    expect(result.windows[0]!.tuningSummary).toEqual({ totalReturnRate: 0.18 })
    expect(result.windows[0]!.validationSummary?.positionOpenCount).toBe(2)
    expect(result.windows[1]!.chosenValues).toEqual([])
    expect(result.windows[1]!.noSelectableValues).toBe(true)
    expect(result.axes.map(axis => axis.strategyScriptParameterName)).toEqual(['均線週期'])
    expect(result.walkForwardEfficiency).toBe(0.5)
    expect(result.combinedValidationReturnRate).toBe(0.045)
  })
})
