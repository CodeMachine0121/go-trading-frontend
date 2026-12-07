import type { ContractTradeRecordSummary } from '~/domain/models/entities/contract-trade-record-summary'
import type { ContractTradeListFilterDto } from '~/domain/models/dto/contract-trade-list-filter-dto'
import { ContractTradeJournalSnapshotDto } from '~/domain/models/dto/contract-trade-journal-snapshot-dto'
import { ContractTradeListQueryDto } from '~/domain/models/dto/contract-trade-list-query-dto'
import { ContractTradeListDto } from '~/domain/models/dto/contract-trade-list-dto'
import { ContractTradeStatusDomain } from '~/domain/models/domains/contract-trade-status-domain'
import { ContractTradeStatisticsDomain } from '~/domain/models/domains/contract-trade-statistics-domain'
import { ContractTradeRecordSummaryDomain } from '~/domain/models/domains/contract-trade-record-summary-domain'
import type { TradeStatus } from '~/domain/models/vo/trade-status-vo'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

const NO_TRADES_MESSAGE = new LocalizedTextVo(
  '還沒有任何交易。收到機器人信號下單後，可以點訊息裡的「記到交易日誌」，或按「記一筆」。',
  'No trades yet. After placing an order on a bot signal, use the trade journal button in the strategy bot\'s Telegram message, or press "Log a trade".')
const NO_MATCHING_TRADES_MESSAGE = new LocalizedTextVo('沒有符合篩選的交易', 'No trades match the filters')

/**
 * 交易日誌的列表：頁首永遠從最近那一頁與統計算，列表才跟著篩選走。
 *
 * 最近那一頁已經是全部時，篩選在這裡就挑得完；裝不下時，帶著狀態或標的的篩選
 * 才需要後端另外讀一次（來源只是在讀回來的幾筆裡挑，不必問後端）。
 */
export class ContractTradeListDomain {
  constructor(
    private readonly snapshot: ContractTradeJournalSnapshotDto,
    private readonly filter: ContractTradeListFilterDto,
  ) {}

  toDto(): ContractTradeListDto {
    const { summaries, statistics } = this.snapshot
    const statisticsDomain = new ContractTradeStatisticsDomain(statistics)
    const rows = (this.needsServerRows ? this.snapshot.rows : summaries)
      .filter(summary => this.filter.status === 'all' || summary.status === this.filter.status)
      .filter(summary => this.filter.source === 'all'
        || (this.filter.source === 'linked') === (summary.tradingStrategyId !== null))
      .filter(summary => this.filter.symbol === '' || summary.symbol === this.filter.symbol)
      .map(summary => new ContractTradeRecordSummaryDomain(summary).toRowDto())

    const matchingMessage = rows.length === 0 ? NO_MATCHING_TRADES_MESSAGE : null
    const emptyMessage = summaries.length === 0 ? NO_TRADES_MESSAGE : matchingMessage

    const openTradeCount = summaries.filter(summary => new ContractTradeStatusDomain(summary.status).isOpen).length

    return new ContractTradeListDto(
      statisticsDomain.periodLabel,
      new LocalizedTextVo(
        `已平倉 ${statistics.closedTradeCount} 筆・持倉中 ${openTradeCount} 筆`,
        `${statistics.closedTradeCount} closed · ${openTradeCount} open`),
      statistics.closedTradeCount === 0 ? [] : statisticsDomain.summaryFigures(),
      rows,
      summaries.filter(summary => new ContractTradeStatusDomain(summary.status).awaitsReview).length,
      [...new Set(summaries.map(summary => summary.symbol))].sort(),
      emptyMessage,
    )
  }

  /** 這一份篩選還要後端另外讀哪些交易；手上的已經夠挑時是 null（不必發請求）。 */
  unfetchedRowsQuery(limit: number): ContractTradeListQueryDto | null {
    if (!this.needsServerRows) {
      return null
    }

    const query = new ContractTradeListQueryDto(this.serverStatus, this.serverSymbol, limit)
    const fetched = this.snapshot.rowsQuery

    return fetched.status === query.status && fetched.symbol === query.symbol && fetched.limit === query.limit
      ? null
      : query
  }

  toRefinedSnapshot(
    rows: readonly ContractTradeRecordSummary[],
    rowsQuery: ContractTradeListQueryDto,
  ): ContractTradeJournalSnapshotDto {
    return new ContractTradeJournalSnapshotDto(
      this.snapshot.summaries, this.snapshot.totalCount, this.snapshot.statistics, rows, rowsQuery)
  }

  private get needsServerRows(): boolean {
    const complete = this.snapshot.totalCount <= this.snapshot.summaries.length

    return !complete && (this.serverStatus !== null || this.serverSymbol !== null)
  }

  private get serverStatus(): TradeStatus | null {
    return this.filter.status === 'all' ? null : this.filter.status
  }

  private get serverSymbol(): string | null {
    return this.filter.symbol === '' ? null : this.filter.symbol
  }
}
