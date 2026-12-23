<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppCheckbox from '~/components/atoms/AppCheckbox.vue'
import AppInput from '~/components/atoms/AppInput.vue'
import AppSelect from '~/components/atoms/AppSelect.vue'
import FormField from '~/components/molecules/FormField.vue'
import { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'
import { DEPOSIT_INTERVALS, type DepositInterval } from '~/domain/models/vo/deposit-interval-vo'
import { ORDER_SIZING_MODES, type OrderSizingMode } from '~/domain/models/vo/order-sizing-mode-vo'

// 分子：定期定額累積要問的那幾格。
//
// 一條規則都不判斷：要不要出現金額那一格、哪一格填錯了，都由外面告訴它。
// 它只把使用者填的原字串交出去。
const {
  asksTrancheAmount,
  depositAmountError = null,
  orderSizingValueError = null,
  forceDeployDaysBeforeEndError = null,
} = defineProps<{
  /** 選著的那一種買法要不要另外填一筆金額。 */
  asksTrancheAmount: boolean
  depositAmountError?: string | null
  /** 不必填金額時，這一句改標在買法選單下面——那時候沒有別的地方看得到它。 */
  orderSizingValueError?: string | null
  forceDeployDaysBeforeEndError?: string | null
}>()

const dcaAccumulation = defineModel<DcaAccumulationDto>({ required: true })

const { t } = useI18n()

/** 換掉其中幾格，其餘照舊。 */
function update(changes: Partial<DcaAccumulationDto>) {
  const changed = { ...dcaAccumulation.value, ...changes }
  dcaAccumulation.value = new DcaAccumulationDto(
    changed.depositAmount,
    changed.depositInterval,
    changed.forceDeployDaysBeforeEnd,
    changed.allowsScaleIn,
    changed.orderSizingMode,
    changed.orderSizingValue,
  )
}

const DEPOSIT_INTERVAL_LABELS = computed<Record<DepositInterval, string>>(() => ({
  monthly: t('backtest.dcaAccumulation.depositIntervals.monthly'),
  weekly: t('backtest.dcaAccumulation.depositIntervals.weekly'),
}))

const ORDER_SIZING_MODE_LABELS = computed<Record<OrderSizingMode, string>>(() => ({
  fixedAmount: t('backtest.dcaAccumulation.orderSizingModes.fixedAmount'),
  halfRemainingBudget: t('backtest.dcaAccumulation.orderSizingModes.halfRemainingBudget'),
}))
</script>

<template>
  <div
    class="dca-accumulation-fields"
    data-testid="dca-accumulation-fields"
  >
    <!-- 數字輸入框交出來的是數字（瀏覽器替 type="number" 轉過），所以一律收成字串再交出去。 -->
    <FormField
      :label="t('backtest.dcaAccumulation.depositAmount')"
      :error-message="depositAmountError"
    >
      <AppInput
        :model-value="dcaAccumulation.depositAmount"
        type="number"
        step="any"
        inputmode="decimal"
        :invalid="Boolean(depositAmountError)"
        data-testid="dca-deposit-amount-input"
        @update:model-value="update({ depositAmount: String($event) })"
      />
    </FormField>

    <FormField :label="t('backtest.dcaAccumulation.depositInterval')">
      <AppSelect
        :model-value="dcaAccumulation.depositInterval"
        data-testid="dca-deposit-interval-select"
        @update:model-value="update({ depositInterval: $event as DepositInterval })"
      >
        <option
          v-for="depositInterval in DEPOSIT_INTERVALS"
          :key="depositInterval"
          :value="depositInterval"
        >
          {{ DEPOSIT_INTERVAL_LABELS[depositInterval] }}
        </option>
      </AppSelect>
    </FormField>

    <FormField
      :label="t('backtest.dcaAccumulation.orderSizingMode')"
      :error-message="asksTrancheAmount ? null : orderSizingValueError"
    >
      <AppSelect
        :model-value="dcaAccumulation.orderSizingMode"
        data-testid="dca-order-sizing-mode-select"
        @update:model-value="update({ orderSizingMode: $event as OrderSizingMode })"
      >
        <option
          v-for="orderSizingMode in ORDER_SIZING_MODES"
          :key="orderSizingMode"
          :value="orderSizingMode"
        >
          {{ ORDER_SIZING_MODE_LABELS[orderSizingMode] }}
        </option>
      </AppSelect>
    </FormField>

    <FormField
      v-if="asksTrancheAmount"
      :label="t('backtest.dcaAccumulation.orderSizingValue')"
      :error-message="orderSizingValueError"
    >
      <AppInput
        :model-value="dcaAccumulation.orderSizingValue"
        type="number"
        step="any"
        inputmode="decimal"
        :invalid="Boolean(orderSizingValueError)"
        data-testid="dca-order-sizing-value-input"
        @update:model-value="update({ orderSizingValue: String($event) })"
      />
    </FormField>

    <!-- 只收整數，但那句話由 domain 說：放行小數，填 1.5 的人才看得到標在這一格旁邊的說明。 -->
    <FormField
      :label="t('backtest.dcaAccumulation.forceDeployDaysBeforeEnd')"
      :hint="t('backtest.dcaAccumulation.forceDeployDaysBeforeEndHint')"
      :error-message="forceDeployDaysBeforeEndError"
    >
      <AppInput
        :model-value="dcaAccumulation.forceDeployDaysBeforeEnd"
        type="number"
        step="any"
        inputmode="numeric"
        :invalid="Boolean(forceDeployDaysBeforeEndError)"
        data-testid="dca-force-deploy-days-input"
        @update:model-value="update({ forceDeployDaysBeforeEnd: String($event) })"
      />
    </FormField>

    <AppCheckbox
      :model-value="dcaAccumulation.allowsScaleIn"
      :label="t('backtest.dcaAccumulation.allowsScaleIn')"
      :description="t('backtest.dcaAccumulation.allowsScaleInHint')"
      data-testid="dca-scale-in-toggle"
      @update:model-value="update({ allowsScaleIn: $event })"
    />

    <p
      class="dca-accumulation-fields__note"
      data-testid="dca-accumulation-note"
    >
      {{ t('backtest.dcaAccumulation.note') }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.dca-accumulation-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  align-items: start;
  gap: spacing('xs') spacing('sm');

  // 這句話佔滿整列：擠在一格裡會被折成一疊，沒有人會讀。
  &__note {
    grid-column: 1 / -1;
    margin: 0;
    color: color('text-faint');
    font-size: font-size('2xs');
  }
}
</style>
