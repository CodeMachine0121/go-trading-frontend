import Decimal from 'decimal.js'
import { seriesOf } from '../../fixtures/k-candle-series'
import { openIndicatorDialog } from '../../fixtures/symbol-search'
import { buildChartDrawingApplication } from '../../fixtures/chart-drawing-application'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KCandleChartPanel from '~/components/organisms/KCandleChartPanel.vue'
import KCandleChart from '~/components/molecules/KCandleChart.vue'
import { KCandleChartApplication } from '~/application/k-candle-chart-application'
import { KCandleChartService } from '~/domain/service/k-candle-chart-service'
import type { IKCandleProxy } from '~/domain/interface/i-k-candle-proxy'
import type { ILiveKCandleProxy } from '~/domain/interface/i-live-k-candle-proxy'
import { KCandle } from '~/domain/models/entities/k-candle'
import { LiveKCandleUpdate, type LiveKCandleStatus } from '~/domain/models/entities/live-k-candle-update'
import { IndicatorCalculation } from '~/domain/models/entities/indicator-calculation'
import { IndicatorValueVo } from '~/domain/models/vo/indicator-value-vo'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { buildStrategyScriptApplication, buildStoredStrategyScript } from '../../fixtures/strategy-script-application'
import { buildChartIndicatorApplication } from '../../fixtures/chart-indicator-application'
import { buildLiveKCandleApplication } from '../../fixtures/live-k-candle-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildKCandleContractProxy } from '../../fixtures/contract-proxies'

const CURRENT_TIME = new Date('2026-09-03T12:00:00.000Z')

/**
 * 圖上手上這一批有兩根：一根舊的、一根最新的。
 * 兩根刻意隔得很開，這樣「看得到最新那一根」與「看得到隨便哪一根」才分得出來。
 */
const OLDEST_OPEN_TIME = '2026-09-03T09:30:00.000Z'
const LATEST_OPEN_TIME = '2026-09-03T11:55:00.000Z'

/** 看得到最新那一根：右端在 11:55 之後。 */
const SHOWING_NOW = {
  startTime: new Date('2026-09-03T09:00:00.000Z'),
  endTime: new Date('2026-09-03T12:00:00.000Z'),
}

/**
 * 看不到最新那一根：右端在 11:55 之前。
 * 它刻意落在**兩根之間**——舊那根看得到、最新那根看不到——
 * 這樣「拿錯了哪一根當最新的」會立刻現形。
 */
const SHOWING_THE_PAST = {
  startTime: new Date('2026-09-03T06:00:00.000Z'),
  endTime: new Date('2026-09-03T10:00:00.000Z'),
}

function buildKCandle(openTime: string, closePrice: string): KCandle {
  return new KCandle(
    'BTCUSDT', new Date(openTime),
    new Decimal('100'), new Decimal('130'), new Decimal('90'), new Decimal(closePrice),
    new Decimal('1'), new Decimal('1'), new Decimal('1'), new Decimal('1'),
  )
}

function buildKCandleProxy(
  interval = '1m', openTimes: [string, string] = [OLDEST_OPEN_TIME, LATEST_OPEN_TIME],
): IKCandleProxy {
  return {
    findKCandleSeries: vi.fn().mockResolvedValue(seriesOf([
      buildKCandle(openTimes[0], '105'),
      buildKCandle(openTimes[1], '110'),
    ], interval)),
    findKCandlesInRange: vi.fn(),
    saveKCandle: vi.fn(),
    updateKCandle: vi.fn(),
    deleteKCandle: vi.fn(),
    catchUpSymbol: vi.fn().mockResolvedValue(0),
  }
}

/** 一條由測試決定何時說話的通道。 */
function controllableFeed() {
  const listeners: ((update: LiveKCandleUpdate) => void)[] = []
  const followKCandles: ILiveKCandleProxy['followKCandles'] = (_symbol, onUpdate) => {
    listeners.push(onUpdate)

    return () => {}
  }

  function report(status: LiveKCandleStatus, openTime = LATEST_OPEN_TIME) {
    const kCandle = status === 'stalled' ? null : buildKCandle(openTime, '118')
    for (const listener of listeners) {
      listener(new LiveKCandleUpdate('BTCUSDT', status, kCandle))
    }
  }

  return { followKCandles, report }
}

async function mountPanel(interval = '1m', openTimes?: [string, string]) {
  const feed = controllableFeed()
  const calculateIndicator = vi.fn().mockResolvedValue(new IndicatorCalculation(
    'BTCUSDT', '5m', 1, 'float', [new IndicatorValueVo('均價', [115])]))
  // 跟著最新那一根的重算走的是背景那一條：使用者什麼都沒按，頂端那條進度條不該亮。
  const recalculateIndicator = vi.fn().mockResolvedValue(new IndicatorCalculation(
    'BTCUSDT', '5m', 1, 'float', [new IndicatorValueVo('均價', [115])]))

  const wrapper = mount(KCandleChartPanel, {
    props: {
      kCandleChartApplication: new KCandleChartApplication(
        new KCandleChartService(buildKCandleProxy(interval, openTimes), buildKCandleContractProxy())),
      tradingSymbolApplication: buildTradingSymbolApplication(),
      liveKCandleApplication: buildLiveKCandleApplication({ followKCandles: feed.followKCandles }),
      chartIndicatorApplication: buildChartIndicatorApplication({ calculateIndicator, recalculateIndicator }),
      strategyScriptApplication: buildStrategyScriptApplication({
        listAvailableStrategyScripts: vi.fn().mockResolvedValue({ mine: [buildStoredStrategyScript(7, '二十根均線', { usage: 'chart', resultType: 'float' })], adopted: [] }),
      }),
      timeZone: buildTimeZone(),
      chartDrawingApplication: buildChartDrawingApplication(),
    },
    global: { stubs: { KCandleChart: true } },
  })
  await flushPromises()
  await openIndicatorDialog(wrapper)
  await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
  await flushPromises()

  return { wrapper, calculateIndicator, recalculateIndicator, feed }
}

/** 等使用者停手。 */
async function settle() {
  await vi.advanceTimersByTimeAsync(400)
  await flushPromises()
}

async function look(
  wrapper: Awaited<ReturnType<typeof mountPanel>>['wrapper'],
  range: { startTime: Date, endTime: Date },
) {
  wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', range)
  await flushPromises()
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(CURRENT_TIME)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('在看現在，就算到現在', () => {
  it('一根走完時以現在重算——截止時間交給系統判斷', async () => {
    const { wrapper, calculateIndicator, recalculateIndicator, feed } = await mountPanel()
    await look(wrapper, SHOWING_NOW)
    const calculationsSoFar = calculateIndicator.mock.calls.length
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    feed.report('closed')
    await flushPromises()

    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar + 1)
    expect(calculateIndicator.mock.calls.length).toBe(calculationsSoFar)
    expect(recalculateIndicator).toHaveBeenLastCalledWith(
      expect.objectContaining({
        observationWindow: expect.objectContaining({ endTime: null }),
      }), expect.any(AbortSignal))
  })

  it('連續走完好幾根都一直跟著走', async () => {
    // 使用者一整天沒碰畫面，答案不該停在他打開畫面的那一刻。
    const { wrapper, calculateIndicator, recalculateIndicator, feed } = await mountPanel()
    await look(wrapper, SHOWING_NOW)
    const calculationsSoFar = calculateIndicator.mock.calls.length
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    for (const openTime of ['2026-09-03T11:55:00.000Z', '2026-09-03T11:56:00.000Z', '2026-09-03T11:57:00.000Z']) {
      feed.report('closed', openTime)
      await flushPromises()
    }

    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar + 3)
    expect(calculateIndicator.mock.calls.length).toBe(calculationsSoFar)
  })

  it('同一分鐘說了好幾次走完：只重算一次', async () => {
    const { wrapper, recalculateIndicator, feed } = await mountPanel()
    await look(wrapper, SHOWING_NOW)
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    for (const _ of [1, 2, 3]) {
      feed.report('closed')
      await flushPromises()
    }

    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar + 1)
  })

  it.each([
    {
      interval: '1h',
      openTimes: ['2026-09-03T09:00:00.000Z', '2026-09-03T11:00:00.000Z'] as [string, string],
      inside: ['2026-09-03T11:01:00.000Z', '2026-09-03T11:30:00.000Z', '2026-09-03T11:58:00.000Z'],
      last: '2026-09-03T11:59:00.000Z',
    },
    {
      interval: '1d',
      openTimes: ['2026-09-01T00:00:00.000Z', '2026-09-03T00:00:00.000Z'] as [string, string],
      inside: ['2026-09-03T11:01:00.000Z', '2026-09-03T11:59:00.000Z', '2026-09-03T23:58:00.000Z'],
      last: '2026-09-03T23:59:00.000Z',
    },
  ])('看 $interval 一根時：那一根裡每一分鐘走完都不重算，最後一分鐘走完才重算一次', async ({ interval, openTimes, inside, last }) => {
    const { wrapper, recalculateIndicator, feed } = await mountPanel(interval, openTimes)
    await look(wrapper, SHOWING_NOW)
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    for (const openTime of inside) {
      feed.report('closed', openTime)
      await flushPromises()
    }
    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar)

    feed.report('closed', last)
    await flushPromises()

    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar + 1)
  })

  it('收起來的那一支不跟著重算，只有看得到的那一支重算', async () => {
    const { wrapper, recalculateIndicator, feed } = await mountPanel()
    // 同一支再套一次：兩筆都在圖上。
    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()
    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()
    await look(wrapper, SHOWING_NOW)
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    feed.report('closed')
    await flushPromises()

    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar + 1)
  })

  it('往回拖一點但最新那一根還看得見，仍然算到現在', async () => {
    const { wrapper, calculateIndicator, recalculateIndicator, feed } = await mountPanel()
    // 右端剛好落在最新那一根上——這就是邊界。
    await look(wrapper, {
      startTime: new Date('2026-09-03T09:00:00.000Z'),
      endTime: new Date(LATEST_OPEN_TIME),
    })
    const calculationsSoFar = calculateIndicator.mock.calls.length
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    feed.report('closed')
    await flushPromises()

    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar + 1)
    expect(calculateIndicator.mock.calls.length).toBe(calculationsSoFar)
    expect(recalculateIndicator).toHaveBeenLastCalledWith(
      expect.objectContaining({
        observationWindow: expect.objectContaining({ endTime: null }),
      }), expect.any(AbortSignal))
  })
})

describe('在看過去，就停在那一段', () => {
  it('看不見最新那一根時，一根走完不重算', async () => {
    const { wrapper, calculateIndicator, recalculateIndicator, feed } = await mountPanel()
    await look(wrapper, SHOWING_THE_PAST)
    const calculationsSoFar = calculateIndicator.mock.calls.length
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    feed.report('closed')
    await flushPromises()

    expect(calculateIndicator.mock.calls.length).toBe(calculationsSoFar)
    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar)
  })

  it('待再久、走完再多根，答案也一次都沒變', async () => {
    const { wrapper, calculateIndicator, recalculateIndicator, feed } = await mountPanel()
    await look(wrapper, SHOWING_THE_PAST)
    const calculationsSoFar = calculateIndicator.mock.calls.length
    const recalculationsSoFar = recalculateIndicator.mock.calls.length

    for (const _ of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      feed.report('closed')
      await flushPromises()
    }

    expect(calculateIndicator.mock.calls.length).toBe(calculationsSoFar)
    expect(recalculateIndicator.mock.calls.length).toBe(recalculationsSoFar)
  })

  it('算到的是那一段的右端，不是現在', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()

    await look(wrapper, SHOWING_THE_PAST)

    expect(calculateIndicator).toHaveBeenLastCalledWith(expect.objectContaining({
      observationWindow: expect.objectContaining({ endTime: SHOWING_THE_PAST.endTime }),
    }), expect.any(AbortSignal))
  })

  it('拖回來看得見最新那一根時，重新算到現在', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await look(wrapper, SHOWING_THE_PAST)
    expect(calculateIndicator).toHaveBeenLastCalledWith(expect.objectContaining({
      observationWindow: expect.objectContaining({ endTime: SHOWING_THE_PAST.endTime }),
    }), expect.any(AbortSignal))

    await look(wrapper, SHOWING_NOW)

    expect(calculateIndicator).toHaveBeenLastCalledWith(
      expect.objectContaining({
        observationWindow: expect.objectContaining({ endTime: null }),
      }), expect.any(AbortSignal))
  })
})

describe('看過去時，圖照樣跟著市場走', () => {
  it('看不見最新那一根時它照樣更新，拖回來就是最新的', async () => {
    // 指標停住是因為那一根不在他看的那一段裡，不是因為跟盤該停——
    // 把跟盤變成「只在看現在時才運作」會讓他拖回來時看到一張過期的圖。
    const { wrapper, feed } = await mountPanel()
    await look(wrapper, SHOWING_THE_PAST)

    feed.report('forming', '2026-09-03T12:00:00.000Z')
    await flushPromises()

    const kCandles = wrapper.findComponent(KCandleChart).props('chart')?.kCandles ?? []
    expect(kCandles.map(kCandle => kCandle.openTime.toISOString()))
      .toContain('2026-09-03T12:00:00.000Z')
  })

  it('即時更新停掉時照樣明說，與在看哪一段無關', async () => {
    const { wrapper, feed } = await mountPanel()
    await look(wrapper, SHOWING_THE_PAST)

    feed.report('stalled')
    await flushPromises()

    expect(wrapper.find('[data-testid="live-update-stalled-alert"]').exists()).toBe(true)
  })
})

describe('「看哪一段」與「算到哪一刻」互不干擾', () => {
  it('換一段仍在看現在時，以新那一段算、且算到現在', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await look(wrapper, SHOWING_NOW)

    await look(wrapper, {
      startTime: new Date('2026-08-31T12:00:00.000Z'),
      endTime: new Date('2026-09-03T12:00:00.000Z'),
    })

    expect(calculateIndicator).toHaveBeenLastCalledWith(expect.objectContaining({
      // 交出去的是那三天本身，不是它有幾格——有幾格是系統照市場作息算的。
      observationWindow: expect.objectContaining({
        startTime: new Date('2026-08-31T12:00:00.000Z'),
        endTime: null,
      }),
    }), expect.any(AbortSignal))
  })

  it('一支都沒套用時，一根走完不發生任何計算', async () => {
    const feed = controllableFeed()
    const calculateIndicator = vi.fn()
    const recalculateIndicator = vi.fn()
    const wrapper = mount(KCandleChartPanel, {
      props: {
        kCandleChartApplication: new KCandleChartApplication(
          new KCandleChartService(buildKCandleProxy(), buildKCandleContractProxy())),
        tradingSymbolApplication: buildTradingSymbolApplication(),
        liveKCandleApplication: buildLiveKCandleApplication({ followKCandles: feed.followKCandles }),
        chartIndicatorApplication: buildChartIndicatorApplication({ calculateIndicator, recalculateIndicator }),
        strategyScriptApplication: buildStrategyScriptApplication({
          listAvailableStrategyScripts: vi.fn().mockResolvedValue({ mine: [], adopted: [] }),
        }),
        timeZone: buildTimeZone(),
        chartDrawingApplication: buildChartDrawingApplication(),
      },
      global: { stubs: { KCandleChart: true } },
    })
    await flushPromises()
    await look(wrapper, SHOWING_NOW)

    feed.report('closed')
    await flushPromises()

    expect(calculateIndicator).not.toHaveBeenCalled()
    expect(recalculateIndicator).not.toHaveBeenCalled()
  })
})
