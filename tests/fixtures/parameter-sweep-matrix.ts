import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { ParameterSweepCell, ParameterSweepMatrix } from '~/domain/models/entities/parameter-sweep-matrix'

type Summary = Readonly<Record<string, number | string | null>>

export const MOVING_AVERAGE_AXIS = new ParameterSweepAxis('strategyScriptParameter', '均線週期', '', ['10', '20', '30'])
export const STOP_LOSS_AXIS = new ParameterSweepAxis('stopLossPercentage', '', '', ['1', '2'])

/** 一格成功的格子；只給整段的成績單。 */
export function succeededCell(values: string[], summary: Summary): ParameterSweepCell {
  return new ParameterSweepCell(values, summary, null, null, '')
}

/** 一格有驗證起點的格子：三段都有成績單。 */
export function splitCell(values: string[], inSample: Summary, validation: Summary): ParameterSweepCell {
  return new ParameterSweepCell(values, { ...inSample }, inSample, validation, '')
}

export function failedCell(values: string[], reason: string): ParameterSweepCell {
  return new ParameterSweepCell(values, null, null, null, reason)
}

/** 均線週期 10、20、30 × 止損距離 1、2，列優先。報酬率與回撤依序給。 */
export function movingAverageByStopLossMatrix(
  returns: readonly number[] = [0.1234, 0.05, -0.02, 0.08, 0.3, 0.1],
  drawdowns: readonly number[] = [0.05, 0.1, 0.2, 0.15, 0.25, 0.3],
): ParameterSweepMatrix {
  const cells = MOVING_AVERAGE_AXIS.values.flatMap(movingAverage => STOP_LOSS_AXIS.values.map(stopLoss => [movingAverage, stopLoss]))

  return new ParameterSweepMatrix(
    [MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS],
    cells.map((values, index) => succeededCell(values, {
      initialCapital: '10000',
      totalReturnRate: returns[index]!,
      maximumDrawdown: drawdowns[index]!,
    })))
}
