import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { LiveKCandleBucketDomain } from '~/domain/models/domains/live-k-candle-bucket-domain'
import { KCandle } from '~/domain/models/entities/k-candle'
import type { KCandleDto } from '~/domain/models/dto/k-candle-dto'

const BUCKET_START = Date.parse('2026-09-03T10:00:00.000Z')

function minuteAt(
  minute: number, figures: { high?: string, low?: string, close?: string, volume?: string } = {},
): KCandle {
  return new KCandle(
    'BTCUSDT', new Date(BUCKET_START + minute * 60_000),
    new Decimal('100'), new Decimal(figures.high ?? '120'), new Decimal(figures.low ?? '90'),
    new Decimal(figures.close ?? '110'), new Decimal(figures.volume ?? '1'),
    new Decimal('1'), null, new Decimal('2'))
}

/** 取回來的那一根：這一格在收到第一則之前的樣子。 */
const LOADED = new KCandle(
  'BTCUSDT', new Date(BUCKET_START),
  new Decimal('95'), new Decimal('100'), new Decimal('95'), new Decimal('99'), new Decimal('10'),
  new Decimal('10'), new Decimal('5'), null).toDomain().toDto()

function receiving(base: KCandleDto | undefined, minutes: KCandle[]): LiveKCandleBucketDomain {
  const [first, ...rest] = minutes

  return rest.reduce((bucket, minute) => bucket.withMinute(minute), new LiveKCandleBucketDomain(BUCKET_START, base, first!))
}

function figuresOf(kCandle: KCandleDto) {
  return [
    kCandle.openTime.toISOString(), kCandle.open.toString(), kCandle.high.toString(), kCandle.low.toString(),
    kCandle.close.toString(), kCandle.volume.toString(), kCandle.quoteVolume?.toString() ?? null,
    kCandle.takerBuyBaseVolume?.toString() ?? null, kCandle.takerBuyQuoteVolume?.toString() ?? null,
  ]
}

describe('一格裡的即時分鐘併成一根', () => {
  it.each([
    {
      label: '從取回來的那一根起、依序收到三分鐘（中間同一分鐘送了兩次）',
      base: LOADED,
      minutes: [minuteAt(0, { high: '101' }), minuteAt(1, { low: '80', volume: '2' }), minuteAt(1, { low: '85', volume: '3' }), minuteAt(2, { close: '97' })],
      expected: ['2026-09-03T10:00:00.000Z', '95', '120', '85', '97', '15', '13', '5', '6'],
    },
    {
      label: '圖上沒有這一格：最早那一分鐘就是起點',
      base: undefined,
      minutes: [minuteAt(3, { close: '111' }), minuteAt(4, { high: '130', close: '112' })],
      expected: ['2026-09-03T10:00:00.000Z', '100', '130', '90', '112', '2', '2', null, '4'],
    },
    {
      label: '遲到的一分鐘插回它的位置，收盤仍是最晚那一分鐘的',
      base: undefined,
      minutes: [minuteAt(0), minuteAt(5, { close: '115' }), minuteAt(2, { close: '102', volume: '4' })],
      expected: ['2026-09-03T10:00:00.000Z', '100', '120', '90', '115', '6', '3', null, '6'],
    },
    {
      label: '遲到的那一分鐘之前就收過：取代，不重複累加',
      base: undefined,
      minutes: [minuteAt(0, { volume: '1' }), minuteAt(1, { volume: '2' }), minuteAt(2), minuteAt(1, { volume: '7' })],
      expected: ['2026-09-03T10:00:00.000Z', '100', '120', '90', '110', '9', '3', null, '6'],
    },
  ])('$label', ({ base, minutes, expected }) => {
    expect(figuresOf(receiving(base, minutes).folded())).toEqual(expected)
  })

  it('同一份往後接兩次：兩份各自併自己的，先交出去的那一份不變', () => {
    const shared = receiving(LOADED, [minuteAt(0), minuteAt(1, { volume: '2' })])
    const before = figuresOf(shared.folded())

    const one = shared.withMinute(minuteAt(2, { volume: '5' })).withMinute(minuteAt(3, { volume: '1' }))
    const other = shared.withMinute(minuteAt(2, { volume: '100' }))

    expect(figuresOf(shared.folded())).toEqual(before)
    expect(one.folded().volume.toString()).toBe('19')
    expect(other.folded().volume.toString()).toBe('113')
    expect(other.withMinute(minuteAt(3)).folded().volume.toString()).toBe('114')
  })

  it('只留下仍然算數的那幾分鐘、改從新的那一根起併；一分鐘都不剩時沒有', () => {
    const bucket = receiving(LOADED, [minuteAt(0, { volume: '1' }), minuteAt(1, { volume: '2' }), minuteAt(2, { volume: '4' })])
    const twoMinutesIn = BUCKET_START + 2 * 60_000

    expect(bucket.keeping(openTime => openTime >= twoMinutesIn, LOADED)?.folded().volume.toString()).toBe('14')
    expect(bucket.keeping(() => false, LOADED)).toBeNull()
  })
})
