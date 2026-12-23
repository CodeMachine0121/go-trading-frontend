<script setup lang="ts">
import type { PortfolioCorrelationRowDto } from '~/domain/models/dto/portfolio-correlation-row-dto'
import { useI18n } from 'vue-i18n'

// 分子：投資組合的相關係數矩陣，兩邊都是同一串標的。
const { rows } = defineProps<{ rows: readonly PortfolioCorrelationRowDto[] }>()

const { t } = useI18n()
</script>

<template>
  <div class="portfolio-correlation-matrix__scroller">
    <table
      class="portfolio-correlation-matrix"
      data-testid="portfolio-correlation-matrix"
    >
      <thead>
        <tr>
          <th scope="col">
            {{ t('backtest.common.symbol') }}
          </th>
          <th
            v-for="row in rows"
            :key="row.symbol"
            scope="col"
          >
            {{ row.symbol }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.symbol"
          data-testid="portfolio-correlation-row"
        >
          <th scope="row">
            {{ row.symbol }}
          </th>
          <td
            v-for="(correlation, index) in row.correlations"
            :key="index"
            class="portfolio-correlation-matrix__number"
          >
            {{ correlation }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <p class="portfolio-correlation-matrix__note">
    {{ t('backtest.portfolioReport.correlationNote') }}
  </p>
</template>

<style scoped lang="scss">
.portfolio-correlation-matrix {
  @include report-table;

  &__scroller {
    @include report-table-scroller;
  }

  &__number {
    @include numeric;
  }

  &__note {
    margin: spacing('2xs') 0 0;
    color: color('text-faint');
    font-size: font-size('2xs');
  }
}
</style>
