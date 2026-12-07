import type { SpotTradeJournalApplication } from '~/application/spot-trade-journal-application'
import type { SpotTradeListDto } from '~/domain/models/dto/spot-trade-list-dto'
import type { SpotTradeJournalSnapshotDto } from '~/domain/models/dto/spot-trade-journal-snapshot-dto'
import { SpotTradeListFilterDto } from '~/domain/models/dto/spot-trade-list-filter-dto'
import type { TradeStatusFilter } from '~/domain/models/vo/trade-status-filter-vo'
import type { TradeSourceFilter } from '~/domain/models/vo/trade-source-filter-vo'
import type { SpotTradeMarketFilter } from '~/domain/models/vo/spot-trade-market-filter-vo'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'

/**
 * 交易日誌這一頁的畫面狀態。
 *
 * 進到這一頁（或按重試）才整份重讀；換篩選只是在手上那一份裡重挑，
 * 最近那一頁裝不下全部時才請後端補讀那幾列——頁首的數字因此不會跟著篩選跳動。
 * 一次只有一個請求算數：新的一發開始時，上一發就被中止，晚回來的答案不會蓋掉新的。
 */
export function useSpotTradeJournal(
  spotTradeJournalApplication: SpotTradeJournalApplication = useNuxtApp().$spotTradeJournalApplication,
) {
  const list = ref<SpotTradeListDto | null>(null)
  const loading = ref(false)
  const failureMessage = ref<LocalizedTextVo | null>(null)
  const statusFilter = ref<TradeStatusFilter>('all')
  const sourceFilter = ref<TradeSourceFilter>('all')
  const marketFilter = ref<SpotTradeMarketFilter>('all')
  const symbolFilter = ref('')

  let snapshot: SpotTradeJournalSnapshotDto | null = null
  let controller: AbortController | null = null

  function currentFilter(): SpotTradeListFilterDto {
    return new SpotTradeListFilterDto(statusFilter.value, sourceFilter.value, marketFilter.value, symbolFilter.value)
  }

  function beginRequest(): AbortSignal {
    controller?.abort()
    controller = new AbortController()
    loading.value = true
    failureMessage.value = null

    return controller.signal
  }

  async function loadTrades(): Promise<void> {
    const signal = beginRequest()
    snapshot = null

    try {
      const loaded = await spotTradeJournalApplication.loadJournal(signal)
      if (signal.aborted) {
        return
      }
      snapshot = loaded
      const refined = await spotTradeJournalApplication.refineJournal(loaded, currentFilter(), signal)
      if (signal.aborted) {
        return
      }
      snapshot = refined
      list.value = spotTradeJournalApplication.listTrades(refined, currentFilter())
    }
    catch (error: unknown) {
      if (error instanceof RequestAbortedError || signal.aborted) {
        return
      }
      list.value = null
      failureMessage.value = spotTradeJournalApplication.describeFailure(error).message
    }
    finally {
      if (!signal.aborted) {
        loading.value = false
      }
    }
  }

  async function applyFilter(): Promise<void> {
    const current = snapshot
    // 還沒讀回來（或剛才讀失敗）：讀回來時自然會照當下的篩選挑；重試會整份重讀。
    if (current === null) {
      return
    }

    const signal = beginRequest()
    const filter = currentFilter()

    try {
      const refined = await spotTradeJournalApplication.refineJournal(current, filter, signal)
      if (signal.aborted) {
        return
      }
      snapshot = refined
      list.value = spotTradeJournalApplication.listTrades(refined, filter)
    }
    catch (error: unknown) {
      if (error instanceof RequestAbortedError || signal.aborted) {
        return
      }
      failureMessage.value = spotTradeJournalApplication.describeFailure(error).message
    }
    finally {
      if (!signal.aborted) {
        loading.value = false
      }
    }
  }

  function showPendingReview(): void {
    statusFilter.value = 'closed'
  }

  watch([statusFilter, sourceFilter, marketFilter, symbolFilter], () => {
    void applyFilter()
  })

  onScopeDispose(() => {
    controller?.abort()
  })

  return {
    list,
    loading,
    failureMessage,
    statusFilter,
    sourceFilter,
    marketFilter,
    symbolFilter,
    loadTrades,
    showPendingReview,
  }
}
