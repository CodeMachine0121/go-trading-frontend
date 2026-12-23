<script setup lang="ts">
import AppButton from '~/components/atoms/AppButton.vue'
import { useI18n } from 'vue-i18n'

// 分子：一張分批顯示的表底下那一行——顯示了幾列、共幾列（由插槽說），以及再要一批的按鈕。
const { recordName, hasMore } = defineProps<{
  /** 這張表一列是什麼，例如 `trade`；同一頁上好幾張表的這一行靠它分得開。 */
  recordName: string
  hasMore: boolean
}>()

const emit = defineEmits<{ showMore: [] }>()

const { t } = useI18n()
</script>

<template>
  <div class="row-batch-footer">
    <span :data-testid="`shown-${recordName}-count`"><slot /></span>
    <AppButton
      v-if="hasMore"
      type="button"
      variant="secondary"
      size="small"
      :data-testid="`show-more-${recordName}s-button`"
      @click="emit('showMore')"
    >
      {{ t('backtest.tradeTable.showMore') }}
    </AppButton>
  </div>
</template>

<style scoped lang="scss">
.row-batch-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: spacing('sm');
  margin-top: spacing('sm');
  color: color('text-muted');
  font-size: font-size('sm');
}
</style>
