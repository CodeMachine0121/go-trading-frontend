import Decimal from 'decimal.js'
import type { ProfitTone } from '~/domain/models/vo/profit-tone-vo'

const AMOUNT_FRACTION_DIGITS = 2
const PRICE_FRACTION_DIGITS = 8
const RATE_FRACTION_DIGITS = 2

/** Domain Model：回測成績單上的一個數字，負責它寫出來的樣子與它是不是好消息。寫法與單一倉位的成績單一致。 */
export class BacktestFigureDomain {
  private readonly value: Decimal

  constructor(value: Decimal | number) {
    this.value = new Decimal(value)
  }

  amount(): string {
    return this.value.toFixed(AMOUNT_FRACTION_DIGITS)
  }

  /** 價格、平均成本、股數：最多八位，尾端的零去掉。 */
  price(): string {
    return this.value.toDecimalPlaces(PRICE_FRACTION_DIGITS).toFixed()
  }

  signedPrice(): string {
    return `${this.sign}${this.price()}`
  }

  percentage(fractionDigits: number = RATE_FRACTION_DIGITS): string {
    return `${this.value.times(100).toFixed(fractionDigits)}%`
  }

  signedPercentage(): string {
    return `${this.sign}${this.percentage()}`
  }

  /** 賺綠、賠紅；零什麼都沒發生，所以中性。 */
  tone(): ProfitTone {
    if (this.value.isZero()) {
      return 'neutral'
    }

    return this.value.isPositive() ? 'positive' : 'negative'
  }

  /** 負號由數字自己帶著。 */
  private get sign(): string {
    return this.value.greaterThan(0) ? '+' : ''
  }
}
