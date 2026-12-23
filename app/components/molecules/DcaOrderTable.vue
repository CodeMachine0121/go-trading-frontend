<script setup lang="ts">
import RowBatchFooter from '~/components/molecules/RowBatchFooter.vue'
import type { DcaOrderDto } from '~/domain/models/dto/dca-order-dto'
import type { TimeZoneDto } from '~/domain/models/dto/time-zone-dto'
import { useI18n } from 'vue-i18n'

// 分子：買進明細，一筆一列，每一筆都說為什麼買。一次都沒買成就明講。
const { orders, timeZone, showSymbol = false } = defineProps<{
  orders: readonly DcaOrderDto[]
  timeZone: TimeZoneDto
  /** 好幾個標的放在一起時，每一列要說它是誰的。 */
  showSymbol?: boolean
}>()

const { shownRows: shownOrders, exceedsOneBatch, hasMore, showMore } = useRowBatches(() => orders)

const { t } = useI18n()
const { localize } = useLocalizedText()
</script>

<template>
  <p
    v-if="orders.length === 0"
    class="dca-order-table__empty"
    data-testid="no-purchases"
  >
    {{ t('backtest.dcaReport.noPurchases') }}
  </p>
  <div
    v-else
    class="dca-order-table__scroller"
  >
    <table class="dca-order-table">
      <thead>
        <tr>
          <th
            v-if="showSymbol"
            scope="col"
          >
            {{ t('backtest.dcaReport.symbol') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.purchaseTime', { cityName: localize(timeZone.cityName) }) }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.reason') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.amount') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.price') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.units') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.transactionCost') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.averageCostSoFar') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.cashBalance') }}
          </th>
          <th scope="col">
            {{ t('backtest.dcaReport.remainingBudget') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(order, index) in shownOrders"
          :key="index"
          data-testid="dca-order-row"
        >
          <td v-if="showSymbol">
            {{ order.symbol }}
          </td>
          <td>{{ timeZone.formatDateTime(order.time) }}</td>
          <td data-testid="dca-order-reason">
            {{ localize(order.reasonLabel) }}
          </td>
          <td class="dca-order-table__number">
            {{ order.amount }}
          </td>
          <td class="dca-order-table__number">
            {{ order.price }}
          </td>
          <td class="dca-order-table__number">
            {{ order.units }}
          </td>
          <td class="dca-order-table__number">
            {{ order.transactionCost }}
          </td>
          <td class="dca-order-table__number">
            {{ order.averageEntryPrice }}
          </td>
          <td class="dca-order-table__number">
            {{ order.cashBalance }}
          </td>
          <td class="dca-order-table__number">
            {{ order.remainingBudget }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <RowBatchFooter
    v-if="exceedsOneBatch"
    record-name="purchase"
    :has-more="hasMore"
    @show-more="showMore"
  >
    {{ t('backtest.dcaReport.shownCount', { shown: shownOrders.length, total: orders.length }) }}
  </RowBatchFooter>
</template>

<style scoped lang="scss">
.dca-order-table {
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
}
</style>
