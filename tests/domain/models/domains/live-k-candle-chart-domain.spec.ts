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
