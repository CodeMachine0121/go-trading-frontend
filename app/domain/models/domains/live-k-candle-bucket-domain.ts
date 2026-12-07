import { KCandle } from '~/domain/models/entities/k-candle'
import { OptionalFigureDomain } from '~/domain/models/domains/optional-figure-domain'
import type { KCandleDto } from '~/domain/models/dto/k-candle-dto'

/**
 * Domain Model：圖上一格裡收到的即時分鐘，以及它們併成的那一根。
 *
 * 一格可能是一整天——一千四百四十分鐘。每收一則就把整格重併一次，一天下來是一百萬次
 * 精確小數運算，所以它把那一格拆成兩段：**最新那一分鐘**（還會被同一分鐘的下一則取代），
 * 與**更早那幾分鐘併好的樣子**（不會再變）。同一分鐘再送一次只換掉最新那一分鐘；
 * 下一分鐘開始時，把上一分鐘併進「更早」那一段——都只碰一分鐘。
 *
 * 更早那幾分鐘本身也留著（往右接上一段時要逐分鐘篩，遲到的一分鐘要插回去重併）。
 * 它們放在一個只往後接的陣列裡，**好幾份共用同一個陣列、各自只看自己的前幾筆**：
 * 往後接時陣列若剛好就是自己這一份的長度就直接接上，否則先複製自己那一段——
 * 已經交出去的每一份看到的永遠是它當時那幾筆。
 *
 * 遲到的一分鐘（早於最新那一分鐘）照時間插回去、整格重併；即時通道幾乎不這樣送。
 */
export class LiveKCandleBucketDomain {
  constructor(
    /** 這一格的起點。 */
    private readonly bucketStart: number,
    /** 這一格在收到第一則之前的樣子（取回來的那一根，或之前併好的那一根）；沒有時是 undefined。 */
    private readonly base: KCandleDto | undefined,
    /** 最新那一分鐘。 */
    private readonly latestMinute: KCandle,
    /** 更早那幾分鐘，由早到晚。與其他份共用，只看前 `earlierCount` 筆。 */
    private readonly earlierMinutes: KCandle[] = [],
    private readonly earlierCount: number = 0,
    /** `base` 加上更早那幾分鐘併好的樣子；兩者都沒有時是 undefined。 */
    private readonly foldedEarlier: KCandleDto | undefined = base,
  ) {}

  /** 收下這一格的一分鐘，回傳新的一份。 */
  withMinute(minute: KCandle): LiveKCandleBucketDomain {
    const openTime = minute.openTime.getTime()
    const latestOpenTime = this.latestMinute.openTime.getTime()

    // 同一分鐘再送一次：取代，不是加上去。
    if (openTime === latestOpenTime) {
      return new LiveKCandleBucketDomain(
        this.bucketStart, this.base, minute, this.earlierMinutes, this.earlierCount, this.foldedEarlier)
    }

    // 下一分鐘開始了：上一分鐘不會再變，併進更早那一段。
    if (openTime > latestOpenTime) {
      const earlierMinutes = this.earlierCount === this.earlierMinutes.length
        ? this.earlierMinutes
        : this.earlierMinutes.slice(0, this.earlierCount)
      earlierMinutes.push(this.latestMinute)

      return new LiveKCandleBucketDomain(
        this.bucketStart, this.base, minute, earlierMinutes, this.earlierCount + 1,
        this.foldedOnto(this.foldedEarlier, [this.latestMinute]))
    }

    // 遲到的一分鐘：插回它的位置（同一分鐘就取代），整格重併。
    const minutes = this.minutes().filter(earlier => earlier.openTime.getTime() !== openTime)
    minutes.push(minute)

    return this.rebuilt(this.base, minutes.sort(
      (earlier, later) => earlier.openTime.getTime() - later.openTime.getTime()))
  }

  /**
   * 只留下照 `keeps` 仍然算數的那幾分鐘，改從 `base` 起併。一分鐘都不剩時是 null。
   * 往右接上一段時用：落在後端已經算進去的那一段裡的分鐘再併一次就是重複累加。
   */
  keeping(keeps: (openTime: number) => boolean, base: KCandleDto | undefined): LiveKCandleBucketDomain | null {
    const kept = this.minutes().filter(minute => keeps(minute.openTime.getTime()))

    return kept.length === 0 ? null : this.rebuilt(base, kept)
  }

  /** 這一格併好的樣子：更早那一段再併上最新那一分鐘。 */
  folded(): KCandleDto {
    return this.foldedOnto(this.foldedEarlier, [this.latestMinute])
  }

  /** 這一格收到的每一分鐘，由早到晚。 */
  private minutes(): KCandle[] {
    return [...this.earlierMinutes.slice(0, this.earlierCount), this.latestMinute]
  }

  /** 從 `base` 起、照這幾分鐘（由早到晚、至少一分鐘）重建一份。 */
  private rebuilt(base: KCandleDto | undefined, chronological: KCandle[]): LiveKCandleBucketDomain {
    const earlierMinutes = chronological.slice(0, -1)

    return new LiveKCandleBucketDomain(
      this.bucketStart, base, chronological[chronological.length - 1]!, earlierMinutes, earlierMinutes.length,
      earlierMinutes.length === 0 ? base : this.foldedOnto(base, earlierMinutes))
  }

  /**
   * 從 `seed` 起，依時間先後把每一分鐘併進去——最高取較高、最低取較低、收盤換成較晚那一分鐘的、
   * 成交量加上去。開盤價不動：它是這一格最早那一筆成交。沒有 `seed` 時最早那一分鐘就是起點，
   * 只是起始時間對齊到格子的起點。數字一路以精確小數併，最後才組成一根。
   */
  private foldedOnto(seed: KCandleDto | undefined, chronological: readonly KCandle[]): KCandleDto {
    const start: KCandle | KCandleDto = seed ?? chronological[0]!
    let high = start.high
    let low = start.low
    let close = start.close
    let volume = start.volume
    // 這三個市場可能根本不報。沒有加上沒有還是沒有——合併不該憑空生出一個數字。
    let quoteVolume = new OptionalFigureDomain(start.quoteVolume)
    let takerBuyBaseVolume = new OptionalFigureDomain(start.takerBuyBaseVolume)
    let takerBuyQuoteVolume = new OptionalFigureDomain(start.takerBuyQuoteVolume)

    for (const minute of seed === undefined ? chronological.slice(1) : chronological) {
      high = minute.high.greaterThan(high) ? minute.high : high
      low = minute.low.lessThan(low) ? minute.low : low
      close = minute.close
      volume = volume.plus(minute.volume)
      quoteVolume = quoteVolume.plus(minute.quoteVolume)
      takerBuyBaseVolume = takerBuyBaseVolume.plus(minute.takerBuyBaseVolume)
      takerBuyQuoteVolume = takerBuyQuoteVolume.plus(minute.takerBuyQuoteVolume)
    }

    return new KCandle(
      start.symbol,
      seed?.openTime ?? new Date(this.bucketStart),
      start.open,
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
