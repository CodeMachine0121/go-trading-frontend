import Decimal from 'decimal.js'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/** 滑點的上限：整個價位。正好一百允許——賣出價為零，荒謬但算得出來。 */
const WHOLE_PRICE_PERCENTAGE = new Decimal(100)

/** 沒有滑點。零就是沒有——不是「零個百分點那麼準」。 */
const NO_SLIPPAGE = new Decimal(0)

/**
 * Domain Model：一次重演的滑點講不講得通、有沒有設。
 *
 * 現貨與合約重演**共用這一格**，規則與句子與交易服務的一字不差，
 * 所以兩種重演在畫面上擋下的話與送出去被拒絕的話是同一句、指向同一格（`slippage`）。
 *
 * **留白就是完全不計**——每一次都成交在那個價位本身，短線策略因此偏樂觀。
 */
export class BacktestSlippageDomain {
  constructor(private readonly slippagePercentage: Decimal) {}

  /** 講不通就丟一個指著滑點那一格的哨兵錯誤。 */
  validate(): void {
    if (this.slippagePercentage.isNaN()) {
      throw new BacktestFieldError('slippage', new LocalizedTextVo('滑點請填一個數字', 'Slippage must be a number'))
    }
    if (this.slippagePercentage.isNegative()) {
      throw new BacktestFieldError('slippage', new LocalizedTextVo(
        '滑點不得為負——負的滑點等於每一筆都成交得比市價好',
        'Slippage cannot be negative — negative slippage would fill every trade better than the market price'))
    }
    if (this.slippagePercentage.greaterThan(WHOLE_PRICE_PERCENTAGE)) {
      throw new BacktestFieldError('slippage', new LocalizedTextVo(
        '滑點不得超過 100%——那會讓賣出的成交價變成負數',
        'Slippage cannot exceed 100% — that would make the sell fill price negative'))
    }
  }

  /**
   * 有沒有填。沒填的不上線，交易服務讀成不計。
   *
   * 用 `greaterThan(0)` 而不是 `isPositive()`：`decimal.js` 把零當成正的。
   */
  get isSet(): boolean {
    return this.slippagePercentage.greaterThan(NO_SLIPPAGE)
  }
}
