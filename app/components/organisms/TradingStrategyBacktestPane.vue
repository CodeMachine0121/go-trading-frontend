<script setup lang="ts">
import Decimal from 'decimal.js'
import AppAlert from '~/components/atoms/AppAlert.vue'
import AppBadge from '~/components/atoms/AppBadge.vue'
import AppButton from '~/components/atoms/AppButton.vue'
import AppPanel from '~/components/atoms/AppPanel.vue'
import AppIcon from '~/components/atoms/AppIcon.vue'
import BacktestConditionFields from '~/components/molecules/BacktestConditionFields.vue'
import BacktestRuleGuideDialog from '~/components/molecules/BacktestRuleGuideDialog.vue'
import BacktestRunPanel from '~/components/organisms/BacktestRunPanel.vue'
import ParameterSweepFields from '~/components/molecules/ParameterSweepFields.vue'
import WalkForwardValidationFields from '~/components/molecules/WalkForwardValidationFields.vue'
import { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import type { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import { ParameterSweepDto } from '~/domain/models/dto/parameter-sweep-dto'
import type { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import type { BacktestApplication } from '~/application/backtest-application'
import type { TradingSymbolApplication } from '~/application/trading-symbol-application'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import type { PositionSizingMode } from '~/domain/models/vo/position-sizing-mode-vo'
import type { FillTiming } from '~/domain/models/vo/fill-timing-vo'
import { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import { ContractBacktestTermsDto } from '~/domain/models/dto/contract-backtest-terms-dto'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'
import { BacktestRunListQueryDto } from '~/domain/models/dto/backtest-run-list-query-dto'
import { useBacktestExecution } from '~/composables/use-backtest-execution'
import { useTradingStrategyBacktestRun } from '~/composables/use-trading-strategy-backtest-run'
import { useI18n } from 'vue-i18n'
import type { BacktestField } from '~/domain/errors/backtest-field-error'
import type { ContractTradingMode } from '~/domain/models/vo/contract-trading-mode-vo'

// 有機體：重演這一份交易策略。
//
// 它與重演一支策略腳本那一塊做的是同一件事，少了兩格：**算式與彙總刻度**。
// 那兩樣都是那份交易策略自己說的——每個信號來源各帶一支腳本與一個刻度。
// 在這裡畫一個挑得動的選單，等於在畫面上放第二個答案。
const {
  backtestApplication,
  tradingSymbolApplication,
  timeZone,
  tradingStrategyId,
  savedGeneration,
  backendUnreachable = false,
  marketDataKind = 'kCandle',
  replaysOnContractAccount = false,
  active = true,
  sweepableParameters = [],
} = defineProps<{
  backtestApplication: BacktestApplication
  tradingSymbolApplication: TradingSymbolApplication
  timeZone: TimeZoneDto
  /** 要重演哪一份。還沒存過的那一份是 `null`——沒有東西可以指名。 */
  tradingStrategyId: number | null
  /**
   * 這一份被存過幾次。
   *
   * 存過一次，上一張成績單說的就是上一版的規則了——留著它比清掉更糟，
   * 因為它看起來仍然是「這一份」的成績。
   */
  savedGeneration: number
  /** 後端連不上時執行鍵一併停用：按了也沒用，不要讓他按。 */
  backendUnreachable?: boolean
  /** 這一份吃哪一種行情——決定「回測照什麼規則走」讀哪一份。 */
  marketDataKind?: MarketDataKind
  /** 這一份是合約交易策略：在合約帳戶上重演，多問槓桿、滑點與這一次的交易模式。 */
  replaysOnContractAccount?: boolean
  /** 目前這個分頁是否可見；隱藏時暫停下方回測列表輪詢。 */
  active?: boolean
  /** 這一份的信號來源各自宣告的參數，參數掃描可以拿來掃。 */
  sweepableParameters?: readonly ParameterSweepScriptParameterDto[]
}>()

const symbol = ref('')
// 彙總刻度由那份交易策略自己說，所以這一格是唯讀的一句話；
// 它仍然要一個繫結的值，因為條件那一塊是兩種受測對象共用的。
const aggregationInterval = ref('')

const backtestRun = useTradingStrategyBacktestRun(backtestApplication)

// 下方那份「我的回測」只列這一份交易策略的；還沒存過的那一份沒有東西可列。
const runScope = computed(() => new BacktestRunListQueryDto(null, null, tradingStrategyId))

const { t } = useI18n()
const { localize } = useLocalizedText()

/** 這一格被指出的問題，照目前的語言說出來；沒有問題就是 `null`。 */
function fieldMessage(field: BacktestField): string | null {
  const message = backtestRun.messageFor(field)

  return message === null ? null : localize(message)
}

// 這一次怎麼操作，以及跟著它走的成交時點。合約帳戶沒有這個選擇：那一格不出現，也不送。
const { execution, overview: executionOverview, fillTiming, splitPortfolioEqually } = useBacktestExecution(backtestApplication)
const executionModeOptions = backtestApplication.listExecutionModeOptions()

const positionSizingModeOptions = backtestApplication.listPositionSizingModeOptions()

// 回測照什麼規則走。兩種受測對象讀的是同一份——規則本來就是同一套。
const signalReadings = backtestApplication.listSignalReadings()
// 合約交易策略讀的是合約那一份規則。
const backtestRules = computed(
  () => backtestApplication.listBacktestRules(marketDataKind, execution.value.executionMode))
// 交易模式是這一次回測自己的：同一份交易策略可以分別看做多與做空的成績。
const contractTradingModeOptions = backtestApplication.listContractTradingModeOptions()
const ruleGuideOpen = ref(false)

const defaultTimeRange = backtestApplication.defaultTimeRange(new Date())
const startTime = ref(timeZone.formatMinuteInput(defaultTimeRange.startTime))
const endTime = ref(timeZone.formatMinuteInput(defaultTimeRange.endTime))

const initialCapital = ref(backtestApplication.defaultInitialCapital().toString())
const positionSizingMode = ref<string>(backtestApplication.defaultPositionSizingMode())
const positionSizingValue = ref('50')
// 兩個出場距離。預設留白，而留白就是不模擬。
//
// 它們在這一邊是**填得動的輸入框**，而不是彙總刻度那種一句話：
// 刻度是那份交易策略自己說的，而一份交易策略對「它的主人能忍多少」沒有意見。
const stopLossPercentage = ref('')
const takeProfitPercentage = ref('')
// 兩個費率。**預設留白，而留白就是不收費**——同樣的理由：
// 替既有的每一次重演補一個「常見費率」，就是在沒有人動手的情況下
// 改掉使用者手上每一張成績單。
const entryCostPercentage = ref('')
const exitCostPercentage = ref('')
// 合約重演多問的那三格。槓桿與滑點留白就是「沒說」；交易模式從第一個選項（多空反手）開始。
const leverage = ref('')
const tradingMode = ref<string>(contractTradingModeOptions[0]?.value ?? 'longShort')
const slippagePercentage = ref('')
// 短線回測多問的兩格。成交時點的預設跟著執行模式走；驗證起點留白就是不切分。
const fillTimingOptions = backtestApplication.listFillTimingOptions()
const validationStartTime = ref('')

// 參數掃描的軸。沒有軸就是只跑這一組條件——送出去的與沒有參數掃描以前一字不差。
const parameterSweepAxes = ref<readonly ParameterSweepAxisDto[]>([])
// 這一次真的算數的那幾軸。執行設定用不到掃描時一軸都不算，填過的留著等切回來——
// 藏起來的軸不能停用看得見的格子，也不能擋下送出。
const effectiveParameterSweepAxes = computed(
  () => executionOverview.value.allowsSegmentsAndSweeps ? parameterSweepAxes.value : [])
const parameterSweepOverview = computed(
  () => backtestApplication.describeParameterSweep(new ParameterSweepDto(effectiveParameterSweepAxes.value)))
const parameterSweepFieldOptions = computed(() => backtestApplication.listParameterSweepFieldOptions(
  replaysOnContractAccount, sweepableParameters))
// 交易策略改存後拿掉或改名了一個信號來源或參數，指著已經不在的東西的那一軸就一起拿掉：
// 留著它只會是一個空白的選單，與一個交易服務一定會拒絕的請求。
watch(parameterSweepFieldOptions, () => {
  parameterSweepAxes.value = backtestApplication.keepOfferedParameterSweepAxes(
    replaysOnContractAccount, sweepableParameters, parameterSweepAxes.value)
})

// 滾動驗證建在掃描軸之上：沒有軸就沒有它。開關從關著開始，選優指標從總報酬率開始。
const walkForwardValidation = ref(new WalkForwardValidationDto(false, '', '', 'totalReturnRate'))
const submitsWalkForwardValidation = computed(
  () => effectiveParameterSweepAxes.value.length > 0 && walkForwardValidation.value.enabled)
// 窗格數照使用者填的起訖與每次掃描的格數即時試算——只是提示，最後以交易服務為準。
const walkForwardValidationOverview = computed(() => backtestApplication.describeWalkForwardValidation(
  walkForwardValidation.value,
  timeZone.parseMinuteInput(startTime.value),
  timeZone.parseMinuteInput(endTime.value),
  parameterSweepOverview.value.cellCount,
  new Date()))
/** 放不下任何一個窗格、或窗格多過上限：送出鍵停用，按了交易服務也一定拒絕。 */
const walkForwardValidationBlocksSubmission = computed(
  () => submitsWalkForwardValidation.value && walkForwardValidationOverview.value.blocksSubmission)
// 掃描軸全部拿掉時滾動驗證跟著關掉：再加一軸時它不會自己開著冒出來。填過的長度留著。
watch(() => parameterSweepAxes.value.length === 0, (hasNoAxis) => {
  if (hasNoAxis) {
    const current = walkForwardValidation.value
    walkForwardValidation.value = new WalkForwardValidationDto(
      false, current.tuningStretchDays, current.validationStretchDays, current.selectionMetric)
  }
})

// 規則被改存過之後，上一次那次重演說的就是上一版了。
watch(() => savedGeneration, () => backtestRun.clear())

// 瀏覽器自己的檢查要留著：數字格裡打了 `5e` 這種字，它交出來的值是空的，與「沒填」分不出來，
// 只有它知道那一格讀不懂。所以每一條送出的路都走表單的 submit，不直接呼叫這裡；
// 收小數的格子標 step="any"，數字合不合理仍然由 domain 說。
async function runBacktest() {
  if (replaysOnContractAccount) {
    await backtestRun.runContract(buildRequest, () => new ContractBacktestTermsDto(
      conditionNumber('leverage', leverage.value),
      tradingMode.value as ContractTradingMode,
    ))

    return
  }

  await backtestRun.run(buildRequest)
}

function buildRequest(): TradingStrategyBacktestRequestDto {
  return new TradingStrategyBacktestRequestDto(
    tradingStrategyId ?? 0,
    symbol.value,
    timeZone.parseMinuteInput(startTime.value),
    timeZone.parseMinuteInput(endTime.value),
    new Decimal(initialCapital.value === '' ? Number.NaN : initialCapital.value),
    positionSizingMode.value as PositionSizingMode,
    new Decimal(positionSizingValue.value === '' ? Number.NaN : positionSizingValue.value),
    // 留白是零，而零就是「沒有這個出場」。上面兩格留白讀成 `NaN`（一個錯誤），
    // 這兩格讀成零（一個意思）——因為沒填初始資金是一件事情沒講完，
    // 而沒填停損距離本來就是一個完整的回答。
    conditionNumber('stopLossPercentage', stopLossPercentage.value),
    conditionNumber('takeProfitPercentage', takeProfitPercentage.value),
    // 兩個費率與上面兩格同一條規則：留白讀成零，而零就是「這一側不收費」。
    conditionNumber('entryCostPercentage', entryCostPercentage.value),
    conditionNumber('exitCostPercentage', exitCostPercentage.value),
    // 滑點同一條規則：留白讀成零，而零就是「不計」。現貨與合約都送這一格。
    conditionNumber('slippagePercentage', slippagePercentage.value),
    fillTiming.value as FillTiming,
    // 留白就是不切分；填了就照使用者的時區讀成那一刻。滾動驗證開著時不送——窗格自己切，
    // 那一格也已經藏起來了，藏起來的字不能擋下送出。
    submitsWalkForwardValidation.value || validationStartTime.value === ''
      ? null
      : timeZone.parseMinuteInput(validationStartTime.value),
    effectiveParameterSweepAxes.value.length === 0 ? null : new ParameterSweepDto(effectiveParameterSweepAxes.value),
    walkForwardValidation.value,
    replaysOnContractAccount ? null : execution.value,
  )
}

/**
 * 一格回測條件送出去的數字。留白是零，而零就是「沒說」。
 * 被掃的那一格也是零：它停用前留下的字不算數——每一格都照掃描軸的值跑，
 * 使用者也改不動一格停用的輸入框，所以不能讓它擋下送出。
 */
function conditionNumber(field: ParameterSweepField, value: string): Decimal {
  return parameterSweepOverview.value.sweptFields.includes(field) || value === '' ? new Decimal(0) : new Decimal(value)
}
</script>

<template>
  <form
    class="trading-strategy-backtest-pane"
    @submit.prevent="runBacktest"
  >
    <!--
      還沒存過的那一份沒有東西可以指名。說清楚下一步是先存，
      比讓他填完四格再被擋下來好。
    -->
    <AppAlert
      v-if="tradingStrategyId === null"
      tone="info"
      data-testid="trading-strategy-backtest-unsaved"
    >
      {{ t('backtest.tradingStrategyBacktestPane.unsaved') }}
    </AppAlert>

    <AppPanel :title="t('backtest.common.conditionsTitle')">
      <template #meta>
        <AppBadge variant="info">
          {{ t('backtest.common.onlyThisRun') }}
        </AppBadge>
        <AppButton
          type="button"
          variant="ghost"
          size="small"
          :label="t('backtest.common.ruleGuideTitle')"
          data-testid="backtest-rule-guide-button"
          @click="ruleGuideOpen = true"
        >
          <AppIcon name="info" />
        </AppButton>
      </template>

      <BacktestConditionFields
        v-model:execution="execution"
        v-model:symbol="symbol"
        v-model:aggregation-interval="aggregationInterval"
        v-model:start-time="startTime"
        v-model:end-time="endTime"
        v-model:initial-capital="initialCapital"
        v-model:position-sizing-mode="positionSizingMode"
        v-model:position-sizing-value="positionSizingValue"
        v-model:stop-loss-percentage="stopLossPercentage"
        v-model:take-profit-percentage="takeProfitPercentage"
        v-model:entry-cost-percentage="entryCostPercentage"
        v-model:exit-cost-percentage="exitCostPercentage"
        v-model:leverage="leverage"
        v-model:slippage-percentage="slippagePercentage"
        v-model:trading-mode="tradingMode"
        v-model:fill-timing="fillTiming"
        v-model:validation-start-time="validationStartTime"
        :execution-mode-options="executionModeOptions"
        :execution-overview="executionOverview"
        :execution-mode-error="fieldMessage('executionMode')"
        :deposit-amount-error="fieldMessage('depositAmount')"
        :order-sizing-value-error="fieldMessage('orderSizingValue')"
        :force-deploy-days-before-end-error="fieldMessage('forceDeployDaysBeforeEnd')"
        :portfolio-symbols-error="fieldMessage('portfolioSymbols') ?? fieldMessage('symbol')"
        :portfolio-weights-error="fieldMessage('portfolioWeights')"
        :fill-timing-options="fillTimingOptions"
        :fill-timing-error="fieldMessage('fillTiming')"
        :validation-start-time-error="fieldMessage('validationStartTime')"
        :replays-on-contract-account="replaysOnContractAccount"
        :contract-trading-mode-options="contractTradingModeOptions"
        :leverage-error="fieldMessage('leverage')"
        :trading-mode-error="fieldMessage('tradingMode')"
        :slippage-error="fieldMessage('slippage')"
        :trading-symbol-application="tradingSymbolApplication"
        :time-zone="timeZone"
        :aggregation-interval-options="[]"
        :aggregation-interval-note="t('backtest.tradingStrategyBacktestPane.aggregationIntervalNote')"
        :position-sizing-mode-options="positionSizingModeOptions"
        :running="backtestRun.running.value"
        :disabled="tradingStrategyId === null
          || backendUnreachable || backtestRun.backendUnreachable.value
          || walkForwardValidationBlocksSubmission"
        :symbol-error="fieldMessage('symbol')"
        :time-range-error="fieldMessage('timeRange')"
        :initial-capital-error="fieldMessage('initialCapital')"
        :position-sizing-value-error="fieldMessage('positionSizingValue')"
        :exit-levels-error="fieldMessage('exitLevels')"
        :transaction-costs-error="fieldMessage('transactionCosts')"
        :swept-fields="parameterSweepOverview.sweptFields"
        :submits-parameter-sweep="effectiveParameterSweepAxes.length > 0"
        :submits-walk-forward-validation="submitsWalkForwardValidation"
        @split-portfolio-equally="splitPortfolioEqually"
      >
        <ParameterSweepFields
          v-if="executionOverview.allowsSegmentsAndSweeps"
          v-model="parameterSweepAxes"
          :options="parameterSweepFieldOptions"
          :overview="parameterSweepOverview"
          :axis-errors="[fieldMessage('parameterSweepFirstAxis'), fieldMessage('parameterSweepSecondAxis')]"
          :error="fieldMessage('parameterSweep')"
          :disabled="backtestRun.running.value"
        >
          <WalkForwardValidationFields
            v-if="parameterSweepAxes.length > 0"
            v-model="walkForwardValidation"
            :overview="walkForwardValidationOverview"
            :error="fieldMessage('walkForwardValidation')"
            :disabled="backtestRun.running.value"
          />
        </ParameterSweepFields>
      </BacktestConditionFields>
    </AppPanel>

    <!--
      這幾則說明的語氣與措辭刻意與重演一支腳本一字不差：
      同一份算式壞掉時，兩個地方不該講出兩種故事。
    -->
    <AppAlert
      v-if="backtestRun.parameterNotDeclaredMessage.value"
      tone="danger"
      data-testid="backtest-parameter-not-declared-alert"
    >
      {{ t('backtest.tradingStrategyBacktestPane.parameterNotDeclared', { message: localize(backtestRun.parameterNotDeclaredMessage.value) }) }}
    </AppAlert>

    <AppAlert
      v-if="backtestRun.scriptFailedMessage.value"
      tone="danger"
      data-testid="backtest-script-failed-alert"
    >
      {{ t('backtest.tradingStrategyBacktestPane.scriptFailed', { message: localize(backtestRun.scriptFailedMessage.value) }) }}
    </AppAlert>

    <AppAlert
      v-else-if="backtestRun.requestRejectedMessage.value"
      tone="warning"
      data-testid="backtest-request-rejected-alert"
    >
      {{ t('backtest.common.requestRejected', { message: localize(backtestRun.requestRejectedMessage.value) }) }}
    </AppAlert>

    <!--
      沒在允許時間內跑完不是算式的錯，也不是後端壞了：是這一段太長或刻度太細。
      說成前兩者，都會讓人去改一個沒有問題的東西。
    -->
    <AppAlert
      v-else-if="backtestRun.timeAllowanceSpentMessage.value"
      tone="warning"
      data-testid="backtest-time-allowance-spent-alert"
    >
      {{ t('backtest.common.timeAllowanceSpent', { message: localize(backtestRun.timeAllowanceSpentMessage.value) }) }}
    </AppAlert>

    <AppAlert
      v-else-if="backtestRun.serverErrorMessage.value"
      tone="danger"
      data-testid="backtest-server-error-alert"
    >
      {{ t('backtest.common.serverError', { message: localize(backtestRun.serverErrorMessage.value) }) }}
      <template #action>
        <AppButton
          type="submit"
          variant="secondary"
          size="small"
          :disabled="backtestRun.running.value"
        >
          {{ t('backtest.common.retry') }}
        </AppButton>
      </template>
    </AppAlert>

    <AppAlert
      v-else-if="backtestRun.backendUnreachable.value"
      tone="danger"
      data-testid="backtest-unreachable-alert"
    >
      {{ t('backtest.common.unreachable') }}
    </AppAlert>

    <AppAlert
      v-else-if="backtestRun.ownerLimitMessage.value"
      tone="warning"
      data-testid="backtest-owner-limit-alert"
    >
      {{ localize(backtestRun.ownerLimitMessage.value) }}
    </AppAlert>

    <AppAlert
      v-else-if="backtestRun.result.value"
      tone="success"
      data-testid="backtest-submitted-alert"
    >
      {{ t('backtest.runs.submitted', { id: backtestRun.result.value.id }) }}
    </AppAlert>

    <p
      v-else-if="tradingStrategyId !== null"
      class="trading-strategy-backtest-pane__placeholder"
      data-testid="backtest-placeholder"
    >
      {{ t('backtest.tradingStrategyBacktestPane.placeholder') }}
    </p>

    <BacktestRunPanel
      v-if="tradingStrategyId !== null"
      :backtest-application="backtestApplication"
      :time-zone="timeZone"
      :scope="runScope"
      :empty-message="t('backtest.runs.emptyHere')"
      :submitted-run="backtestRun.result.value"
      :active="active"
    />

    <BacktestRuleGuideDialog
      :open="ruleGuideOpen"
      :signal-readings="signalReadings"
      :rules="backtestRules"
      @close="ruleGuideOpen = false"
    />
  </form>
</template>

<style scoped lang="scss">
.trading-strategy-backtest-pane {
  display: flex;
  flex-direction: column;
  gap: spacing('sm');

  &__placeholder {
    margin: 0;
    border: 1px dashed color('border-strong');
    border-radius: radius('md');
    padding: spacing('xl') spacing('md');
    color: color('text-faint');
    font-size: font-size('sm');
    text-align: center;
  }
}
</style>
