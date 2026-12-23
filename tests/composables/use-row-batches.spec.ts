import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { useRowBatches } from '~/composables/use-row-batches'

function rowsOf(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index)
}

describe('useRowBatches', () => {
  it.each([
    { count: 199, shown: 199, exceedsOneBatch: false, hasMore: false },
    { count: 200, shown: 200, exceedsOneBatch: false, hasMore: false },
    { count: 201, shown: 200, exceedsOneBatch: true, hasMore: true },
  ])('$count 列先顯示 $shown 列', ({ count, shown, exceedsOneBatch, hasMore }) => {
    const batches = useRowBatches(() => rowsOf(count))

    expect(batches.shownRows.value).toHaveLength(shown)
    expect(batches.exceedsOneBatch.value).toBe(exceedsOneBatch)
    expect(batches.hasMore.value).toBe(hasMore)
  })

  it('再要一批就多兩百列；全部看完就沒有更多，換一份資料又從第一批開始', async () => {
    const rows = ref(rowsOf(350))
    const batches = useRowBatches(() => rows.value)

    batches.showMore()
    expect(batches.shownRows.value).toHaveLength(350)
    expect(batches.hasMore.value).toBe(false)
    expect(batches.exceedsOneBatch.value).toBe(true)

    rows.value = rowsOf(500)
    await nextTick()
    expect(batches.shownRows.value).toHaveLength(200)
  })
})
