import { KCandleContractPricesDto } from '~/domain/models/dto/k-candle-contract-prices-dto'
import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { LiveKCandleChartDomain } from '~/domain/models/domains/live-k-candle-chart-domain'
import { KCandle } from '~/domain/models/entities/k-candle'
import { LiveKCandleUpdate } from '~/domain/models/entities/live-k-candle-update'
import { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { AggregationIntervalChoiceDto } from '~/domain/models/dto/aggregation-interval-choice-dto'
import {
  DEFAULT_AGGREGATION_INTERVAL_CHOICE, aggregationIntervalChoiceOf,
} from '../../../fixtures/aggregation-interval-choice'
import { aggregationIntervalNamed as intervalOf } from '../../../fixtures/aggregation-interval'

function kCandleOf(
  openTime: string,
  figures: { high?: string, low?: string, close?: string, volume?: string } = {},
): KCandle {
  return new KCandle(
    'BTCUSDT',
    new Date(openTime),
    new Decimal('100'),
    new Decimal(figures.high ?? '120'),
    new Decimal(figures.low ?? '90'),
    new Decimal(figures.close ?? '110'),
    new Decimal(figures.volume ?? '0'),
    new Decimal('0'),
    new Decimal('0'),
    new Decimal('0'),
  )
}

function chartOf(
  interval: string, openTimes: string[],
  choice: AggregationIntervalChoiceDto = DEFAULT_AGGREGATION_INTERVAL_CHOICE,
): KCandleChartDto {
  return new KCandleChartDto(
    'BTCUSDT',
    intervalOf(interval),
    new Date('2026-09-03T00:00:00.000Z'),
    new Date('2026-09-03T23:59:59.000Z'),
    openTimes.map(openTime => kCandleOf(openTime).toDomain().toDto()),
    choice,
  )
}

function formingAt(openTime: string, figures: Parameters<typeof kCandleOf>[1] = {}) {
  return new LiveKCandleUpdate('BTCUSDT', 'forming', kCandleOf(openTime, figures))
}

describe('把即時更新併進圖上那批 K 線', () => {
  it('合約圖表的三條價格線不會因為一則即時更新而消失', () => {
    const base = chartOf('5m', ['2026-09-03T10:00:00.000Z'])
    const contractPrices = new KCandleContractPricesDto(
      new Decimal('100'), new Decimal('99'), null, new Date('2026-09-03T10:00:00.000Z'))
    const chart = new KCandleChartDto(
      base.symbol, base.interval, base.coveredStartTime, base.coveredEndTime,
      base.kCandles, base.aggregationIntervalChoice, contractPrices)

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:00:00.000Z', { close: '118' }))
      .toChartDto()

    expect(merged.latestContractPrices).toBe(contractPrices)
  })

  it('併進來之後，左邊到底了沒有照舊——即時更新只長在右邊', () => {
    const base = chartOf('5m', ['2026-09-03T10:00:00.000Z'])
    const reached = new KCandleChartDto(
      base.symbol, base.interval, base.coveredStartTime, base.coveredEndTime,
      base.kCandles, base.aggregationIntervalChoice, null, true)

    const merged = new LiveKCandleChartDomain(reached)
      .applying(formingAt('2026-09-03T10:05:00.000Z'))
      .toChartDto()

    expect(merged.reachedEarliest).toBe(true)
  })

  /** 一批 5 分鐘 K 線，涵蓋到某一刻為止。 */
  function chartCoveredUntil(coveredEndTime: string, kCandles: KCandle[]): KCandleChartDto {
    return new KCandleChartDto(
      'BTCUSDT', intervalOf('5m'), new Date('2026-09-03T00:00:00.000Z'), new Date(coveredEndTime),
      kCandles.map(kCandle => kCandle.toDomain().toDto()), DEFAULT_AGGREGATION_INTERVAL_CHOICE)
  }

  it('往右接上一段之後：落在新取回那一段裡的即時 K 線不再併（後端已經算進去），之後的留著', () => {
    const following = new LiveKCandleChartDomain(
      chartCoveredUntil('2026-09-03T10:05:00.000Z', [kCandleOf('2026-09-03T10:00:00.000Z')]))
      .applying(formingAt('2026-09-03T10:00:00.000Z', { volume: '2' }))
      .applying(formingAt('2026-09-03T10:05:00.000Z', { volume: '3' }))
      .applying(formingAt('2026-09-03T10:10:00.000Z', { volume: '4' }))
    // 往右接上來的那一批涵蓋到 10:10，10:05 那一根已經在裡面了
    const extended = chartCoveredUntil('2026-09-03T10:10:00.000Z', [
      kCandleOf('2026-09-03T10:00:00.000Z'), kCandleOf('2026-09-03T10:05:00.000Z', { volume: '3' })])

    const rebased = following.rebasedOnto(extended).toChartDto()

    expect(rebased.kCandles.map(kCandle => [kCandle.openTime.toISOString(), kCandle.volume.toString()])).toEqual([
      ['2026-09-03T10:00:00.000Z', '2'],
      ['2026-09-03T10:05:00.000Z', '3'],
      ['2026-09-03T10:10:00.000Z', '4'],
    ])
  })

  it('往左接上一段之後：即時 K 線一根都不丟', () => {
    const following = new LiveKCandleChartDomain(
      chartCoveredUntil('2026-09-03T10:05:00.000Z', [kCandleOf('2026-09-03T10:00:00.000Z')]))
      .applying(formingAt('2026-09-03T10:00:00.000Z', { volume: '2' }))
    const extended = new KCandleChartDto(
      'BTCUSDT', intervalOf('5m'), new Date('2026-09-02T00:00:00.000Z'), new Date('2026-09-03T10:05:00.000Z'),
      [kCandleOf('2026-09-02T09:00:00.000Z'), kCandleOf('2026-09-03T10:00:00.000Z')].map(kCandle => kCandle.toDomain().toDto()),
      DEFAULT_AGGREGATION_INTERVAL_CHOICE)

    const rebased = following.rebasedOnto(extended).toChartDto()

    expect(rebased.kCandles.map(kCandle => kCandle.volume.toString())).toEqual(['0', '2'])
  })

  it('併進來之後，這一批仍然是以同一個選擇取回的那一批', () => {
    const chart = chartOf('5m', ['2026-09-03T10:00:00.000Z'], aggregationIntervalChoiceOf('5m'))

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:00:00.000Z', { close: '118' }))
      .toChartDto()

    // 改寫它會讓下一次比對誤判成「使用者換了粗細」，於是每一則即時更新都重取一次。
    expect(merged.aggregationIntervalChoice.value).toBe('5m')
  })

  it('成交價變了，最後那一根的收盤價跟著變', () => {
    const chart = chartOf('5m', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:00:00.000Z', { close: '118' }))
      .toChartDto()

    expect(merged.kCandles).toHaveLength(1)
    expect(merged.kCandles[0]?.close.toString()).toBe('118')
  })

  it('更高的成交價推高那一根的最高價', () => {
    const chart = chartOf('5m', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:00:00.000Z', { high: '125' }))
      .toChartDto()

    expect(merged.kCandles[0]?.high.toString()).toBe('125')
  })

  it('較低的成交價不會拉低最高價', () => {
    // 那一根的最高價是它涵蓋的整段時間裡的最高，不是最後一筆。
    const chart = chartOf('5m', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:00:00.000Z', { high: '115', low: '95', close: '115' }))
      .toChartDto()

    expect(merged.kCandles[0]?.high.toString()).toBe('120')
    expect(merged.kCandles[0]?.low.toString()).toBe('90')
    expect(merged.kCandles[0]?.close.toString()).toBe('115')
  })

  it('一根走完、下一根開始時，圖上多出一根新的', () => {
    const chart = chartOf('5m', ['2026-09-03T09:55:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:00:00.000Z', { close: '131' }))
      .toChartDto()

    expect(merged.kCandles.map(kCandle => kCandle.openTime.toISOString())).toEqual([
      '2026-09-03T09:55:00.000Z',
      '2026-09-03T10:00:00.000Z',
    ])
    expect(merged.kCandles[0]?.close.toString()).toBe('110')
  })

  it('同一根被反覆更新時，成交量不會被重複累加', () => {
    // 它持有的是「起始時間 → 那一根最新的樣子」，同一根再送一次是取代不是加上去。
    const chart = chartOf('5m', ['2026-09-03T09:55:00.000Z'])

    const merged = [1, 2, 3].reduce(
      live => live.applying(formingAt('2026-09-03T10:00:00.000Z', { volume: '12' })),
      new LiveKCandleChartDomain(chart)).toChartDto()

    const lastKCandle = merged.kCandles[merged.kCandles.length - 1]
    expect(lastKCandle?.volume.toString()).toBe('12')
  })

  it('不屬於這張圖的交易標的不採用', () => {
    const chart = chartOf('5m', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(new LiveKCandleUpdate(
        'ETHUSDT', 'forming', kCandleOf('2026-09-03T10:00:00.000Z', { close: '999' })))
      .toChartDto()

    expect(merged.kCandles[0]?.close.toString()).toBe('110')
  })

  it('沒有 K 線可談的那一則原樣退回', () => {
    // 「即時已停止」要說的事不在這張圖上。
    const chart = chartOf('5m', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(new LiveKCandleUpdate('BTCUSDT', 'stalled', null))
      .toChartDto()

    expect(merged).toBe(chart)
  })
})

describe('畫面看更粗的刻度時，五分鐘的變動要併進所屬的那一根', () => {
  it('併進所屬的那一小時，不自成一根', () => {
    const chart = chartOf('1h', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:25:00.000Z', { close: '118' }))
      .toChartDto()

    expect(merged.kCandles).toHaveLength(1)
    expect(merged.kCandles[0]?.openTime.toISOString()).toBe('2026-09-03T10:00:00.000Z')
    expect(merged.kCandles[0]?.close.toString()).toBe('118')
  })

  it('併進去時最高價取兩者較高', () => {
    const chart = chartOf('1h', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:25:00.000Z', { high: '125' }))
      .toChartDto()

    expect(merged.kCandles[0]?.high.toString()).toBe('125')
  })

  it('跨過那一小時的邊界才多出新的一根，且對齊到整點', () => {
    const chart = chartOf('1h', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T11:05:00.000Z', { close: '131' }))
      .toChartDto()

    expect(merged.kCandles.map(kCandle => kCandle.openTime.toISOString())).toEqual([
      '2026-09-03T10:00:00.000Z',
      '2026-09-03T11:00:00.000Z',
    ])
  })

  it('同一小時裡的好幾根一起併，收盤價取最晚那一根的', () => {
    const chart = chartOf('1h', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:55:00.000Z', { close: '150', volume: '3' }))
      .applying(formingAt('2026-09-03T10:05:00.000Z', { close: '111', volume: '2' }))
      .toChartDto()

    expect(merged.kCandles[0]?.close.toString()).toBe('150')
    expect(merged.kCandles[0]?.volume.toString()).toBe('5')
  })

  it('畫面看五分鐘一根時，它直接就是最後那一根', () => {
    const chart = chartOf('5m', ['2026-09-03T10:20:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:25:00.000Z', { close: '118' }))
      .toChartDto()

    expect(merged.kCandles).toHaveLength(2)
    expect(merged.kCandles[1]?.openTime.toISOString()).toBe('2026-09-03T10:25:00.000Z')
  })
})

describe('背景暫停期間圖上是不是少了一根', () => {
  it.each([
    { interval: '1h', pausedSince: '2026-09-03T10:10:00.000Z', now: '2026-09-03T10:50:00.000Z', missed: false },
    { interval: '1h', pausedSince: '2026-09-03T10:50:00.000Z', now: '2026-09-03T11:05:00.000Z', missed: true },
    { interval: '1d', pausedSince: '2026-09-03T23:00:00.000Z', now: '2026-09-04T01:00:00.000Z', missed: true },
    { interval: '1m', pausedSince: '2026-09-03T10:00:10.000Z', now: '2026-09-03T10:00:50.000Z', missed: false },
    { interval: '1m', pausedSince: '2026-09-03T10:00:50.000Z', now: '2026-09-03T10:01:10.000Z', missed: true },
  ])('$interval 一根的圖，$pausedSince 暫停到 $now：$missed', ({ interval, pausedSince, now, missed }) => {
    const liveChart = new LiveKCandleChartDomain(chartOf(interval, ['2026-09-03T10:00:00.000Z']))

    expect(liveChart.missedAKCandleSince(new Date(pausedSince), new Date(now))).toBe(missed)
  })
})

describe('每一則只動到它落進的那一格', () => {
  /** 一分鐘一根、從 10:00 起連續幾根的一批。 */
  function minuteChart(count: number): KCandleChartDto {
    return chartOf('1m', Array.from({ length: count }, (_, index) =>
      new Date(Date.parse('2026-09-03T10:00:00.000Z') + index * 60_000).toISOString()))
  }

  it('最後一根動了：前面每一根都還是同一個物件，並說得出是由哪一批只在尾巴長出來的', () => {
    const chart = minuteChart(5)
    const first = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:04:00.000Z', { close: '111' }))
    const second = first.applying(formingAt('2026-09-03T10:04:00.000Z', { close: '112' }))

    const before = first.toChartDto().kCandles
    const after = second.toChartDto().kCandles
    expect(after).toHaveLength(5)
    expect(after.slice(0, 4).every((kCandle, index) => kCandle === before[index])).toBe(true)
    expect(after[4]?.close.toString()).toBe('112')
    expect(second.toChartDto().liveBase).toBe(chart)
  })

  it('多出一根：前面每一根都還是同一個物件，長度多一', () => {
    const chart = minuteChart(5)
    const first = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:04:00.000Z'))
    const second = first.applying(formingAt('2026-09-03T10:05:00.000Z'))

    const before = first.toChartDto().kCandles
    const after = second.toChartDto().kCandles
    expect(after).toHaveLength(6)
    expect(after.slice(0, 5).every((kCandle, index) => kCandle === before[index])).toBe(true)
    expect(second.toChartDto().liveBase).toBe(chart)
  })

  it('問兩次拿到的是同一份', () => {
    const live = new LiveKCandleChartDomain(minuteChart(5))
      .applying(formingAt('2026-09-03T10:04:00.000Z'))

    expect(live.toChartDto()).toBe(live.toChartDto())
  })

  it('遲到的一分鐘落進較早的一格：照樣併對，但不再說只動了尾巴——之後也不再說', () => {
    const chart = chartOf('1h', ['2026-09-03T10:00:00.000Z'])

    const late = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T11:05:00.000Z', { volume: '1' }))
      .applying(formingAt('2026-09-03T10:30:00.000Z', { high: '140', volume: '2' }))
    const afterwards = late.applying(formingAt('2026-09-03T11:06:00.000Z', { volume: '1' }))

    expect(late.toChartDto().kCandles.map(kCandle =>
      [kCandle.openTime.toISOString(), kCandle.high.toString(), kCandle.volume.toString()])).toEqual([
      ['2026-09-03T10:00:00.000Z', '140', '2'],
      ['2026-09-03T11:00:00.000Z', '120', '1'],
    ])
    expect(late.toChartDto().liveBase).toBeNull()
    expect(afterwards.toChartDto().liveBase).toBeNull()
  })

  it('同一格先後收到 10:55、10:05，再收到一次 10:55：成交量不重複累加', () => {
    const chart = chartOf('1h', ['2026-09-03T10:00:00.000Z'])

    const merged = new LiveKCandleChartDomain(chart)
      .applying(formingAt('2026-09-03T10:55:00.000Z', { close: '150', volume: '3' }))
      .applying(formingAt('2026-09-03T10:05:00.000Z', { close: '111', volume: '2' }))
      .applying(formingAt('2026-09-03T10:55:00.000Z', { close: '151', volume: '4' }))
      .toChartDto()

    expect(merged.kCandles[0]?.close.toString()).toBe('151')
    expect(merged.kCandles[0]?.volume.toString()).toBe('6')
  })

  it('連續跟了三千分鐘：結果與逐分鐘慢慢併的一模一樣；之後往左接上一段，每一根即時長出來的都還在', () => {
    const startTime = Date.parse('2026-09-03T00:00:00.000Z')
    const chart = new KCandleChartDto(
      'BTCUSDT', intervalOf('1h'), new Date(startTime), new Date(startTime),
      [], DEFAULT_AGGREGATION_INTERVAL_CHOICE)
    const minutes = Array.from({ length: 3000 }, (_, index) => kCandleOf(
      new Date(startTime + index * 60_000).toISOString(),
      { high: String(120 + (index % 7)), low: String(90 - (index % 5)), close: String(100 + (index % 11)), volume: String(index % 3) }))

    const live = minutes.reduce(
      (following, minute) => following.applying(new LiveKCandleUpdate('BTCUSDT', 'forming', minute)),
      new LiveKCandleChartDomain(chart))

    // 對照：逐格把該格每一分鐘依序併起來。
    const expected = new Map<number, string[]>()
    for (const minute of minutes) {
      const bucketStart = Math.floor(minute.openTime.getTime() / 3_600_000) * 3_600_000
      const previous = expected.get(bucketStart)
      expected.set(bucketStart, previous === undefined
        ? [minute.open.toString(), minute.high.toString(), minute.low.toString(), minute.close.toString(), minute.volume.toString()]
        : [
            previous[0]!,
            Decimal.max(previous[1]!, minute.high).toString(),
            Decimal.min(previous[2]!, minute.low).toString(),
            minute.close.toString(),
            minute.volume.plus(previous[4]!).toString(),
          ])
    }
    const summaryOf = (kCandles: KCandleChartDto['kCandles']) => kCandles.map(kCandle => [
      kCandle.openTime.getTime(), kCandle.open.toString(), kCandle.high.toString(),
      kCandle.low.toString(), kCandle.close.toString(), kCandle.volume.toString()])
    const reference = [...expected].map(([bucketStart, figures]) => [bucketStart, ...figures])
    expect(summaryOf(live.toChartDto().kCandles)).toEqual(reference)

    const extendedLeft = new KCandleChartDto(
      'BTCUSDT', intervalOf('1h'), new Date(startTime - 86_400_000), new Date(startTime),
      [kCandleOf('2026-09-02T12:00:00.000Z').toDomain().toDto()], DEFAULT_AGGREGATION_INTERVAL_CHOICE)
    const rebased = live.rebasedOnto(extendedLeft).toChartDto()

    expect(summaryOf(rebased.kCandles)).toEqual([
      [Date.parse('2026-09-02T12:00:00.000Z'), '100', '120', '90', '110', '0'],
      ...reference,
    ])
  })

  it('往右接上一段：收掉明細的那幾格落在新取回那一段裡就丟掉，之前與之後的留著', () => {
    const chart = new KCandleChartDto(
      'BTCUSDT', intervalOf('1h'), new Date('2026-09-03T00:00:00.000Z'), new Date('2026-09-03T10:30:00.000Z'),
      [kCandleOf('2026-09-03T10:00:00.000Z').toDomain().toDto()], DEFAULT_AGGREGATION_INTERVAL_CHOICE)
    const following = [
      '2026-09-03T10:40:00.000Z', '2026-09-03T11:10:00.000Z', '2026-09-03T12:10:00.000Z',
      '2026-09-03T13:10:00.000Z', '2026-09-03T14:10:00.000Z',
    ].reduce((live, openTime) => live.applying(formingAt(openTime, { volume: '5' })), new LiveKCandleChartDomain(chart))
    // 往右接上來的那一批涵蓋到 12:30：10:00、11:00 與 12:00 三格後端都已經算進去了。
    const extended = new KCandleChartDto(
      'BTCUSDT', intervalOf('1h'), new Date('2026-09-03T00:00:00.000Z'), new Date('2026-09-03T12:30:00.000Z'),
      ['2026-09-03T10:00:00.000Z', '2026-09-03T11:00:00.000Z', '2026-09-03T12:00:00.000Z']
        .map(openTime => kCandleOf(openTime, { volume: '1' }).toDomain().toDto()),
      DEFAULT_AGGREGATION_INTERVAL_CHOICE)

    const rebased = following.rebasedOnto(extended).toChartDto()

    expect(rebased.kCandles.map(kCandle => [kCandle.openTime.toISOString(), kCandle.volume.toString()])).toEqual([
      ['2026-09-03T10:00:00.000Z', '1'],
      ['2026-09-03T11:00:00.000Z', '1'],
      ['2026-09-03T12:00:00.000Z', '1'],
      ['2026-09-03T13:00:00.000Z', '5'],
      ['2026-09-03T14:00:00.000Z', '5'],
    ])
  })
})

describe('圖上那一根是不是剛走完', () => {
  function closedAt(openTime: string) {
    return new LiveKCandleUpdate('BTCUSDT', 'closed', kCandleOf(openTime))
  }

  /**
   * 依序收下每一則，交出每一則之後「走完了沒」。
   * 取回來的那一批最後一根預設就是第一則所在的那一格——取回之後那一格還沒走完。
   */
  function closesAfter(
    interval: string, updates: LiveKCandleUpdate[], loadedLatestOpenTime?: string,
  ): boolean[] {
    const bucketMilliseconds = intervalOf(interval).minutes * 60_000
    const firstOpenTime = updates[0]!.kCandle!.openTime.getTime()
    const loadedLatest = loadedLatestOpenTime
      ?? new Date(Math.floor(firstOpenTime / bucketMilliseconds) * bucketMilliseconds).toISOString()
    const verdicts: boolean[] = []
    updates.reduce((live, update) => {
      const next = live.applying(update)
      verdicts.push(next.closedAChartKCandle)

      return next
    }, new LiveKCandleChartDomain(chartOf(interval, [loadedLatest])))

    return verdicts
  }

  it.each([
    { interval: '1m', lastMinute: '2026-09-03T10:00:00.000Z', inside: [] as string[] },
    { interval: '5m', lastMinute: '2026-09-03T10:04:00.000Z', inside: ['2026-09-03T10:00:00.000Z', '2026-09-03T10:03:00.000Z'] },
    { interval: '15m', lastMinute: '2026-09-03T10:14:00.000Z', inside: ['2026-09-03T10:00:00.000Z', '2026-09-03T10:13:00.000Z'] },
    { interval: '1h', lastMinute: '2026-09-03T10:59:00.000Z', inside: ['2026-09-03T10:00:00.000Z', '2026-09-03T10:58:00.000Z'] },
    { interval: '4h', lastMinute: '2026-09-03T11:59:00.000Z', inside: ['2026-09-03T08:00:00.000Z', '2026-09-03T10:59:00.000Z'] },
    { interval: '1d', lastMinute: '2026-09-03T23:59:00.000Z', inside: ['2026-09-03T10:00:00.000Z', '2026-09-03T23:58:00.000Z'] },
  ])('看 $interval 一根時：那一根裡的分鐘走完不算，最後一分鐘走完算一次，重送一次不再算', ({ interval, lastMinute, inside }) => {
    const verdicts = closesAfter(interval, [...inside, lastMinute, lastMinute].map(closedAt))

    expect(verdicts).toEqual([...inside.map(() => false), true, false])
  })

  it('沒收到最後一分鐘的收盤、下一格就開始了：下一格的第一則算一次', () => {
    expect(closesAfter('1h', [
      formingAt('2026-09-03T10:57:00.000Z'),
      formingAt('2026-09-03T11:00:00.000Z'),
      formingAt('2026-09-03T11:01:00.000Z'),
    ])).toEqual([false, true, false])
  })

  it('最後一分鐘走完、下一格接著開始：只算前一則那一次', () => {
    expect(closesAfter('1h', [
      closedAt('2026-09-03T10:59:00.000Z'),
      formingAt('2026-09-03T11:00:00.000Z'),
    ])).toEqual([true, false])
  })

  it.each([
    { interval: '5m', loadedLatest: '2026-09-03T10:55:00.000Z', first: '2026-09-03T11:00:00.000Z' },
    { interval: '1h', loadedLatest: '2026-09-03T10:00:00.000Z', first: '2026-09-03T11:00:00.000Z' },
    { interval: '1d', loadedLatest: '2026-09-02T00:00:00.000Z', first: '2026-09-03T00:00:00.000Z' },
  ])('$interval：取回時最後一根還在走，第一則就落在下一格——那一根在這之間走完了，算一次', ({ interval, loadedLatest, first }) => {
    // 10:59:59 取回、11:00:01 才收到第一則：沒有這一次，指標要等到再下一根才算進 10:55 那一根。
    expect(closesAfter(interval, [formingAt(first), formingAt(first)], loadedLatest)).toEqual([true, false])
  })

  it('取回時最後一根就是第一則所在的那一格：第一則不算', () => {
    expect(closesAfter('5m', [formingAt('2026-09-03T10:57:00.000Z')], '2026-09-03T10:55:00.000Z'))
      .toEqual([false])
  })

  it('還在走的那一分鐘不算', () => {
    expect(closesAfter('1m', [formingAt('2026-09-03T10:00:00.000Z')])).toEqual([false])
  })

  it('說它跟不動了的那一則不算——上一則算過也一樣', () => {
    expect(closesAfter('1m', [
      closedAt('2026-09-03T10:00:00.000Z'),
      new LiveKCandleUpdate('BTCUSDT', 'stalled', null),
    ])).toEqual([true, false])
  })
})

describe('同一份收下兩則不同的更新', () => {
  it('兩份各自是自己的樣子，先交出去的那一份不變', () => {
    const shared = new LiveKCandleChartDomain(chartOf('1h', ['2026-09-03T10:00:00.000Z']))
      .applying(formingAt('2026-09-03T10:01:00.000Z', { volume: '1' }))
      .applying(formingAt('2026-09-03T10:02:00.000Z', { volume: '2' }))
    const before = shared.toChartDto().kCandles.map(kCandle => kCandle.volume.toString())

    const one = shared.applying(formingAt('2026-09-03T10:03:00.000Z', { volume: '4' }))
    const other = shared.applying(formingAt('2026-09-03T10:03:00.000Z', { volume: '40' }))

    expect(shared.toChartDto().kCandles.map(kCandle => kCandle.volume.toString())).toEqual(before)
    expect(one.toChartDto().kCandles[0]?.volume.toString()).toBe('7')
    expect(other.toChartDto().kCandles[0]?.volume.toString()).toBe('43')
  })
})
