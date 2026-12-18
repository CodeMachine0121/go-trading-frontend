<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { WalkForwardValidationViewDto } from '~/domain/models/dto/walk-forward-validation-view-dto'

// 有機體：一次完成的滾動驗證——上面兩張摘要卡（滾動驗證效率、驗證段合計報酬率），下面每窗格一列的表格。
//
// 每一格都已經由領域寫好：效率算不出來時說哪一個原因、哪一列沒有結果、哪一個報酬率是虧的。
// 這裡一個數字都不算，只把它們排出來。
const { result } = defineProps<{
  result: WalkForwardValidationViewDto
}>()

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <section
    class="walk-forward-validation-result-sections"
    data-testid="walk-forward-validation-result"
  >
    <dl class="walk-forward-validation-result-sections__summary">
      <div class="walk-forward-validation-result-sections__card">
        <dt>{{ t('backtest.walkForwardValidation.efficiency') }}</dt>
        <dd
          class="walk-forward-validation-result-sections__figure"
          data-testid="walk-forward-efficiency"
        >
          {{ localize(result.efficiency) }}
        </dd>
        <dd
          v-if="result.efficiencyNote !== null"
          class="walk-forward-validation-result-sections__note"
          data-testid="walk-forward-efficiency-note"
        >
          {{ localize(result.efficiencyNote) }}
        </dd>
      </div>
      <div class="walk-forward-validation-result-sections__card">
        <dt>{{ t('backtest.walkForwardValidation.combinedValidationReturnRate') }}</dt>
        <dd
          class="walk-forward-validation-result-sections__figure"
          :class="{ 'walk-forward-validation-result-sections__figure--loss': result.combinedValidationReturnIsLoss }"
          data-testid="walk-forward-combined-validation-return-rate"
        >
          {{ result.combinedValidationReturnRate }}
        </dd>
      </div>
    </dl>

    <!-- 欄位多：手機直立時只捲這張表，摘要卡留在原地。 -->
    <div class="walk-forward-validation-result-sections__scroller">
      <table class="walk-forward-validation-result-sections__table">
        <thead>
          <tr>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.window') }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.tuningPeriod') }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.validationPeriod') }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.chosenValues') }}
            </th>
            <th
              scope="col"
              data-testid="walk-forward-selection-figure-column"
            >
              {{ t('backtest.walkForwardValidation.columns.tuningSelectionFigure', { metric: localize(result.selectionMetricLabel) }) }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.validationReturnRate') }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.maximumDrawdown') }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.winRate') }}
            </th>
            <th scope="col">
              {{ t('backtest.walkForwardValidation.columns.positionOpenCount') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in result.rows"
            :key="row.windowNumber"
            data-testid="walk-forward-window-row"
          >
            <th scope="row">
              {{ row.windowNumber }}
            </th>
            <td>{{ row.tuningPeriod }}</td>
            <td>{{ row.validationPeriod }}</td>
            <td
              :class="{ 'walk-forward-validation-result-sections__remark': row.isRemark }"
              data-testid="walk-forward-chosen-values"
            >
              {{ localize(row.chosenValues) }}
            </td>
            <td>{{ row.tuningSelectionFigure }}</td>
            <td
              :class="{ 'walk-forward-validation-result-sections__figure--loss': row.validationReturnIsLoss }"
              data-testid="walk-forward-validation-return-rate"
            >
              {{ row.validationReturnRate }}
            </td>
            <td>{{ row.validationMaximumDrawdown }}</td>
            <td>{{ row.validationWinRate }}</td>
            <td>{{ row.validationPositionOpenCount }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped lang="scss">
.walk-forward-validation-result-sections {
  display: flex;
  flex-direction: column;
  gap: spacing('sm');

  &__summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: spacing('sm');
    margin: 0;

    dt {
      @include dense-label;
    }

    dd {
      margin: 0;
    }
  }

  &__card {
    display: flex;
    flex-direction: column;
    gap: spacing('3xs');
    border: 1px solid color('border');
    border-radius: radius('md');
    padding: spacing('xs') spacing('sm');
  }

  &__figure {
    color: color('text-strong');
    font-weight: font-weight('medium');
    font-size: font-size('lg');

    @include numeric;

    // 虧損用既有的虧損色：與成績單上賠錢的總報酬率同一個顏色。
    &--loss {
      color: color('danger');
    }
  }

  &__note {
    color: color('text-faint');
    font-size: font-size('2xs');
  }

  &__scroller {
    overflow-x: auto;
  }

  &__table {
    border-collapse: collapse;
    width: 100%;
    font-size: font-size('sm');

    @include numeric;

    th,
    td {
      border-bottom: 1px solid color('border');
      padding: spacing('2xs') spacing('xs');
      text-align: right;
      white-space: nowrap;
    }

    thead th {
      color: color('text-muted');
      font-size: font-size('2xs');
      font-weight: font-weight('regular');
    }
  }

  &__remark {
    color: color('text-faint');
  }
}
</style>
