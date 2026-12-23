<script setup lang="ts">
import type { BacktestDcaReportDto } from '~/domain/models/dto/backtest-dca-report-dto'
import { useI18n } from 'vue-i18n'

// 分子：現金流績效——投入多少、剩多少、扣掉入金影響之後賺多少，以及與月初定期定額的對照。
// 投資組合合起來的那一份沒有對照，整組不出現。
const { dcaReport } = defineProps<{ dcaReport: BacktestDcaReportDto }>()

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <div class="dca-performance-card">
    <dl class="dca-performance-card__figures">
      <div>
        <dt>{{ t('backtest.dcaReport.totalDeposited') }}</dt>
        <dd data-testid="dca-total-deposited">
          {{ dcaReport.totalDepositedCapital }}
        </dd>
      </div>
      <div>
        <dt>{{ t('backtest.dcaReport.finalEquity') }}</dt>
        <dd data-testid="dca-final-equity">
          {{ dcaReport.finalEquity }}
        </dd>
      </div>
      <div>
        <dt>{{ t('backtest.dcaReport.timeWeightedReturn') }}</dt>
        <dd
          :class="`dca-performance-card__value--${dcaReport.timeWeightedReturnTone}`"
          data-testid="dca-time-weighted-return"
        >
          {{ dcaReport.timeWeightedReturnRate }}
        </dd>
      </div>
      <div>
        <dt>{{ t('backtest.dcaReport.moneyWeightedReturn') }}</dt>
        <dd
          :class="`dca-performance-card__value--${dcaReport.moneyWeightedReturnTone}`"
          data-testid="dca-money-weighted-return"
        >
          {{ localize(dcaReport.moneyWeightedReturnRate) }}
        </dd>
      </div>
      <div>
        <dt>{{ t('backtest.dcaReport.monthlyWinRate') }}</dt>
        <dd data-testid="dca-monthly-win-rate">
          {{ localize(dcaReport.monthlyWinRate) }}
        </dd>
      </div>
    </dl>
    <p class="dca-performance-card__note">
      {{ t('backtest.dcaReport.performanceNote') }}
    </p>

    <section
      v-if="dcaReport.baselineComparison"
      class="dca-performance-card__comparison"
      data-testid="dca-baseline-comparison"
    >
      <h3 class="dca-performance-card__heading">
        {{ t('backtest.dcaReport.baselineComparison') }}
      </h3>
      <dl class="dca-performance-card__figures">
        <div>
          <dt>{{ t('backtest.dcaReport.baselineAverageCost') }}</dt>
          <dd data-testid="dca-baseline-average-cost">
            {{ localize(dcaReport.baselineComparison.baselineAverageEntryPrice) }}
          </dd>
        </div>
        <div>
          <dt>{{ t('backtest.dcaReport.strategyAverageCost') }}</dt>
          <dd data-testid="dca-strategy-average-cost">
            {{ localize(dcaReport.baselineComparison.strategyAverageEntryPrice) }}
          </dd>
        </div>
        <div>
          <dt>{{ t('backtest.dcaReport.costReduction') }}</dt>
          <dd
            :class="`dca-performance-card__value--${dcaReport.baselineComparison.costReductionTone}`"
            data-testid="dca-cost-reduction"
          >
            {{ localize(dcaReport.baselineComparison.costReduction) }}
          </dd>
        </div>
        <div>
          <dt>{{ t('backtest.dcaReport.excessUnits') }}</dt>
          <dd data-testid="dca-excess-units">
            {{ dcaReport.baselineComparison.excessUnits }}
          </dd>
        </div>
      </dl>
      <p class="dca-performance-card__note">
        {{ t('backtest.dcaReport.baselineComparisonNote') }}
      </p>
    </section>
  </div>
</template>

<style scoped lang="scss">
.dca-performance-card {
  display: flex;
  flex-direction: column;
  gap: spacing('sm');

  &__figures {
    @include report-figures;
  }

  &__value {
    @include profit-tones('text-strong');
  }

  &__note {
    margin: 0;
    color: color('text-faint');
    font-size: font-size('2xs');
  }

  &__comparison {
    display: flex;
    flex-direction: column;
    gap: spacing('sm');
    border-top: 1px solid color('border');
    padding-top: spacing('sm');
  }

  &__heading {
    margin: 0;
    color: color('text-strong');
    font-size: font-size('sm');
    font-weight: font-weight('semibold');
  }
}
</style>
