import Decimal from 'decimal.js'
import { BacktestRun } from '~/domain/models/entities/backtest-run'
import type { Backtest } from '~/domain/models/entities/backtest'
import { BacktestRunParameterSweep } from '~/domain/models/entities/backtest-run-parameter-sweep'
import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { ParameterSweepCell, ParameterSweepMatrix } from '~/domain/models/entities/parameter-sweep-matrix'
import type { BacktestWire, ContractBacktestWire } from '~/infrastructure/proxy/backtest-result-wire'
import { toBacktest, toContractBacktest } from '~/infrastructure/proxy/backtest-result-wire'

/**
 * 參數掃描的一軸在線上的樣子。`label` 是交易服務自己的中文說法——畫面不用它，
 * 而是照語言從欄位、參數名與信號來源說。
 */
type ParameterSweepAxisWire = {
  label: string
  field: string
  strategyScriptParameterName: string
  signalSourceLabel: string
  values: string[]
}

/**
 * 一格成績單在線上的樣子：與單一回測的成績單同一份，但這一側只讀純量欄位，
 * 所以它的欄位不在這裡一一列出（合約的維持保證金依據是一個物件，那種不讀）。
 */
type ParameterSweepCellSummaryWire = { [key: string]: unknown }

type ParameterSweepCellWire = {
  values: string[]
  summary: ParameterSweepCellSummaryWire | null
  inSampleSummary: ParameterSweepCellSummaryWire | null
  validationSummary: ParameterSweepCellSummaryWire | null
  failureReason: string
}

/** 完成的參數掃描點開時的 `result`：矩陣，不是一張成績單。 */
type ParameterSweepMatrixWire = {
  axes: ParameterSweepAxisWire[]
  cells: ParameterSweepCellWire[]
}

/** 後端記下的一筆輪次在線上的樣子。金額與槓桿是字串——它們是精確小數。 */
export type BacktestRunWire = {
  id: number
  kind: string
  status: string
  progressPercent: number
  symbol: string
  interval: string
  startTime: string
  endTime: string
  leverage: string | null
  tradingMode: string | null
  strategyScriptId: number | null
  tradingStrategyId: number | null
  subjectName: string
  submittedAt: string
  finishedAt: string | null
  totalReturnRate: number | null
  maximumDrawdown: number | null
  tradeCount: number | null
  failureReason: string
  /** 一般回測不帶這個鍵（寫成 null 也一樣讀）；參數掃描帶它掃了哪幾軸、共幾格。 */
  parameterSweep?: {
    axes: ParameterSweepAxisWire[]
    cellCount: number
  } | null
}

/** 點開一筆時多帶的成績單（參數掃描是矩陣）；沒完成是 `null`。 */
export type BacktestRunDetailWire = BacktestRunWire & {
  result: BacktestWire | ContractBacktestWire | ParameterSweepMatrixWire | null
}

function toParameterSweepAxis(wire: ParameterSweepAxisWire): ParameterSweepAxis {
  return new ParameterSweepAxis(wire.field, wire.strategyScriptParameterName, wire.signalSourceLabel, wire.values)
}

/** 一格成績單只留數字、字串（精確小數）與 `null`；物件與其他型別的欄位不讀。 */
function toParameterSweepCellSummary(
  wire: ParameterSweepCellSummaryWire | null,
): Readonly<Record<string, number | string | null>> | null {
  if (wire === null) {
    return null
  }

  return Object.fromEntries(Object.entries(wire).filter(
    (entry): entry is [string, number | string | null] =>
      typeof entry[1] === 'number' || typeof entry[1] === 'string' || entry[1] === null))
}

function toParameterSweepMatrix(wire: ParameterSweepMatrixWire): ParameterSweepMatrix {
  return new ParameterSweepMatrix(
    wire.axes.map(toParameterSweepAxis),
    wire.cells.map(cell => new ParameterSweepCell(
      cell.values,
      toParameterSweepCellSummary(cell.summary),
      toParameterSweepCellSummary(cell.inSampleSummary),
      toParameterSweepCellSummary(cell.validationSummary),
      cell.failureReason,
    )),
  )
}

const CONTRACT_KINDS = ['contractScript', 'contractTradingStrategy']

export function toBacktestRun(
  wire: BacktestRunWire, result: Backtest | null = null, parameterSweepMatrix: ParameterSweepMatrix | null = null,
): BacktestRun {
  return new BacktestRun(
    wire.id,
    wire.kind,
    wire.status,
    wire.progressPercent,
    wire.symbol,
    wire.interval,
    new Date(wire.startTime),
    new Date(wire.endTime),
    wire.leverage === null ? null : new Decimal(wire.leverage),
    wire.tradingMode,
    wire.strategyScriptId,
    wire.tradingStrategyId,
    wire.subjectName,
    new Date(wire.submittedAt),
    wire.finishedAt === null ? null : new Date(wire.finishedAt),
    wire.totalReturnRate,
    wire.maximumDrawdown,
    wire.tradeCount,
    wire.failureReason,
    result,
    wire.parameterSweep === undefined || wire.parameterSweep === null
      ? null
      : new BacktestRunParameterSweep(
          wire.parameterSweep.axes.map(toParameterSweepAxis), wire.parameterSweep.cellCount),
    parameterSweepMatrix,
  )
}

/** 合約的成績單多幾格，由這一筆是哪一種回測決定讀法。 */
export function toBacktestRunDetail(wire: BacktestRunDetailWire): BacktestRun {
  if (wire.result === null) {
    return toBacktestRun(wire)
  }
  // 參數掃描的結果是矩陣：認的是它的形狀，與它是哪一種回測無關。
  if ('cells' in wire.result) {
    return toBacktestRun(wire, null, toParameterSweepMatrix(wire.result))
  }

  return toBacktestRun(wire, CONTRACT_KINDS.includes(wire.kind)
    ? toContractBacktest(wire.result as ContractBacktestWire)
    : toBacktest(wire.result as BacktestWire))
}
