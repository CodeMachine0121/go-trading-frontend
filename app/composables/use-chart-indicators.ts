import { LocalizedError } from '~/domain/errors/localized-error'
import type { ChartIndicatorApplication } from '~/application/chart-indicator-application'
import type { StrategyScriptApplication } from '~/application/strategy-script-application'
import { ChartIndicatorRequestDto } from '~/domain/models/dto/chart-indicator-request-dto'
import type { ChartIndicatorDto } from '~/domain/models/dto/chart-indicator-dto'
import type { AppliedIndicatorDto } from '~/domain/models/dto/applied-indicator-dto'
import { DrawnChartLinesVo } from '~/domain/models/vo/drawn-chart-lines-vo'
import { AppliedIndicatorLineDto, AppliedIndicatorRowDto } from '~/domain/models/dto/applied-indicator-row-dto'
import type { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { ChartVisibleRangeVo } from '~/domain/models/vo/chart-visible-range-vo'
import type { ChartApplicableStrategyScriptDto } from '~/domain/models/dto/chart-applicable-strategy-script-dto'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'
import { ConcurrencyLimiter } from '~/utilities/concurrency-limiter'

const CONCURRENT_INDICATOR_CALCULATION_LIMIT = 3

/**
 * 圖表上「已套用的指標」這一塊的**狀態**：誰在清單上、誰正在算、誰失敗了、算出哪幾條線。
 *
 * **它不做任何業務判斷**——一個數字畫成什麼、線是什麼顏色、值怎麼對回 K 線，
 * 一律問 Application。它持有的是狀態，不是規則。
 *
 * 清單**留存**：打開畫面時上次擺著的那幾支自己回來。留存的是「他要哪幾支、各配什麼值」，
 * 對照現在的策略腳本清單之後才回得來——那個判斷不在這裡，由領域那一側負責。
 * 顏色與旋鈕習慣值仍然各自留存，各自回答自己的問題。
 *
 * **同一支策略腳本可以擺好幾筆**，所以這裡的每一把鑰匙都是「**這一次套用**」的序號，
 * 不是策略腳本識別碼。用後者當鍵，移除一筆會讓兩筆一起消失、一筆失敗會讓另一筆也紅、
 * 一筆算完會覆蓋掉另一筆的線——而這四件事沒有一件會報錯。
 */
export function useChartIndicators(
  chartIndicatorApplication: ChartIndicatorApplication,
  strategyScriptApplication: StrategyScriptApplication,
  marketDataKind: MarketDataKind,
) {
  const { translatedText } = useLocalizedText()
  /** 已套用的那幾筆，依加入的順序。順序決定沒挑過顏色時誰先拿到哪個顏色。 */
  const appliedIndicators = ref<AppliedIndicatorDto[]>([])
  /** 算成功的那幾筆該畫的線。失敗與計算中的不在裡面——圖上就不會有它們。 */
  const chartIndicators = shallowRef<ChartIndicatorDto[]>([])
  const calculatingIds = ref<number[]>([])
  /**
   * 收起來的那幾筆裡，答案已經過時的。
   *
   * 收起來的不重算——看不到的線算了也是白算，還佔著同時能算的名額。
   * 但它們的線還留在 `chartIndicators` 裡（顏色要繼續佔著、清單那一列要繼續畫色塊），
   * 所以要記著哪幾條是舊的：打開時先重算，舊的那一條不畫出來。
   */
  const staleHiddenIds = shallowRef<ReadonlySet<number>>(new Set())

  function markStale(appliedIndicatorId: number) {
    if (!staleHiddenIds.value.has(appliedIndicatorId)) {
      staleHiddenIds.value = new Set(staleHiddenIds.value).add(appliedIndicatorId)
    }
  }

  function forgetStale(appliedIndicatorId: number) {
    if (staleHiddenIds.value.has(appliedIndicatorId)) {
      const remaining = new Set(staleHiddenIds.value)
      remaining.delete(appliedIndicatorId)
      staleHiddenIds.value = remaining
    }
  }
  /** 每一筆各自的失敗說明。一筆失敗只標在它自己旁邊，其他筆照常畫。 */
  const failureMessages = ref<Map<number, LocalizedTextVo>>(new Map())
  /**
   * 每一筆各自的「這幾格哪裡不對」。
   *
   * 與失敗說明分開，因為它們講的是不同的事：那個說「算過了、算不出來」，
   * 這個說「還沒算——你填的東西用不了」。混成同一個，使用者會以為算式壞了。
   */
  const parameterMessages = ref<Map<number, LocalizedTextVo>>(new Map())

  /**
   * 還沒上圖的那一筆：使用者挑了一支有旋鈕的策略腳本，正在調它的值。
   *
   * 它與已經在圖上的那幾筆是不同的東西——**還沒有人算過它**，
   * 圖上也還沒有屬於它的線。放在這裡而不另開一個地方，是因為
   * 「這一次要不要停下來調」的判斷必須留在這個 composable 裡：
   * 拆出去就會浮到元件層，而元件不該做那個判斷。
   */
  const pendingAppliedIndicator = ref<AppliedIndicatorDto | null>(null)
  const pendingParametersMessage = ref<LocalizedTextVo | null>(null)

  /**
   * 下一筆套用的序號。它只在這個畫面活著——留存的是「他要哪幾支、各配什麼值」，
   * 不是這幾個序號，所以還原回來的那幾筆也在這裡重新拿號。
   */
  let lastAppliedIndicatorId = 0

  /**
   * 每一筆**最後一次「值用得了」**的樣子。
   *
   * 畫面上那一份（`appliedIndicators`）可能帶著使用者剛打、但用不了的值——
   * 那是刻意的，畫面必須顯示他剛剛打的東西。但**留存的不能是那一份**，
   * 而清單的下一次改動（移除、加入）寫的是**整份**：
   * 少了這裡，那一次改動就會把用不了的值一起寫下去，
   * 下次打開時它退回策略腳本的預設值，**使用者自己調過的那個值就這樣消失了**——
   * 而從頭到尾沒有任何地方報錯。
   *
   * 它是一張以序號為鍵的查詢表，不是第二份清單：要寫下去的那一份永遠**由畫面上那一份推導**
   * （順序與成員一律照它），所以兩者不會漂移。
   */
  const lastUsableAppliedIndicators = new Map<number, AppliedIndicatorDto>()

  /**
   * 目前在算的是哪一張圖的哪一段。
   *
   * 兩者是同一件事的兩面，所以一起存：圖給的是交易標的與彙總刻度，
   * 區間給的是**算哪一段**。分開存就會有一個已經設好、另一個還沒有的空檔，
   * 而那個空檔裡算出來的是另一段行情的指標。
   *
   * **同步記下，不等停手**——否則剛套上來的那一支會用整批算，而停手之後的重算
   * 又會用這一段再算一次：同一支算兩遍，而且兩遍的答案不一樣。
   * 延後的只有「重算」這件事本身。
   */
  const current = shallowRef<{ chart: KCandleChartDto, range: ChartVisibleRangeVo } | null>(null)

  /**
   * 使用者停手多久才算。拖動一次會產生幾十個中間狀態，每一個都算是把同一份工作
   * 做上幾十遍，而使用者根本來不及看清其中任何一個——只算停下來的那一個，
   * 看到的結果完全一樣。
   */
  const SETTLE_MILLISECONDS = 300
  let settleTimer: ReturnType<typeof setTimeout> | null = null

  // 系統那一側算式全體同時最多六支，一張圖只佔一半。
  const calculationLimiter = new ConcurrencyLimiter(CONCURRENT_INDICATOR_CALCULATION_LIMIT)

  /**
   * 每一支各自的「這是第幾次要求」。回來的結果只有在它仍是那一支最新的一次時才採用。
   *
   * 圖表本身早就有同一套（`latestRequestNumber`），理由也一模一樣：
   * 使用者按一下、還沒回來又按一下時，先送出的那次可能後回來。指標更需要它——
   * BTC→ETH→BTC 之間，慢的 ETH 回應會蓋掉較新的 BTC 結果，
   * 把**另一檔的值**畫在圖上，而且不會有任何錯誤。
   *
   * 移除一支時也把它的號碼往前推：在飛的那一次回來時就認不得自己了，
   * 因此不會把一條已經被移除的線加回圖上——那條線會留在圖上，
   * 而清單上已經沒有那一列可以再移除它。
   */
  const requestNumbers = new Map<number, number>()
  const calculationControllers = new Map<number, AbortController>()
  let scriptsLoadController: AbortController | null = null

  function abortCalculation(appliedIndicatorId: number) {
    const controller = calculationControllers.get(appliedIndicatorId)
    if (controller !== undefined) {
      calculationControllers.delete(appliedIndicatorId)
      controller.abort()
    }
  }

  function abortAllCalculations() {
    for (const controller of calculationControllers.values()) {
      controller.abort()
    }
    calculationControllers.clear()
  }

  function nextRequestNumber(appliedIndicatorId: number): number {
    const requestNumber = (requestNumbers.get(appliedIndicatorId) ?? 0) + 1
    requestNumbers.set(appliedIndicatorId, requestNumber)

    return requestNumber
  }

  function isLatestRequest(appliedIndicatorId: number, requestNumber: number): boolean {
    return requestNumbers.get(appliedIndicatorId) === requestNumber
  }

  const colorOptions = chartIndicatorApplication.listChartLineColorOptions()

  /**
   * 清單上每一列此刻的樣子。
   *
   * 這幾樣東西各自住在自己的地方（哪幾筆、哪幾筆在算、哪幾筆失敗、算出哪些線），
   * 因為它們各自變動的時機不同。但**畫面要的是一列**——讓它拿身分去查五次，
   * 等於要求它也會算同一把鑰匙，而那把鑰匙一旦兩邊算得不一樣，
   * 畫面會安靜地少畫一列的狀態，不會有任何地方報錯。
   */
  const appliedIndicatorRows = computed(() => appliedIndicators.value.map((appliedIndicator) => {
    const drawn = chartIndicators.value.find(
      indicator => indicator.appliedIndicatorId === appliedIndicator.id)

    return new AppliedIndicatorRowDto(
      appliedIndicator,
      chartIndicatorApplication.describeAppliedIndicatorParameters(appliedIndicator.parameters),
      calculatingIds.value.includes(appliedIndicator.id),
      failureMessages.value.get(appliedIndicator.id) ?? null,
      parameterMessages.value.get(appliedIndicator.id) ?? null,
      [
        ...(drawn?.levels ?? []).map(level => new AppliedIndicatorLineDto(
          level.lineKey, level.indicatorName, level.colorToken)),
        ...(drawn?.series ?? []).map(oneSeries => new AppliedIndicatorLineDto(
          oneSeries.lineKey, oneSeries.indicatorName, oneSeries.colorToken)),
      ],
      drawn?.drawsNothing ?? false,
      appliedIndicator.shownOnChart,
    )
  }))

  /**
   * 圖上真的畫出來的那幾筆。
   *
   * 與 `chartIndicators` 分開，因為它們回答的是兩個問題：那個是「算出了什麼」，
   * 這個是「現在看得到什麼」。避開顏色、判斷誰畫過哪條線一律問前者——
   * 收起來的那一支仍然佔著它的顏色，否則再打開時線會換一個顏色回來。
   *
   * 收起來時過時了的那一支，剛打開、新的答案還沒回來之前也不畫：
   * 舊的那一條講的是另一段行情。
   */
  const visibleChartIndicators = computed(() => chartIndicators.value.filter(
    indicator => !staleHiddenIds.value.has(indicator.appliedIndicatorId)
      && appliedIndicators.value.some(
        applied => applied.id === indicator.appliedIndicatorId && applied.shownOnChart)))

  /**
   * 收起這一筆的線，或把它拿回來。**要記住**——收起來與否是這一筆的一部分，
   * 與「他把那幾格調成什麼」同一份留存、同一個寫入點。
   *
   * 收起來時，還在算的那一次直接收掉（名額讓給看得到的），並記下它的答案過時了。
   * 拿回來時，答案沒過時就**不重算**——算出來的值一個字都不會變；過時了（或從來沒畫出來過）
   * 就立刻重算一次。
   */
  function toggleAppliedIndicatorVisibility(appliedIndicatorId: number) {
    appliedIndicators.value = appliedIndicators.value.map(
      applied => (applied.id === appliedIndicatorId
        ? applied.withShownOnChart(!applied.shownOnChart)
        : applied))
    rememberAppliedIndicators()

    const toggled = appliedIndicators.value.find(applied => applied.id === appliedIndicatorId)
    if (toggled === undefined) {
      return
    }

    if (!toggled.shownOnChart) {
      if (calculationControllers.has(appliedIndicatorId)) {
        abortCalculation(appliedIndicatorId)
        // 往前推一號：在飛的那一次就算回來了也認不得自己。
        nextRequestNumber(appliedIndicatorId)
        markStale(appliedIndicatorId)
      }

      return
    }

    const neverDrawn = !failureMessages.value.has(appliedIndicatorId)
      && !chartIndicators.value.some(indicator => indicator.appliedIndicatorId === appliedIndicatorId)
    if (staleHiddenIds.value.has(appliedIndicatorId) || neverDrawn) {
      void calculateOne(toggled)
    }
  }

  /** 還沒上圖那一筆的那幾格。同一個問法，只是問的是還沒上圖的那一筆。 */
  const pendingParameterFields = computed(
    () => chartIndicatorApplication.describeAppliedIndicatorParameters(
      pendingAppliedIndicator.value?.parameters ?? []))

  /** 這張圖挑得到的策略腳本：同一種行情的全部，已經在圖上的那幾支仍然挑得到。取不到清單時是空的。 */
  const selectableStrategyScripts = ref<ChartApplicableStrategyScriptDto[]>([])
  const strategyScriptsUnavailable = ref(false)
  let unmounted = false

  /**
   * 取這張圖挑得到的策略腳本，再把上次擺著的那幾支還原回來——清單是還原時唯一的真相。
   * 取不到清單時圖表照畫，只是沒有東西可挑、也還原不了。
   * 行情還沒回來時不算：第一次擺好位置時 `recalculateForRange` 會補算，這裡再算會讓同一批被算兩遍。
   */
  async function loadStrategyScripts() {
    scriptsLoadController?.abort()
    const controller = new AbortController()
    scriptsLoadController = controller

    try {
      const available = await strategyScriptApplication.listAvailableStrategyScripts(marketDataKind, controller.signal)
      selectableStrategyScripts.value = available.toChartApplicable()
    }
    catch (error: unknown) {
      if (error instanceof RequestAbortedError || controller.signal.aborted) {
        return
      }
      if (!(error instanceof LocalizedError)) {
        throw error
      }
      selectableStrategyScripts.value = []
      strategyScriptsUnavailable.value = true

      return
    }
    finally {
      if (scriptsLoadController === controller) {
        scriptsLoadController = null
      }
    }

    if (unmounted) {
      return
    }

    const restored = chartIndicatorApplication.restoreAppliedIndicators(
      marketDataKind, selectableStrategyScripts.value, lastAppliedIndicatorId)
    if (restored.length === 0) {
      return
    }

    lastAppliedIndicatorId += restored.length
    appliedIndicators.value = [...appliedIndicators.value, ...restored]
    for (const appliedIndicator of restored) {
      lastUsableAppliedIndicators.set(appliedIndicator.id, appliedIndicator)
    }

    if (current.value === null) {
      return
    }

    await calculateShown(restored)
  }

  /**
   * 使用者挑了一支——**唯一的入口**。
   *
   * 有旋鈕的先停下來讓他調；一個旋鈕都沒有的直接上圖，中間不多一步。
   * **這個判斷不是畫面的事**，而是那一筆自己答得出來的：多數策略腳本沒有旋鈕，
   * 為了少數有旋鈕的讓所有策略腳本都多一次確認，是拿多數人的每一次操作去補貼少數情況。
   */
  async function applyIndicator(strategyScript: ChartApplicableStrategyScriptDto) {
    lastAppliedIndicatorId += 1
    const prepared = chartIndicatorApplication.prepareAppliedIndicator(
      strategyScript, lastAppliedIndicatorId)

    if (!prepared.readyToApply) {
      pendingAppliedIndicator.value = prepared
      pendingParametersMessage.value = null
      return
    }

    await addToChart(prepared)
  }

  /** 調待上圖那一筆的其中一格。 */
  function changePendingParameterValue(parameterName: string, value: number) {
    const pending = pendingAppliedIndicator.value
    if (pending === null) {
      return
    }

    pendingAppliedIndicator.value = pending.withParameterValue(parameterName, value)
    pendingParametersMessage.value = null
  }

  /** 調好了：值合法才上圖，不合法就地說明、什麼都不算。 */
  async function confirmPendingIndicator() {
    const pending = pendingAppliedIndicator.value
    if (pending === null) {
      return
    }

    const message = chartIndicatorApplication.validateAppliedIndicatorParameters(
      pending.parameters)
    if (message !== null) {
      pendingParametersMessage.value = message
      return
    }

    pendingAppliedIndicator.value = null
    await addToChart(pending)
  }

  /** 不加了。那一筆從來沒有上過圖，所以沒有任何東西要收拾。 */
  function cancelPendingIndicator() {
    pendingAppliedIndicator.value = null
    pendingParametersMessage.value = null
  }

  /**
   * 改掉已經在圖上那一筆的值：記住它，並且**只有那一筆**重算。
   *
   * 填了用不了的值時**照樣把它留下**，只是不算也不記——畫面必須顯示使用者剛剛打的東西。
   * 這裡曾經直接不理它：格子裡留著他打的 0，清單那一列卻還寫著 20，
   * 而沒有任何一個字說為什麼。畫面自己跟自己矛盾，比什麼都不做更糟。
   */
  async function changeAppliedParameterValue(
    appliedIndicatorId: number, parameterName: string, value: number,
  ) {
    const applied = appliedIndicators.value.find(one => one.id === appliedIndicatorId)
    if (applied === undefined) {
      return
    }

    const changed = applied.withParameterValue(parameterName, value)
    appliedIndicators.value = appliedIndicators.value.map(
      one => (one.id === appliedIndicatorId ? changed : one))

    const message = chartIndicatorApplication.validateAppliedIndicatorParameters(
      changed.parameters)
    parameterMessages.value = withMessage(parameterMessages.value, appliedIndicatorId, message)
    if (message !== null) {
      return
    }

    chartIndicatorApplication.rememberAppliedIndicatorParameters(changed)
    // 這個值用得了，所以它就是這一筆最後一次能用的樣子。
    // **值用不了的那一次走不到這裡**（上面已經回頭），於是留存的仍是上一個能用的值。
    lastUsableAppliedIndicators.set(appliedIndicatorId, changed)
    rememberAppliedIndicators()
    // 收起來的等打開時再算：看不到的線換了值也看不到。
    if (!changed.shownOnChart) {
      markStale(appliedIndicatorId)
      return
    }
    await calculateOne(changed)
  }

  /**
   * 把「圖上擺著哪幾筆」寫下來——**唯一的寫入點**。
   *
   * 寫的是**能用的那一份**：成員與順序照畫面上那一份，但每一筆的值取它最後一次用得了的樣子。
   * 兩者只有在使用者正把一個用不了的值留在某一格裡時才不同。
   *
   * **收起來與否一律取畫面上那一份。** 那份「最後一次用得了的樣子」是為了值而留的快照，
   * 它上面的眼睛可能是好幾次操作之前的：拿它去寫，使用者在某一格填著用不了的值時
   * 按下的每一次眼睛都會安靜地寫回舊的樣子——而畫面上那隻眼睛明明是新的。
   */
  function rememberAppliedIndicators() {
    chartIndicatorApplication.rememberAppliedIndicators(marketDataKind, appliedIndicators.value.map(
      applied => (lastUsableAppliedIndicators.get(applied.id) ?? applied)
        .withShownOnChart(applied.shownOnChart)))
  }

  /** 換掉某一筆的說明；`null` 就是把它拿掉。 */
  function withMessage(
    messages: ReadonlyMap<number, LocalizedTextVo>, appliedIndicatorId: number, message: LocalizedTextVo | null,
  ): Map<number, LocalizedTextVo> {
    const changed = new Map(messages)
    if (message === null) {
      changed.delete(appliedIndicatorId)
    }
    else {
      changed.set(appliedIndicatorId, message)
    }

    return changed
  }

  /** 移除一筆：它的線、它的失敗說明、它在清單上的位置一起消失。 */
  function removeAppliedIndicator(appliedIndicatorId: number) {
    // 往前推一號並立即中止在途請求：釋放併發與後端名額，結果也不會加回圖上。
    abortCalculation(appliedIndicatorId)
    nextRequestNumber(appliedIndicatorId)
    appliedIndicators.value = appliedIndicators.value.filter(
      applied => applied.id !== appliedIndicatorId)
    chartIndicators.value = chartIndicators.value.filter(
      indicator => indicator.appliedIndicatorId !== appliedIndicatorId)
    forgetFailure(appliedIndicatorId)
    forgetStale(appliedIndicatorId)
    parameterMessages.value = withMessage(parameterMessages.value, appliedIndicatorId, null)
    lastUsableAppliedIndicators.delete(appliedIndicatorId)
    // 不寫的話它明天會回來，而使用者明明已經把它拿下來了。
    rememberAppliedIndicators()
  }

  /**
   * 真的加上去：記住這一次的值、記住清單變成了什麼，然後立刻算一次。
   *
   * 兩份記憶都要寫，因為它們回答的是兩個問題：
   * 「我習慣把這支調成幾」（下次挑一支新的時帶起始值）與
   * 「圖上擺著哪幾筆」（下次打開時還原）。
   */
  async function addToChart(appliedIndicator: AppliedIndicatorDto) {
    chartIndicatorApplication.rememberAppliedIndicatorParameters(appliedIndicator)
    appliedIndicators.value = [...appliedIndicators.value, appliedIndicator]
    // 加得進來的值必然用得了（有旋鈕的先驗過才上圖，沒旋鈕的沒有值可驗）。
    lastUsableAppliedIndicators.set(appliedIndicator.id, appliedIndicator)
    rememberAppliedIndicators()
    await calculateOne(appliedIndicator)
  }

  /**
   * 圖上那批 K 線或使用者正在看的那一段變了：等他停手，然後對**那一段**重算每一支。
   *
   * 「等停手」在這裡而不在領域裡，是因為它需要計時器：一個「等一下再做」的物件，
   * 行為只能靠推進時間來觀察，而領域物件在這個專案裡的價值正是不必推進時間就驗得動。
   * **要不要算**這個判斷仍然不在這裡——那是顯示區間自己回答的。
   */
  function recalculateForRange(
    chart: KCandleChartDto, range: ChartVisibleRangeVo, batchWasReplaced: boolean,
  ) {
    const previous = current.value
    const wasNeverSet = previous === null
    // 有兩件事會讓上一次算出來的不再算數，而它們是兩件不同的事：
    // **圖上那批 K 線被換掉了**，或者**他看的那一段移動了**。
    //
    // 前者由呼叫端直接說出來，不在這裡從欄位推。曾經推過——比對交易標的與彙總刻度，
    // 而那份清單永遠列不完：補齊填的是涵蓋範圍**之內**的洞，換回來一批多了幾根、
    // 交易標的、粗細與那一段卻一模一樣，於是線繼續畫著補齊之前的答案。
    // 「有沒有換一批」是取資料那一側本來就知道的事實，問它比猜它可靠。
    const isUnchanged = !batchWasReplaced && range.isSameAs(previous?.range ?? null)

    current.value = { chart, range }

    if (isUnchanged) {
      return
    }

    if (batchWasReplaced) {
      abortAllCalculations()
    }

    // 第一次擺好位置：還沒有任何一支在別的區間下算過，所以沒有東西需要「跟上」——
    // 但清單上可能已經有東西了。還原回來的那幾筆在行情之前就進了清單，
    // 而它們當時算不動（沒有「算哪一段」可用），這一刻才第一次有。
    //
    // 這條判斷原本只是「什麼都不做」，前提是「清單此刻必然是空的」（清單不留存）。
    // 留存讓那個前提消失了；規則沒有錯，是它的前提不在了。
    if (wasNeverSet) {
      if (appliedIndicators.value.length > 0) {
        // **不等停手**：第一次擺好位置不是拖動，等 300 毫秒只是讓圖空著。
        void recalculateEveryApplied()
      }

      return
    }

    if (settleTimer !== null) {
      clearTimeout(settleTimer)
    }

    settleTimer = setTimeout(() => {
      settleTimer = null
      void recalculateEveryApplied()
    }, SETTLE_MILLISECONDS)
  }

  /**
   * 圖上一根走完了：指標可用的資料真的多了一根，所以要重算——**不等停手**。
   * 一根才發生一次，節流它只會讓畫面慢半拍。
   */
  async function recalculateAfterKCandleClosed(chart: KCandleChartDto) {
    const range = current.value?.range
    if (range === undefined) {
      return
    }

    // 看不到最新那一根：走完的那一根不在他正在看的那一段裡，
    // 「可用的資料多了一根」對他的問題並不成立。
    if (!range.showsTheLatestKCandle(chart.latestKCandleOpenTime)) {
      return
    }
    current.value = { chart, range }

    await recalculateEveryApplied(true)
  }

  /**
   * `followingLiveEdge` 為真時是**畫面自己**跟著最新那一根重算的——使用者什麼都沒按，
   * 所以它不讓頂端那條「正在等」的進度條亮起來。拖動圖表之後的重算不算：那是使用者的手。
   */
  async function recalculateEveryApplied(followingLiveEdge = false) {
    await calculateShown(appliedIndicators.value, followingLiveEdge)
  }

  /** 只算看得到的那幾筆；收起來的記下過時了，打開時再算。 */
  async function calculateShown(
    candidates: readonly AppliedIndicatorDto[], followingLiveEdge = false,
  ) {
    for (const hidden of candidates.filter(appliedIndicator => !appliedIndicator.shownOnChart)) {
      markStale(hidden.id)
    }
    await Promise.all(candidates
      .filter(appliedIndicator => appliedIndicator.shownOnChart)
      .map(appliedIndicator => calculateOne(appliedIndicator, followingLiveEdge)))
  }

  /**
   * 圖沒了（取行情失敗、查無資料），線也留不得。
   *
   * 已套用的清單留著——使用者沒有取消掛任何一支，等圖回來它們會跟著重算。
   * 但那幾條線畫的是**上一批**行情：留在一張空圖上，它們不只看起來是錯的，
   * 還會繼續撐著價格軸。
   */
  function clearLines() {
    abortAllCalculations()
    chartIndicators.value = []
    staleHiddenIds.value = new Set()
  }

  /** 元件收掉時把還在等的那次也收掉，免得對一個已經不存在的畫面重算。 */
  function stopSettling() {
    unmounted = true
    scriptsLoadController?.abort()
    scriptsLoadController = null
    abortAllCalculations()
    if (settleTimer !== null) {
      clearTimeout(settleTimer)
      settleTimer = null
    }
  }

  /** 換一條線的顏色。圖上立刻換，不重算——算出來的值一個字都不會變。 */
  function changeLineColor(lineKey: string, colorToken: string) {
    chartIndicators.value = chartIndicatorApplication.changeChartLineColor(
      chartIndicators.value, lineKey, colorToken)
  }

  async function calculateOne(appliedIndicator: AppliedIndicatorDto, followingLiveEdge = false) {
    const inView = current.value
    // 圖上還沒有任何 K 線（系統沒起來、查無資料）：沒有東西可以算。
    if (inView === null || inView.chart.isEmpty) {
      return
    }
    const { chart, range } = inView

    abortCalculation(appliedIndicator.id)
    const controller = new AbortController()
    calculationControllers.set(appliedIndicator.id, controller)
    const requestNumber = nextRequestNumber(appliedIndicator.id)
    calculatingIds.value = [...calculatingIds.value, appliedIndicator.id]
    forgetFailure(appliedIndicator.id)

    try {
      const calculated = await calculationLimiter.run(async () => {
        // 排隊期間已被更新的要求取代、或畫面已收掉：不送，名額讓給下一個。
        if (unmounted || controller.signal.aborted || !isLatestRequest(appliedIndicator.id, requestNumber)) {
          return null
        }

        const calculate = followingLiveEdge
          ? chartIndicatorApplication.recalculateChartIndicator.bind(chartIndicatorApplication)
          : chartIndicatorApplication.calculateChartIndicator.bind(chartIndicatorApplication)

        return calculate(
          new ChartIndicatorRequestDto(
            appliedIndicator,
            chart.symbol,
            chart.interval.value,
            // 算的是使用者正在看的那一段，不是手上那一整批（後者兩側各多取了半段）。
            // 顯示區間是狀態不是參數，所以剛套用的那一支與早就套上的那幾支
            // 算的必然是同一段——沒有哪個呼叫點可以忘記帶它。
            //
            // 交出去的是那一段本身，不是它有幾格：一段裡有幾格取決於那個市場在這段時間
            // 裡實際開了多久，會收盤的市場照時間除下去會多出好幾倍。
            range.toObservationWindow(chart.latestKCandleOpenTime),
            drawnLinesExcept(appliedIndicator.id),
          ),
          controller.signal,
        )
      }, controller.signal)

      // 這一次已經不是那一支最新的要求了（使用者又換了一次標的，或已經把它移除）：
      // 這份結果講的是另一段行情，採用它就是在圖上畫一條沒有人要求過的線。
      if (calculated === null || controller.signal.aborted || !isLatestRequest(appliedIndicator.id, requestNumber)) {
        return
      }

      const replaced = [
        ...chartIndicators.value.filter(
          indicator => indicator.appliedIndicatorId !== appliedIndicator.id),
        calculated,
      ]
      // 依清單順序排好再配色：誰先算好不影響誰拿到哪個顏色。
      chartIndicators.value = chartIndicatorApplication.arrangeChartLineColors(
        appliedIndicators.value.flatMap(applied => replaced.filter(
          indicator => indicator.appliedIndicatorId === applied.id)))
      forgetStale(appliedIndicator.id)
    }
    catch (error: unknown) {
      if (
        !isLatestRequest(appliedIndicator.id, requestNumber)
        || error instanceof RequestAbortedError
        || controller.signal.aborted
      ) {
        return
      }

      // 這一筆失敗了，就只有這一筆不畫線。**上一輪那條也要收掉**——
      // 留著它，圖上就會有一條屬於另一段行情、卻看起來完全正常的線。
      chartIndicators.value = chartIndicators.value.filter(
        indicator => indicator.appliedIndicatorId !== appliedIndicator.id)
      failureMessages.value = new Map(failureMessages.value)
        .set(appliedIndicator.id, messageOf(error))
    }
    finally {
      if (calculationControllers.get(appliedIndicator.id) === controller) {
        calculationControllers.delete(appliedIndicator.id)
      }
      // 只拿掉這一次自己那一份：同一支較新的那一次可能還在排隊或在算。
      const ownPosition = calculatingIds.value.indexOf(appliedIndicator.id)
      calculatingIds.value = calculatingIds.value.filter((_, position) => position !== ownPosition)
    }
  }

  /**
   * 除了這一筆之外，圖上其他線的樣子。重算它時要避開那些顏色。
   *
   * 記憶身分也一起交出去：同一支策略腳本的另一筆畫的是**同一條線**，
   * 而那正是唯一該跳過記住的顏色的情況。
   */
  function drawnLinesExcept(appliedIndicatorId: number): DrawnChartLinesVo {
    const others = chartIndicators.value.filter(
      indicator => indicator.appliedIndicatorId !== appliedIndicatorId)

    return new DrawnChartLinesVo(
      others.flatMap(indicator => indicator.usedColorTokens),
      others.flatMap(indicator => indicator.drawnLineKeys),
    )
  }

  function forgetFailure(appliedIndicatorId: number) {
    if (!failureMessages.value.has(appliedIndicatorId)) {
      return
    }

    const remaining = new Map(failureMessages.value)
    remaining.delete(appliedIndicatorId)
    failureMessages.value = remaining
  }

  function messageOf(error: unknown): LocalizedTextVo {
    if (error instanceof BackendUnreachableError) {
      return translatedText('marketData.chartIndicatorPanel.backendUnreachable')
    }
    // 具名錯誤各自帶著要說的話（算式的問題、後端拒絕的原文）；沒帶的錯誤只剩工程師的原文，原樣呈現。
    if (error instanceof LocalizedError) {
      return error.localizedMessage
    }
    if (error instanceof Error) {
      return new UntranslatedTextVo(error.message)
    }

    return translatedText('marketData.chartIndicatorPanel.unexpectedCalculationError')
  }

  return {
    appliedIndicators,
    appliedIndicatorRows,
    chartIndicators,
    visibleChartIndicators,
    colorOptions,
    pendingAppliedIndicator,
    pendingParameterFields,
    pendingParametersMessage,
    selectableStrategyScripts,
    strategyScriptsUnavailable,
    loadStrategyScripts,
    applyIndicator,
    changePendingParameterValue,
    confirmPendingIndicator,
    cancelPendingIndicator,
    changeAppliedParameterValue,
    removeAppliedIndicator,
    toggleAppliedIndicatorVisibility,
    recalculateForRange,
    recalculateAfterKCandleClosed,
    clearLines,
    stopSettling,
    changeLineColor,
  }
}
