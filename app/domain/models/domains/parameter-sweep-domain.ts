import type { ParameterSweepDto } from '~/domain/models/dto/parameter-sweep-dto'
import type { BacktestField } from '~/domain/errors/backtest-field-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { ParameterSweepAxisDomain } from '~/domain/models/domains/parameter-sweep-axis-domain'
import { ParameterSweepOverviewDto } from '~/domain/models/dto/parameter-sweep-overview-dto'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/** 第幾軸的拒絕標在畫面上的哪裡。軸的上限就是這份清單的長度。 */
const AXIS_ERROR_FIELDS: readonly BacktestField[] = ['parameterSweepFirstAxis', 'parameterSweepSecondAxis']

/**
 * Domain Model：一次參數掃描——一到兩軸、共幾格、哪幾格條件改由它決定。
 *
 * 建構不拒絕：填到一半的時候畫面也要問它「共幾格」。送出前呼叫 `validate()`。
 */
export class ParameterSweepDomain {
  readonly axes: readonly ParameterSweepAxisDomain[]

  constructor(parameterSweepDto: ParameterSweepDto) {
    this.axes = parameterSweepDto.axes.map((axisDto, index) =>
      new ParameterSweepAxisDomain(axisDto, AXIS_ERROR_FIELDS[index] ?? 'parameterSweep'))
  }

  /** 各軸值數相乘；有一軸填錯或一軸都沒有就說不出來（`null`）。 */
  cellCount(): number | null {
    const counts = this.axes.map(axis => axis.valueCount())
    if (counts.length === 0 || counts.some(count => count === null)) {
      return null
    }

    return (counts as number[]).reduce((product, count) => product * count, 1)
  }

  validate(): void {
    if (this.axes.length > AXIS_ERROR_FIELDS.length) {
      throw new BacktestFieldError('parameterSweep', new LocalizedTextVo(
        '參數掃描最多兩軸', 'A parameter sweep has at most two axes'))
    }

    this.axes.forEach(axis => axis.validate())

    const [firstAxis, secondAxis] = this.axes
    if (firstAxis !== undefined && secondAxis !== undefined && secondAxis.sweepsSameAs(firstAxis)) {
      throw new BacktestFieldError('parameterSweepSecondAxis', new LocalizedTextVo(
        '兩軸不能是同一個參數', 'The two axes must not be the same parameter'))
    }
  }

  toOverviewDto(): ParameterSweepOverviewDto {
    return new ParameterSweepOverviewDto(
      this.cellCount(),
      this.axes.length < AXIS_ERROR_FIELDS.length,
      this.axes.map(axis => axis.field).filter(field => field !== 'strategyScriptParameter'),
    )
  }
}
