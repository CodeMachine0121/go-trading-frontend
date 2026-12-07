<script setup lang="ts">
import { LocalizedError } from '~/domain/errors/localized-error'
import { useI18n } from 'vue-i18n'
import SymbolField from '~/components/molecules/SymbolField.vue'
import ChartIndicatorPanel from '~/components/molecules/ChartIndicatorPanel.vue'
import KCandleChartWorkspace from '~/components/organisms/KCandleChartWorkspace.vue'
import KCandleChartNotices from '~/components/molecules/KCandleChartNotices.vue'
import AppButton from '~/components/atoms/AppButton.vue'
import AppIcon from '~/components/atoms/AppIcon.vue'
import type { ChartIndicatorApplication } from '~/application/chart-indicator-application'
import type { KCandleChartApplication } from '~/application/k-candle-chart-application'
import type { LiveKCandleApplication } from '~/application/live-k-candle-application'
import type { StrategyScriptApplication } from '~/application/strategy-script-application'
import type { LiveUpdateNoticeValue } from '~/domain/models/vo/live-update-notice-vo'
import type { LiveKCandleReportDto } from '~/domain/models/dto/live-k-candle-report-dto'
import type { TradingSymbolDto } from '~/domain/models/dto/trading-symbol-dto'
import type { TradingSymbolApplication } from '~/application/trading-symbol-application'
import { KCandleChartViewportDto } from '~/domain/models/dto/k-candle-chart-viewport-dto'
import type { KCandleChartRangePresetDto } from '~/domain/models/dto/k-candle-chart-range-preset-dto'
import type { AggregationIntervalChoiceDto } from '~/domain/models/dto/aggregation-interval-choice-dto'
import type { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { LiveKCandleFollowingDto } from '~/domain/models/dto/live-k-candle-following-dto'
import type { DrawnKCandleRangeVo } from '~/domain/models/vo/drawn-k-candle-range-vo'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BackendRequestTimeoutError } from '~/domain/errors/backend-request-timeout-error'
import { BackendServerError } from '~/domain/errors/backend-server-error'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import type { ChartDrawingApplication } from '~/application/chart-drawing-application'
import type { KCandleChartDrawing } from '~/domain/models/vo/k-candle-chart-drawing-vo'

/** 進入畫面時預先帶入的交易標的，只是省一次輸入，使用者可自行更換。 */
const DEFAULT_SYMBOL = 'BTCUSDT'

// 有機體：K 線圖表這一整塊。Application 由頁面注入——頁面只做接線，互動邏輯住在這裡。
// 這裡不做任何業務判斷：每根多粗、要不要重新取、取哪一段，全部問 Application。
const {
  kCandleChartApplication,
  tradingSymbolApplication,
  chartIndicatorApplication,
  liveKCandleApplication,
  strategyScriptApplication,
  chartDrawingApplication,
  timeZone,
  drawingBoardRefreshSignal = 0,
} = defineProps<{
  kCandleChartApplication: KCandleChartApplication
  tradingSymbolApplication: TradingSymbolApplication
  chartIndicatorApplication: ChartIndicatorApplication
  liveKCandleApplication: LiveKCandleApplication
  strategyScriptApplication: StrategyScriptApplication
  /** 圖上的繪圖：記在哪、怎麼改、上一步回到哪。 */
  chartDrawingApplication: ChartDrawingApplication
  /** 時間軸與已取回區間用哪一個時區說。 */
  timeZone: TimeZoneDto
  /** 每次變動就重讀一次帳號裡的繪圖。 */
  drawingBoardRefreshSignal?: number
}>()

/** 按了看盤工作區左上角的主選單——選單在版型裡，交給頁面打開。 */
const emit = defineEmits<{ openMenu: [] }>()

const { t } = useI18n()
const { localize } = useLocalizedText()

const symbol = ref(DEFAULT_SYMBOL)
const drawing = ref<KCandleChartDrawing>('candlestick')

/** 挑標的那個欄位——在圖上直接打字時要它打開商品搜尋。 */
const symbolField = ref<InstanceType<typeof SymbolField> | null>(null)

const presets = ref<KCandleChartRangePresetDto[]>([])
const activePreset = ref<KCandleChartRangePresetDto | null>(null)

/**
 * 使用者要多細。它與「看哪一段」是兩個獨立的意圖，所以住在自己的 ref 裡：
 * 換標的、拉遠拉近都只讀它、不寫它，於是挑好的那一種會一直用著；
 * 會寫它的只有使用者自己換粗細，以及按快捷區間（那個長度配的那一種）。
 *
 * 預設**問 application 要**，不在這裡寫死——「一進來每根多粗」是一個判斷，
 * 判斷住在 domain。進畫面前先擺一個空清單與一個佔位，理由與快捷區間相同。
 */
const aggregationIntervalChoices = ref<AggregationIntervalChoiceDto[]>([])
const aggregationIntervalChoice = ref<AggregationIntervalChoiceDto>(
  kCandleChartApplication.defaultAggregationIntervalChoice())

const chart = shallowRef<KCandleChartDto | null>(null)

/**
 * 圖上**實際**要畫的那一段：從第幾根到第幾根。
 *
 * 它與上面那一對的差別就是**右側留白**——看得到最新那一根時，畫出來的那一段
 * 會比他要求的那一段多出一成，而那一成落在最後一根之後，沒有時刻指得到它。
 *
 * **即時更新那條路刻意不動它。** 新的一根進來時畫面不重新擺位：留白就是給它長的地方。
 * 每分鐘把讀圖的人的畫面推一下，比留白被慢慢吃掉難受得多，
 * 而他下一次動圖表時留白就回來了。
 */
const drawnRange = shallowRef<DrawnKCandleRangeVo | null>(null)

/**
 * 使用者最後**要求**看的那一段。與上面那一對不同：那一對是**畫出來**的那一段。
 *
 * 成功時兩者一樣，被拒絕時不一樣——而不一樣的那一次正是需要它的時候。
 * 被拒絕之後使用者改一個條件再試（換粗細、換標的、補齊），要重試的是
 * **他要求的那一段**；沿用畫出來的那一段，他會拿回上一次成功的範圍，
 * 而畫面上還亮著他按的那一個快捷區間——按了一年卻拿到一天，且沒有任何一句話提到它。
 */
const requestedStartTime = ref(new Date())
const requestedEndTime = ref(new Date())

const loading = ref(false)
const rejectedMessage = ref<LocalizedTextVo | null>(null)
const unexpectedFailure = ref(false)
const serverErrorMessage = ref<LocalizedTextVo | null>(null)
const unreachableExplanation = ref<LocalizedTextVo | null>(null)

/**
 * 使用者拉一下、還沒回來又拉一下時，先送出的那次可能後回來。
 * 只採用最後一次的結果，否則畫面會被舊資料蓋回去。
 */
let latestRequestNumber = 0
let viewportController: AbortController | null = null

// 圖上的指標。狀態住在 composable，這裡只負責在對的時機告訴它「圖上那批換了」。
const chartIndicators = useChartIndicators(chartIndicatorApplication, strategyScriptApplication, 'kCandle')

const intervalLabel = computed(() => chart.value === null ? '—' : localize(chart.value.interval.label))

/**
 * 圖的標題：畫出來的那一檔，能說出名字就連名字一起說。
 *
 * 名字只在它確實屬於**畫出來的那一檔**時才接上去。換標的到取回來之間有一段空窗，
 * 那段時間挑標的那邊已經換人了、圖上還是舊的——直接接上去會用新公司的名字
 * 標著舊公司的線。
 */
const chartTitle = computed(() => {
  const drawnSymbol = chart.value?.symbol ?? symbol.value
  const selected = selectedTradingSymbol.value

  return selected?.symbol === drawnSymbol ? selected.label : drawnSymbol
})

/** 最近一則即時更新說了什麼。還沒有任何一則時是 null。 */
const latestLiveReport = shallowRef<LiveKCandleReportDto | null>(null)
/** 目前選著的那一檔完整的樣子，由挑標的那個欄位交過來。 */
const selectedTradingSymbol = ref<TradingSymbolDto | null>(null)

/**
 * 圖表上該說的那一句話，至多一句。
 *
 * 該說哪一句是一條有優先序的業務規則，所以由 domain 判、這裡只問。
 * 寫成三個 v-if 的話，加第四種說法就得回頭重讀所有排列。
 */
const liveUpdateNotice = computed(() => liveKCandleApplication.liveUpdateNotice(
  selectedTradingSymbol.value, latestLiveReport.value))

/**
 * 每一種說法在畫面上是哪一句中文。
 *
 * 「沒有名額」與「停了」的措辭刻意不像：一句要人接受現況，一句要人稍等——
 * 讀起來像同一件事的話，這兩句就等於只有一句。
 */
const liveUpdateNoticeMessages = computed<Record<LiveUpdateNoticeValue, string>>(() => ({
  marketClosed: t('marketData.kCandleChartPanel.liveUpdateMarketClosed'),
  noLivePlace: t('marketData.kCandleChartPanel.liveUpdateNoLivePlace'),
  ended: t('marketData.kCandleChartPanel.liveUpdateEnded'),
  stalled: t('marketData.common.liveUpdateStalled'),
}))

const liveUpdateNoticeMessage = computed(() => liveUpdateNotice.value === null
  ? null
  : liveUpdateNoticeMessages.value[liveUpdateNotice.value.value])
/**
 * 這個市場會收盤，所以「等下一輪」不見得等得到東西——手動要求更新才有意義。
 *
 * 判準是**這個市場會不會收盤**，不是「現在有沒有開」：後者在收盤的每個夜裡都成立，
 * 卻也在加密貨幣身上永遠不成立，於是按鈕會在錯的地方出現、又在錯的地方消失。
 */
const canCatchUp = computed(() => selectedTradingSymbol.value?.hasTradingSession === true)

/** 正在補齊。補的時候不讓人再按一次——第二次要的是同一批東西。 */
const catchingUp = ref(false)
/**
 * 上一次補齊的結果，補完才有話說。
 * 存的是結果本身而不是那一句話——換語言時已經顯示的那一句才跟著換。
 */
const catchUpOutcome = ref<
  { collectedCount: number, failureReason: null }
  | { collectedCount: null, failureReason: LocalizedTextVo | null }
  | null
>(null)

const catchUpMessage = computed(() => {
  const outcome = catchUpOutcome.value
  if (outcome === null) {
    return null
  }
  if (outcome.collectedCount === 0) {
    return t('marketData.kCandleChartPanel.upToDate')
  }
  if (outcome.collectedCount !== null) {
    return t('marketData.kCandleChartPanel.backfilled', { count: outcome.collectedCount }, outcome.collectedCount)
  }

  return outcome.failureReason === null
    ? t('marketData.kCandleChartPanel.backfillFailed')
    : t('marketData.kCandleChartPanel.backfillFailedBecause', { reason: localize(outcome.failureReason) })
})

/**
 * 去把這一檔缺的補回來，補完重畫。
 *
 * 補完一定要重畫：補齊寫的是後端的資料，畫面手上那批是**補齊之前**取的，
 * 不重取的話，剛補回來的那幾根一根都不會出現，看起來就像按了沒有用。
 */
async function catchUp() {
  catchingUp.value = true
  catchUpOutcome.value = null

  // 記下這一次補的是誰。等回來時使用者可能已經換了標的，那時候拿 symbol.value
  // 會變成「補 A、重畫 B」。
  const caughtUpSymbol = symbol.value

  try {
    const collected = await kCandleChartApplication.catchUpSymbol(caughtUpSymbol)
    // 補到零根也是一個答案，而且是常見的那一個（手上已經是最新的）。
    // 不說出來的話，看的人分不出「按了沒事」與「按了沒反應」。
    catchUpOutcome.value = { collectedCount: collected, failureReason: null }

    // 手上那批「還夠用」的判斷是拿涵蓋範圍算的，而補齊填的是**範圍之內**的洞——
    // 照平常那條路重取，它會說不必取，於是剛補回來的那幾根一根都不會出現。
    // 所以這裡明說：忘了手上那批，重新取一次。
    // 換過標的就不必重畫了：那一檔的資料已經在換的時候取過，而這一次補的不是它。
    if (caughtUpSymbol !== symbol.value) {
      return
    }

    await showViewport(new KCandleChartViewportDto(
      caughtUpSymbol, requestedStartTime.value, requestedEndTime.value, null,
      aggregationIntervalChoice.value), true)
  }
  catch (error: unknown) {
    catchUpOutcome.value = { collectedCount: null, failureReason: catchUpFailureReason(error) }
  }
  finally {
    catchingUp.value = false
  }
}

/** 正在跟的那一檔：怎麼停、怎麼接上一段。換一批 K 線、離開畫面時都要用到；沒在跟時是 null。 */
let following: LiveKCandleFollowingDto | null = null
/**
 * 手上這批**取回來的樣子**——沒有併進即時 K 線的那一份。下一次要不要取、
 * 接上一段時拿什麼去併，說的都是它：拿併過即時的那一份去併，即時那幾根就會被算兩次。
 */
let loadedChart: KCandleChartDto | null = null
/**
 * 這是第幾次跟盤。回呼是個閉包，它可能比自己的訂閱活得更久——
 * 只認自己那一次的號碼，就不必假設「停止」在每一種情況下都立刻生效。
 * 圖表與指標各自也有同一套，理由一模一樣。
 */
let followGeneration = 0

/**
 * 照這一段取（需要的話）並畫出來。
 *
 * `repositions` 說的是**這一次要不要把畫面擺到領域算的位置**：換標的、換粗細、
 * 按快捷區間、跳到最新、重試時要；使用者自己拖動縮放來的那一次不要——
 * 他放手的地方就是他要的位置，再擺一次就是「放手時畫面自己動了一下」。
 */
async function showViewport(kCandleChartViewportDto: KCandleChartViewportDto, repositions: boolean) {
  latestRequestNumber += 1
  const requestNumber = latestRequestNumber
  viewportController?.abort()
  viewportController = null

  // 記下他要求的是哪一段。**在成功與失敗之前記**，因為它存在的理由就是這一次
  // 可能不會成功——記在成功那一邊，被拒絕的那一段就永遠留不下來。
  requestedStartTime.value = kCandleChartViewportDto.visibleStartTime
  requestedEndTime.value = kCandleChartViewportDto.visibleEndTime

  loading.value = true
  rejectedMessage.value = null
  unexpectedFailure.value = false
  serverErrorMessage.value = null
  unreachableExplanation.value = null

  // 一檔都沒選著——這個市場目前沒有東西可挑。沒有東西可問，也沒有人做錯什麼，
  // 所以這裡既不送出請求，也不標一句「請指定交易標的」：那是在怪使用者沒填，
  // 但這個畫面只能從選單挑，他根本沒有「填」這個動作可做，真正的原因挑標的
  // 那個欄位已經說了。
  if (kCandleChartViewportDto.symbol.trim() === '') {
    forgetTheChart()
    loading.value = false

    return
  }

  const controller = new AbortController()
  viewportController = controller

  try {
    const chartView = await kCandleChartApplication.loadKCandleChart(kCandleChartViewportDto, controller.signal)

    if (requestNumber === latestRequestNumber) {
      // 整批換了一張圖時序位全都不一樣了，即使是拖過去的那一次也要照領域說的擺。
      if (repositions || chartView.replacedChart) {
        drawnRange.value = chartView.drawnRange
      }

      // 接上一段時不重新開始跟：已經收到的即時 K 線留著，併進接好的那一批。
      // 換了一批（或本來就沒在跟）時才重新開始跟。
      const rebasedChart = chartView.reloadedChart !== null && !chartView.replacedChart && following !== null
        ? following.rebaseOnto(chartView.reloadedChart)
        : null

      // null 代表手上那批就夠了——不換資料，尤其不能把圖清掉。
      if (chartView.reloadedChart !== null) {
        loadedChart = chartView.reloadedChart
        chart.value = rebasedChart ?? chartView.reloadedChart
      }

      // **指標算的是使用者正在看的那一段**，不是手上那一整批（後者兩側各多取了半段）。
      // 因此重算掛在顯示區間上，而不是掛在「有沒有重新取資料」上：
      // 拉遠拉近改變的是他看得見的那一段，一支「這段區間的最高價」本來就該跟著變。
      // 「不重算」的條件因此收窄成「那一段真的沒變」，由顯示區間自己回答。
      if (chart.value !== null) {
        chartIndicators.recalculateForRange(
          chart.value, chartView.visibleRange, chartView.reloadedChart !== null)
      }

      // 跟盤放在**告訴指標他在看哪一段之後**：跟盤一開始，更新隨時可能進來，
      // 而處理一則更新的第一件事就是拿那一段去問「看得到最新那一根嗎」——
      // 那一段還沒交出去的話，走完的第一根會被當成不在畫面上而漏算。
      if (chartView.reloadedChart !== null && rebasedChart === null) {
        followTheMarket(chartView.reloadedChart)
      }
    }
  }
  catch (error: unknown) {
    if (requestNumber !== latestRequestNumber || error instanceof RequestAbortedError || controller.signal.aborted) {
      return
    }

    // 哨兵錯誤分流。這裡沒有「請使用者自己修正」的那一種：標的只能從選單挑，
    // 而一檔都沒選著在上面就先攔下了——剩下的每一種都是後端那頭的事。
    if (error instanceof BackendServerError || error instanceof BackendRequestTimeoutError) {
      serverErrorMessage.value = error.localizedMessage
    }
    else if (error instanceof BackendRequestRejectedError) {
      rejectedMessage.value = error.localizedMessage
    }
    else if (error instanceof BackendUnreachableError) {
      unreachableExplanation.value = error.localizedMessage
    }
    else {
      unexpectedFailure.value = true
    }

    // 拖動縮放來的那一次（多半是在接上一段）失敗時，手上這批仍然是這一檔、這種粗細的，
    // 照樣畫著，只多一句說明。換標的、換粗細、跳過去失敗時才放掉——
    // 那時手上那張圖已經不是使用者要看的東西了。
    if (repositions || kCandleChartViewportDto.asksForAnotherChart) {
      forgetTheChart()
    }
  }
  finally {
    if (viewportController === controller) {
      viewportController = null
    }
    if (requestNumber === latestRequestNumber) {
      loading.value = false
    }
  }
}

/**
 * 把手上這張圖整個放掉：圖、跟盤、最近那一則更新、算出來的線。
 *
 * 四件事必須一起放掉。留著跟盤，上一檔的下一則更新就會把圖「復活」，而畫面上
 * 同時還說著取行情失敗，看到的人會以為那張圖是這一檔的；留著線，它們畫的是另一段
 * 行情，還會在一張空圖上繼續撐著價格軸。已套用的清單留著，等圖回來自己會重算。
 */
function forgetTheChart() {
  chart.value = null
  loadedChart = null
  following?.stop()
  following = null
  followGeneration += 1
  latestLiveReport.value = null
  chartIndicators.clearLines()
}

/**
 * 開始跟這一檔的市場。換一批 K 線就換一次：跟盤是把即時的變動併進**手上這一批**，
 * 舊的那一批已經不在圖上了。
 */
function followTheMarket(followedChart: KCandleChartDto) {
  following?.stop()
  followGeneration += 1
  const generation = followGeneration

  following = liveKCandleApplication.followKCandles(
    followedChart.symbol, followedChart, (report) => {
      // 已經不是這一次在跟了：這一則講的是上一檔的行情。
      if (generation !== followGeneration) {
        return
      }

      // 跟不動了、這一檔本來就沒有即時更新、或市場收盤了：三者都明說，
      // 但圖照樣顯示手上有的——沒有的是「即時」，不是「圖表」。
      latestLiveReport.value = report
      if (!report.isTrading) {
        return
      }

      chart.value = report.chart

      // 一根**走完**時才重算——還在走的那一根怎麼動都不改變指標的答案（它本來就不算數）。
      //
      // 走完的是**來源那一根（五分鐘）**，不是圖上那一根。圖上一根可能是一天，
      // 於是每五分鐘都會走到這裡，
      // 而指標只採用走完的刻度區間，所以那幾次算出來的是同一個答案。
      // 多算幾次不會畫錯，只是白算——真正要的是「圖上那一根換了」，
      // 而那要拿新來的那一根所屬的刻度區間跟畫面上最新那一根比，屬於另一次改動。
      if (report.hasClosedAKCandle) {
        void chartIndicators.recalculateAfterKCandleClosed(report.chart)
      }
    }, () => {
      // 分頁在背景時跟盤暫停過，而那段時間裡圖上走完了至少一根：重新照目前這一段取一次。
      // 不重新擺位——使用者回來時看到的應該是他離開時的位置，只是右邊補齊了。
      if (generation !== followGeneration) {
        return
      }

      void showViewport(new KCandleChartViewportDto(
        symbol.value, requestedStartTime.value, requestedEndTime.value, loadedChart,
        aggregationIntervalChoice.value), false)
    })
}

onBeforeUnmount(() => {
  viewportController?.abort()
  viewportController = null
  following?.stop()
  followGeneration += 1
  chartIndicators.stopSettling()
})

/** 按一個長度：一併換到那個長度看得清楚的粗細（照 TradingView 的日期範圍按鈕）。 */
function selectPreset(preset: KCandleChartRangePresetDto) {
  activePreset.value = preset
  aggregationIntervalChoice.value = preset.aggregationIntervalChoice

  return showViewport(preset.toViewportDto(symbol.value, loadedChart), true)
}

function showRange(range: { startTime: Date, endTime: Date }) {
  // 使用者自己拉出來的一段，就不再屬於任何一個快捷區間。
  activePreset.value = null

  return showViewport(new KCandleChartViewportDto(
    symbol.value, range.startTime, range.endTime, loadedChart,
    aggregationIntervalChoice.value), false)
}

/**
 * 跳到最新：以他現在要求看的那一段長度、結束在現在重新擺位。
 * 右側留白與要不要重新取，照顯示區間原本那一套規則走——這裡不另外算。
 */
function jumpToLatest() {
  activePreset.value = null

  return showLatest()
}

/**
 * 以他現在要求看的那一段長度、結束在現在重新取並擺位。
 * 跳到最新、換標的、換粗細都是這一件事：那三種都要擺回看得到最新那一根。
 */
function showLatest() {
  return showViewport(new KCandleChartViewportDto(
    symbol.value, requestedStartTime.value, requestedEndTime.value, loadedChart,
    aggregationIntervalChoice.value).endingAt(new Date()), true)
}

function reload() {
  return showViewport(new KCandleChartViewportDto(
    symbol.value, requestedStartTime.value, requestedEndTime.value, loadedChart,
    aggregationIntervalChoice.value), true)
}

/**
 * 換一種粗細。看的那一段一個字都不動——他說的是「我要多細」，不是「我要看多長」；
 * 但那一段從此不再是任何一個快捷區間（快捷區間說的是「這個長度配這種粗細」）。
 *
 * 重取由領域決定，這裡不判斷：手上那批是以另一個選擇取的，涵蓋得再廣都不算數，
 * 而那條規則已經寫在顯示區間那個 domain model 裡了。
 */
function selectAggregationIntervalChoice(choice: AggregationIntervalChoiceDto) {
  if (choice.value === aggregationIntervalChoice.value.value) {
    return
  }

  aggregationIntervalChoice.value = choice
  activePreset.value = null

  return showLatest()
}

// 換交易標的等於換一批資料：看的長度不變，擺回看得到最新那一根。
watch(symbol, () => {
  // 補齊的說明講的是**某一檔**收到幾根。換了標的還留著它，那句話就變成在講新的那一檔。
  // 清在這裡而不是在重取那條路上：補齊自己也要重取一次，清在那裡會把剛說的話擦掉。
  catchUpOutcome.value = null

  return showLatest()
})

// 預設區間在進入畫面時才取，避免伺服器端與瀏覽器端取到不同的「目前時間」。
onMounted(() => {
  presets.value = kCandleChartApplication.listRangePresets()
  aggregationIntervalChoices.value = kCandleChartApplication.listAggregationIntervalChoices()

  // 問「預設是哪一個」，不是拿清單的第一個：那一排由短到長排，第一個是最短的一段。
  void selectPreset(kCandleChartApplication.defaultRangePreset())

  void chartIndicators.loadStrategyScripts()
})

/** 補不回來的原因：具名錯誤各自帶著要說的話，其餘只剩工程師的原文，原樣呈現。 */
function catchUpFailureReason(error: unknown): LocalizedTextVo | null {
  if (error instanceof BackendUnreachableError) {
    return error.localizedMessage
  }
  if (error instanceof LocalizedError) {
    return error.localizedMessage
  }

  return error instanceof Error ? new UntranslatedTextVo(error.message) : null
}
</script>

<template>
  <KCandleChartWorkspace
    v-model:drawing="drawing"
    class="k-candle-chart-panel"
    market-side="spot"
    :chart="chart"
    :drawn-range="drawnRange"
    :time-zone="timeZone"
    :indicators="chartIndicators.visibleChartIndicators.value"
    :symbol="chart?.symbol ?? symbol"
    :legend-title="chartTitle"
    :interval-label="intervalLabel"
    :applied-indicator-rows="chartIndicators.appliedIndicatorRows.value"
    :presets="presets"
    :active-preset="activePreset"
    :aggregation-interval-choices="aggregationIntervalChoices"
    :active-aggregation-interval-choice="aggregationIntervalChoice"
    :loading="loading"
    :k-candle-chart-application="kCandleChartApplication"
    :chart-drawing-application="chartDrawingApplication"
    :drawing-board-refresh-signal="drawingBoardRefreshSignal"
    @select-preset="selectPreset"
    @select-aggregation-interval-choice="selectAggregationIntervalChoice"
    @range-change="showRange"
    @jump-to-latest="jumpToLatest"
    @open-menu="emit('openMenu')"
    @type-to-search="symbolField?.openSearch($event)"
    @toggle-indicator-visibility="chartIndicators.toggleAppliedIndicatorVisibility"
    @remove-indicator="chartIndicators.removeAppliedIndicator"
  >
    <!-- 選著的是哪一檔由挑標的那個欄位說：圖表這一層才是需要知道
         「這一檔會不會收盤、有沒有即時更新」的人。 -->
    <template #symbol>
      <SymbolField
        ref="symbolField"
        v-model="symbol"
        presentation="search"
        :trading-symbol-application="tradingSymbolApplication"
        @selected="selectedTradingSymbol = $event"
      />
    </template>

    <template #market>
      <slot name="market" />
    </template>

    <template #topBarEnd>
      <span
        v-if="catchUpMessage"
        class="k-candle-chart-panel__catch-up-message"
        data-testid="catch-up-message"
      >
        {{ catchUpMessage }}
      </span>
      <!--
        只有會收盤的市場給這顆按鈕。永不收盤的市場永遠只差一輪就跟上了，
        給它一顆「立刻更新」只是讓人多按一次去做本來就會發生的事。
      -->
      <AppButton
        v-if="canCatchUp"
        variant="chrome"
        size="small"
        :disabled="catchingUp || loading"
        data-testid="catch-up-button"
        @click="catchUp"
      >
        <AppIcon
          name="refresh"
          stroke="fine"
        />
        {{ catchingUp ? t('marketData.kCandleChartPanel.catchingUp') : t('marketData.kCandleChartPanel.catchUp') }}
      </AppButton>
    </template>

    <!--
      這幾則說的是**圖現在怎麼了**。即時這一層沒有東西動，不代表「圖表壞了」——
      所以它與那幾則錯誤各自獨立：圖照樣顯示手上有的，只是多一行說明。
      幾種原因共用這一個位置，一次只說一句，哪一句由 domain model 決定。
    -->
    <template #notices>
      <KCandleChartNotices
        :live-update-notice="liveUpdateNotice"
        :live-update-message="liveUpdateNoticeMessage"
        :rejected-message="rejectedMessage"
        :unexpected-failure="unexpectedFailure"
        :server-error-message="serverErrorMessage"
        :unreachable-explanation="unreachableExplanation"
        :loading="loading"
        @retry="reload"
      />
    </template>

    <!-- 一次都還沒取到（例如後端沒起來）時，圖的位置要說出「這裡本來會有一張圖」，
         而不是留一整片空白——那看起來像壞了。 -->
    <template #empty>
      <p
        v-if="chart && chart.isEmpty"
        data-testid="empty-chart"
      >
        {{ t('marketData.kCandleChartPanel.emptyChart') }}
      </p>
      <p
        v-else
        data-testid="idle-chart"
      >
        {{ t('marketData.common.chartIdle') }}
      </p>
    </template>

    <template #indicators>
      <ChartIndicatorPanel
        :selectable-strategy-scripts="chartIndicators.selectableStrategyScripts.value"
        :strategy-scripts-unavailable="chartIndicators.strategyScriptsUnavailable.value"
        :applied-indicator-rows="chartIndicators.appliedIndicatorRows.value"
        :color-options="chartIndicators.colorOptions"
        :pending-applied-indicator="chartIndicators.pendingAppliedIndicator.value"
        :pending-parameter-fields="chartIndicators.pendingParameterFields.value"
        :pending-parameters-message="chartIndicators.pendingParametersMessage.value"
        @apply="chartIndicators.applyIndicator"
        @change-pending-parameter-value="chartIndicators.changePendingParameterValue"
        @confirm-pending="chartIndicators.confirmPendingIndicator"
        @cancel-pending="chartIndicators.cancelPendingIndicator"
        @change-applied-parameter-value="chartIndicators.changeAppliedParameterValue"
        @toggle-visibility="chartIndicators.toggleAppliedIndicatorVisibility"
        @remove="chartIndicators.removeAppliedIndicator"
        @change-line-color="chartIndicators.changeLineColor"
      />
    </template>
  </KCandleChartWorkspace>
</template>

<style scoped lang="scss">
.k-candle-chart-panel {
  &__catch-up-message {
    color: color('chart-workspace-text-muted');
    font-size: font-size('2xs');
    white-space: nowrap;
  }
}
</style>
