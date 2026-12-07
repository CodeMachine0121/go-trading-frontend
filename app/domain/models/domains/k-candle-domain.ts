import type Decimal from 'decimal.js'
import type { KCandle } from '~/domain/models/entities/k-candle'
import { KCandleDto } from '~/domain/models/dto/k-candle-dto'
import { KCandleTrendVo } from '~/domain/models/vo/k-candle-trend-vo'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * Domain Model：解讀一根 K 線。
 * 漲跌 = 收盤價 - 開盤價，大於零為上漲、小於零為下跌、等於零為持平。
 */
export class KCandleDomain {
  constructor(private readonly kCandle: KCandle) {}

  priceChange(): Decimal {
    return this.kCandle.close.minus(this.kCandle.open)
  }

  /**
   * 漲跌佔開盤價的多少（百分點）。
   *
   * 開盤價是零時回 `null` 而不是零：除不出來與「沒有漲跌」是兩件事，
   * 而把它講成零，畫面上會出現一個看起來很篤定的 `0.00%`。
   */
  priceChangePercent(): Decimal | null {
    return this.percentOf(this.priceChange())
  }

  trend(): KCandleTrendVo {
    return this.trendOf(this.priceChange())
  }

  /** 漲跌只算一次：一根要交出去的三個數字都從同一個漲跌來。 */
  toDto(): KCandleDto {
    const priceChange = this.priceChange()

    return new KCandleDto(
      this.kCandle.symbol,
      this.kCandle.openTime,
      this.kCandle.open,
      this.kCandle.high,
      this.kCandle.low,
      this.kCandle.close,
      this.kCandle.volume,
      this.kCandle.quoteVolume,
      this.kCandle.takerBuyBaseVolume,
      this.kCandle.takerBuyQuoteVolume,
      this.trendOf(priceChange),
      priceChange,
      this.percentOf(priceChange),
    )
  }

  private percentOf(priceChange: Decimal): Decimal | null {
    if (this.kCandle.open.isZero()) {
      return null
    }

    return priceChange.dividedBy(this.kCandle.open).times(100)
  }

  private trendOf(priceChange: Decimal): KCandleTrendVo {
    if (priceChange.isPositive() && !priceChange.isZero()) {
      return new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success')
    }
    if (priceChange.isNegative()) {
      return new KCandleTrendVo('down', new LocalizedTextVo('下跌', 'Down'), 'danger')
    }
    return new KCandleTrendVo('flat', new LocalizedTextVo('持平', 'Flat'), 'neutral')
  }
}
