<script setup lang="ts">
import AppBadge from '~/components/atoms/AppBadge.vue'
import AppPanel from '~/components/atoms/AppPanel.vue'
import BacktestEquityCurveChart from '~/components/molecules/BacktestEquityCurveChart.vue'
import BacktestSummaryCard from '~/components/molecules/BacktestSummaryCard.vue'
import BacktestTradeTable from '~/components/molecules/BacktestTradeTable.vue'
import DcaDepositTable from '~/components/molecules/DcaDepositTable.vue'
import DcaMonthlyStatTable from '~/components/molecules/DcaMonthlyStatTable.vue'
import DcaOrderTable from '~/components/molecules/DcaOrderTable.vue'
import DcaPerformanceCard from '~/components/molecules/DcaPerformanceCard.vue'
import PortfolioCorrelationMatrix from '~/components/molecules/PortfolioCorrelationMatrix.vue'
import PortfolioSymbolResultTable from '~/components/molecules/PortfolioSymbolResultTable.vue'
import type { BacktestResultDto } from '~/domain/models/dto/backtest-result-dto'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import { useI18n } from 'vue-i18n'

// 有機體：一次回測的結果，一塊一塊畫出來。
//
// 畫成哪幾塊、哪一塊排第一、哪一塊要醒目都已經在 DTO 裡決定好了——
// 沒有驗證起點時只有一塊、沒有標題，畫出來與這個功能出現以前一模一樣。
// 四個回測去處都用它，所以「成績單、曲線、明細」三個面板只寫這一份。
const { result, timeZone } = defineProps<{
  result: BacktestResultDto
  timeZone: TimeZoneDto
}>()

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <div class="backtest-result-sections">
    <section
      v-for="section in result.sections"
      :key="section.kind"
      class="backtest-result-sections__section"
      :class="{ 'backtest-result-sections__section--emphasized': section.emphasized }"
      :data-testid="`backtest-result-section-${section.kind}`"
    >
      <header
        v-if="section.title"
        class="backtest-result-sections__header"
      >
        <h3 class="backtest-result-sections__title">
          {{ localize(section.title) }}
          <AppBadge
            v-if="section.emphasized"
            variant="success"
          >
            {{ t('backtest.resultSections.goByThis') }}
          </AppBadge>
        </h3>
        <p
          v-if="section.note"
          class="backtest-result-sections__note"
          :data-testid="`backtest-result-section-${section.kind}-note`"
        >
          {{ localize(section.note) }}
        </p>
        <p class="backtest-result-sections__range">
          {{ t('backtest.resultSections.timeRange', { start: timeZone.formatDateTime(section.startTime), end: timeZone.formatDateTime(section.endTime), cityName: localize(timeZone.cityName) }) }}
        </p>
      </header>

      <AppPanel
        v-if="section.dcaReport"
        :title="t('backtest.dcaReport.performance')"
      >
        <DcaPerformanceCard :dca-report="section.dcaReport" />
      </AppPanel>

      <!-- 三塊東西一起出現：成績單說結論，曲線說形狀，明細說每一筆。 -->
      <AppPanel :title="t('backtest.resultSections.scorecard')">
        <template #meta>
          <span
            :data-testid="section.title === null
              ? 'backtest-used-candle-count'
              : `backtest-used-candle-count-${section.kind}`"
          >
            {{ t('backtest.resultSections.usedCandleCount', { count: section.usedCandleCount }, section.usedCandleCount) }}
            <AppBadge variant="info">
              {{ t('backtest.resultSections.intervalCoverage', { interval: localize(section.intervalLabel) }) }}
            </AppBadge>
          </span>
        </template>

        <BacktestSummaryCard
          :summary="section.summary"
          :time-zone="timeZone"
        />
      </AppPanel>

      <AppPanel
        :title="t('backtest.resultSections.equityCurve')"
        flush
      >
        <template
          v-if="section.dcaReport"
          #meta
        >
          <span data-testid="equity-curve-includes-deposits">{{ t('backtest.dcaReport.equityCurveNote') }}</span>
        </template>
        <BacktestEquityCurveChart
          :equity-curve="section.chartEquityCurve"
          :time-zone="timeZone"
        />
      </AppPanel>

      <AppPanel
        v-if="section.dcaReport"
        :title="t('backtest.dcaReport.monthlyStatement')"
      >
        <DcaMonthlyStatTable :monthly-stats="section.dcaReport.monthlyStats" />
      </AppPanel>

      <template v-if="section.portfolioReport">
        <AppPanel :title="t('backtest.portfolioReport.symbolResults')">
          <template #meta>
            <span data-testid="portfolio-total-trade-count">{{ t('backtest.portfolioReport.totalTradeCount', { count: section.portfolioReport.totalTradeCount }) }}</span>
          </template>
          <PortfolioSymbolResultTable
            :symbol-results="section.portfolioReport.symbolResults"
            :show-cost-comparison="section.dcaReport !== null"
          />
        </AppPanel>
        <AppPanel :title="t('backtest.portfolioReport.correlationMatrix')">
          <PortfolioCorrelationMatrix :rows="section.portfolioReport.correlationRows" />
        </AppPanel>
      </template>

      <template v-if="section.dcaReport">
        <AppPanel :title="t('backtest.dcaReport.purchases')">
          <DcaOrderTable
            :orders="section.dcaReport.orders"
            :show-symbol="section.portfolioReport !== null"
            :time-zone="timeZone"
          />
        </AppPanel>
        <AppPanel :title="t('backtest.dcaReport.deposits')">
          <DcaDepositTable
            :deposits="section.dcaReport.deposits"
            :show-symbol="section.portfolioReport !== null"
            :time-zone="timeZone"
          />
        </AppPanel>
      </template>

      <AppPanel
        v-else
        :title="t('backtest.resultSections.trades')"
      >
        <BacktestTradeTable
          :closed-trades="section.closedTrades"
          :time-zone="timeZone"
          :show-transaction-costs="section.summary.totalTransactionCost !== null"
          :has-open-position="section.summary.hasOpenPosition"
          :show-contract-figures="section.summary.contract !== null"
          :show-symbol="section.portfolioReport !== null"
        />
      </AppPanel>
    </section>
  </div>
</template>

<style scoped lang="scss">
.backtest-result-sections {
  display: flex;
  flex-direction: column;
  gap: spacing('lg');

  &__section {
    display: flex;
    flex-direction: column;
    gap: spacing('sm');

    // 驗證段是唯一回答得了「這支策略有沒有效」的那一塊，所以它要跳出來。
    &--emphasized {
      border: 1px solid color('success');
      border-radius: radius('md');
      padding: spacing('sm');
      background: color('success-soft');
    }
  }

  &__header {
    display: flex;
    flex-direction: column;
    gap: spacing('3xs');
  }

  &__title {
    display: flex;
    align-items: center;
    gap: spacing('xs');
    margin: 0;
    color: color('text-strong');
    font-size: font-size('md');
    font-weight: font-weight('semibold');
  }

  &__note,
  &__range {
    margin: 0;
    color: color('text-muted');
    font-size: font-size('sm');
  }
}
</style>
