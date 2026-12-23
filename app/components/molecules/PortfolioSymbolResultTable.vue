<script setup lang="ts">
import type { PortfolioSymbolResultDto } from '~/domain/models/dto/portfolio-symbol-result-dto'
import { useI18n } from 'vue-i18n'

// 分子：投資組合裡每個標的一列。定期定額累積時多三欄：各自的平均成本與成本降低。
const { symbolResults, showCostComparison = false } = defineProps<{
  symbolResults: readonly PortfolioSymbolResultDto[]
  showCostComparison?: boolean
}>()

/** 平均成本對照佔的那三欄。 */
const COST_COMPARISON_COLUMN_COUNT = 3

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <div class="portfolio-symbol-result-table__scroller">
    <table class="portfolio-symbol-result-table">
      <thead>
        <tr>
          <th scope="col">
            {{ t('backtest.common.symbol') }}
          </th>
          <th scope="col">
            {{ t('backtest.portfolioReport.weight') }}
          </th>
          <th scope="col">
            {{ t('backtest.portfolioReport.finalEquity') }}
          </th>
          <th scope="col">
            {{ t('backtest.portfolioReport.totalReturnRate') }}
          </th>
          <th scope="col">
            {{ t('backtest.portfolioReport.maximumDrawdown') }}
          </th>
          <th scope="col">
            {{ t('backtest.portfolioReport.tradeCount') }}
          </th>
          <template v-if="showCostComparison">
            <th scope="col">
              {{ t('backtest.dcaReport.baselineAverageCost') }}
            </th>
            <th scope="col">
              {{ t('backtest.dcaReport.strategyAverageCost') }}
            </th>
            <th scope="col">
              {{ t('backtest.dcaReport.costReduction') }}
            </th>
          </template>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="symbolResult in symbolResults"
          :key="symbolResult.symbol"
          data-testid="portfolio-symbol-result-row"
        >
          <td>{{ symbolResult.symbol }}</td>
          <td class="portfolio-symbol-result-table__number">
            {{ symbolResult.weight }}
          </td>
          <td class="portfolio-symbol-result-table__number">
            {{ symbolResult.finalEquity }}
          </td>
          <td
            class="portfolio-symbol-result-table__number"
            :class="`portfolio-symbol-result-table__tone--${symbolResult.returnTone}`"
          >
            {{ symbolResult.totalReturnRate }}
          </td>
          <td class="portfolio-symbol-result-table__number">
            {{ symbolResult.maximumDrawdown }}
          </td>
          <td class="portfolio-symbol-result-table__number">
            {{ symbolResult.tradeCount }}
          </td>
          <template v-if="showCostComparison && symbolResult.baselineComparison">
            <td class="portfolio-symbol-result-table__number">
              {{ localize(symbolResult.baselineComparison.baselineAverageEntryPrice) }}
            </td>
            <td class="portfolio-symbol-result-table__number">
              {{ localize(symbolResult.baselineComparison.strategyAverageEntryPrice) }}
            </td>
            <td
              class="portfolio-symbol-result-table__number"
              :class="`portfolio-symbol-result-table__tone--${symbolResult.baselineComparison.costReductionTone}`"
            >
              {{ localize(symbolResult.baselineComparison.costReduction) }}
            </td>
          </template>
          <!-- 沒有對照的那一列照樣填滿三格，才與表頭對得齊。 -->
          <template v-else-if="showCostComparison">
            <td
              v-for="column in COST_COMPARISON_COLUMN_COUNT"
              :key="column"
              class="portfolio-symbol-result-table__number"
            >
              —
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped lang="scss">
.portfolio-symbol-result-table {
  @include report-table;

  &__scroller {
    @include report-table-scroller;
  }

  &__number {
    @include numeric;
  }

  &__tone {
    @include profit-tones;
  }
}
</style>
