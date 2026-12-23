/** 一次多顯示幾列。一份報告可能有上千列，一口氣畫出來會讓整頁卡住。 */
const ROW_BATCH_SIZE = 200

/** 一張很長的表分批顯示：先給第一批，要看更多的人按一下就有。換了一份資料就從第一批重新開始。 */
export function useRowBatches<Row>(rows: () => readonly Row[]) {
  const shownRowCount = ref(ROW_BATCH_SIZE)
  const shownRows = computed(() => rows().slice(0, shownRowCount.value))

  watch(rows, () => {
    shownRowCount.value = ROW_BATCH_SIZE
  })

  function showMore() {
    shownRowCount.value += ROW_BATCH_SIZE
  }

  return {
    shownRows,
    exceedsOneBatch: computed(() => rows().length > ROW_BATCH_SIZE),
    hasMore: computed(() => shownRows.value.length < rows().length),
    showMore,
  }
}
