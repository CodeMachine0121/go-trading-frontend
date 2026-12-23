<script setup lang="ts">
import type { DcaMonthlyStatDto } from '~/domain/models/dto/dca-monthly-stat-dto'
import { useI18n } from 'vue-i18n'

// 分子：每月結算，一個完整交易月份一列。一個完整月份都沒有就明講，不留一張空表。
const { monthlyStats } = defineProps<{ monthlyStats: readonly DcaMonthlyStatDto[] }>()

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <p
    v-if="monthlyStats.length === 0"
    class="dca-monthly-stat-table__empty"
    data-testid="no-complete-month"
  >
    {{ t('backtest.dcaReport.noCompleteMonth') }}
  </p>
  <div
    v-else
    class="dca-monthly-stat-table__scroller"
  >
    <table class="dca-monthly-stat-table">
      <thead>
        <tr>
          <th scope="col">
            {{ t('backtest.dcaReport.month') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.deposited') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.deployed') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.averageCost') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.monthEndEquity') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.monthlyReturn') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="monthlyStat in monthlyStats"
          :key="monthlyStat.month"
          data-testid="dca-monthly-stat-row"
        >
          <td>{{ monthlyStat.month }}</td>
          <td class="dca-monthly-stat-table__number">
            {{ monthlyStat.depositedAmount }}
          </td>
          <td class="dca-monthly-stat-table__number">
            {{ monthlyStat.deployedAmount }}
          </td>
          <td class="dca-monthly-stat-table__number">
            {{ localize(monthlyStat.averageEntryPrice) }}
          </td>
          <td class="dca-monthly-stat-table__number">
            {{ monthlyStat.monthEndEquity }}
          </td>
          <td
            class="dca-monthly-stat-table__number"
            :class="`dca-monthly-stat-table__return--${monthlyStat.returnTone}`"
          >
            {{ monthlyStat.returnRate }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped lang="scss">
.dca-monthly-stat-table {
  @include report-table;

  &__empty {
    margin: 0;
    color: color('text-muted');
    font-size: font-size('sm');
  }

  &__scroller {
    @include report-table-scroller;
  }

  &__number {
    @include numeric;
  }

  &__return {
    @include profit-tones;
  }
}
</style>
