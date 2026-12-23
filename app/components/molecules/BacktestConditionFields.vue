<script setup lang="ts">
import AppButton from '~/components/atoms/AppButton.vue'
import AppInput from '~/components/atoms/AppInput.vue'
import AppSelect from '~/components/atoms/AppSelect.vue'
import AppCheckbox from '~/components/atoms/AppCheckbox.vue'
import BacktestPortfolioFields from '~/components/molecules/BacktestPortfolioFields.vue'
import DcaAccumulationFields from '~/components/molecules/DcaAccumulationFields.vue'
import FormField from '~/components/molecules/FormField.vue'
import SymbolField from '~/components/molecules/SymbolField.vue'
import ContractSymbolField from '~/components/molecules/ContractSymbolField.vue'
import type { TradingSymbolApplication } from '~/application/trading-symbol-application'
import type { AggregationIntervalOptionDto } from '~/domain/models/dto/aggregation-interval-option-dto'
import type { PositionSizingModeOptionDto } from '~/domain/models/dto/position-sizing-mode-option-dto'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import type { ContractTradingModeOptionDto } from '~/domain/models/dto/contract-trading-mode-option-dto'
import { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import type { BacktestExecutionOverviewDto } from '~/domain/models/dto/backtest-execution-overview-dto'
import type { ExecutionModeOptionDto } from '~/domain/models/dto/execution-mode-option-dto'
import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import type { FillTimingOptionDto } from '~/domain/models/dto/fill-timing-option-dto'
import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import { useI18n } from 'vue-i18n'

// 分子：回測要問使用者的那幾件事。
//
// 它一條規則都不判斷：哪一格出了問題、押注模式旁邊要不要出現一格，都由外面告訴它。
// 「只有全押不用填」寫進這裡，多一種不必填的模式時它會安靜地繼續要求填數字。
const {
  tradingSymbolApplication,
  timeZone,
  aggregationIntervalOptions,
  positionSizingModeOptions,
  running = false,
  disabled = false,
  symbolError = null,
  timeRangeError = null,
  initialCapitalError = null,
  positionSizingValueError = null,
  exitLevelsError = null,
  transactionCostsError = null,
  replaysOnContractAccount = false,
  contractTradingModeOptions = [],
  leverageError = null,
  tradingModeError = null,
  slippageError = null,
  fillTimingOptions = [],
  fillTimingError = null,
  validationStartTimeError = null,
  sweptFields = [],
  submitsParameterSweep = false,
  submitsWalkForwardValidation = false,
  executionModeOptions,
  executionOverview,
  executionModeError = null,
  depositAmountError = null,
  orderSizingValueError = null,
  forceDeployDaysBeforeEndError = null,
  portfolioSymbolsError = null,
  portfolioWeightsError = null,
} = defineProps<{
  tradingSymbolApplication: TradingSymbolApplication
  timeZone: TimeZoneDto
  aggregationIntervalOptions: readonly AggregationIntervalOptionDto[]
  positionSizingModeOptions: readonly PositionSizingModeOptionDto[]
  running?: boolean
  /** 按了也沒用的時候（例如後端連不上）就不要讓他按。 */
  disabled?: boolean
  symbolError?: string | null
  timeRangeError?: string | null
  initialCapitalError?: string | null
  positionSizingValueError?: string | null
  /**
   * 出場價位那一組旁邊要說的話。
   *
   * 一則訊息蓋住兩格，因為它們併排填成一組，
   * 而那句話已經說出是止損還是止盈那一格。
   */
  exitLevelsError?: string | null
  /**
   * 交易成本那一組旁邊要說的話。
   *
   * 一則訊息蓋住兩格，與出場價位同一個判斷：它們併排填成一組，
   * 而那句話已經說出是進場還是出場那一格。
   */
  transactionCostsError?: string | null
  /**
   * 彙總刻度不由填表的人挑時，要在那一格說的話。
   *
   * 給了它就不畫選單。重演一份交易策略時刻度是那幾個信號來源自己說的——
   * 畫一個挑得動的選單，等於在畫面上放第二個答案而沒有規則說哪一個贏。
   */
  aggregationIntervalNote?: string | null
  /**
   * 這一次是在合約帳戶上重演：標的從合約標的清單挑，多問槓桿與交易模式，
   * 「只做現貨」那一句換成合約重演怎麼算。
   */
  replaysOnContractAccount?: boolean
  /** 交易模式選單的選項：重演一支合約腳本與一份合約交易策略都由這一次挑。 */
  contractTradingModeOptions?: readonly ContractTradingModeOptionDto[]
  leverageError?: string | null
  tradingModeError?: string | null
  slippageError?: string | null
  /** 成交時點的選項；四個回測去處都有這一格。 */
  fillTimingOptions?: readonly FillTimingOptionDto[]
  fillTimingError?: string | null
  validationStartTimeError?: string | null
  /** 被參數掃描接手的那幾格：不給填，並說明值由掃描決定。 */
  sweptFields?: readonly ParameterSweepField[]
  /** 這一次送出的是參數掃描：送出鍵照實說。 */
  submitsParameterSweep?: boolean
  /**
   * 這一次送出的是滾動驗證：送出鍵照實說，驗證起點那一格不出現——
   * 窗格自己切調參段與驗證段，留著那一格只會讓人以為它還算數。
   */
  submitsWalkForwardValidation?: boolean
  /** 執行模式的選項。只有現貨重演問這一格。 */
  executionModeOptions: readonly ExecutionModeOptionDto[]
  /** 照這一次的執行設定，下面該問哪幾格。 */
  executionOverview: BacktestExecutionOverviewDto
  executionModeError?: string | null
  depositAmountError?: string | null
  orderSizingValueError?: string | null
  forceDeployDaysBeforeEndError?: string | null
  portfolioSymbolsError?: string | null
  portfolioWeightsError?: string | null
}>()

const emit = defineEmits<{ splitPortfolioEqually: [] }>()

const execution = defineModel<BacktestExecutionDto>('execution', { required: true })
const symbol = defineModel<string>('symbol', { required: true })
// 投資組合正在挑的那一個，從單一標的那一格開始，之後各挑各的：
// 那一格與工作區的另一個去處共用，挑進投資組合不該把它換掉。
const portfolioSymbol = ref(symbol.value)
const aggregationInterval = defineModel<string>('aggregationInterval', { required: true })
const startTime = defineModel<string>('startTime', { required: true })
const endTime = defineModel<string>('endTime', { required: true })
const initialCapital = defineModel<string>('initialCapital', { required: true })
const positionSizingMode = defineModel<string>('positionSizingMode', { required: true })
const positionSizingValue = defineModel<string>('positionSizingValue', { required: true })
// 兩個出場距離。預設留白，而留白就是不模擬——這張表單上唯一
// 「不填也是一個意思」的兩格，所以那一組旁邊要把這件事說出來。
const stopLossPercentage = defineModel<string>('stopLossPercentage', { required: true })
const takeProfitPercentage = defineModel<string>(
  'takeProfitPercentage', { required: true })
// 兩個費率。預設留白，而留白就是不收費——與上面那一組一樣「不填也是一個意思」，
// 但**規則不同**：出場留白時沿用進場，而不是各自獨立。
// 兩組就擺在一起，所以那句話非說不可。
const entryCostPercentage = defineModel<string>('entryCostPercentage', { required: true })
const exitCostPercentage = defineModel<string>('exitCostPercentage', { required: true })
// 合約重演多問的那三格。槓桿與滑點留白就是「沒說」：一倍、不計滑點。
const leverage = defineModel<string>('leverage', { default: '' })
const tradingMode = defineModel<string>('tradingMode', { default: '' })
const slippagePercentage = defineModel<string>('slippagePercentage', { default: '' })
// 短線回測多問的兩格。成交時點從收盤成交開始；驗證起點留白就是不切分。
const fillTiming = defineModel<string>('fillTiming', { default: 'close' })
const validationStartTime = defineModel<string>('validationStartTime', { default: '' })

/** 現在選著的那一種成交時點，它的說明寫在選單下面。 */
const selectedFillTiming = computed(
  () => fillTimingOptions.find(option => option.value === fillTiming.value))

/** 現在選著的那一種交易模式，它的說明寫在選單下面。 */
const selectedContractTradingMode = computed(
  () => contractTradingModeOptions.find(option => option.value === tradingMode.value))
/**
 * 目前這個模式旁邊要不要出現一格，以及那一格叫什麼。
 *
 * 那一格的**數字留在自己的 ref 裡**，不隨模式切換清掉：使用者在百分比填了 50、
 * 切去全押看一眼、再切回來，50 還在——他本來就沒有改過它。
 */
const selectedPositionSizingMode = computed(
  () => positionSizingModeOptions.find(option => option.value === positionSizingMode.value))

const { t } = useI18n()
const { localize } = useLocalizedText()

/** 換掉其中一組，其餘照舊。 */
function updateExecution(changes: Partial<BacktestExecutionDto>) {
  const changed = { ...execution.value, ...changes }
  execution.value = new BacktestExecutionDto(changed.executionMode, changed.dcaAccumulation, changed.portfolio)
}

/** 合約帳戶沒有執行模式與投資組合：不論執行設定是什麼，畫的都是合約那一張表單。 */
const accumulates = computed(() => !replaysOnContractAccount && executionOverview.accumulates)
const allowsSegmentsAndSweeps = computed(
  () => replaysOnContractAccount || executionOverview.allowsSegmentsAndSweeps)

function isSwept(field: ParameterSweepField): boolean {
  return sweptFields.includes(field)
}
</script>

<template>
  <div class="backtest-condition-fields">
    <!-- 執行模式排第一：它決定下面要問哪幾格。合約帳戶沒有這個選擇。 -->
    <FormField
      v-if="!replaysOnContractAccount"
      :label="t('backtest.conditionFields.executionMode')"
      :hint="localize(executionOverview.modeDescription)"
      :error-message="executionModeError"
    >
      <AppSelect
        :model-value="execution.executionMode"
        data-testid="backtest-execution-mode-select"
        @update:model-value="updateExecution({ executionMode: $event as ExecutionMode })"
      >
        <option
          v-for="modeOption in executionModeOptions"
          :key="modeOption.value"
          :value="modeOption.value"
        >
          {{ localize(modeOption.label) }}
        </option>
      </AppSelect>
    </FormField>

    <!-- 兩份清單、兩個欄位：同一個名字在現貨與合約是兩個商品，從現貨清單挑合約會挑錯。 -->
    <template v-if="!replaysOnContractAccount">
      <AppCheckbox
        :model-value="execution.portfolio.enabled"
        :label="t('backtest.portfolio.enable')"
        :description="t('backtest.portfolio.enableHint')"
        data-testid="backtest-portfolio-toggle"
        @update:model-value="updateExecution({
          portfolio: new BacktestPortfolioDto($event, execution.portfolio.holdings),
        })"
      />
      <BacktestPortfolioFields
        v-if="executionOverview.portfolio"
        v-model:symbol="portfolioSymbol"
        class="backtest-condition-fields__portfolio"
        :model-value="execution.portfolio"
        :overview="executionOverview.portfolio"
        :trading-symbol-application="tradingSymbolApplication"
        :symbols-error="portfolioSymbolsError"
        :weights-error="portfolioWeightsError"
        @update:model-value="updateExecution({ portfolio: $event })"
        @split-equally="emit('splitPortfolioEqually')"
      />
      <SymbolField
        v-else
        v-model="symbol"
        :trading-symbol-application="tradingSymbolApplication"
        :error-message="symbolError"
      />
    </template>
    <ContractSymbolField
      v-else
      v-model="symbol"
      :trading-symbol-application="tradingSymbolApplication"
      :error-message="symbolError"
    />

    <FormField
      :label="t('backtest.conditionFields.aggregationInterval')"
    >
      <AppSelect
        v-if="!aggregationIntervalNote"
        v-model="aggregationInterval"
        data-testid="backtest-aggregation-interval-select"
      >
        <option
          v-for="intervalOption in aggregationIntervalOptions"
          :key="intervalOption.value"
          :value="intervalOption.value"
        >
          {{ localize(intervalOption.label) }}
        </option>
      </AppSelect>
      <p
        v-else
        class="backtest-condition-fields__note"
        data-testid="backtest-aggregation-interval-note"
      >
        {{ aggregationIntervalNote }}
      </p>
    </FormField>

    <!-- 起訖兩格共用一則說明：起點不能晚於終點是關於這一對，不是關於其中一格。 -->
    <FormField
      :label="t('backtest.conditionFields.startTime')"
      :hint="localize(timeZone.cityName)"
      :error-message="timeRangeError"
    >
      <AppInput
        v-model="startTime"
        type="datetime-local"
        :invalid="Boolean(timeRangeError)"
        data-testid="backtest-start-time-input"
      />
    </FormField>

    <FormField
      :label="t('backtest.conditionFields.endTime')"
      :hint="localize(timeZone.cityName)"
    >
      <AppInput
        v-model="endTime"
        type="datetime-local"
        :invalid="Boolean(timeRangeError)"
        data-testid="backtest-end-time-input"
      />
    </FormField>

    <!--
      驗證起點緊跟在起訖之後：它切的正是那一段，而它的規則（落在期間之內）也是關於那兩格。
    -->
    <FormField
      v-if="allowsSegmentsAndSweeps && !submitsWalkForwardValidation"
      :label="t('backtest.conditionFields.validationStartTime')"
      :hint="t('backtest.conditionFields.validationStartTimeHint', { cityName: localize(timeZone.cityName) })"
      :error-message="validationStartTimeError"
    >
      <AppInput
        v-model="validationStartTime"
        type="datetime-local"
        :invalid="Boolean(validationStartTimeError)"
        data-testid="backtest-validation-start-time-input"
      />
    </FormField>

    <FormField
      v-if="fillTimingOptions.length > 0"
      :label="t('backtest.conditionFields.fillTiming')"
      :hint="selectedFillTiming ? localize(selectedFillTiming.description) : undefined"
      :error-message="fillTimingError"
    >
      <AppSelect
        v-model="fillTiming"
        data-testid="backtest-fill-timing-select"
      >
        <option
          v-for="fillTimingOption in fillTimingOptions"
          :key="fillTimingOption.value"
          :value="fillTimingOption.value"
        >
          {{ localize(fillTimingOption.label) }}
        </option>
      </AppSelect>
    </FormField>

    <!-- 定期定額累積的設定擺在本金與押多少的位置：兩者回答的是同一件事——錢怎麼進場。 -->
    <DcaAccumulationFields
      v-if="accumulates"
      class="backtest-condition-fields__dca-accumulation"
      :model-value="execution.dcaAccumulation"
      :asks-tranche-amount="executionOverview.asksTrancheAmount"
      :deposit-amount-error="depositAmountError"
      :order-sizing-value-error="orderSizingValueError"
      :force-deploy-days-before-end-error="forceDeployDaysBeforeEndError"
      @update:model-value="updateExecution({ dcaAccumulation: $event })"
    />
    <template v-else>
      <FormField
        :label="t('backtest.conditionFields.initialCapital')"
        :error-message="initialCapitalError"
      >
        <AppInput
          v-model="initialCapital"
          type="number"
          step="any"
          inputmode="decimal"
          :invalid="Boolean(initialCapitalError)"
          data-testid="backtest-initial-capital-input"
        />
      </FormField>

      <FormField :label="t('backtest.conditionFields.positionSizingMode')">
        <AppSelect
          v-model="positionSizingMode"
          data-testid="backtest-position-sizing-mode-select"
        >
          <option
            v-for="modeOption in positionSizingModeOptions"
            :key="modeOption.value"
            :value="modeOption.value"
          >
            {{ localize(modeOption.label) }}
          </option>
        </AppSelect>
      </FormField>

      <FormField
        v-if="selectedPositionSizingMode?.requiresValue && selectedPositionSizingMode.valueLabel"
        :label="localize(selectedPositionSizingMode.valueLabel)"
        :error-message="positionSizingValueError"
      >
        <AppInput
          v-model="positionSizingValue"
          type="number"
          step="any"
          inputmode="decimal"
          :invalid="Boolean(positionSizingValueError)"
          data-testid="backtest-position-sizing-value-input"
        />
      </FormField>
    </template>

    <!--
      這一格上一次來的時候是四顆並排的按鈕。整組拿掉而不交代，
      使用者會以為是畫面壞了、或是自己記錯了——所以位置留著，改說一句話。

      它**不是** FormField：一格什麼都填不了的欄位，對讀螢幕的人來說是
      一個「交易模式」的控制項群組，裡面一顆控制項都沒有。句子的開頭
      「只做現貨」本來就是這一格的標題，所以標籤也一起省了。
    -->
    <template v-if="replaysOnContractAccount">
      <FormField
        :label="t('backtest.conditionFields.leverage')"
        :hint="isSwept('leverage') ? t('backtest.parameterSweep.swept') : t('backtest.conditionFields.leverageHint')"
        :error-message="leverageError"
      >
        <AppInput
          v-model="leverage"
          type="number"
          step="any"
          inputmode="decimal"
          :disabled="isSwept('leverage')"
          :invalid="Boolean(leverageError)"
          data-testid="backtest-leverage-input"
        />
      </FormField>

      <FormField
        :label="t('backtest.conditionFields.tradingMode')"
        :hint="selectedContractTradingMode ? localize(selectedContractTradingMode.description) : undefined"
        :error-message="tradingModeError"
      >
        <AppSelect
          v-model="tradingMode"
          data-testid="backtest-contract-trading-mode-select"
        >
          <option
            v-for="modeOption in contractTradingModeOptions"
            :key="modeOption.value"
            :value="modeOption.value"
          >
            {{ localize(modeOption.label) }}
          </option>
        </AppSelect>
      </FormField>

      <p
        class="backtest-condition-fields__note backtest-condition-fields__trading-mode"
        data-testid="backtest-contract-account-note"
      >
        {{ t('backtest.conditionFields.contractAccountNote') }}
      </p>
    </template>

    <p
      v-else-if="!accumulates"
      class="backtest-condition-fields__note backtest-condition-fields__trading-mode"
      data-testid="backtest-trading-mode-note"
    >
      {{ t('backtest.conditionFields.spotTradingModeNote') }}
    </p>

    <!--
      兩格擺成一組佔滿整列，與上面那句話同一個理由：
      「留白就不模擬」那句話被摺成一疊時，就沒有人會讀它。
    -->
    <FormField
      v-if="!accumulates"
      :label="t('backtest.conditionFields.exitLevels')"
      class="backtest-condition-fields__exit-levels"
      :hint="t('backtest.conditionFields.exitLevelsHint')"
      :error-message="exitLevelsError"
      grouped
    >
      <div class="backtest-condition-fields__paired-inputs">
        <label class="backtest-condition-fields__paired-input">
          <span>{{ t('backtest.conditionFields.stopLossPercentage') }}</span>
          <AppInput
            v-model="stopLossPercentage"
            type="number"
            step="any"
            inputmode="decimal"
            :disabled="isSwept('stopLossPercentage')"
            :invalid="Boolean(exitLevelsError)"
            data-testid="backtest-stop-loss-percentage-input"
          />
          <small
            v-if="isSwept('stopLossPercentage')"
            class="backtest-condition-fields__swept"
            data-testid="backtest-stop-loss-percentage-swept"
          >
            {{ t('backtest.parameterSweep.swept') }}
          </small>
        </label>
        <label class="backtest-condition-fields__paired-input">
          <span>{{ t('backtest.conditionFields.takeProfitPercentage') }}</span>
          <AppInput
            v-model="takeProfitPercentage"
            type="number"
            step="any"
            inputmode="decimal"
            :disabled="isSwept('takeProfitPercentage')"
            :invalid="Boolean(exitLevelsError)"
            data-testid="backtest-take-profit-percentage-input"
          />
          <small
            v-if="isSwept('takeProfitPercentage')"
            class="backtest-condition-fields__swept"
            data-testid="backtest-take-profit-percentage-swept"
          >
            {{ t('backtest.parameterSweep.swept') }}
          </small>
        </label>
      </div>
    </FormField>

    <!--
      與出場價位同一個做法：兩格擺成一組佔滿整列。
      那句提示有兩件事要說（留白就不計、出場留白時跟進場一樣），
      被摺成一疊時就沒有人會讀它。
    -->
    <FormField
      :label="t('backtest.conditionFields.transactionCosts')"
      class="backtest-condition-fields__transaction-costs"
      :hint="accumulates
        ? t('backtest.conditionFields.purchaseCostsHint')
        : t('backtest.conditionFields.transactionCostsHint')"
      :error-message="transactionCostsError"
      grouped
    >
      <div class="backtest-condition-fields__paired-inputs">
        <label class="backtest-condition-fields__paired-input">
          <span>{{ t('backtest.conditionFields.entryCostPercentage') }}</span>
          <AppInput
            v-model="entryCostPercentage"
            type="number"
            step="any"
            inputmode="decimal"
            :disabled="isSwept('entryCostPercentage')"
            :invalid="Boolean(transactionCostsError)"
            data-testid="backtest-entry-cost-percentage-input"
          />
          <small
            v-if="isSwept('entryCostPercentage')"
            class="backtest-condition-fields__swept"
            data-testid="backtest-entry-cost-percentage-swept"
          >
            {{ t('backtest.parameterSweep.swept') }}
          </small>
        </label>
        <label
          v-if="!accumulates"
          class="backtest-condition-fields__paired-input"
        >
          <span>{{ t('backtest.conditionFields.exitCostPercentage') }}</span>
          <AppInput
            v-model="exitCostPercentage"
            type="number"
            step="any"
            inputmode="decimal"
            :disabled="isSwept('exitCostPercentage')"
            :invalid="Boolean(transactionCostsError)"
            data-testid="backtest-exit-cost-percentage-input"
          />
          <small
            v-if="isSwept('exitCostPercentage')"
            class="backtest-condition-fields__swept"
            data-testid="backtest-exit-cost-percentage-swept"
          >
            {{ t('backtest.parameterSweep.swept') }}
          </small>
        </label>
      </div>
    </FormField>

    <!-- 滑點緊接在交易成本之後：現貨與合約重演共有的一格，一個改成交在什麼價位、一個改成交之後付多少。 -->
    <FormField
      :label="t('backtest.conditionFields.slippage')"
      class="backtest-condition-fields__slippage"
      :hint="isSwept('slippagePercentage') ? t('backtest.parameterSweep.swept') : t('backtest.conditionFields.slippageHint')"
      :error-message="slippageError"
    >
      <AppInput
        v-model="slippagePercentage"
        type="number"
        step="any"
        inputmode="decimal"
        :disabled="isSwept('slippagePercentage')"
        :invalid="Boolean(slippageError)"
        data-testid="backtest-slippage-input"
      />
    </FormField>

    <!-- 參數掃描的軸由使用端放進來，擺在送出鍵之前：它是「這一次要跑什麼」的最後一段。 -->
    <div class="backtest-condition-fields__extension">
      <slot />
    </div>

    <AppButton
      type="submit"
      class="backtest-condition-fields__action"
      :disabled="running || disabled"
      data-testid="run-backtest-button"
    >
      <template v-if="running">
        {{ t('backtest.conditionFields.running') }}
      </template>
      <template v-else-if="submitsWalkForwardValidation">
        {{ t('backtest.walkForwardValidation.run') }}
      </template>
      <template v-else-if="submitsParameterSweep">
        {{ t('backtest.parameterSweep.run') }}
      </template>
      <template v-else>
        {{ t('backtest.conditionFields.run') }}
      </template>
    </AppButton>
  </div>
</template>

<style scoped lang="scss">
.backtest-condition-fields {
  &__note {
    // 不是一格可以動的東西，所以它讀起來也不該像：比欄位淡一階，沒有邊框。
    color: color('text-faint');
    font-size: font-size('2xs');
  }

  display: grid;

  // 一整排條件自動排開：寬的時候一列擺完，窄的時候自己折行，
  // 而不是固定欄數然後在筆電上把時間選擇器擠成兩行。
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  align-items: start;
  gap: spacing('xs') spacing('sm');

  // 這句話佔滿整列：擠在一個 11rem 的格子裡，它會被折成一疊，
  // 而讀不到它的人就會繼續找那四顆不見了的按鈕。
  &__trading-mode {
    grid-column: 1 / -1;
  }

  &__portfolio,
  &__dca-accumulation {
    grid-column: 1 / -1;
  }

  // 兩格也佔滿整列：那句「留白就不模擬」是這一組存在的一半理由，
  // 而它被摺成一疊時沒有人會讀。
  &__exit-levels {
    grid-column: 1 / -1;
  }

  // 與出場價位那一組同一個理由，而這一組的提示還多說一句
  // 「出場留白時跟進場一樣」——那一句正是它與隔壁那組的差別。
  &__transaction-costs {
    grid-column: 1 / -1;
  }

  // 兩組併排的輸入框長得一樣，所以排版只寫一次。
  //
  // 它們**看起來**一樣是刻意的：兩組都是「一個概念、兩個數字、留白有意思」，
  // 而使用者掃過去時應該認得出那是同一種東西。抄第二份的那一天，
  // 兩組會在某一次調整之後開始長得不一樣，而沒有人是故意的。
  //
  // 它們的**規則**仍然不同（出場距離各自獨立；費率的出場留白時沿用進場），
  // 那個差別由各自的提示文字說，不由排版說。
  &__paired-inputs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: spacing('2xs');
  }

  &__paired-input {
    display: flex;
    flex-direction: column;
    gap: spacing('3xs');
    min-width: 0;
    color: color('text-muted');
    font-size: font-size('2xs');
  }

  // 排的是自己這一層的盒子，不是裡面那幾顆按鈕：靠子元件的 class 名來排版，
  // 哪天那個名字改了，版面會在沒有人收到任何錯誤的情況下垮掉。
  // 按鈕與欄位同一列時要對齊到輸入框，而不是對齊到欄位標籤。
  &__action {
    align-self: end;
  }

  // 參數掃描的軸佔滿整列：每一軸自己就是一排輸入框。
  &__extension {
    grid-column: 1 / -1;
  }

  &__swept {
    color: color('text-faint');
    font-size: font-size('2xs');
  }
}
</style>
