import Decimal from 'decimal.js'
import type { ParameterSweepAxisDto, ParameterSweepAxisMode } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import type { BacktestField } from '~/domain/errors/backtest-field-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/** 列出的值之間可以用逗號（半形、全形）或空白分開。 */
const LIST_SEPARATOR = /[\s,\uFF0C]+/

/**
 * Domain Model：參數掃描的一軸。
 *
 * 它只擋**明顯填錯**的：起點大於終點、間距不是正數、一個值都沒有、列出的值重複、不是數字。
 * 其餘（每一個值本身合不合法、總格數上限）交給交易服務——它才看得到整份請求。
 * 展開以精確小數計，與交易服務同一個算法：0.1 到 0.3、間距 0.1 是三個值，不是二進位浮點數算出來的兩個。
 */
export class ParameterSweepAxisDomain {
  readonly field: ParameterSweepField
  readonly strategyScriptParameterName: string
  readonly signalSourceLabel: string
  readonly mode: ParameterSweepAxisMode
  readonly from: Decimal | null
  readonly to: Decimal | null
  readonly step: Decimal | null
  /** 列出的值裡是數字的那幾個。 */
  readonly values: readonly Decimal[]
  /** 列出的值裡有沒有一個不是數字。 */
  private readonly listsANonNumber: boolean

  constructor(
    axisDto: ParameterSweepAxisDto,
    /** 拒絕要標在畫面上的哪一軸。 */
    private readonly errorField: BacktestField,
  ) {
    const decimalOf = (text: string): Decimal | null => {
      try {
        const decimal = new Decimal(text.trim())

        return decimal.isFinite() ? decimal : null
      }
      catch {
        return null
      }
    }

    this.field = axisDto.field
    this.strategyScriptParameterName = axisDto.strategyScriptParameterName
    this.signalSourceLabel = axisDto.signalSourceLabel
    this.mode = axisDto.mode
    this.from = decimalOf(axisDto.from)
    this.to = decimalOf(axisDto.to)
    this.step = decimalOf(axisDto.step)

    const listed = axisDto.values.split(LIST_SEPARATOR).filter(text => text !== '').map(decimalOf)
    this.values = listed.filter(value => value !== null)
    this.listsANonNumber = this.values.length !== listed.length
  }

  /** 這一軸展開後有幾個值；填錯的時候說不出來（`null`）。 */
  valueCount(): number | null {
    if (this.rejection() !== null) {
      return null
    }
    if (this.mode === 'list') {
      return this.values.length
    }

    const from = this.from as Decimal

    return (this.to as Decimal).minus(from).dividedBy(this.step as Decimal).floor().plus(1).toNumber()
  }

  /** 填錯就拒絕，說明標在這一軸旁邊。 */
  validate(): void {
    const rejection = this.rejection()
    if (rejection !== null) {
      throw new BacktestFieldError(this.errorField, rejection)
    }
  }

  /** 兩軸掃的是不是同一格（同一個信號來源的同一個參數也算）。 */
  sweepsSameAs(other: ParameterSweepAxisDomain): boolean {
    return this.field === other.field
      && this.strategyScriptParameterName === other.strategyScriptParameterName
      && this.signalSourceLabel === other.signalSourceLabel
  }

  private rejection(): LocalizedTextVo | null {
    if (this.mode === 'list') {
      if (this.listsANonNumber) {
        return new LocalizedTextVo('請填數字', 'Enter numbers')
      }
      if (this.values.length === 0) {
        return new LocalizedTextVo('至少要有一個值', 'Enter at least one value')
      }
      const values = this.values
      if (values.some((value, index) => values.findIndex(other => other.equals(value)) !== index)) {
        return new LocalizedTextVo('列出的值不能重複', 'Listed values must not repeat')
      }

      return null
    }

    if (this.from === null || this.to === null || this.step === null) {
      return new LocalizedTextVo('請填數字', 'Enter numbers')
    }
    if (this.from.greaterThan(this.to)) {
      return new LocalizedTextVo('起點不能大於終點', 'The start must not be greater than the end')
    }
    if (!this.step.greaterThan(0)) {
      return new LocalizedTextVo('間距要大於零', 'The step must be greater than zero')
    }

    return null
  }
}
