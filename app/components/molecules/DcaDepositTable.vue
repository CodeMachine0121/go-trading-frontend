<script setup lang="ts">
import RowBatchFooter from '~/components/molecules/RowBatchFooter.vue'
import type { DcaDepositDto } from '~/domain/models/dto/dca-deposit-dto'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import { useI18n } from 'vue-i18n'

// 分子：入金紀錄，一次入金一列，帶著入金之後的現金與預算。
const { deposits, timeZone, showSymbol = false } = defineProps<{
  deposits: readonly DcaDepositDto[]
  timeZone: TimeZoneDto
  /** 好幾個標的放在一起時，每一列要說它是誰的。 */
  showSymbol?: boolean
}>()

const { shownRows: shownDeposits, exceedsOneBatch, hasMore, showMore } = useRowBatches(() => deposits)

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <div class="dca-deposit-table__scroller">
    <table class="dca-deposit-table">
      <thead>
        <tr>
          <th
            v-if="showSymbol"
            scope="col"
          >
            {{ t('backtest.dcaReport.symbol') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.depositTime', { cityName: localize(timeZone.cityName) }) }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.amount') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.cashBalance') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.remainingBudget') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.depositedSoFar') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(deposit, index) in shownDeposits"
          :key="index"
          data-testid="dca-deposit-row"
        >
          <td v-if="showSymbol">
            {{ deposit.symbol }}
          </td>
          <td>{{ timeZone.formatDateTime(deposit.time) }}</td>
          <td class="dca-deposit-table__number">
            {{ deposit.amount }}
          </td>
          <td class="dca-deposit-table__number">
            {{ deposit.cashBalance }}
          </td>
          <td class="dca-deposit-table__number">
            {{ deposit.remainingBudget }}
          </td>
          <td class="dca-deposit-table__number">
            {{ deposit.totalDepositedCapital }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <RowBatchFooter
    v-if="exceedsOneBatch"
    record-name="deposit"
    :has-more="hasMore"
    @show-more="showMore"
  >
    {{ t('backtest.dcaReport.shownCount', { shown: shownDeposits.length, total: deposits.length }) }}
  </RowBatchFooter>
</template>

<style scoped lang="scss">
.dca-deposit-table {
  @include report-table;

  &__scroller {
    @include report-table-scroller;
  }

  &__number {
    @include numeric;
  }
}
</style>
