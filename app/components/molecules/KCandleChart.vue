<script setup lang="ts">
import { formatWallClockTickMark } from '~/utilities/chart-tick-mark-format'
import type { IChartApi, IPriceLine, ISeriesApi, MouseEventParams, SeriesType, TickMarkType, Time, UTCTimestamp } from 'lightweight-charts'
import type { ChartIndicatorDto } from '~/domain/models/dto/chart-indicator-dto'
import type { IndicatorLevelDto } from '~/domain/models/dto/indicator-level-dto'
import type { IndicatorPointDto } from '~/domain/models/dto/indicator-point-dto'
import type { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { KCandleDto } from '~/domain/models/dto/k-candle-dto'
import type { DrawnKCandleRangeVo } from '~/domain/models/vo/drawn-k-candle-range-vo'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import { formatDateTimeInTimeZone } from '~/utilities/time-zone-format'
import { useThemeChange } from '~/composables/use-theme-change'
import { ChartCoordinateSpace } from '~/utilities/chart-coordinate-space'
import type { KCandleChartDrawing } from '~/domain/models/vo/k-candle-chart-drawing-vo'
import type { PriceScaleMode } from '~/domain/models/vo/price-scale-mode-vo'
import type { ChartCursorStyleValue } from '~/domain/models/vo/chart-cursor-style-vo'

/**
 * 刻度種類的那一組列舉值。它是執行期的東西，而繪圖函式庫要掛載後才載得進來
 * （它碰得到 document），所以型別在這裡先取出來，值等載完再拿。
 */

/**
 * 分子：把一批 K 線畫出來，並把使用者拉出來的新區間送回去。
 *
 * 這是全站唯一認識繪圖函式庫的檔案。它碰得到 document（伺服器端沒有），
 * 所以在掛載後才動態載入，比照 AppCodeEditor。
 *
 * 它不判斷任何事：每根多粗、要不要重新取、取哪一段，全部在領域算好了；
 * 這裡只負責畫，以及告訴外面「使用者現在在看這一段」。
 */

/** 漲跌語氣對應到哪一個顏色 token。語氣是領域算好的，這裡只負責接到顏色上。 */
const TONE_COLOR_TOKENS: Record<'success' | 'danger' | 'neutral', string> = {
  success: '--color-chart-workspace-up',
  danger: '--color-chart-workspace-down',
  neutral: '--color-chart-workspace-text-muted',
}

/** 成交量柱的顏色：漲（含平盤）與跌各一種淡色，照 TradingView。 */
const VOLUME_UP_COLOR_TOKEN = '--color-chart-workspace-volume-up'
const VOLUME_DOWN_COLOR_TOKEN = '--color-chart-workspace-volume-down'

/** 成交量疊在圖的底部：它自己的價格軸上方留八成給 K 線。 */
const VOLUME_PRICE_SCALE_ID = 'volume'
const VOLUME_TOP_MARGIN = 0.8

/** 畫成曲線或面積時那條線的顏色。 */
const LINE_DRAWING_COLOR_TOKEN = '--color-chart-workspace-accent'
/** 面積下方的填色，上濃下淡。 */
const AREA_TOP_COLOR_TOKEN = '--color-chart-workspace-area-top'
const AREA_BOTTOM_COLOR_TOKEN = '--color-chart-workspace-area-bottom'

/**
 * 使用者拉遠拉近時，區間會連續變動好幾十次。等他停下來再說一次就好——
 * 否則每一格縮放都會問一次「要不要重新取」。
 */
const RANGE_SETTLE_MILLISECONDS = 220

/** 繪圖函式庫收發的是秒，這裡收發的是時間值。 */
function timeValueOf(time: Time): Date {
  return new Date(Number(time) * 1000)
}

/**
 * 交給繪圖函式庫的**不是**瞬間，而是選定時區的**當地時鐘讀數**。
 *
 * 它決定哪一格該標年、哪一格該標日，看的是自己收到的時間的世界標準時間年月日
 * （`weightByTime`）。餵真正的瞬間進去，分格就會落在世界標準時間的午夜與元旦上——
 * 負位移的時區還會整格標成前一天、前一年。把讀數搬進去，分格與標籤就都是當地的。
 */
function wallClockSecondsOf(instant: Date, timeZone: TimeZoneDto): UTCTimestamp {
  return (timeZone.toWallClock(instant).getTime() / 1000) as UTCTimestamp
}

const {
  chart = null,
  drawing = 'candlestick',
  drawnRange = null,
  timeZone,
  indicators = [],
  priceScaleMode = 'normal',
  autoScale = true,
  cursorStyle = 'cross',
  showsVolume = true,
} = defineProps<{
  chart?: KCandleChartDto | null
  drawing?: KCandleChartDrawing
  /**
   * 圖上要從第幾根畫到第幾根，領域算好的。
   *
   * **它刻意不是兩個時刻。** 右端可以超過最後一根，超出的那一段就是右側留白；
   * 而時刻表達不出那一段——那裡沒有 K 線，也就沒有時間指得到它。
   * 留多少、什麼時候不留，全部在領域決定完了，這裡只負責把它交給繪圖函式庫。
   *
   * 一根都沒有時是 `null`：那樣的圖談不上要從第幾根畫到第幾根。
   */
  drawnRange?: DrawnKCandleRangeVo | null
  /** 時間軸與十字準星用哪一個時區說。 */
  timeZone: TimeZoneDto
  /**
   * 已經算好、該疊在這張圖上的指標。
   *
   * 每一條線的位置、顏色與標籤都已經在領域裡決定完了，所以這裡沒有一個判斷：
   * 水平線與曲線各跑一個迴圈，各對應繪圖函式庫的一個呼叫。
   * 一旦這個檔案裡出現「這是一個數字還是一串」之類的 if，就是把業務規則搬錯地方了。
   */
  indicators?: readonly ChartIndicatorDto[]
  /** 價格軸怎麼標。 */
  priceScaleMode?: PriceScaleMode
  /** 價格軸是不是自己跟著看得到的那幾根縮放。使用者拖過價格軸之後就不是了。 */
  autoScale?: boolean
  /** 沒選繪圖工具時滑鼠在圖上的樣子：箭頭與點不畫十字線的兩條線。 */
  cursorStyle?: ChartCursorStyleValue
  /** 底部疊不疊成交量柱。 */
  showsVolume?: boolean
}>()

const emit = defineEmits<{
  rangeChange: [{ startTime: Date, endTime: Date }]
  /** 十字線所在的第幾根；離開圖時是 `null`。圖例據此說那一根。 */
  crosshairMove: [logicalIndex: number | null]
  /** 最新那一根看不看得到。看不到時畫面給一顆「跳到最新」。 */
  latestVisibilityChange: [visible: boolean]
  /** 使用者拖了價格軸（自動縮放關了）或雙擊它（又開了）。 */
  autoScaleChange: [autoScale: boolean]
}>()

const chartHost = ref<HTMLElement | null>(null)
const chartApi = shallowRef<IChartApi | null>(null)
const seriesApi = shallowRef<ISeriesApi<SeriesType> | null>(null)
/** 成交量那一條。它不隨畫法換掉——換的是 K 線怎麼畫，不是量。 */
const volumeSeriesApi = shallowRef<ISeriesApi<'Histogram'> | null>(null)
/** 交給疊在上面那一層（繪圖）的座標換算；函式庫載完才有。 */
const coordinateSpace = shallowRef<ChartCoordinateSpace | null>(null)
/** 上一次說出去的「看不看得到最新那一根」，只在它變了的時候再說一次。 */
let latestVisible: boolean | null = null
const createSeriesFor = shallowRef<((drawing: KCandleChartDrawing) => void) | null>(null)

// 指標畫在圖上的東西，記著才收得掉：繪圖函式庫沒有「清掉全部指標」這種呼叫，
// 得逐一交回它給的把手。少收一次，上一批指標就會留在圖上與新的疊在一起。
//
// 以「哪一次套用的哪一條線」為鍵（同一支策略腳本可以套用兩次，所以要帶套用的編號），
// 連同畫上去時的樣子一起記著：下一批來時只動真的變了的那幾條。
// 一般的 const：它們是畫布上的把手，不是畫面要追蹤的狀態。
const indicatorPriceLines = new Map<string, { handle: IPriceLine, level: IndicatorLevelDto, color: string }>()
const indicatorSeriesApis = new Map<string, {
  handle: ISeriesApi<'Line'>
  points: readonly IndicatorPointDto[]
  color: string
}>()
/** 讀過的顏色，以 token 為鍵。外觀換了就清空（見 paintWithCurrentTheme）。 */
const cachedColors = new Map<string, string>()
const addLineSeries = shallowRef<((color: string) => ISeriesApi<'Line'>) | null>(null)
const applyTimeZoneFormatting = shallowRef<(() => void) | null>(null)
const applyPriceScale = shallowRef<(() => void) | null>(null)
const releaseGestureListeners = shallowRef<(() => void) | null>(null)
let rangeSettleTimer: ReturnType<typeof setTimeout> | null = null
/**
 * 上一次區間變動是不是圖自己造成的。
 *
 * 繪圖函式庫對**任何**區間變動都會通知，包含 `setData` 與我們自己發出的
 * `setVisibleRange`。把那些當成使用者拖曳的後果是：剛按下的快捷區間會自己失去反白，
 * 而且回報的區間會被對齊到真實資料上——資料稀疏時，回報的那一段會比使用者要的短，
 * 於是又去取了一次它剛剛才畫完的東西。
 */
let selfIssuedRangeChange = false
/**
 * 使用者的手（滑鼠或手指）是不是還按在圖上。
 *
 * 按著的時候圖自己重畫（接上一段回來、右邊多一根）也不立「是圖自己動的」標記：
 * 那之後一定還有他的拖動事件，而他放手的那一段必須送得出去——立了標記就會被吞掉，
 * 他得再按一次才會接上下一段。
 */
let pointerHeld = false

/**
 * 顏色一律從 token 展開出來的 CSS 變數讀，不在這裡寫死色碼——
 * 繪圖函式庫吃的是實際的顏色字串，而 token 是那些字串唯一的來源。
 *
 * 讀一次就記著：解析樣式不便宜，而即時更新每一則都要上色，外觀卻很少換。
 */
function readColor(host: HTMLElement, tokenName: string): string {
  const cached = cachedColors.get(tokenName)
  if (cached !== undefined) {
    return cached
  }

  const color = getComputedStyle(host).getPropertyValue(tokenName).trim()
  cachedColors.set(tokenName, color)

  return color
}

/**
 * 圖上那些刻度標籤要多大。
 *
 * 繪圖函式庫自己吃的是 px，所以它不會跟著介面的縮放走——不告訴它的話，
 * 整個介面放大之後，只有時間軸與價格軸的數字還留在原本的大小。
 * 這裡讀容器實際算出來的字級（它繼承自 body，也就是跟著根字級縮放的那一個），
 * 於是圖上的字與畫面上的字永遠一樣大。
 */
function readFontSize(host: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(host).fontSize)
}

/**
 * 把幾根 K 線換成繪圖函式庫吃的那幾列：主序列一列、成交量一列。
 *
 * 精確小數只在真的要畫的這一刻才變成一般數值——繪圖函式庫只吃得下一般數值。
 * 顏色一次讀完：它們在同一批 K 線之間不會變，放在迴圈裡就是對同一個元素做幾百次樣式解析。
 */
function rowsOf(host: HTMLElement, kCandles: KCandleDto[]) {
  const toneColors = {
    success: readColor(host, TONE_COLOR_TOKENS.success),
    danger: readColor(host, TONE_COLOR_TOKENS.danger),
    neutral: readColor(host, TONE_COLOR_TOKENS.neutral),
  }
  const volumeColors = { up: readColor(host, VOLUME_UP_COLOR_TOKEN), down: readColor(host, VOLUME_DOWN_COLOR_TOKEN) }

  return kCandles.map((kCandle) => {
    const time = wallClockSecondsOf(kCandle.openTime, timeZone)
    const toneColor = toneColors[kCandle.trend.tone]
    const volume = {
      time,
      value: kCandle.volume.toNumber(),
      color: kCandle.trend.tone === 'danger' ? volumeColors.down : volumeColors.up,
    }

    if (drawing === 'line' || drawing === 'area') {
      return { kCandle: { time, value: kCandle.close.toNumber() }, volume }
    }

    const ohlc = {
      time,
      open: kCandle.open.toNumber(),
      high: kCandle.high.toNumber(),
      low: kCandle.low.toNumber(),
      close: kCandle.close.toNumber(),
      color: toneColor,
    }

    return {
      kCandle: drawing === 'bar' ? ohlc : { ...ohlc, borderColor: toneColor, wickColor: toneColor },
      volume,
    }
  })
}

/**
 * 整批重畫手上這一批，**畫面位置不動**。
 *
 * 換畫法、換時區、換外觀都走這裡：看的還是同一批的同一段，序位一根都沒變，
 * 所以不必也不該把畫面擺回任何地方。要擺位置的那幾種（換一批、跳過去）另外擺。
 */
function redrawKCandles() {
  const series = seriesApi.value
  const host = chartHost.value
  // 資料在繪圖函式庫載完之前就換了一批：還沒有東西可以畫，等載完那一刻自己會畫。
  if (series === null || host === null) {
    return
  }

  // setData 自己也會讓函式庫回頭說一次「區間變了」——那不是使用者的動作。
  if (!pointerHeld) {
    selfIssuedRangeChange = true
  }
  const rows = rowsOf(host, chart === null ? [] : chart.kCandles)
  series.setData(rows.map(row => row.kCandle))
  volumeSeriesApi.value?.setData(rows.map(row => row.volume))
  drawIndicators()
  reportLatestVisibility()
}

/**
 * 換了一批要畫的 K 線：照它跟上一批是什麼關係，挑最不會讓畫面動的那一種畫法。
 *
 * - **換了一張圖**（第一次、換標的、換粗細）：整批重畫並擺到領域算的位置。
 * - **同一批只動了最後一根、或右邊多一根**（即時更新）：只更新那一兩根——
 *   整批重畫一次幾百根，拖到一半就會頓一下。
 * - **左邊接上了幾根**（往左接上一段）：整批重畫，再把看的那一段往右平移同樣的根數，
 *   看的那幾根因此還在原本的位置上。
 * - 其他（右邊接上一段、手上這批換了內容）：整批重畫，位置不動。
 */
function drawChartChange(nextChart: KCandleChartDto | null, previousChart: KCandleChartDto | null) {
  const series = seriesApi.value
  const host = chartHost.value
  if (series === null || host === null) {
    return
  }

  if (nextChart === null || previousChart === null
    || !nextChart.belongsTo(previousChart.symbol, previousChart.aggregationIntervalChoice)) {
    redrawKCandles()
    applyDrawnRange()

    return
  }

  const previousKCandles = previousChart.kCandles
  const nextKCandles = nextChart.kCandles
  const lastPreviousIndex = previousKCandles.length - 1
  const grownBy = nextKCandles.length - previousKCandles.length
  const tailLinesUp = lastPreviousIndex >= 0
    && (grownBy === 0 || grownBy === 1)
    && nextKCandles[lastPreviousIndex]?.openTime.getTime() === previousKCandles[lastPreviousIndex]?.openTime.getTime()
  // 兩批都是由同一批取回來的圖只在尾巴長出來的，而且尾巴前面那一根還是同一個物件：
  // 前面每一根就都是同一個物件，不必逐根比。後一個條件擋的是「同一批又被重新跟了一次」——
  // 那時兩條跟盤各自長出來的幾根，起始時刻相同、內容卻不同。
  const sharesTheLivePrefix = nextChart.liveBase !== null
    && (nextChart.liveBase === previousChart || nextChart.liveBase === previousChart.liveBase)
    && (lastPreviousIndex === 0 || nextKCandles[lastPreviousIndex - 1] === previousKCandles[lastPreviousIndex - 1])
  // 否則「只動了尾巴」要連前面每一根都畫得一模一樣才算：只比根數與頭尾時刻，
  // 接上右邊那一段時被後端改過的那幾根就畫不出來。同一個物件就不必逐欄比。
  const drawsTheSamePrefix = () => {
    for (let index = 0; index < lastPreviousIndex; index += 1) {
      const kCandle = previousKCandles[index]!
      const nextKCandle = nextKCandles[index]
      if (nextKCandle === undefined || (nextKCandle !== kCandle && !nextKCandle.drawsLike(kCandle))) {
        return false
      }
    }

    return true
  }
  const onlyTheTailChanged = tailLinesUp && (sharesTheLivePrefix || drawsTheSamePrefix())

  if (onlyTheTailChanged) {
    // 右邊多一根時，看得到最新那一根的圖會自己往右挪一格——那不是使用者的動作。
    // 只動那一根的價格時區間不變、函式庫不會回頭說話，所以不立標記：
    // 立了，正在拖的那一次放手時就會被當成圖自己動的而被吞掉。
    if (grownBy === 1 && !pointerHeld) {
      selfIssuedRangeChange = true
    }

    // 從上一批的最後一根開始更新：它可能剛收完（最後一次的價格），右邊那一根可能剛開始。
    for (const row of rowsOf(host, nextKCandles.slice(lastPreviousIndex))) {
      series.update(row.kCandle)
      volumeSeriesApi.value?.update(row.volume)
    }
    reportLatestVisibility()

    return
  }

  const previousFirstOpenTime = previousKCandles[0]?.openTime.getTime()
  const prependedCount = nextKCandles.findIndex(
    kCandle => kCandle.openTime.getTime() === previousFirstOpenTime)
  const visibleLogicalRange = chartApi.value?.timeScale().getVisibleLogicalRange() ?? null

  redrawKCandles()

  if (prependedCount > 0 && visibleLogicalRange !== null) {
    chartApi.value?.timeScale().setVisibleLogicalRange({
      from: visibleLogicalRange.from + prependedCount,
      to: visibleLogicalRange.to + prependedCount,
    })
  }
}

/**
 * 最新那一根看不看得到：看得到的最右邊那一格不早於最後一根。
 * 只在它變了的時候說一次——拖動途中每一格都說，畫面會被同一句話淹沒。
 */
function reportLatestVisibility() {
  const range = chartApi.value?.timeScale().getVisibleLogicalRange() ?? null
  const lastIndex = (chart?.kCandles.length ?? 0) - 1
  const visible = range === null || lastIndex < 0 || range.to >= lastIndex

  if (visible !== latestVisible) {
    latestVisible = visible
    emit('latestVisibilityChange', visible)
  }
}

/**
 * 把已經算好的指標疊上去：每條水平線一條價格線，每條曲線一個線圖。
 *
 * **只動變了的那幾條。** 套用、移除、換色、算完一支，每一次都會交來整批；
 * 全部收掉再重畫，等於每一次都把每一條曲線的幾百個點重交一遍。所以照鍵比對：
 * 不見了的收掉、新來的畫上、顏色換了的就地換色、點換了的就地換點，其餘不碰。
 *
 * 「沒變」不能看指標那一份是不是同一個物件——配色每一輪都會把每一條線重組一次。
 * 看的是點是不是同一串（重算才會換）、值與名稱、以及實際的顏色。
 *
 * `forceRedraw` 給換外觀與換時區用：那時每一條線抄進畫布的顏色或時間都舊了。
 */
function drawIndicators(forceRedraw = false) {
  const host = chartHost.value
  const priceLineHost = seriesApi.value
  const addSeriesForLine = addLineSeries.value
  // 三者在同一個掛載流程裡一起備妥，所以這是同一道門：函式庫還沒載完（或已經收掉）時，
  // 沒有東西可以畫。等載完那一刻自己會畫。
  if (host === null || priceLineHost === null || addSeriesForLine === null) {
    return
  }

  const pointsOf = (points: readonly IndicatorPointDto[]) => points.map(point => ({
    time: wallClockSecondsOf(point.openTime, timeZone),
    value: point.value,
  }))
  const drawnLevelKeys = new Set<string>()
  const drawnSeriesKeys = new Set<string>()

  for (const indicator of indicators) {
    for (const level of indicator.levels) {
      const key = `${indicator.appliedIndicatorId}:${level.lineKey}`
      const color = readColor(host, level.colorToken)
      const drawn = indicatorPriceLines.get(key)
      drawnLevelKeys.add(key)
      if (!forceRedraw && drawn !== undefined && drawn.color === color
        && drawn.level.value === level.value && drawn.level.indicatorName === level.indicatorName) {
        continue
      }

      if (drawn !== undefined) {
        priceLineHost.removePriceLine(drawn.handle)
      }
      indicatorPriceLines.set(key, {
        handle: priceLineHost.createPriceLine({
          price: level.value,
          color,
          lineWidth: 2,
          title: level.indicatorName,
        }),
        level,
        color,
      })
    }

    for (const indicatorSeries of indicator.series) {
      const key = `${indicator.appliedIndicatorId}:${indicatorSeries.lineKey}`
      const color = readColor(host, indicatorSeries.colorToken)
      const drawn = indicatorSeriesApis.get(key)
      drawnSeriesKeys.add(key)
      if (drawn === undefined) {
        const addedSeries = addSeriesForLine(color)
        addedSeries.setData(pointsOf(indicatorSeries.points))
        indicatorSeriesApis.set(key, { handle: addedSeries, points: indicatorSeries.points, color })
        continue
      }

      if (forceRedraw || drawn.color !== color) {
        drawn.handle.applyOptions({ color })
      }
      if (forceRedraw || drawn.points !== indicatorSeries.points) {
        drawn.handle.setData(pointsOf(indicatorSeries.points))
      }
      indicatorSeriesApis.set(key, { handle: drawn.handle, points: indicatorSeries.points, color })
    }
  }

  for (const [key, drawn] of indicatorPriceLines) {
    if (!drawnLevelKeys.has(key)) {
      priceLineHost.removePriceLine(drawn.handle)
      indicatorPriceLines.delete(key)
    }
  }
  for (const [key, drawn] of indicatorSeriesApis) {
    if (!drawnSeriesKeys.has(key)) {
      chartApi.value?.removeSeries(drawn.handle)
      indicatorSeriesApis.delete(key)
    }
  }
}

/**
 * 把看的位置擺到領域算好的那幾根上。
 *
 * 這件事必須與「換一批資料」分開，因為它會單獨發生：使用者按下快捷區間、
 * 或跳到最新時，資料可能完全不必換（手上那批就夠了），但位置一定要動。
 * 反過來，**使用者自己拖動縮放之後它不會發生**——外面不會為那一次給新的一段。
 *
 * **以序位擺位，不以時刻。** 繪圖函式庫拿時刻定位時會把落在資料之外的那一端
 * 往內收回最後一根身上（它明說自己無法外推），於是最新那一根永遠貼著右緣——
 * 那正是這一刀要解決的事。序位沒有這個限制：只有二百八十八根的圖上，
 * 「畫到第三百根」是合法的，多出來的就是留白。
 */
function applyDrawnRange() {
  // 圖自己換位置也會回頭說一次「正在看的區間變了」，那不是使用者的動作。
  // setData 與這一次擺位發出的事件會被下面的等待時間併成同一次，
  // 所以標記一次就夠——真正的手勢會在事件之前先把這個標記清掉。
  //
  // **它必須立在下面那道門之前。** 剛才那次 `setData` 自己就會讓函式庫回頭說一次，
  // 而且沒有位置可擺不代表沒有東西動過——一根都沒有的圖等到市場先動起來時，
  // 第一批資料就是這樣進來的。漏掉這一次，畫面會把自己畫的第一批當成使用者拖曳，
  // 送回一段兩端相同的區間（只有一根時函式庫就是這樣回報的），
  // 於是快捷區間失去反白，還去取了一段寬度為零的行情。
  selfIssuedRangeChange = true

  // 一根都沒有：沒有位置可擺。等有資料的那一刻自己會擺。
  if (drawnRange === null) {
    return
  }

  chartApi.value?.timeScale().setVisibleLogicalRange({
    from: drawnRange.from,
    to: drawnRange.to,
  })
}

onMounted(async () => {
  const {
    createChart, CandlestickSeries, BarSeries, LineSeries, AreaSeries, HistogramSeries, TickMarkType, CrosshairMode, PriceScaleMode: LibraryPriceScaleMode,
  } = await import('lightweight-charts')

  // 函式庫還沒載完，使用者就離開了這個畫面：沒有容器可以畫，就不要建立圖表。
  if (chartHost.value === null) {
    return
  }

  const host = chartHost.value
  const createdChart = createChart(host, {
    autoSize: true,
    layout: {
      fontSize: readFontSize(host),
      // 圖上不擺繪圖函式庫的商標。它的授權要求的是保留 NOTICE 與一個連結，
      // 而這個操作台只在本機跑、沒有對外的頁面可以放那個連結；
      // 函式庫本身也為此留了這個開關（預設為開）。
      attributionLogo: false,
    },
    timeScale: { timeVisible: true, secondsVisible: false },
    // TradingView 的十字線：跟著滑鼠走，不吸到收盤價上。
    crosshair: { mode: CrosshairMode.Normal },
  })

  chartApi.value = createdChart
  coordinateSpace.value = new ChartCoordinateSpace(createdChart, () => seriesApi.value)

  const priceScaleModes: Record<PriceScaleMode, number> = {
    normal: LibraryPriceScaleMode.Normal,
    percentage: LibraryPriceScaleMode.Percentage,
    logarithmic: LibraryPriceScaleMode.Logarithmic,
  }
  applyPriceScale.value = () => createdChart.priceScale('right').applyOptions({
    mode: priceScaleModes[priceScaleMode],
    autoScale,
  })
  applyPriceScale.value()
  // 底色、格線、軸上的字：全部照目前的外觀讀一次。外觀換了之後再讀一次（見 paintWithCurrentTheme）。
  paintChartFrame()

  // 時間的說法與其他選項分開套用：它會跟著使用者換時區再套一次，
  // 而 applyOptions 是合併的，因此這裡只講時間怎麼寫，不必重覆其他設定。
  // 送進去的既然是當地時鐘讀數，標籤就照世界標準時間讀出來——那正是當地的說法。
  const readWallClock = (time: Time) => formatDateTimeInTimeZone(timeValueOf(time), 'UTC')
  applyTimeZoneFormatting.value = () => createdChart.applyOptions({
    localization: { timeFormatter: (time: Time) => readWallClock(time) },
    timeScale: {
      tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) => formatWallClockTickMark(
        time, tickMarkType, TickMarkType),
    },
  })
  applyTimeZoneFormatting.value()

  // 指標的曲線與 K 線的曲線用的是同一種序列，只差在顏色由指標帶進來。
  volumeSeriesApi.value = createdChart.addSeries(HistogramSeries, {
    priceScaleId: VOLUME_PRICE_SCALE_ID,
    priceFormat: { type: 'volume' },
    lastValueVisible: false,
    priceLineVisible: false,
    visible: showsVolume,
  })
  createdChart.priceScale(VOLUME_PRICE_SCALE_ID).applyOptions({ scaleMargins: { top: VOLUME_TOP_MARGIN, bottom: 0 } })

  addLineSeries.value = (color: string) => createdChart.addSeries(
    LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false })

  createSeriesFor.value = (nextDrawing: KCandleChartDrawing) => {
    if (seriesApi.value !== null) {
      // 主序列被換掉時，掛在它身上的價格線也跟著沒了——把手留著只會在下次收掉時對空氣操作。
      // 忘掉它們，接下來那一次重畫會在新的主序列上重新掛回去。
      indicatorPriceLines.clear()
      createdChart.removeSeries(seriesApi.value)
    }

    const lineColor = readColor(host, LINE_DRAWING_COLOR_TOKEN)
    const seriesFor: Record<KCandleChartDrawing, () => ISeriesApi<SeriesType>> = {
      candlestick: () => createdChart.addSeries(CandlestickSeries),
      bar: () => createdChart.addSeries(BarSeries, { thinBars: false }),
      line: () => createdChart.addSeries(LineSeries, { color: lineColor, lineWidth: 2 }),
      area: () => createdChart.addSeries(AreaSeries, {
        lineColor,
        lineWidth: 2,
        topColor: readColor(host, AREA_TOP_COLOR_TOKEN),
        bottomColor: readColor(host, AREA_BOTTOM_COLOR_TOKEN),
      }),
    }
    seriesApi.value = seriesFor[nextDrawing]()
  }

  // 十字線所在的第幾根：圖例跟著它說那一根的開高低收。離開圖時說 null。
  createdChart.subscribeCrosshairMove((param: MouseEventParams) => {
    emit('crosshairMove', param.point === undefined || param.logical === undefined
      ? null
      : Math.round(param.logical))
  })
  createdChart.timeScale().subscribeVisibleLogicalRangeChange(reportLatestVisibility)

  // 真正的手勢一定發生在它造成的區間事件之前，所以在這裡清掉標記，
  // 就不會有「上一次繪製沒有觸發事件、標記卡著」而吃掉使用者下一次拖曳的情況。
  const markUserGesture = () => {
    selfIssuedRangeChange = false
  }
  const holdPointer = () => {
    markUserGesture()
    pointerHeld = true
  }
  const releasePointer = () => {
    pointerHeld = false
  }
  // 拖價格軸會關掉自動縮放、雙擊它會再打開——函式庫不為這兩件事發通知，
  // 所以在手勢結束時問它一次，與外面記著的不一樣才說出去。
  const reportAutoScale = () => {
    const current = createdChart.priceScale('right').options().autoScale
    if (current !== autoScale) {
      emit('autoScaleChange', current)
    }
  }
  host.addEventListener('wheel', markUserGesture, { passive: true })
  host.addEventListener('pointerdown', holdPointer)
  host.addEventListener('touchstart', holdPointer, { passive: true })
  host.addEventListener('pointerup', reportAutoScale)
  host.addEventListener('dblclick', reportAutoScale)
  // 放手可能發生在圖外（拖出邊界才放開），所以聽整個視窗。
  window.addEventListener('pointerup', releasePointer)
  window.addEventListener('pointercancel', releasePointer)
  window.addEventListener('touchend', releasePointer)
  releaseGestureListeners.value = () => {
    host.removeEventListener('wheel', markUserGesture)
    host.removeEventListener('pointerdown', holdPointer)
    host.removeEventListener('touchstart', holdPointer)
    host.removeEventListener('pointerup', reportAutoScale)
    host.removeEventListener('dblclick', reportAutoScale)
    window.removeEventListener('pointerup', releasePointer)
    window.removeEventListener('pointercancel', releasePointer)
    window.removeEventListener('touchend', releasePointer)
  }

  // 先接上通知再畫第一次，這樣連第一次繪製自己造成的區間變動也走得到抑制邏輯。
  createdChart.timeScale().subscribeVisibleTimeRangeChange((range: { from: Time, to: Time } | null) => {
    if (range === null) {
      return
    }

    if (rangeSettleTimer !== null) {
      clearTimeout(rangeSettleTimer)
    }

    rangeSettleTimer = setTimeout(() => {
      if (selfIssuedRangeChange) {
        selfIssuedRangeChange = false
        return
      }

      // 圖上那一段是當地時鐘讀數，外面要的是瞬間。
      //
      // **回報的永遠是他看得到 K 線的那一段，右側留白不算在內**——繪圖函式庫
      // 回報的區間一律夾在第一根與最後一根之間。這一點必須維持：把留白也回報出去，
      // 下一次擺位會在它上面再加一成，於是畫面每動一次就多長一成，
      // 十次之後是兩倍半，而且它會順便觸發一次重新取資料。
      emit('rangeChange', {
        startTime: timeZone.fromWallClock(timeValueOf(range.from)),
        endTime: timeZone.fromWallClock(timeValueOf(range.to)),
      })
    }, RANGE_SETTLE_MILLISECONDS)
  })

  createSeriesFor.value(drawing)
  redrawKCandles()
  applyDrawnRange()
})

watch(() => chart, drawChartChange)

// 套用了一支、移除了一支、或換了某條線的顏色：K 線一根都沒變，只要重畫指標。
watch(() => indicators, () => drawIndicators())

// 外面要求擺到某一段（按快捷區間、跳到最新、換一批）時，只需要移動位置。
watch(() => drawnRange, applyDrawnRange)

// 換時區只是換一種說法：看的還是同一段、同一批資料，但交給繪圖函式庫的讀數整批換了一種寫法，
// 所以連資料帶位置一起重講一次——不會因此回頭去取任何東西。
watch(() => timeZone, () => {
  applyTimeZoneFormatting.value?.()
  redrawKCandles()
  drawIndicators(true)
})

// 價格軸怎麼標、要不要自動縮放：只是換軸的說法，不重新取、不重畫 K 線。
watch(() => [priceScaleMode, autoScale], () => applyPriceScale.value?.())

// 箭頭與點兩種游標不畫十字線的兩條線（點由疊在上面那一層畫）。
watch(() => cursorStyle, paintChartFrame)

// 收起或顯示成交量：只是那一條看不看得到，資料不動。
watch(() => showsVolume, visible => volumeSeriesApi.value?.applyOptions({ visible }))

// 換畫法只是換一種畫，看的還是同一段、同一批資料，所以不重新取，只重畫。
watch(() => drawing, (nextDrawing) => {
  createSeriesFor.value?.(nextDrawing)
  redrawKCandles()
})

/**
 * 圖框本身的顏色：底色、格線、軸線、軸上的字。
 *
 * 它們與 K 線分開上色，因為 K 線每畫一批就上一次色（見 rowsOf），
 * 圖框卻只在建立時與外觀換掉時才需要上色。
 */
function paintChartFrame() {
  const host = chartHost.value
  if (host === null || chartApi.value === null) {
    return
  }

  const gridColor = readColor(host, '--color-chart-workspace-grid')
  const borderColor = readColor(host, '--color-chart-workspace-seam')
  const crosshairLine = {
    color: readColor(host, '--color-chart-workspace-crosshair'),
    labelBackgroundColor: readColor(host, '--color-chart-workspace-crosshair-label'),
    visible: cursorStyle === 'cross',
  }
  chartApi.value.applyOptions({
    layout: {
      background: { color: readColor(host, '--color-chart-workspace-surface') },
      textColor: readColor(host, '--color-chart-workspace-text'),
    },
    grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
    crosshair: { vertLine: crosshairLine, horzLine: { ...crosshairLine, visible: cursorStyle === 'cross' } },
    rightPriceScale: { borderColor },
    timeScale: { borderColor },
  })
}

/**
 * 外觀換了：畫布上抄進去的每一個顏色都是舊的那一組，全部重讀一次。
 *
 * 記著的顏色先全部丟掉。K 線連資料一起重畫——它們的顏色是逐根交給函式庫的，
 * 沒有一個「換色」的呼叫可以只換顏色；指標每一條都重畫一次。
 * 資料一根都沒變，所以不會回頭去取任何東西。
 */
function paintWithCurrentTheme() {
  cachedColors.clear()
  paintChartFrame()

  const host = chartHost.value
  // 曲線與面積的顏色是建序列時抄進去的；換外觀時整條重建一次最不會漏。
  if (host !== null && (drawing === 'line' || drawing === 'area')) {
    createSeriesFor.value?.(drawing)
  }

  redrawKCandles()
  drawIndicators(true)
}

useThemeChange(paintWithCurrentTheme)

onBeforeUnmount(() => {
  if (rangeSettleTimer !== null) {
    clearTimeout(rangeSettleTimer)
  }

  releaseGestureListeners.value?.()
  releaseGestureListeners.value = null
  applyTimeZoneFormatting.value = null
  applyPriceScale.value = null
  coordinateSpace.value = null

  chartApi.value?.remove()
  chartApi.value = null
  seriesApi.value = null
  // 整張圖都收掉了，這些把手指向的東西已經不存在——留著只會讓下次繪製對空氣操作。
  indicatorPriceLines.clear()
  indicatorSeriesApis.clear()
  cachedColors.clear()
  volumeSeriesApi.value = null
  addLineSeries.value = null
})
</script>

<template>
  <div
    class="k-candle-chart"
    :class="{ 'k-candle-chart--arrow': cursorStyle === 'arrow' }"
    data-testid="k-candle-chart"
  >
    <div
      ref="chartHost"
      class="k-candle-chart__host"
      data-testid="k-candle-chart-canvas"
    />
    <!-- 疊在圖上的東西（繪圖）。它拿到的是座標換算，不是繪圖函式庫本身。 -->
    <slot
      v-if="coordinateSpace"
      name="overlay"
      :coordinate-space="coordinateSpace"
    />
  </div>
</template>

<style scoped lang="scss">
.k-candle-chart {
  // 圖用光面板給它的所有高度。看得多寬與看得多高都是使用者的事，
  // 寫死一個 32rem 只會在大螢幕上留一大片沒人要的空白。
  position: relative;
  flex: 1;
  background-color: color('chart-workspace-surface');
  width: 100%;
  min-height: 0;

  &__host {
    position: absolute;
    inset: 0;
  }

  // 箭頭游標就是一般的箭頭，不是十字。
  &--arrow &__host {
    cursor: default;
  }

  // 圖上刻度標籤的大小是從這裡讀出去的（見 readFontSize）——
  // 密集的軸標籤用小一級，才不會與價格數字爭。
  font-size: font-size('2xs');
}
</style>
