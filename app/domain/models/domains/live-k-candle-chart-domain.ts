import { KCandle } from '~/domain/models/entities/k-candle'
import { OptionalFigureDomain } from '~/domain/models/domains/optional-figure-domain'
import type { LiveKCandleUpdate } from '~/domain/models/entities/live-k-candle-update'
import { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { KCandleDto } from '~/domain/models/dto/k-candle-dto'
import { FINEST_AGGREGATION_INTERVAL } from '~/domain/models/vo/aggregation-interval-vo'

const MILLISECONDS_PER_MINUTE = 60 * 1000

/** 即時通道一根多長：最細的那一種刻度，也就是一分鐘。 */
const LIVE_K_CANDLE_MILLISECONDS = FINEST_AGGREGATION_INTERVAL!.minutes * MILLISECONDS_PER_MINUTE

/** 留著逐分鐘明細的格子數：最新那一格與它前一格。更早的只留併好的那一根。 */
const RAW_BUCKETS_RETAINED = 2

/**
 * Domain Model：圖上那批 K 線，加上市場正在發生的事。
 *
 * 市場送來的一律是一分鐘一根，而畫面可能正在看一小時一根，所以每一根即時 K 線
 * 都要歸到它所屬的那一格；歸不到既有的那一格時，圖上就多一根。
 *
 * **「同一根反覆更新不重複累加成交量」由結構保證，不靠呼叫端記帳。**
 * 它持有的是「那一分鐘的起始時間 → 那一分鐘最新的樣子」的對照表，
 * 而不是一個累加中的數字：同一分鐘再送一次是**取代**那一筆，不是加上去。
 *
 * **每一則只重算它落進的那一格。** 畫好的那一批一直帶著，新的一則落在最新那一格（或更晚）時
 * 只換掉最後一根或接上一根，前面每一根都還是原本那個物件——圖因此不必逐根比對就知道
 * 只有尾巴變了（見 `KCandleChartDto.liveBase`）。
 *
 * **記憶體有上限。** 逐分鐘的明細只留最新兩格；更早被即時更新碰過的格子只留併好的那一根
 * （`settledBuckets`）。那兩格之外很少再有更新進來；真的進來時是加在併好的那一根上，
 * 所以同一分鐘若在那時重送，成交量會多算一次——那要遲到兩格以上，即時通道不會這樣送。
 *
 * **它答得出「圖上那一根是不是剛走完」。** 走完的是一分鐘那一根不等於圖上那一根走完了：
 * 看一天一根時，一天裡有一千四百四十個一分鐘走完，圖上卻只走完一根。
 */
export class LiveKCandleChartDomain {
  /** 同一份只組一次：圖與指標都會來問，每問一次都重組就白費了。 */
  private chartDto: KCandleChartDto | null = null

  constructor(
    /** 取回來的那一批（沒有併進即時 K 線）。 */
    private readonly chart: KCandleChartDto,
    /** 畫出來的那一批，由早到晚。每一份都是自己的陣列，建好之後不再改動。 */
    private readonly rendered: KCandleDto[] = chart.kCandles,
    /** 最新兩格的逐分鐘明細：格子起點 → （那一分鐘的起始時間 → 那一分鐘最新的樣子）。 */
    private readonly rawByBucket: ReadonlyMap<number, ReadonlyMap<number, KCandle>> = new Map(),
    /** 更早、被即時更新碰過的格子併好的那一根。 */
    private readonly settledBuckets: ReadonlyMap<number, KCandleDto> = new Map(),
    /** 從 `chart` 到現在，每一則都只動到尾巴。 */
    private readonly grewOnlyAtTail: boolean = true,
    /** 收到過的即時 K 線落在最晚的那一格；還沒收到任何一則時是 null。 */
    private readonly latestLiveBucketStart: number | null = null,
    /** 最近一次說「走完了」的是哪一格——同一格只說一次。 */
    private readonly lastClosedBucketStart: number | null = null,
    private readonly closedABucket: boolean = false,
  ) {}

  /**
   * 剛收下的那一則是不是讓圖上一根走完了：那一格的最後一分鐘收完，
   * 或者（那一分鐘的收盤沒收到——斷線、重接、收盤）下一格已經開始了。同一格只說一次。
   *
   * 指標只在這一刻重算：還在走的那一根怎麼動，都不改變它們算的那幾根已經走完的。
   */
  get closedAChartKCandle(): boolean {
    return this.closedABucket
  }

  /**
   * 收下一則更新，回傳併入之後的新的一份。
   *
   * 不改自己——一份圖被誰看到就是那個樣子，換一份是換一個實例。
   * 沒有 K 線可談的那一則（即時已停止）與不屬於這張圖的交易標的一律原樣退回：
   * 它們要說的事不在這張圖上。
   */
  applying(update: LiveKCandleUpdate): LiveKCandleChartDomain {
    const kCandle = update.kCandle
    if (kCandle === null || update.symbol !== this.chart.symbol) {
      return this.closedABucket
        ? new LiveKCandleChartDomain(
            this.chart, this.rendered, this.rawByBucket, this.settledBuckets, this.grewOnlyAtTail,
            this.latestLiveBucketStart, this.lastClosedBucketStart)
        : this
    }

    const openTime = kCandle.openTime.getTime()
    const bucketStart = this.bucketStartOf(openTime)

    // 圖上那一根走完了：這一分鐘是那一格的最後一分鐘、而且收完了；
    // 或者下一格已經開始，而上一格還沒說過走完（最後那一分鐘的收盤沒收到）。
    // 剛開始跟、還沒收到任何一則時，「上一格」是畫出來的最後一根：取回那一批時它還在走，
    // 第一則就落在下一格的話，它是在取回與第一則之間走完的。
    const previousLatest = this.latestLiveBucketStart
      ?? this.rendered[this.rendered.length - 1]?.openTime.getTime() ?? null
    const closesItsBucket = update.status === 'closed'
      && this.bucketStartOf(openTime + LIVE_K_CANDLE_MILLISECONDS) > bucketStart
      && bucketStart !== this.lastClosedBucketStart
    const rolledOver = previousLatest !== null && bucketStart > previousLatest
      && previousLatest !== this.lastClosedBucketStart
    const lastClosedBucketStart = closesItsBucket
      ? bucketStart
      : rolledOver ? previousLatest : this.lastClosedBucketStart
    const rawByBucket = new Map(this.rawByBucket)
    const settledBuckets = new Map(this.settledBuckets)

    // 收掉明細的那一格只能加上這一分鐘；還留著明細的那一格整格重併——同一分鐘再送一次是取代。
    const settled = this.settledBuckets.get(bucketStart)
    const minutes = settled === undefined
      ? new Map(this.rawByBucket.get(bucketStart) ?? []).set(openTime, kCandle)
      : null
    const folded = minutes === null
      ? this.foldedBucket(bucketStart, settled, [kCandle])
      : this.foldedBucket(bucketStart, this.loadedKCandleAt(bucketStart), [...minutes.values()])
    if (minutes === null) {
      settledBuckets.set(bucketStart, folded)
    }
    else {
      rawByBucket.set(bucketStart, minutes)
    }

    const rendered = [...this.rendered]
    const latestRendered = rendered[rendered.length - 1]
    const atTail = latestRendered === undefined || bucketStart >= latestRendered.openTime.getTime()
    if (atTail && latestRendered?.openTime.getTime() === bucketStart) {
      rendered[rendered.length - 1] = folded
    }
    else if (atTail) {
      rendered.push(folded)
    }
    else {
      const index = this.lowerBoundOf(rendered, bucketStart)
      rendered.splice(index, rendered[index]?.openTime.getTime() === bucketStart ? 1 : 0, folded)
    }

    // 最新兩格之外的明細收掉，只留併好的那一根。
    const rawBucketStarts = [...rawByBucket.keys()].sort((earlier, later) => earlier - later)
    for (const oldBucketStart of rawBucketStarts.slice(0, -RAW_BUCKETS_RETAINED)) {
      const settledKCandle = rendered[this.lowerBoundOf(rendered, oldBucketStart)]
      if (settledKCandle !== undefined) {
        settledBuckets.set(oldBucketStart, settledKCandle)
      }
      rawByBucket.delete(oldBucketStart)
    }

    return new LiveKCandleChartDomain(
      this.chart, rendered, rawByBucket, settledBuckets, this.grewOnlyAtTail && atTail,
      previousLatest === null ? bucketStart : Math.max(previousLatest, bucketStart),
      lastClosedBucketStart,
      closesItsBucket || rolledOver)
  }

  /**
   * 手上那一批接上了一段：換成新的那一批，**已經收到的即時 K 線留著**——
   * 重新開始跟就會把它們丟掉，取回來的那一刻之後才走完的那一根會停在半路上。
   *
   * 往右接上來的那一段，後端已經把那段時間的成交算進去了；落在那一段裡的即時 K 線
   * 再併一次就是重複累加成交量，所以丟掉——從原本涵蓋結束那一格起、到新的涵蓋結束為止。
   * 收掉明細的那幾格照它的起點判斷。往左接上來的不碰右邊，即時 K 線一根都不丟。
   */
  rebasedOnto(chart: KCandleChartDto): LiveKCandleChartDomain {
    const previousCoveredEnd = this.chart.coveredEndTime.getTime()
    const coveredEnd = chart.coveredEndTime.getTime()
    const firstRefetchedBucket = this.bucketStartOf(previousCoveredEnd)
    const keeps = (openTime: number) => coveredEnd <= previousCoveredEnd
      || this.bucketStartOf(openTime) < firstRefetchedBucket
      || openTime >= coveredEnd

    const byOpenTime = new Map(chart.kCandles.map(kCandle => [kCandle.openTime.getTime(), kCandle]))
    const settledBuckets = new Map([...this.settledBuckets].filter(([bucketStart]) => keeps(bucketStart)))
    for (const [bucketStart, settledKCandle] of settledBuckets) {
      byOpenTime.set(bucketStart, settledKCandle)
    }

    const rawByBucket = new Map<number, ReadonlyMap<number, KCandle>>()
    for (const [bucketStart, minutes] of this.rawByBucket) {
      const keptMinutes = new Map([...minutes].filter(([openTime]) => keeps(openTime)))
      if (keptMinutes.size > 0) {
        rawByBucket.set(bucketStart, keptMinutes)
        byOpenTime.set(bucketStart, this.foldedBucket(
          bucketStart, byOpenTime.get(bucketStart), [...keptMinutes.values()]))
      }
    }

    return new LiveKCandleChartDomain(
      chart,
      [...byOpenTime.values()].sort((earlier, later) => earlier.openTime.getTime() - later.openTime.getTime()),
      rawByBucket,
      settledBuckets,
      true,
      this.latestLiveBucketStart,
      this.lastClosedBucketStart,
    )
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
    if (this.rawByBucket.size === 0 && this.settledBuckets.size === 0) {
      return this.chart
    }

    this.chartDto ??= new KCandleChartDto(
      this.chart.symbol,
      this.chart.interval,
      this.chart.coveredStartTime,
      this.chart.coveredEndTime,
      this.rendered,
      // 併進即時的那幾根不會讓這一批換一個選擇：它仍然是那一次以那個選擇取回的
      // 同一批。改寫它會讓下一次比對誤判成「使用者換了粗細」，於是每一則即時更新
      // 都重取一次。
      this.chart.aggregationIntervalChoice,
      // 即時更新只帶成交價；合約的三條價格線照舊是取回那一批時最新那一根的。
      this.chart.latestContractPrices,
      // 即時更新只長在右邊，左邊到底了沒有不受影響。
      this.chart.reachedEarliest,
      this.chart.emptyEarlierSpanMilliseconds,
      this.grewOnlyAtTail ? this.chart : null,
    )

    return this.chartDto
  }

  /** 一根一分鐘 K 線屬於哪一格，由畫面正在看的彙總刻度決定。 */
  private bucketStartOf(openTimeMilliseconds: number): number {
    const bucketMilliseconds = this.chart.interval.minutes * MILLISECONDS_PER_MINUTE

    return Math.floor(openTimeMilliseconds / bucketMilliseconds) * bucketMilliseconds
  }

  /** 由早到晚排好的一批裡，第一根不早於那一刻的位置；都更早時是長度。 */
  private lowerBoundOf(kCandles: readonly KCandleDto[], openTimeMilliseconds: number): number {
    let low = 0
    let high = kCandles.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (kCandles[middle]!.openTime.getTime() < openTimeMilliseconds) {
        low = middle + 1
      }
      else {
        high = middle
      }
    }

    return low
  }

  /** 取回來的那一批裡，那一格本來的樣子；沒有那一格時是 undefined。 */
  private loadedKCandleAt(bucketStart: number): KCandleDto | undefined {
    const kCandle = this.chart.kCandles[this.lowerBoundOf(this.chart.kCandles, bucketStart)]

    return kCandle?.openTime.getTime() === bucketStart ? kCandle : undefined
  }

  /**
   * 一格併好的樣子：從那一格本來的樣子起，依時間先後把每一分鐘併進去——
   * 最高取較高、最低取較低、收盤換成較晚那一分鐘的、成交量加上去。開盤價不動：
   * 它是這一格最早那一筆成交。圖上本來沒有這一格時，最早那一分鐘就是它的起點，
   * 只是起始時間對齊到格子的起點。
   *
   * 數字一路以精確小數併，最後才組成一根——一格只組一次。
   */
  private foldedBucket(
    bucketStart: number, base: KCandleDto | undefined, minutes: readonly KCandle[],
  ): KCandleDto {
    const chronological = [...minutes].sort(
      (earlier, later) => earlier.openTime.getTime() - later.openTime.getTime())
    const seed: KCandle | KCandleDto = base ?? chronological[0]!
    let high = seed.high
    let low = seed.low
    let close = seed.close
    let volume = seed.volume
    // 這三個市場可能根本不報。沒有加上沒有還是沒有——合併不該憑空生出一個數字。
    let quoteVolume = new OptionalFigureDomain(seed.quoteVolume)
    let takerBuyBaseVolume = new OptionalFigureDomain(seed.takerBuyBaseVolume)
    let takerBuyQuoteVolume = new OptionalFigureDomain(seed.takerBuyQuoteVolume)

    for (const minute of base === undefined ? chronological.slice(1) : chronological) {
      high = minute.high.greaterThan(high) ? minute.high : high
      low = minute.low.lessThan(low) ? minute.low : low
      close = minute.close
      volume = volume.plus(minute.volume)
      quoteVolume = quoteVolume.plus(minute.quoteVolume)
      takerBuyBaseVolume = takerBuyBaseVolume.plus(minute.takerBuyBaseVolume)
      takerBuyQuoteVolume = takerBuyQuoteVolume.plus(minute.takerBuyQuoteVolume)
    }

    return new KCandle(
      seed.symbol,
      base?.openTime ?? new Date(bucketStart),
      seed.open,
      high,
      low,
      close,
      volume,
      quoteVolume.toValue(),
      takerBuyBaseVolume.toValue(),
      takerBuyQuoteVolume.toValue(),
    ).toDomain().toDto()
  }
}
