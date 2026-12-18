import Decimal from 'decimal.js'

/** 沒有數字的那一格寫什麼。 */
const NO_VALUE_TEXT = '—'

/** 金額與一般小數寫到小數點後兩位，與成績單同一個寫法。 */
const FRACTION_DIGITS = 2

/**
 * 成績單上寫成百分比的那幾個數字，以及寫到小數點後幾位——與成績單同一套規則。
 * 不在這裡的數字（包括交易服務日後多出來的）以一般數字寫。
 */
const PERCENTAGE_FRACTION_DIGITS: Readonly<Record<string, number>> = {
  totalReturnRate: 2,
  maximumDrawdown: 2,
  costToGrossProfitRatio: 2,
  winRate: 1,
  longWinRate: 1,
  shortWinRate: 1,
}

/** 報酬率帶正負號：掃過一整片格子時，符號比數字先被看見。 */
const SIGNED_PERCENTAGES = ['totalReturnRate']

/**
 * Domain Model：一格成績單上的一個數字——寫出來長什麼樣、比大小時算多少。
 *
 * 金額是精確小數字串，比大小時才換成一般數字（底色深淺不需要精確到最後一位）。
 */
export class ParameterSweepMetricValueDomain {
  /** 拿來比深淺的大小；沒有數字是 `null`。 */
  readonly magnitude: number | null

  constructor(
    private readonly metricKey: string,
    private readonly value: number | string | null,
  ) {
    const decimalOf = (text: string): Decimal | null => {
      try {
        return new Decimal(text)
      }
      catch {
        return null
      }
    }

    if (typeof value === 'string') {
      this.magnitude = decimalOf(value)?.toNumber() ?? null
    }
    else {
      this.magnitude = value
    }
  }

  text(): string {
    if (this.value === null) {
      return NO_VALUE_TEXT
    }
    if (typeof this.value === 'string') {
      return this.magnitude === null ? this.value : new Decimal(this.value).toFixed(FRACTION_DIGITS)
    }

    const percentageDigits = PERCENTAGE_FRACTION_DIGITS[this.metricKey]
    if (percentageDigits !== undefined) {
      const sign = SIGNED_PERCENTAGES.includes(this.metricKey) && this.value > 0 ? '+' : ''

      return `${sign}${(this.value * 100).toFixed(percentageDigits)}%`
    }

    return Number.isInteger(this.value) ? String(this.value) : this.value.toFixed(FRACTION_DIGITS)
  }
}
