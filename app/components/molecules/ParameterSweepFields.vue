<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppButton from '~/components/atoms/AppButton.vue'
import AppInput from '~/components/atoms/AppInput.vue'
import AppSelect from '~/components/atoms/AppSelect.vue'
import { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepAxisMode } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepFieldOptionDto } from '~/domain/models/dto/parameter-sweep-field-option-dto'
import type { ParameterSweepOverviewDto } from '~/domain/models/dto/parameter-sweep-overview-dto'

// 分子：參數掃描的軸。
//
// 一條規則都不判斷：共幾格、還能不能加一軸、哪一軸填錯了，都由外面告訴它。
// 它只把使用者填的原字串一軸一軸交出去。
const {
  options,
  overview,
  axisErrors = [],
  error = null,
  disabled = false,
} = defineProps<{
  options: readonly ParameterSweepFieldOptionDto[]
  overview: ParameterSweepOverviewDto
  /** 每一軸旁邊要說的話，依軸的順序。 */
  axisErrors?: readonly (string | null)[]
  /** 整個區塊要說的話（不屬於任何一軸的那種）。 */
  error?: string | null
  disabled?: boolean
}>()

const axes = defineModel<readonly ParameterSweepAxisDto[]>({ required: true })

const { t } = useI18n()
const { localize } = useLocalizedText()

/** 這一軸在選單上是哪一項。 */
function optionKeyOf(axis: ParameterSweepAxisDto): string {
  return options.find(option => option.field === axis.field
    && option.strategyScriptParameterName === axis.strategyScriptParameterName
    && option.signalSourceLabel === axis.signalSourceLabel)?.key ?? ''
}

/** 換掉第幾軸的其中幾格，其餘照舊。 */
function updateAxis(index: number, changes: Partial<ParameterSweepAxisDto>) {
  axes.value = axes.value.map((axis, axisIndex) => {
    if (axisIndex !== index) {
      return axis
    }
    const changed = { ...axis, ...changes }

    return new ParameterSweepAxisDto(
      changed.field, changed.strategyScriptParameterName, changed.signalSourceLabel,
      changed.mode, changed.from, changed.to, changed.step, changed.values)
  })
}

/** 選單只列得出選項裡的那幾項，所以挑到的一定找得到。 */
function selectField(index: number, key: string) {
  const option = options.find(candidate => candidate.key === key)!
  updateAxis(index, {
    field: option.field,
    strategyScriptParameterName: option.strategyScriptParameterName,
    signalSourceLabel: option.signalSourceLabel,
  })
}

/**
 * 新的一軸先挑一個還沒被掃的參數；寫法從範圍開始，數字留白。
 * 至多兩軸，而回測條件就有四格可掃，所以一定挑得到。
 */
function addAxis() {
  const usedKeys = axes.value.map(optionKeyOf)
  const option = options.find(candidate => !usedKeys.includes(candidate.key))!

  axes.value = [...axes.value, new ParameterSweepAxisDto(
    option.field, option.strategyScriptParameterName, option.signalSourceLabel, 'range', '', '', '', '')]
}

function removeAxis(index: number) {
  axes.value = axes.value.filter((_, axisIndex) => axisIndex !== index)
}

// 數字輸入框交出來的是數字（瀏覽器替 type="number" 轉過），範圍那三格因此一律收成字串再交出去。
const MODES: readonly ParameterSweepAxisMode[] = ['range', 'list']
const MODE_LABELS = computed<Record<ParameterSweepAxisMode, string>>(() => ({
  range: t('backtest.parameterSweep.modes.range'),
  list: t('backtest.parameterSweep.modes.list'),
}))
</script>

<template>
  <details
    class="parameter-sweep-fields"
    data-testid="parameter-sweep-fields"
  >
    <summary class="parameter-sweep-fields__summary">
      {{ t('backtest.parameterSweep.title') }}
    </summary>

    <div class="parameter-sweep-fields__body">
      <p class="parameter-sweep-fields__hint">
        {{ t('backtest.parameterSweep.hint') }}
      </p>

      <fieldset
        v-for="(axis, index) in axes"
        :key="index"
        class="parameter-sweep-fields__axis"
        data-testid="parameter-sweep-axis"
      >
        <legend class="parameter-sweep-fields__legend">
          {{ t('backtest.parameterSweep.axis', { number: index + 1 }) }}
        </legend>

        <label class="parameter-sweep-fields__input">
          <span>{{ t('backtest.parameterSweep.field') }}</span>
          <AppSelect
            :model-value="optionKeyOf(axis)"
            :disabled="disabled"
            data-testid="parameter-sweep-field-select"
            @update:model-value="selectField(index, $event)"
          >
            <option
              v-for="option in options"
              :key="option.key"
              :value="option.key"
            >
              {{ localize(option.label) }}
            </option>
          </AppSelect>
        </label>

        <label class="parameter-sweep-fields__input">
          <span>{{ t('backtest.parameterSweep.mode') }}</span>
          <AppSelect
            :model-value="axis.mode"
            :disabled="disabled"
            data-testid="parameter-sweep-mode-select"
            @update:model-value="updateAxis(index, { mode: $event as ParameterSweepAxisMode })"
          >
            <option
              v-for="mode in MODES"
              :key="mode"
              :value="mode"
            >
              {{ MODE_LABELS[mode] }}
            </option>
          </AppSelect>
        </label>

        <template v-if="axis.mode === 'range'">
          <label class="parameter-sweep-fields__input">
            <span>{{ t('backtest.parameterSweep.from') }}</span>
            <AppInput
              :model-value="axis.from"
              type="number"
              step="any"
              inputmode="decimal"
              :disabled="disabled"
              :invalid="Boolean(axisErrors[index])"
              data-testid="parameter-sweep-from-input"
              @update:model-value="updateAxis(index, { from: String($event) })"
            />
          </label>
          <label class="parameter-sweep-fields__input">
            <span>{{ t('backtest.parameterSweep.to') }}</span>
            <AppInput
              :model-value="axis.to"
              type="number"
              step="any"
              inputmode="decimal"
              :disabled="disabled"
              :invalid="Boolean(axisErrors[index])"
              data-testid="parameter-sweep-to-input"
              @update:model-value="updateAxis(index, { to: String($event) })"
            />
          </label>
          <label class="parameter-sweep-fields__input">
            <span>{{ t('backtest.parameterSweep.step') }}</span>
            <AppInput
              :model-value="axis.step"
              type="number"
              step="any"
              inputmode="decimal"
              :disabled="disabled"
              :invalid="Boolean(axisErrors[index])"
              data-testid="parameter-sweep-step-input"
              @update:model-value="updateAxis(index, { step: String($event) })"
            />
          </label>
        </template>
        <label
          v-else
          class="parameter-sweep-fields__input parameter-sweep-fields__input--wide"
        >
          <span>{{ t('backtest.parameterSweep.values') }}</span>
          <AppInput
            :model-value="axis.values"
            inputmode="decimal"
            :disabled="disabled"
            :invalid="Boolean(axisErrors[index])"
            data-testid="parameter-sweep-values-input"
            @update:model-value="updateAxis(index, { values: $event })"
          />
        </label>

        <AppButton
          type="button"
          variant="ghost"
          size="small"
          class="parameter-sweep-fields__remove"
          :disabled="disabled"
          data-testid="parameter-sweep-remove-axis-button"
          @click="removeAxis(index)"
        >
          {{ t('backtest.parameterSweep.removeAxis') }}
        </AppButton>

        <p
          v-if="axisErrors[index]"
          class="parameter-sweep-fields__error"
          data-testid="parameter-sweep-axis-error"
        >
          {{ axisErrors[index] }}
        </p>
      </fieldset>

      <div class="parameter-sweep-fields__footer">
        <AppButton
          type="button"
          variant="secondary"
          size="small"
          :disabled="disabled || !overview.canAddAxis"
          data-testid="parameter-sweep-add-axis-button"
          @click="addAxis"
        >
          {{ t('backtest.parameterSweep.addAxis') }}
        </AppButton>
        <span
          v-if="overview.cellCount !== null"
          class="parameter-sweep-fields__cell-count"
          data-testid="parameter-sweep-cell-count"
        >
          {{ t('backtest.parameterSweep.cellCount', { count: overview.cellCount }) }}
        </span>
      </div>

      <!-- 滾動驗證由使用端放進來：它建在這幾軸之上，所以擺在軸與格數之後。 -->
      <slot />

      <p
        v-if="error"
        class="parameter-sweep-fields__error"
        data-testid="parameter-sweep-error"
      >
        {{ error }}
      </p>
    </div>
  </details>
</template>

<style scoped lang="scss">
.parameter-sweep-fields {
  border: 1px solid color('border');
  border-radius: radius('md');
  padding: spacing('xs') spacing('sm');

  &__summary {
    color: color('text-muted');
    font-size: font-size('sm');
    cursor: pointer;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: spacing('xs');
    margin-top: spacing('xs');
  }

  &__hint {
    margin: 0;
    color: color('text-faint');
    font-size: font-size('2xs');
  }

  &__axis {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    align-items: end;
    gap: spacing('2xs');
    margin: 0;
    border: 1px solid color('border');
    border-radius: radius('sm');
    padding: spacing('xs');
  }

  &__legend {
    color: color('text-muted');
    font-size: font-size('2xs');
  }

  &__input {
    display: flex;
    flex-direction: column;
    gap: spacing('3xs');
    min-width: 0;
    color: color('text-muted');
    font-size: font-size('2xs');

    &--wide {
      grid-column: span 3;
    }
  }

  &__error {
    grid-column: 1 / -1;
    margin: 0;
    color: color('danger');
    font-size: font-size('sm');
  }

  &__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: spacing('sm');
  }

  &__cell-count {
    font-size: font-size('sm');

    @include numeric;
  }
}
</style>
