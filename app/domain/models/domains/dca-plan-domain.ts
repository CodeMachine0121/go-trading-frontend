import Decimal from 'decimal.js'
import type { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'
import type { DepositInterval } from '~/domain/models/vo/deposit-interval-vo'
import type { OrderSizingMode } from '~/domain/models/vo/order-sizing-mode-vo'
import type { BacktestField } from '~/domain/errors/backtest-field-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { DecimalInputDomain } from '~/domain/models/domains/decimal-input-domain'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * Domain Model：一次定期定額累積的設定——投入多少、多久一次、每次買多少、期末要不要買完。
 *
 * 建構不拒絕：填到一半的時候畫面也要問它要不要那一格金額。送出前呼叫 `validate()`。
 */
export class DcaPlanDomain {
  /** 留白或讀不成數字時是 `NaN`。 */
  readonly depositAmount: Decimal
  readonly depositInterval: DepositInterval
  /** 留白是零，而零就是不強制買進；讀不成數字時是 `NaN`。 */
  readonly forceDeployDaysBeforeEnd: number
  readonly allowsScaleIn: boolean
  readonly orderSizingMode: OrderSizingMode
  /** 這一種買法用不到金額時是 `null`；留白或讀不成數字時是 `NaN`。 */
  readonly orderSizingValue: Decimal | null

  constructor(dcaAccumulationDto: DcaAccumulationDto) {
    const decimalOf = (text: string) => new DecimalInputDomain(text).value ?? new Decimal(Number.NaN)

    this.depositAmount = decimalOf(dcaAccumulationDto.depositAmount)
    this.depositInterval = dcaAccumulationDto.depositInterval
    this.forceDeployDaysBeforeEnd = dcaAccumulationDto.forceDeployDaysBeforeEnd.trim() === ''
      ? 0
      : decimalOf(dcaAccumulationDto.forceDeployDaysBeforeEnd).toNumber()
    this.allowsScaleIn = dcaAccumulationDto.allowsScaleIn
    this.orderSizingMode = dcaAccumulationDto.orderSizingMode
    this.orderSizingValue = dcaAccumulationDto.orderSizingMode === 'fixedAmount'
      ? decimalOf(dcaAccumulationDto.orderSizingValue)
      : null
  }

  get asksTrancheAmount(): boolean {
    return this.orderSizingValue !== null
  }

  /** 講不通就丟一個指著某一格的哨兵錯誤，順序照表單由上往下。 */
  validate(): void {
    const requirePositive = (amount: Decimal, field: BacktestField) => {
      if (!amount.isFinite() || amount.lessThanOrEqualTo(0)) {
        throw new BacktestFieldError(field, new LocalizedTextVo('請填一個大於零的數。', 'Enter a number greater than zero.'))
      }
    }

    requirePositive(this.depositAmount, 'depositAmount')
    if (this.orderSizingValue !== null) {
      requirePositive(this.orderSizingValue, 'orderSizingValue')
    }
    if (!Number.isSafeInteger(this.forceDeployDaysBeforeEnd) || this.forceDeployDaysBeforeEnd < 0) {
      throw new BacktestFieldError('forceDeployDaysBeforeEnd', new LocalizedTextVo(
        '請填零或更大的整數。', 'Enter a whole number, zero or more.'))
    }
  }
}
