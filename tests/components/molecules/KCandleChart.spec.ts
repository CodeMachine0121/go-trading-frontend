import Decimal from 'decimal.js'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KCandleChart from '~/components/molecules/KCandleChart.vue'
import { ChartIndicatorDto } from '~/domain/models/dto/chart-indicator-dto'
import { IndicatorLevelDto } from '~/domain/models/dto/indicator-level-dto'
import { IndicatorPointDto } from '~/domain/models/dto/indicator-point-dto'
import { IndicatorSeriesDto } from '~/domain/models/dto/indicator-series-dto'
import { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import { DrawnKCandleRangeVo } from '~/domain/models/vo/drawn-k-candle-range-vo'
import { KCandleDto } from '~/domain/models/dto/k-candle-dto'
import { AggregationIntervalVo } from '~/domain/models/vo/aggregation-interval-vo'
import { KCandleTrendVo } from '~/domain/models/vo/k-candle-trend-vo'
import { buildTimeZone } from '../../fixtures/time-zone'
import { DEFAULT_AGGREGATION_INTERVAL_CHOICE } from '../../fixtures/aggregation-interval-choice'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

// 繪圖函式庫是最外層的邊界，比照 proxy 用 mocking 套件替身，不手刻假實作。
// 它需要真正的畫布，測試環境沒有；而我們要驗的也不是它畫得對不對，
// 是我們餵給它的東西對不對。
/** 交給繪圖函式庫的一根長什麼樣。K 棒與曲線共用一種形狀，各自只填得到自己那幾欄。 */
type DrawnRow = {
  time: number
  open?: number
  high?: number
  low?: number
  close?: number
  value?: number
  color?: string
}

const chartLibrary = vi.hoisted(() => {
  // 圖上目前那幾根的時間。替身用它把「畫到第幾根」翻回「那是幾點」，
  // 與真的那個函式庫一樣——它回報的永遠是真實 bar 的時間。
  let barTimes: number[] = []
  /**
   * 真的那個函式庫**光是 setData 就會回頭通知一次**（在真瀏覽器裡確認過），
   * 回報的是這批資料的頭尾；只有一根時兩端相同。替身照做——
   * 少了這一下，「圖自己畫的那一次不算使用者拖曳」這條路在測試裡根本不會被走到。
   */
  const recordBars = (rows: DrawnRow[]) => {
    barTimes = rows.map(row => row.time)
    if (barTimes.length > 0) {
      notifyOnce({ from: barTimes[0] as number, to: barTimes[barTimes.length - 1] as number })
    }
  }

  const candlestickSeries = {
    setData: vi.fn(recordBars),
    // 只更新最後一根（或在右邊接一根）：真的那個函式庫不會為同一根的價格回頭通知。
    update: vi.fn(),
    kind: 'Candlestick',
    // 水平線掛在主序列身上，而且要交回把手才收得掉——替身照做。
    createPriceLine: vi.fn((options: unknown) => ({ options })),
    removePriceLine: vi.fn(),
  }
  // 成交量那一條：它的資料不是 K 線，不拿來推回「那是幾點」。
  const histogramSeries = {
    setData: vi.fn(),
    update: vi.fn(),
    applyOptions: vi.fn(),
  }
  const lineSeries = {
    setData: vi.fn(recordBars),
    update: vi.fn(),
    applyOptions: vi.fn(),
    kind: 'Line',
    createPriceLine: vi.fn((options: unknown) => ({ options })),
    removePriceLine: vi.fn(),
  }

  // 真的那個函式庫對**任何**區間變動都會回頭通知，包含 setData 與我們自己擺的位置，
  // 而且回報的區間會被對齊到真實的 bar 上。替身照做——
  // 一個什麼都不回呼的替身，正好看不見這個元件最容易出錯的那條路。
  let notifyRangeChange: ((range: { from: number, to: number } | null) => void) | null = null
  let lastReported: { from: number, to: number } | null = null
  // 真的那個函式庫回報的是**真實 bar 的時間**，也就是往內對齊到資料上；
  // 資料稀疏時，換一段要看的區間可能被對齊回完全相同的位置——那時它一聲都不會吭。
  let snapEveryRangeTo: { from: number, to: number } | null = null

  /**
   * 真的那個函式庫回報時間區間時，兩端都夾在第一根與最後一根之間
   * （它自己說它無法外推）。**右側留白因此永遠不會被回報出去**——
   * 替身照做，否則測試會看不見這個元件最容易出錯的那條路。
   */
  const timeRangeFor = (range: { from: number, to: number }) => {
    if (barTimes.length === 0) {
      return null
    }

    const clamp = (position: number) => Math.min(
      Math.max(Math.round(position), 0), barTimes.length - 1)

    return { from: barTimes[clamp(range.from)] as number, to: barTimes[clamp(range.to)] as number }
  }

  /** 區間真的變了才通知一次——與真的那個函式庫一樣，回到原位是不出聲的。 */
  const notifyOnce = (reported: { from: number, to: number }) => {
    if (lastReported !== null
      && lastReported.from === reported.from && lastReported.to === reported.to) {
      return
    }

    lastReported = { ...reported }
    notifyRangeChange?.({ ...reported })
  }

  let visibleLogicalRange: { from: number, to: number } | null = null
  let notifyLogicalRangeChange: (() => void) | null = null
  const timeScale = {
    subscribeVisibleTimeRangeChange: vi.fn((handler) => {
      notifyRangeChange = handler
    }),
    subscribeVisibleLogicalRangeChange: vi.fn((handler: () => void) => {
      notifyLogicalRangeChange = handler
    }),
    getVisibleLogicalRange: vi.fn(() => visibleLogicalRange),
    setVisibleLogicalRange: vi.fn((range: { from: number, to: number }) => {
      visibleLogicalRange = { ...range }
      const reported = snapEveryRangeTo ?? timeRangeFor(range)
      if (reported === null) {
        return
      }

      notifyOnce(reported)
    }),
  }
  let priceScaleAutoScale = true
  const priceScale = {
    applyOptions: vi.fn((options: { autoScale?: boolean }) => {
      priceScaleAutoScale = options.autoScale ?? priceScaleAutoScale
    }),
    options: vi.fn(() => ({ autoScale: priceScaleAutoScale })),
  }
  let notifyCrosshairMove: ((param: { point?: { x: number, y: number }, logical?: number }) => void) | null = null
  const chartApi = {
    addSeries: vi.fn(),
    applyOptions: vi.fn(),
    removeSeries: vi.fn(),
    timeScale: () => timeScale,
    priceScale: vi.fn(() => priceScale),
    subscribeCrosshairMove: vi.fn((handler) => {
      notifyCrosshairMove = handler
    }),
    remove: vi.fn(),
  }

  return {
    candlestickSeries,
    lineSeries,
    histogramSeries,
    timeScale,
    priceScale,
    chartApi,
    /** 讓替身像使用者把十字線移到某一根上（或移出圖）那樣通知一次。 */
    moveCrosshair(logical: number | null) {
      notifyCrosshairMove?.(logical === null ? {} : { point: { x: 1, y: 1 }, logical })
    },
    /** 讓替身像使用者拖到某一段那樣，把看得到的序位換掉並通知。 */
    showLogicalRange(range: { from: number, to: number }) {
      visibleLogicalRange = { ...range }
      notifyLogicalRangeChange?.()
    },
    /** 讓替身像使用者拖了價格軸那樣，把自動縮放關掉。 */
    turnAutoScale(on: boolean) {
      priceScaleAutoScale = on
    },
    createChart: vi.fn(() => chartApi),
    /** 讓替身像使用者拖出一段那樣回報一個區間。 */
    reportRange(range: { from: number, to: number }) {
      lastReported = range === null ? lastReported : { ...range }
      notifyRangeChange?.(range)
    },
    /** 讓替身把之後每一次要求的區間都對齊到同一個位置（模擬資料稀疏）。 */
    snapEveryRangeTo(range: { from: number, to: number } | null) {
      snapEveryRangeTo = range
    },
    reset() {
      visibleLogicalRange = null
      priceScaleAutoScale = true
      lastReported = null
      snapEveryRangeTo = null
      barTimes = []
    },
  }
})

vi.mock('lightweight-charts', () => ({
  createChart: chartLibrary.createChart,
  CandlestickSeries: 'CandlestickSeries',
  BarSeries: 'BarSeries',
  LineSeries: 'LineSeries',
  AreaSeries: 'AreaSeries',
  HistogramSeries: 'HistogramSeries',
  CrosshairMode: { Normal: 0, Magnet: 1 },
  PriceScaleMode: { Normal: 0, Logarithmic: 1, Percentage: 2 },
  // 真的那個函式庫用這組列舉告訴我們這一格刻度該說到多細。
  TickMarkType: { Year: 0, Month: 1, DayOfMonth: 2, Time: 3, TimeWithSeconds: 4 },
}))

const UP_TREND = new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success')
const VISIBLE_START_TIME = new Date('2026-09-02T10:00:00.000Z')
const VISIBLE_END_TIME = new Date('2026-09-02T12:00:00.000Z')
/**
 * 領域算好的那一段：從第一根畫到最後一根，右邊再留半根的空白。
 * 這裡不算它——算它是領域的事，這個元件只負責把它交給繪圖函式庫。
 */
const DRAWN_RANGE = new DrawnKCandleRangeVo(0, 1.5)

function kCandleDto(openTime: string, closePrice: string, trend: KCandleTrendVo): KCandleDto {
  return new KCandleDto(
    'BTCUSDT', new Date(openTime),
    new Decimal('100'), new Decimal('130'), new Decimal('90'), new Decimal(closePrice),
    new Decimal('1'), new Decimal('1'), new Decimal('1'), new Decimal('1'),
    trend,
    new Decimal(closePrice).minus('100'),
    new Decimal(closePrice).minus('100'),
  )
}

function chartDto(kCandles: KCandleDto[]): KCandleChartDto {
  return new KCandleChartDto(
    'BTCUSDT',
    new AggregationIntervalVo('5m', new LocalizedTextVo('五分鐘', '5 minutes'), 5),
    VISIBLE_START_TIME,
    VISIBLE_END_TIME,
    kCandles,
    DEFAULT_AGGREGATION_INTERVAL_CHOICE,
  )
}

/** 最後一次真的交給函式庫的那幾根。 */
function drawnRows(): DrawnRow[] {
  return chartLibrary.candlestickSeries.setData.mock.calls.at(-1)?.[0] ?? []
}

/** 最後一次交給函式庫的「時間怎麼寫」。 */
function latestTimeFormatting() {
  const options = chartLibrary.chartApi.applyOptions.mock.calls.at(-1)?.[0] as {
    localization: { timeFormatter: (time: number) => string }
    timeScale: { tickMarkFormatter: (time: number, tickMarkType: number) => string }
  }

  return {
    formatCrosshair: options.localization.timeFormatter,
    formatTickMark: options.timeScale.tickMarkFormatter,
  }
}

async function mountChart(
  chart: KCandleChartDto | null,
  drawing: 'candlestick' | 'line' = 'candlestick',
  timeZoneIdentifier = 'UTC',
  indicators: ChartIndicatorDto[] = [],
  drawnRange: DrawnKCandleRangeVo | null = DRAWN_RANGE,
) {
  const wrapper = mount(KCandleChart, {
    props: {
      chart,
      drawing,
      drawnRange,
      timeZone: buildTimeZone(timeZoneIdentifier),
      indicators,
    },
  })
  await flushPromises()

  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  chartLibrary.reset()
  chartLibrary.chartApi.addSeries.mockImplementation(
    (definition: string) => definition === 'LineSeries'
      ? chartLibrary.lineSeries
      : definition === 'HistogramSeries' ? chartLibrary.histogramSeries : chartLibrary.candlestickSeries)
  // 顏色從 token 展開的 CSS 變數讀；測試環境沒有樣式表，因此把讀到的值換成 token 名稱本身，
  // 才驗得出「這一根用的是哪一個 token」。
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (tokenName: string) => tokenName,
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('KCandleChart', () => {
  it('把拿到的每一根都畫出去，開高低收原樣帶過去', async () => {
    await mountChart(chartDto([
      kCandleDto('2026-09-02T10:00:00.000Z', '110', new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success')),
      kCandleDto('2026-09-02T10:05:00.000Z', '90', new KCandleTrendVo('down', new LocalizedTextVo('下跌', 'Down'), 'danger')),
    ]))

    const rows = drawnRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ time: 1788343200, open: 100, high: 130, low: 90, close: 110 })
    expect(rows[1]).toMatchObject({ time: 1788343500, close: 90 })
  })

  it('每一根用領域算好的漲跌語氣上色', async () => {
    await mountChart(chartDto([
      kCandleDto('2026-09-02T10:00:00.000Z', '110', new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success')),
      kCandleDto('2026-09-02T10:05:00.000Z', '90', new KCandleTrendVo('down', new LocalizedTextVo('下跌', 'Down'), 'danger')),
      kCandleDto('2026-09-02T10:10:00.000Z', '100', new KCandleTrendVo('flat', new LocalizedTextVo('持平', 'Flat'), 'neutral')),
    ]))

    expect(drawnRows().map(row => row.color))
      .toEqual(['--color-chart-workspace-up', '--color-chart-workspace-down', '--color-chart-workspace-text-muted'])
  })

  it('圖上不擺繪圖函式庫的商標', async () => {
    await mountChart(chartDto([]))

    expect(chartLibrary.createChart).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        layout: expect.objectContaining({ attributionLogo: false }),
      }),
    )
  })

  it('格線與底色讀的是圖表那幾個 token', async () => {
    await mountChart(chartDto([]))

    expect(chartLibrary.chartApi.applyOptions).toHaveBeenCalledWith(expect.objectContaining({
      layout: { background: { color: '--color-chart-workspace-surface' }, textColor: '--color-chart-workspace-text' },
      grid: { vertLines: { color: '--color-chart-workspace-grid' }, horzLines: { color: '--color-chart-workspace-grid' } },
    }))
  })

  it('外觀換了就重新上色——K 線與圖框都重讀一次，畫的還是同一批', async () => {
    await mountChart(chartDto([
      kCandleDto('2026-09-02T10:00:00.000Z', '110', new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success')),
    ]))
    chartLibrary.chartApi.applyOptions.mockClear()
    chartLibrary.candlestickSeries.setData.mockClear()

    document.documentElement.dataset.theme = 'light'
    await flushPromises()

    expect(chartLibrary.chartApi.applyOptions).toHaveBeenCalledWith(expect.objectContaining({
      grid: { vertLines: { color: '--color-chart-workspace-grid' }, horzLines: { color: '--color-chart-workspace-grid' } },
    }))
    expect(drawnRows()).toHaveLength(1)
    expect(drawnRows()[0]).toMatchObject({ color: '--color-chart-workspace-up' })
    delete document.documentElement.dataset.theme
  })

  it('沒有資料時畫的是空的一批', async () => {
    await mountChart(null)

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledWith([])
  })

  it('換上新的一批之後，看的位置回到領域算好的那幾根上', async () => {
    await mountChart(chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success'))]))

    // 以序位擺位，不以時刻：右端「第 1.5 根」落在最後一根之後，多出來的就是右側留白。
    // 拿時刻擺位時這件事表達不出來——函式庫會把它收回最後一根，於是最新那一根貼著右緣。
    expect(chartLibrary.timeScale.setVisibleLogicalRange).toHaveBeenLastCalledWith({
      from: 0,
      to: 1.5,
    })
  })

  it('沒有東西可畫時不擺位置——一根都沒有的圖說不出要從第幾根畫到第幾根', async () => {
    await mountChart(chartDto([]), 'candlestick', 'UTC', [], null)

    expect(chartLibrary.timeScale.setVisibleLogicalRange).not.toHaveBeenCalled()
  })

  it('換成曲線畫法時，改以收盤價連成一條線', async () => {
    const wrapper = await mountChart(chartDto([
      kCandleDto('2026-09-02T10:00:00.000Z', '110', new KCandleTrendVo('up', new LocalizedTextVo('上漲', 'Up'), 'success')),
    ]))

    await wrapper.setProps({ drawing: 'line' })

    expect(chartLibrary.chartApi.addSeries).toHaveBeenLastCalledWith('LineSeries', expect.anything())
    expect(chartLibrary.lineSeries.setData.mock.calls.at(-1)?.[0])
      .toEqual([{ time: 1788343200, value: 110 }])
  })

  it('使用者停手之後才送出一次新的顯示區間', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDto([]))
    // 掛載時自己擺過一次位置，先讓那一次走完
    vi.advanceTimersByTime(300)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('wheel'))

    chartLibrary.reportRange({ from: 1788343200, to: 1788350400 })
    chartLibrary.reportRange({ from: 1788346800, to: 1788350400 })

    // 手還在動的時候什麼都不說
    vi.advanceTimersByTime(100)
    expect(wrapper.emitted('rangeChange')).toBeUndefined()

    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toEqual([[{
      startTime: new Date('2026-09-02T11:00:00.000Z'),
      endTime: new Date('2026-09-02T12:00:00.000Z'),
    }]])
  })

  it('圖自己換位置不算使用者拖曳，不送回去', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDto([A_CANDLE, ANOTHER_CANDLE]))

    // 掛載時畫了一次、也擺了一次位置，替身照真的那樣回頭通知了
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toBeUndefined()
  })

  it('還沒有位置可擺就先畫出第一批時，那一次也不算使用者拖曳', async () => {
    // 走得到：一根都沒有的那一檔，圖表先擺在「查無 K 線」，等市場自己動起來。
    // 第一批資料進來時還沒有人算過要畫哪一段，而**光是 setData 函式庫就會回頭說一次**。
    // 把它當成使用者拖曳的後果是：送回一段兩端相同的區間（只有一根時就是這樣回報的），
    // 快捷區間失去反白，畫面還去取了一段寬度為零的行情——然後每一根新的都再來一次。
    vi.useFakeTimers()
    const wrapper = await mountChart(
      chartDto([A_CANDLE]), 'candlestick', 'UTC', [], null)

    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toBeUndefined()
  })

  it('外面換了要畫的那一段時，就算資料沒換也把位置移過去', async () => {
    const wrapper = await mountChart(chartDto([A_CANDLE, ANOTHER_CANDLE]))
    chartLibrary.timeScale.setVisibleLogicalRange.mockClear()

    await wrapper.setProps({ drawnRange: new DrawnKCandleRangeVo(1, 2.1) })

    expect(chartLibrary.timeScale.setVisibleLogicalRange).toHaveBeenCalledWith({
      from: 1,
      to: 2.1,
    })
    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
  })

  it('圖上正擺著留白時，使用者拉出來的那一段原樣送出去——留白不會被加進去', async () => {
    // 這是整張圖不會每動一次就多長一成的唯一保證。函式庫回報的一律是**真實 bar 的時間**
    // （兩端都夾在第一根與最後一根之間），這裡要做的就是原樣轉述：
    // 一旦有人在這裡「把留白補回去」，下一次擺位會在它上面再加一成，
    // 十次之後是兩倍半，而且會順便觸發一次重新取資料。
    vi.useFakeTimers()
    const wrapper = await mountChart(
      chartDto([A_CANDLE, ANOTHER_CANDLE, A_THIRD_CANDLE]), 'candlestick', 'UTC', [],
      // 只有三根，所以「畫到第 2.2 根」的右邊那 0.2 根是留白
      new DrawnKCandleRangeVo(0, 2.2))
    vi.advanceTimersByTime(300)

    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('wheel'))
    // 使用者拉了一下，函式庫回報的是他看得到 K 線的那一段（第一根到最後一根）
    chartLibrary.reportRange({ from: 1788343200, to: 1788343800 })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toEqual([[{
      startTime: new Date('2026-09-02T10:00:00.000Z'),
      endTime: new Date('2026-09-02T10:10:00.000Z'),
    }]])
  })

  it('自己移動位置之後，使用者真的拖曳仍然送得回去', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDto([]))
    vi.advanceTimersByTime(300)

    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('pointerdown'))
    chartLibrary.reportRange({ from: 1788343200, to: 1788350400 })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toHaveLength(1)
  })

  it('函式庫還沒載完使用者就離開時，不建立圖表', async () => {
    const wrapper = mount(KCandleChart, {
      props: {
        chart: chartDto([]),
        drawing: 'candlestick',
        drawnRange: DRAWN_RANGE,
        timeZone: buildTimeZone(),
      },
    })
    wrapper.unmount()
    await flushPromises()

    expect(chartLibrary.createChart).not.toHaveBeenCalled()
  })

  it('函式庫還沒載完就換了一批資料時，什麼也不畫', async () => {
    const wrapper = mount(KCandleChart, {
      props: {
        chart: null,
        drawing: 'candlestick',
        drawnRange: DRAWN_RANGE,
        timeZone: buildTimeZone(),
      },
    })

    await wrapper.setProps({ chart: chartDto([]) })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
  })

  it('函式庫還沒載完就換了時區時，什麼也不畫——等載完那一刻自己會畫', async () => {
    const wrapper = mount(KCandleChart, {
      props: {
        chart: chartDto([]),
        drawing: 'candlestick',
        drawnRange: DRAWN_RANGE,
        timeZone: buildTimeZone(),
      },
    })

    await wrapper.setProps({ timeZone: buildTimeZone('Asia/Taipei') })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
  })

  it('離開畫面時把圖收掉', async () => {
    const wrapper = await mountChart(chartDto([]))

    wrapper.unmount()

    expect(chartLibrary.chartApi.remove).toHaveBeenCalled()
  })

  it('手還在動就離開畫面時，不會再送出那一次', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDto([]))
    vi.advanceTimersByTime(300)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('wheel'))

    chartLibrary.reportRange({ from: 1788343200, to: 1788350400 })
    wrapper.unmount()
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toBeUndefined()
  })

  it('自己移動位置卻沒有造成任何變化時，使用者的下一次拖曳仍然送得回去', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDto([A_CANDLE, ANOTHER_CANDLE]))
    vi.advanceTimersByTime(300)

    // 換了要畫的一段，但被對齊回原本的位置——函式庫因此完全沒有通知
    chartLibrary.snapEveryRangeTo({ from: 1788343200, to: 1788343500 })
    await wrapper.setProps({ drawnRange: new DrawnKCandleRangeVo(1, 2.1) })
    vi.advanceTimersByTime(300)
    expect(wrapper.emitted('rangeChange')).toBeUndefined()

    chartLibrary.snapEveryRangeTo(null)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('wheel'))
    chartLibrary.reportRange({ from: 1788346800, to: 1788350400 })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toHaveLength(1)
  })

  it('繪圖函式庫說不出正在看哪一段時，什麼都不送出', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDto([]))
    vi.advanceTimersByTime(300)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('wheel'))

    chartLibrary.reportRange(null as unknown as { from: number, to: number })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toBeUndefined()
  })

  it.each([
    { identifier: 'UTC', expectedCrosshair: '2026-09-02 10:00', expectedTime: '10:00' },
    { identifier: 'Asia/Taipei', expectedCrosshair: '2026-09-02 18:00', expectedTime: '18:00' },
  ])('時間軸與十字準星照選定的 $identifier 說時間', async ({ identifier, expectedCrosshair, expectedTime }) => {
    await mountChart(
      chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)]), 'candlestick', identifier)

    // 用的是真正交給函式庫的那個時間值——標籤與分格看的是同一份東西。
    const drawnTime = drawnRows()[0].time
    const { formatCrosshair, formatTickMark } = latestTimeFormatting()

    expect(formatCrosshair(drawnTime)).toBe(expectedCrosshair)
    expect(formatTickMark(drawnTime, 3)).toBe(expectedTime)
  })

  it.each([
    { identifier: 'UTC', expectedDrawnTime: '2026-09-02T10:00:00.000Z' },
    { identifier: 'Asia/Taipei', expectedDrawnTime: '2026-09-02T18:00:00.000Z' },
    { identifier: 'America/New_York', expectedDrawnTime: '2026-09-02T06:00:00.000Z' },
  ])('交給函式庫的是 $identifier 的當地時鐘讀數，不是那個瞬間', async ({ identifier, expectedDrawnTime }) => {
    await mountChart(
      chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)]), 'candlestick', identifier)

    expect(new Date(drawnRows()[0].time * 1000).toISOString()).toBe(expectedDrawnTime)
  })

  it('分格因此落在當地的元旦上，而不是世界標準時間的那一個', async () => {
    // 函式庫用它收到的時間的**世界標準時間**年月日決定哪一格標年（weightByTime）。
    // 紐約的跨年在世界標準時間是一月一日的清晨五點——餵瞬間進去，
    // 十二月三十一日晚上七點那一根就會被當成新的一年並標上前一年的年份。
    await mountChart(chartDto([
      kCandleDto('2027-01-01T00:00:00.000Z', '110', UP_TREND),
      kCandleDto('2027-01-01T05:00:00.000Z', '110', UP_TREND),
    ]), 'candlestick', 'America/New_York')

    const drawnYears = drawnRows().map(
      row => new Date(row.time * 1000).toISOString().slice(0, 4))

    expect(drawnYears).toEqual(['2026', '2027'])
  })

  it.each([
    { description: '年', tickMarkType: 0, expected: '2026' },
    { description: '月', tickMarkType: 1, expected: '2026-09' },
    { description: '日', tickMarkType: 2, expected: '09-02' },
    { description: '時分', tickMarkType: 3, expected: '10:00' },
  ])('$description 這一格刻度只說到該說的粗細', async ({ tickMarkType, expected }) => {
    await mountChart(chartDto([]))

    expect(latestTimeFormatting().formatTickMark(VISIBLE_START_TIME.getTime() / 1000, tickMarkType))
      .toBe(expected)
  })

  it('換時區時整批讀數與標籤一起重講，看的還是同一根', async () => {
    const wrapper = await mountChart(
      chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)]))
    expect(new Date(drawnRows()[0].time * 1000).toISOString()).toBe('2026-09-02T10:00:00.000Z')

    await wrapper.setProps({ timeZone: buildTimeZone('Asia/Taipei') })

    const drawnTime = drawnRows()[0].time
    expect(new Date(drawnTime * 1000).toISOString()).toBe('2026-09-02T18:00:00.000Z')
    expect(latestTimeFormatting().formatCrosshair(drawnTime)).toBe('2026-09-02 18:00')
  })

  it('使用者在別的時區拉出一段時，送回去的是那一段真正的瞬間', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(
      chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)]), 'candlestick', 'Asia/Taipei')
    // 掛載時自己擺過一次位置，先讓那一次走完
    vi.advanceTimersByTime(300)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('pointerdown'))

    // 函式庫回報的是它手上那份讀數（台北的當地時鐘），不是瞬間。
    chartLibrary.reportRange({
      from: new Date('2026-09-02T18:00:00.000Z').getTime() / 1000,
      to: new Date('2026-09-02T20:00:00.000Z').getTime() / 1000,
    })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')?.at(-1)).toEqual([{
      startTime: new Date('2026-09-02T10:00:00.000Z'),
      endTime: new Date('2026-09-02T12:00:00.000Z'),
    }])
  })
})

const A_CANDLE = kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)
const ANOTHER_CANDLE = kCandleDto('2026-09-02T10:05:00.000Z', '120', UP_TREND)
const A_THIRD_CANDLE = kCandleDto('2026-09-02T10:10:00.000Z', '130', UP_TREND)

function levelIndicator(
  colorToken = '--color-chart-line-1', indicatorName = '均價', value = 115,
): ChartIndicatorDto {
  return new ChartIndicatorDto(
    7, '二十根均線', [new IndicatorLevelDto('7:' + indicatorName, indicatorName, colorToken, value)], [])
}

function seriesIndicator(colorToken = '--color-chart-line-2'): ChartIndicatorDto {
  return new ChartIndicatorDto(7, '收盤線', [], [
    new IndicatorSeriesDto('7:收盤', '收盤', colorToken, [
      new IndicatorPointDto(new Date('2026-09-02T10:00:00.000Z'), 110),
      new IndicatorPointDto(new Date('2026-09-02T10:05:00.000Z'), 120),
    ]),
  ])
}

describe('KCandleChart 上的指標', () => {
  it('一個數字畫成一條水平線，位置、顏色與名稱都照領域給的', async () => {
    await mountChart(chartDto([A_CANDLE]), 'candlestick', 'UTC', [levelIndicator()])

    expect(chartLibrary.candlestickSeries.createPriceLine).toHaveBeenCalledWith(
      expect.objectContaining({
        price: 115,
        color: '--color-chart-line-1',
        title: '均價',
      }))
  })

  it('一串數字畫成一條曲線，每一點的時間來自那一根 K 線', async () => {
    await mountChart(chartDto([A_CANDLE]), 'candlestick', 'UTC', [seriesIndicator()])

    // 指標的曲線用的是線圖，顏色由指標帶進來。
    expect(chartLibrary.chartApi.addSeries).toHaveBeenCalledWith(
      'LineSeries', expect.objectContaining({ color: '--color-chart-line-2' }))
    const points = chartLibrary.lineSeries.setData.mock.calls.at(-1)?.[0] as
      { time: number, value: number }[]
    expect(points.map(point => point.value)).toEqual([110, 120])
    expect(points[0]?.time).toBe(new Date('2026-09-02T10:00:00.000Z').getTime() / 1000)
  })

  it('一支都沒套用時，一條指標線都不畫', async () => {
    await mountChart(chartDto([A_CANDLE]))

    expect(chartLibrary.candlestickSeries.createPriceLine).not.toHaveBeenCalled()
  })

  it('換一批指標時先把上一批整批收掉', async () => {
    // 繪圖函式庫沒有「清掉全部指標」這種呼叫，得逐一交回它給的把手。
    // 少收一次，上一批就會留在圖上與新的疊在一起。
    const wrapper = await mountChart(
      chartDto([A_CANDLE]), 'candlestick', 'UTC', [levelIndicator()])

    await wrapper.setProps({ indicators: [levelIndicator('--color-chart-line-3', '新的', 99)] })
    await flushPromises()

    expect(chartLibrary.candlestickSeries.removePriceLine).toHaveBeenCalledTimes(1)
    expect(chartLibrary.candlestickSeries.createPriceLine).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: '新的', price: 99 }))
  })

  it('函式庫還沒載完就換了一批指標時，安靜地不畫——等載完那一刻自己會畫', async () => {
    // 這條路真的走得到：指標是在掛載之外被換的（套用、移除、換色），
    // 而函式庫要掛載後才動態載入。少了這道門，那一瞬間會對 null 操作。
    const wrapper = mount(KCandleChart, {
      props: {
        chart: chartDto([A_CANDLE]),
        drawing: 'candlestick' as const,
        drawnRange: DRAWN_RANGE,
        timeZone: buildTimeZone(),
        indicators: [],
      },
    })

    // 刻意不 flush：函式庫還沒載完，這時換一批指標。
    await wrapper.setProps({ indicators: [levelIndicator()] })

    expect(chartLibrary.candlestickSeries.createPriceLine).not.toHaveBeenCalled()

    // 載完之後那一批照樣畫得出來。
    await flushPromises()
    expect(chartLibrary.candlestickSeries.createPriceLine).toHaveBeenCalledWith(
      expect.objectContaining({ title: '均價' }))
  })

  it('換掉上一批曲線時也把序列收掉', async () => {
    const wrapper = await mountChart(
      chartDto([A_CANDLE]), 'candlestick', 'UTC', [seriesIndicator()])

    await wrapper.setProps({ indicators: [] })
    await flushPromises()

    expect(chartLibrary.chartApi.removeSeries).toHaveBeenCalledWith(chartLibrary.lineSeries)
  })
})

describe('KCandleChart：看盤工作區要的那幾件事', () => {
  const TWO_CANDLES = [
    kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND),
    kCandleDto('2026-09-02T10:05:00.000Z', '120', UP_TREND),
  ]

  it.each([
    ['bar', 'BarSeries'],
    ['area', 'AreaSeries'],
    ['line', 'LineSeries'],
  ] as const)('畫法是 %s 時建的是 %s', async (drawing, seriesDefinition) => {
    await mountChart(chartDto(TWO_CANDLES), drawing as 'candlestick')

    expect(chartLibrary.chartApi.addSeries).toHaveBeenCalledWith(seriesDefinition, expect.anything())
  })

  it('美國線交的是開高低收；面積交的是收盤價', async () => {
    // 每一種畫法都交回同一個替身，才讀得到它們各自交了什麼；成交量那一條照舊是它自己。
    chartLibrary.chartApi.addSeries.mockImplementation((definition: string) =>
      definition === 'HistogramSeries' ? chartLibrary.histogramSeries : chartLibrary.candlestickSeries)
    const wrapper = await mountChart(chartDto(TWO_CANDLES), 'bar' as 'candlestick')
    expect(drawnRows()[0]).toMatchObject({ open: 100, high: 130, low: 90, close: 110 })

    await wrapper.setProps({ drawing: 'area' })
    await flushPromises()
    expect(drawnRows()[0]).toEqual({ time: expect.any(Number), value: 110 })
  })

  it.each([
    ['logarithmic', 1],
    ['percentage', 2],
  ] as const)('價格軸改成 %s', async (priceScaleMode, libraryMode) => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))

    await wrapper.setProps({ priceScaleMode })

    expect(chartLibrary.priceScale.applyOptions).toHaveBeenLastCalledWith({ mode: libraryMode, autoScale: true })
  })

  it('關掉自動縮放就交給函式庫', async () => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))

    await wrapper.setProps({ autoScale: false })

    expect(chartLibrary.priceScale.applyOptions).toHaveBeenLastCalledWith({ mode: 0, autoScale: false })
  })

  it('使用者拖了價格軸之後放手：說自動縮放關了；沒變時不說', async () => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))
    const canvas = wrapper.get('[data-testid="k-candle-chart-canvas"]').element

    canvas.dispatchEvent(new Event('pointerup'))
    expect(wrapper.emitted('autoScaleChange')).toBeUndefined()

    chartLibrary.turnAutoScale(false)
    canvas.dispatchEvent(new Event('pointerup'))
    expect(wrapper.emitted('autoScaleChange')).toEqual([[false]])
  })

  it('自動縮放關著時雙擊價格軸：說自動縮放又開了', async () => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))
    await wrapper.setProps({ autoScale: false })

    chartLibrary.turnAutoScale(true)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('dblclick'))

    expect(wrapper.emitted('autoScaleChange')).toEqual([[true]])
  })

  it('十字線停在第 1 根就說 1；離開圖就說 null', async () => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))

    chartLibrary.moveCrosshair(1.2)
    chartLibrary.moveCrosshair(null)

    expect(wrapper.emitted('crosshairMove')).toEqual([[1], [null]])
  })

  it('看得到最新那一根時說看得到；往回拖到它離開畫面時說看不到，只在變的時候說', async () => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))

    chartLibrary.showLogicalRange({ from: -5, to: 0.5 })
    chartLibrary.showLogicalRange({ from: -6, to: 0.4 })
    chartLibrary.showLogicalRange({ from: 0, to: 1.5 })

    expect(wrapper.emitted('latestVisibilityChange')).toEqual([[true], [false], [true]])
  })

  it('箭頭游標不畫十字線的兩條線', async () => {
    const wrapper = await mountChart(chartDto(TWO_CANDLES))

    await wrapper.setProps({ cursorStyle: 'arrow' })

    expect(chartLibrary.chartApi.applyOptions).toHaveBeenLastCalledWith(expect.objectContaining({
      crosshair: expect.objectContaining({ vertLine: expect.objectContaining({ visible: false }) }),
    }))
  })

  it('疊在圖上的那一層拿到的是座標換算', async () => {
    const wrapper = mount(KCandleChart, {
      props: { chart: chartDto(TWO_CANDLES), drawnRange: DRAWN_RANGE, timeZone: buildTimeZone() },
      slots: { overlay: '<span data-testid="overlay">{{ typeof params.coordinateSpace.logicalToX }}</span>' },
    })
    expect(wrapper.find('[data-testid="overlay"]').exists()).toBe(false)

    await flushPromises()

    expect(wrapper.get('[data-testid="overlay"]').text()).toBe('function')
  })
})

describe('KCandleChart：成交量疊圖', () => {
  const DOWN_TREND = new KCandleTrendVo('down', new LocalizedTextVo('下跌', 'Down'), 'danger')
  const FLAT_TREND = new KCandleTrendVo('flat', new LocalizedTextVo('平盤', 'Flat'), 'neutral')

  it('每一根一根量柱，漲（含平盤）用淡漲色、跌用淡跌色，疊在底部自己的軸上', async () => {
    await mountChart(chartDto([
      kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND),
      kCandleDto('2026-09-02T10:05:00.000Z', '90', DOWN_TREND),
      kCandleDto('2026-09-02T10:10:00.000Z', '100', FLAT_TREND),
    ]))

    expect(chartLibrary.chartApi.addSeries).toHaveBeenCalledWith('HistogramSeries', expect.objectContaining({ priceScaleId: 'volume', visible: true }))
    expect(chartLibrary.priceScale.applyOptions).toHaveBeenCalledWith({ scaleMargins: { top: 0.8, bottom: 0 } })
    expect(chartLibrary.histogramSeries.setData.mock.lastCall?.[0].map((row: { value: number, color: string }) => [row.value, row.color]))
      .toEqual([[1, '--color-chart-workspace-volume-up'], [1, '--color-chart-workspace-volume-down'], [1, '--color-chart-workspace-volume-up']])
  })

  it('收起來就把那一條藏起來，再打開就回來；K 線不重畫', async () => {
    const wrapper = await mountChart(chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)]))
    chartLibrary.candlestickSeries.setData.mockClear()

    await wrapper.setProps({ showsVolume: false })
    expect(chartLibrary.histogramSeries.applyOptions).toHaveBeenLastCalledWith({ visible: false })

    await wrapper.setProps({ showsVolume: true })
    expect(chartLibrary.histogramSeries.applyOptions).toHaveBeenLastCalledWith({ visible: true })
    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
  })

  it('換畫法時成交量那一條不被換掉', async () => {
    const wrapper = await mountChart(chartDto([kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)]))

    await wrapper.setProps({ drawing: 'line' })

    expect(chartLibrary.chartApi.removeSeries).not.toHaveBeenCalledWith(chartLibrary.histogramSeries)
  })
})

describe('KCandleChart：換一批時挑最不會讓畫面動的畫法', () => {
  const TEN = kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND)
  const TEN_FIVE = kCandleDto('2026-09-02T10:05:00.000Z', '120', UP_TREND)
  const TEN_TEN = kCandleDto('2026-09-02T10:10:00.000Z', '130', UP_TREND)

  function chartDtoOf(kCandles: KCandleDto[], symbol = 'BTCUSDT'): KCandleChartDto {
    return new KCandleChartDto(
      symbol,
      new AggregationIntervalVo('5m', new LocalizedTextVo('五分鐘', '5 minutes'), 5),
      VISIBLE_START_TIME, VISIBLE_END_TIME, kCandles, DEFAULT_AGGREGATION_INTERVAL_CHOICE)
  }

  async function mountAndForget(chart: KCandleChartDto) {
    const wrapper = await mountChart(chart)
    chartLibrary.candlestickSeries.setData.mockClear()
    chartLibrary.timeScale.setVisibleLogicalRange.mockClear()

    return wrapper
  }

  it('還在走的那一根價格變了：只更新那一根，其他不重畫，畫面位置不動', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN, TEN_FIVE]))

    await wrapper.setProps({ chart: chartDtoOf([TEN, kCandleDto('2026-09-02T10:05:00.000Z', '125', UP_TREND)]) })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
    expect(chartLibrary.candlestickSeries.update).toHaveBeenCalledTimes(1)
    expect(chartLibrary.candlestickSeries.update).toHaveBeenCalledWith(expect.objectContaining({ time: 1788343500, close: 125 }))
    expect(chartLibrary.histogramSeries.update).toHaveBeenCalledTimes(1)
    expect(chartLibrary.timeScale.setVisibleLogicalRange).not.toHaveBeenCalled()
  })

  it('最新那一根收完、下一根開始：右邊多一根，其他不重畫', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN, TEN_FIVE]))

    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE, TEN_TEN]) })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
    expect(chartLibrary.candlestickSeries.update.mock.calls.map(call => call[0].time))
      .toEqual([1788343500, 1788343800])
    expect(chartLibrary.timeScale.setVisibleLogicalRange).not.toHaveBeenCalled()
  })

  it('只動最後一根的價格時，使用者正在拖的那一次照樣送得回去', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDtoOf([TEN, TEN_FIVE]))
    vi.advanceTimersByTime(300)

    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('pointerdown'))
    await wrapper.setProps({ chart: chartDtoOf([TEN, kCandleDto('2026-09-02T10:05:00.000Z', '125', UP_TREND)]) })
    chartLibrary.reportRange({ from: 1788343200, to: 1788343500 })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toHaveLength(1)
  })

  it('根數沒變、但前面幾根被換了（右邊接上一段帶回後端的版本）：整批重畫', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN, TEN_FIVE]))

    await wrapper.setProps({ chart: chartDtoOf([kCandleDto('2026-09-02T10:00:00.000Z', '111', UP_TREND), TEN_FIVE]) })

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
    expect(chartLibrary.candlestickSeries.update).not.toHaveBeenCalled()
  })

  it('前面幾根換了物件、畫出來卻一模一樣（即時更新重組了整批）：仍然只更新最後一根', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN, TEN_FIVE]))

    await wrapper.setProps({ chart: chartDtoOf([
      kCandleDto('2026-09-02T10:00:00.000Z', '110', UP_TREND), kCandleDto('2026-09-02T10:05:00.000Z', '125', UP_TREND),
    ]) })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
    expect(chartLibrary.candlestickSeries.update).toHaveBeenCalledTimes(1)
  })

  it('手還按著時接上一段回來重畫：放手的那一段照樣送得回去', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDtoOf([TEN_FIVE, TEN_TEN]))
    vi.advanceTimersByTime(300)

    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('pointerdown'))
    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE, TEN_TEN]) })
    chartLibrary.reportRange({ from: 1788343200, to: 1788343800 })
    window.dispatchEvent(new Event('pointerup'))
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toHaveLength(1)
  })

  it('放手之後圖自己重畫的那一下，不算使用者拖曳', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDtoOf([TEN_FIVE, TEN_TEN]))
    vi.advanceTimersByTime(300)
    wrapper.get('[data-testid="k-candle-chart-canvas"]').element.dispatchEvent(new Event('pointerdown'))
    window.dispatchEvent(new Event('pointerup'))

    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE, TEN_TEN]) })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toBeUndefined()
  })

  it('左邊接上了兩根：整批重畫，再把看的那一段往右平移兩根，看的那幾根還在原處', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN_FIVE, TEN_TEN]))
    chartLibrary.showLogicalRange({ from: 0.5, to: 1.5 })

    await wrapper.setProps({ chart: chartDtoOf([
      kCandleDto('2026-09-02T09:55:00.000Z', '100', UP_TREND), TEN, TEN_FIVE, TEN_TEN,
    ]) })

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
    expect(chartLibrary.timeScale.setVisibleLogicalRange).toHaveBeenCalledTimes(1)
    expect(chartLibrary.timeScale.setVisibleLogicalRange).toHaveBeenCalledWith({ from: 2.5, to: 3.5 })
  })

  it('左邊接上了幾根而函式庫說不出正在看哪幾根時，只重畫、不平移', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN_FIVE, TEN_TEN]))
    chartLibrary.timeScale.getVisibleLogicalRange.mockReturnValueOnce(null)

    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE, TEN_TEN]) })

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
    expect(chartLibrary.timeScale.setVisibleLogicalRange).not.toHaveBeenCalled()
  })

  it('左邊接上之後圖自己移的那一下不算使用者拖曳', async () => {
    vi.useFakeTimers()
    const wrapper = await mountChart(chartDtoOf([TEN_FIVE, TEN_TEN]))
    vi.advanceTimersByTime(300)
    chartLibrary.showLogicalRange({ from: 0.5, to: 1.5 })

    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE, TEN_TEN]) })
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('rangeChange')).toBeUndefined()
  })

  it('右邊接上一段：整批重畫，位置不動', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN]))

    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE, TEN_TEN]) })

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
    expect(chartLibrary.timeScale.setVisibleLogicalRange).not.toHaveBeenCalled()
  })

  it('換了一檔：整批重畫並擺到領域算的位置', async () => {
    const wrapper = await mountAndForget(chartDtoOf([TEN, TEN_FIVE]))

    await wrapper.setProps({ chart: chartDtoOf([TEN, TEN_FIVE], 'ETHUSDT') })

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
    expect(chartLibrary.timeScale.setVisibleLogicalRange).toHaveBeenCalledWith({ from: 0, to: 1.5 })
  })

  it.each([
    ['換畫法', { drawing: 'line' as const }],
    ['換時區', { timeZone: buildTimeZone('Asia/Taipei') }],
  ])('%s只重畫，不把畫面擺回去', async (_change, props) => {
    const wrapper = await mountAndForget(chartDtoOf([TEN, TEN_FIVE]))

    await wrapper.setProps(props)

    expect(chartLibrary.timeScale.setVisibleLogicalRange).not.toHaveBeenCalled()
  })
})

describe('KCandleChart 跟著即時更新時不做白工', () => {
  const NINE_FIFTY_FIVE = kCandleDto('2026-09-02T09:55:00.000Z', '105', UP_TREND)

  function liveChartOf(kCandles: KCandleDto[], liveBase: KCandleChartDto | null): KCandleChartDto {
    return new KCandleChartDto(
      'BTCUSDT', new AggregationIntervalVo('5m', new LocalizedTextVo('五分鐘', '5 minutes'), 5),
      VISIBLE_START_TIME, VISIBLE_END_TIME, kCandles, DEFAULT_AGGREGATION_INTERVAL_CHOICE,
      null, false, 0, liveBase)
  }

  it('顏色讀一次就記著：之後每一則即時更新都不再解析樣式，外觀換了才重讀', async () => {
    const readStyle = vi.fn(() => ({ getPropertyValue: (tokenName: string) => tokenName, fontSize: '12px' }))
    vi.stubGlobal('getComputedStyle', readStyle)
    const loaded = liveChartOf([A_CANDLE, ANOTHER_CANDLE], null)
    const wrapper = await mountChart(loaded, 'candlestick', 'UTC', [levelIndicator()])
    readStyle.mockClear()

    for (const close of ['121', '122', '123', '124', '125', '126', '127', '128', '129', '130']) {
      await wrapper.setProps({ chart: liveChartOf(
        [A_CANDLE, kCandleDto('2026-09-02T10:05:00.000Z', close, UP_TREND)], loaded) })
    }

    expect(chartLibrary.candlestickSeries.update).toHaveBeenCalledTimes(10)
    expect(readStyle).not.toHaveBeenCalled()

    document.documentElement.dataset.theme = 'light'
    await flushPromises()

    expect(readStyle).toHaveBeenCalled()
    delete document.documentElement.dataset.theme
  })

  it('由同一批只在尾巴長出來的：直接更新尾巴，不逐根比對前面那幾根', async () => {
    const loaded = liveChartOf([NINE_FIFTY_FIVE, A_CANDLE, ANOTHER_CANDLE], null)
    const wrapper = await mountChart(loaded)
    const growing = liveChartOf([NINE_FIFTY_FIVE, A_CANDLE, kCandleDto('2026-09-02T10:05:00.000Z', '121', UP_TREND)], loaded)
    await wrapper.setProps({ chart: growing })
    chartLibrary.candlestickSeries.setData.mockClear()
    chartLibrary.candlestickSeries.update.mockClear()
    const drawsLike = vi.spyOn(KCandleDto.prototype, 'drawsLike')

    await wrapper.setProps({ chart: liveChartOf(
      [NINE_FIFTY_FIVE, A_CANDLE, kCandleDto('2026-09-02T10:05:00.000Z', '122', UP_TREND), A_THIRD_CANDLE], loaded) })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
    expect(chartLibrary.candlestickSeries.update.mock.calls.map(call => call[0].time))
      .toEqual([1788343500, 1788343800])
    expect(drawsLike).not.toHaveBeenCalled()
  })

  it('說不出由哪一批長出來時，前面幾根一模一樣也照樣只更新尾巴', async () => {
    const wrapper = await mountChart(liveChartOf([NINE_FIFTY_FIVE, A_CANDLE, ANOTHER_CANDLE], null))
    chartLibrary.candlestickSeries.setData.mockClear()

    await wrapper.setProps({ chart: liveChartOf(
      [NINE_FIFTY_FIVE, A_CANDLE, kCandleDto('2026-09-02T10:05:00.000Z', '121', UP_TREND)], null) })

    expect(chartLibrary.candlestickSeries.setData).not.toHaveBeenCalled()
    expect(chartLibrary.candlestickSeries.update).toHaveBeenCalledTimes(1)
  })

  it('同一批被重新跟了一次、兩次各自長出來的那一根內容不同：整批重畫', async () => {
    // 兩批都說是由同一批長出來的，但尾巴前那一根不是同一個物件——不能只更新尾巴。
    const loaded = liveChartOf([NINE_FIFTY_FIVE], null)
    const wrapper = await mountChart(liveChartOf([NINE_FIFTY_FIVE, A_CANDLE, ANOTHER_CANDLE], loaded))
    chartLibrary.candlestickSeries.setData.mockClear()

    await wrapper.setProps({ chart: liveChartOf(
      [NINE_FIFTY_FIVE, kCandleDto('2026-09-02T10:00:00.000Z', '101', UP_TREND), ANOTHER_CANDLE], loaded) })

    expect(chartLibrary.candlestickSeries.setData).toHaveBeenCalledTimes(1)
  })
})

describe('KCandleChart 只重畫變了的指標線', () => {
  function closingLine(appliedIndicatorId: number, colorToken: string, values: number[]): ChartIndicatorDto {
    return new ChartIndicatorDto(appliedIndicatorId, '收盤線', [], [
      new IndicatorSeriesDto('7:收盤', '收盤', colorToken, values.map((value, index) =>
        new IndicatorPointDto(new Date(Date.parse('2026-09-02T10:00:00.000Z') + index * 300_000), value))),
    ])
  }

  /** 每一條曲線各給一個替身，才分得出動到的是哪一條。 */
  function separateLineSeries() {
    const created: { setData: ReturnType<typeof vi.fn>, applyOptions: ReturnType<typeof vi.fn> }[] = []
    chartLibrary.chartApi.addSeries.mockImplementation((definition: string) => {
      if (definition === 'LineSeries') {
        const lineSeries = { setData: vi.fn(), update: vi.fn(), applyOptions: vi.fn() }
        created.push(lineSeries)

        return lineSeries
      }

      return definition === 'HistogramSeries' ? chartLibrary.histogramSeries : chartLibrary.candlestickSeries
    })

    return created
  }

  it('同一支策略腳本套用兩次：只有點換了的那一條重交資料，換色的就地換色，移除的只收那一條', async () => {
    const created = separateLineSeries()
    const first = closingLine(7, '--color-chart-line-1', [110, 120])
    const second = closingLine(8, '--color-chart-line-2', [111, 121])
    const wrapper = await mountChart(chartDto([A_CANDLE]), 'candlestick', 'UTC', [first, second])
    const [firstSeries, secondSeries] = created
    expect(created).toHaveLength(2)
    firstSeries!.setData.mockClear()
    secondSeries!.setData.mockClear()
    chartLibrary.chartApi.addSeries.mockClear()

    // 第二支重算了；第一支只是被配色重組了一次（點還是同一串）。
    await wrapper.setProps({ indicators: [
      first.withLineColor('7:收盤', '--color-chart-line-1'), closingLine(8, '--color-chart-line-2', [112, 122])] })

    expect(firstSeries!.setData).not.toHaveBeenCalled()
    expect(secondSeries!.setData).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ indicators: [first.withLineColor('7:收盤', '--color-chart-line-3'), second] })

    expect(firstSeries!.applyOptions).toHaveBeenCalledWith({ color: '--color-chart-line-3' })
    expect(firstSeries!.setData).not.toHaveBeenCalled()

    await wrapper.setProps({ indicators: [first] })

    expect(chartLibrary.chartApi.removeSeries).toHaveBeenCalledTimes(1)
    expect(chartLibrary.chartApi.removeSeries).toHaveBeenCalledWith(secondSeries)
    expect(chartLibrary.chartApi.addSeries).not.toHaveBeenCalled()
  })

  it('外觀換了：每一條曲線都重新上色、重交資料', async () => {
    const created = separateLineSeries()
    await mountChart(chartDto([A_CANDLE]), 'candlestick', 'UTC', [
      closingLine(7, '--color-chart-line-1', [110, 120]), closingLine(8, '--color-chart-line-2', [111, 121])])
    // 先前幾則掛著的圖在外觀換了時也會重建自己的序列；只看這張圖的那兩條。
    const indicatorSeries = [...created]
    expect(indicatorSeries).toHaveLength(2)
    for (const lineSeries of indicatorSeries) {
      lineSeries.setData.mockClear()
    }

    document.documentElement.dataset.theme = 'light'
    await flushPromises()

    for (const lineSeries of indicatorSeries) {
      expect(lineSeries.setData).toHaveBeenCalledTimes(1)
      expect(lineSeries.applyOptions).toHaveBeenCalledTimes(1)
    }
    delete document.documentElement.dataset.theme
  })
})
