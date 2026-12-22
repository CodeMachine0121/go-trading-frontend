<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppCheckbox from '~/components/atoms/AppCheckbox.vue'
import AppInput from '~/components/atoms/AppInput.vue'
import AppSelect from '~/components/atoms/AppSelect.vue'
import { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import type { WalkForwardValidationOverviewDto } from '~/domain/models/dto/walk-forward-validation-overview-dto'
import { WALK_FORWARD_SELECTION_METRICS, type WalkForwardSelectionMetric } from '~/domain/models/vo/walk-forward-selection-metric-vo'

// 分子：參數掃描底下的滾動驗證——一個開關，打開多三格，與一句「切出幾個窗格、試算幾次」。
//
// 一條規則都不判斷：窗格數、該不該擋住送出、哪一格填錯了，都由外面告訴它。
// 它只把使用者填的原字串交出去。
const {
  overview,
  error = null,
  disabled = false,
} = defineProps<{
  overview: WalkForwardValidationOverviewDto
  /** 送出時被拒絕的那一句（長度填錯、切不出合法的窗格）。 */
  error?: string | null
  disabled?: boolean
}>()

const walkForwardValidation = defineModel<WalkForwardValidationDto>({ required: true })

const { t } = useI18n()
const { localize } = useLocalizedText()

/** 換掉其中幾格，其餘照舊。 */
function update(changes: Partial<WalkForwardValidationDto>) {
  const changed = { ...walkForwardValidation.value, ...changes }
  walkForwardValidation.value = new WalkForwardValidationDto(
    changed.enabled, changed.tuningStretchDays, changed.validationStretchDays, changed.selectionMetric)
}

const METRIC_LABELS = computed<Record<WalkForwardSelectionMetric, string>>(() => ({
  totalReturnRate: t('backtest.walkForwardValidation.metrics.totalReturnRate'),
  maximumDrawdown: t('backtest.walkForwardValidation.metrics.maximumDrawdown'),
  winRate: t('backtest.walkForwardValidation.metrics.winRate'),
}))
</script>

<template>
  <div
    class="walk-forward-validation-fields"
    data-testid="walk-forward-validation-fields"
  >
    <AppCheckbox
      :model-value="walkForwardValidation.enabled"
      :label="t('backtest.walkForwardValidation.toggle')"
      :description="t('backtest.walkForwardValidation.hint')"
      :disabled="disabled"
      data-testid="walk-forward-validation-toggle"
      @update:model-value="update({ enabled: $event })"
    />

    <div
      v-if="walkForwardValidation.enabled"
      class="walk-forward-validation-fields__inputs"
    >
      <!-- 數字輸入框交出來的是數字（瀏覽器替 type="number" 轉過），兩段長度因此一律收成字串再交出去。 -->
      <label class="walk-forward-validation-fields__input">
        <span>{{ t('backtest.walkForwardValidation.tuningStretchDays') }}</span>
        <AppInput
          :model-value="walkForwardValidation.tuningStretchDays"
          type="number"
          inputmode="numeric"
          :disabled="disabled"
          :invalid="Boolean(error)"
          data-testid="walk-forward-tuning-stretch-days-input"
          @update:model-value="update({ tuningStretchDays: String($event) })"
        />
      </label>
      <label class="walk-forward-validation-fields__input">
        <span>{{ t('backtest.walkForwardValidation.validationStretchDays') }}</span>
        <AppInput
          :model-value="walkForwardValidation.validationStretchDays"
          type="number"
          inputmode="numeric"
          :disabled="disabled"
          :invalid="Boolean(error)"
          data-testid="walk-forward-validation-stretch-days-input"
          @update:model-value="update({ validationStretchDays: String($event) })"
        />
      </label>
      <label class="walk-forward-validation-fields__input">
        <span>{{ t('backtest.walkForwardValidation.selectionMetric') }}</span>
        <AppSelect
          :model-value="walkForwardValidation.selectionMetric"
          :disabled="disabled"
          data-testid="walk-forward-selection-metric-select"
          @update:model-value="update({ selectionMetric: $event as WalkForwardSelectionMetric })"
        >
          <option
            v-for="metric in WALK_FORWARD_SELECTION_METRICS"
            :key="metric"
            :value="metric"
          >
            {{ METRIC_LABELS[metric] }}
          </option>
        </AppSelect>
      </label>

      <p
        v-if="overview.blockingMessage !== null"
        class="walk-forward-validation-fields__error"
        data-testid="walk-forward-validation-blocking"
      >
        {{ localize(overview.blockingMessage) }}
      </p>
      <p
        v-else-if="overview.hint !== null"
        class="walk-forward-validation-fields__hint"
        data-testid="walk-forward-validation-hint"
      >
        {{ localize(overview.hint) }}
      </p>
      <p
        v-if="error"
        class="walk-forward-validation-fields__error"
        data-testid="walk-forward-validation-error"
      >
        {{ error }}
      </p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.walk-forward-validation-fields {
  display: flex;
  flex-direction: column;
  gap: spacing('xs');

  &__inputs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    align-items: end;
    gap: spacing('2xs');
  }

  &__input {
    display: flex;
    flex-direction: column;
    gap: spacing('3xs');
    min-width: 0;
    color: color('text-muted');
    font-size: font-size('2xs');
  }

  &__hint {
    grid-column: 1 / -1;
    margin: 0;
    font-size: font-size('sm');

    @include numeric;
  }

  &__error {
    grid-column: 1 / -1;
    margin: 0;
    color: color('danger');
    font-size: font-size('sm');
  }
}
</style>
