import type Decimal from 'decimal.js'
import { KCandle } from '~/domain/models/entities/k-candle'
import { OptionalFigureDomain } from '~/domain/models/domains/optional-figure-domain'
import type { LiveKCandleUpdate } from '~/domain/models/entities/live-k-candle-update'
import { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { KCandleDto } from '~/domain/models/dto/k-candle-dto'

const MILLISECONDS_PER_MINUTE = 60 * 1000

/**
 * Domain Model：圖上那批 K 線，加上市場正在發生的事。
 *
 * 市場送來的一律是五分鐘一根，而畫面可能正在看一小時一根，所以每一根即時 K 線
 * 都要歸到它所屬的那一格；歸不到既有的那一格時，圖上就多一根。
 *
 * **「同一根反覆更新不重複累加成交量」由結構保證，不靠呼叫端記帳。**
 * 它持有的是「五分鐘那一根的起始時間 → 那一根最新的樣子」的對照表，
 * 而不是一個累加中的數字：同一根再送一次是**取代**那一筆，不是加上去。
 * 重複累加因此在結構上不可能發生。
 */
export class LiveKCandleChartDomain {
  constructor(
    private readonly chart: KCandleChartDto,
    private readonly liveKCandles: ReadonlyMap<number, KCandle> = new Map(),
  ) {}

  /**
   * 收下一則更新，回傳併入之後的新的一份。
   *
   * 不改自己——一份圖被誰看到就是那個樣子，換一份是換一個實例。
   * 沒有 K 線可談的那一則（即時已停止）與不屬於這張圖的交易標的一律原樣退回：
   * 它們要說的事不在這張圖上。
   */
  applying(update: LiveKCandleUpdate): LiveKCandleChartDomain {
    if (update.kCandle === null || update.symbol !== this.chart.symbol) {
      return this
    }

    const merged = new Map(this.liveKCandles)
    merged.set(update.kCandle.openTime.getTime(), update.kCandle)

    return new LiveKCandleChartDomain(this.chart, merged)
  }

  /**
   * 手上那一批接上了一段：換成新的那一批，**已經收到的即時 K 線留著**——
   * 重新開始跟就會把它們丟掉，取回來的那一刻之後才走完的那一根會停在半路上。
   *
   * 往右接上來的那一段，後端已經把那段時間的成交算進去了；落在那一段裡的即時 K 線
   * 再併一次就是重複累加成交量，所以丟掉——從原本涵蓋結束那一格起、到新的涵蓋結束為止。
   * 往左接上來的不碰右邊，即時 K 線一根都不丟。
   */
  rebasedOnto(chart: KCandleChartDto): LiveKCandleChartDomain {
    const previousCoveredEnd = this.chart.coveredEndTime.getTime()
    const coveredEnd = chart.coveredEndTime.getTime()
    const firstRefetchedBucket = this.bucketStartOf(previousCoveredEnd)

    return new LiveKCandleChartDomain(chart, new Map([...this.liveKCandles].filter(([openTime]) =>
      coveredEnd <= previousCoveredEnd
      || this.bucketStartOf(openTime) < firstRefetchedBucket
      || openTime >= coveredEnd)))
  }

  /**
   * 從暫停那一刻到現在，圖上是不是至少走完了一根——也就是兩者之間跨過了一個格子的起點。
   *
   * 沒跨過的話，暫停期間錯過的只是正在走的那一根的一部分，下一則更新就會把它補齊；
   * 跨過了，圖上就少了整整一根，得去補上那一段。
   */
  missedAKCandleSince(pausedSince: Date, now: Date): boolean {
    return this.bucketStartOf(now.getTime()) > this.bucketStartOf(pausedSince.getTime())
  }

  /** 併好之後這張圖的樣子，也是畫面拿得到的唯一形狀。 */
  toChartDto(): KCandleChartDto {
    if (this.liveKCandles.size === 0) {
      return this.chart
    }

    const byBucketStart = new Map<number, KCandleDto>()
    for (const kCandleDto of this.chart.kCandles) {
      byBucketStart.set(kCandleDto.openTime.getTime(), kCandleDto)
    }

    for (const [openTimeMilliseconds, liveKCandle] of this.sortedLiveKCandles()) {
      const bucketStart = this.bucketStartOf(openTimeMilliseconds)
      const bucket = byBucketStart.get(bucketStart)

      byBucketStart.set(bucketStart, bucket === undefined
        ? this.openedBucket(bucketStart, liveKCandle)
        : this.widenedBucket(bucket, liveKCandle))
    }

    return new KCandleChartDto(
      this.chart.symbol,
      this.chart.interval,
      this.chart.coveredStartTime,
      this.chart.coveredEndTime,
      [...byBucketStart.values()].sort(
        (earlier, later) => earlier.openTime.getTime() - later.openTime.getTime()),
      // 併進即時的那幾根不會讓這一批換一個選擇：它仍然是那一次以那個選擇取回的
      // 同一批。改寫它會讓下一次比對誤判成「使用者換了粗細」，於是每一則即時更新
      // 都重取一次。
      this.chart.aggregationIntervalChoice,
      // 即時更新只帶成交價；合約的三條價格線照舊是取回那一批時最新那一根的。
      this.chart.latestContractPrices,
      // 即時更新只長在右邊，左邊到底了沒有不受影響。
      this.chart.reachedEarliest,
      this.chart.emptyEarlierSpanMilliseconds,
    )
  }

  /**
   * 由早到晚，因為收盤價取的是最晚那一根的——依序套用，最後留下的自然就是它。
   * 開盤價同理留下最早那一根的。
   */
  private sortedLiveKCandles(): [number, KCandle][] {
    return [...this.liveKCandles.entries()].sort(
      ([earlier], [later]) => earlier - later)
  }

  /** 一根五分鐘 K 線屬於哪一格，由畫面正在看的彙總刻度決定。 */
  private bucketStartOf(openTimeMilliseconds: number): number {
    const bucketMilliseconds = this.chart.interval.minutes * MILLISECONDS_PER_MINUTE

    return Math.floor(openTimeMilliseconds / bucketMilliseconds) * bucketMilliseconds
  }

  /** 這一格圖上還沒有：這根即時 K 線就是它的全部，只是起始時間對齊到格子的起點。 */
  private openedBucket(bucketStart: number, liveKCandle: KCandle): KCandleDto {
    return new KCandle(
      liveKCandle.symbol,
      new Date(bucketStart),
      liveKCandle.open,
      liveKCandle.high,
      liveKCandle.low,
      liveKCandle.close,
      liveKCandle.volume,
      liveKCandle.quoteVolume,
      liveKCandle.takerBuyBaseVolume,
      liveKCandle.takerBuyQuoteVolume,
    ).toDomain().toDto()
  }

  /**
   * 這一格圖上已經有：最高取較高、最低取較低、收盤換成這一根的、成交量加上這一根。
   * 開盤價不動——它是這一格最早那一筆成交，即時更新永遠比它晚。
   */
  private widenedBucket(bucket: KCandleDto, liveKCandle: KCandle): KCandleDto {
    return new KCandle(
      bucket.symbol,
      bucket.openTime,
      bucket.open,
      this.higher(bucket.high, liveKCandle.high),
      this.lower(bucket.low, liveKCandle.low),
      liveKCandle.close,
      bucket.volume.plus(liveKCandle.volume),
      // 這三個市場可能根本不報。沒有加上沒有還是沒有——合併不該憑空生出一個數字。
      new OptionalFigureDomain(bucket.quoteVolume).plus(liveKCandle.quoteVolume).toValue(),
      new OptionalFigureDomain(bucket.takerBuyBaseVolume)
        .plus(liveKCandle.takerBuyBaseVolume).toValue(),
      new OptionalFigureDomain(bucket.takerBuyQuoteVolume)
        .plus(liveKCandle.takerBuyQuoteVolume).toValue(),
    ).toDomain().toDto()
  }

  private higher(left: Decimal, right: Decimal): Decimal {
    return left.greaterThan(right) ? left : right
  }

  private lower(left: Decimal, right: Decimal): Decimal {
    return left.lessThan(right) ? left : right
  }
}
