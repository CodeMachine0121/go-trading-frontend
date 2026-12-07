import type { SpotTradeRecord } from '~/domain/models/entities/spot-trade-record'
import type { SpotTradeListFilterDto } from '~/domain/models/dto/spot-trade-list-filter-dto'
import { SpotTradeJournalSnapshotDto } from '~/domain/models/dto/spot-trade-journal-snapshot-dto'
import { SpotTradeListQueryDto } from '~/domain/models/dto/spot-trade-list-query-dto'
import { SpotTradeListDto } from '~/domain/models/dto/spot-trade-list-dto'
import { SpotTradeMarketSummaryDto } from '~/domain/models/dto/spot-trade-market-summary-dto'
import { SpotTradeStatusDomain } from '~/domain/models/domains/spot-trade-status-domain'
import { SpotTradeStatisticsDomain } from '~/domain/models/domains/spot-trade-statistics-domain'
import { SpotTradeRecordSummaryDomain } from '~/domain/models/domains/spot-trade-record-summary-domain'
import type { TradeStatus } from '~/domain/models/vo/trade-status-vo'
import type { SpotTradeMarket } from '~/domain/models/vo/spot-trade-market-vo'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

const NO_TRADES_MESSAGE = new LocalizedTextVo(
  '還沒有任何現貨交易。收到機器人信號下單後，可以點訊息裡的「記到交易日誌」，或按「記一筆」。',
  'No spot trades yet. After placing an order on a bot signal, use the trade journal button in the strategy bot\'s Telegram message, or press "Log a trade".')
const NO_MATCHING_TRADES_MESSAGE = new LocalizedTextVo('沒有符合篩選的交易', 'No trades match the filters')

/**
 * 現貨交易日誌的列表：頁首永遠從最近那一頁與統計算，列表才跟著篩選走。
 *
 * 最近那一頁已經是全部時，篩選在這裡就挑得完；裝不下時，帶著狀態、標的或市場的篩選
 * 才需要後端另外讀一次（來源只是在讀回來的幾筆裡挑，不必問後端）。
 */
export class SpotTradeListDomain {
  constructor(
    private readonly snapshot: SpotTradeJournalSnapshotDto,
    private readonly filter: SpotTradeListFilterDto,
  ) {}

  toDto(): SpotTradeListDto {
    const { records, statistics } = this.snapshot
    const statisticsDomain = new SpotTradeStatisticsDomain(statistics)
    const marketDomains = statisticsDomain.marketDomains
    const closedTradeCount = marketDomains.reduce((total, market) => total + market.closedTradeCount, 0)
    const openTradeCount = records.filter(record => new SpotTradeStatusDomain(record.status).isOpen).length
    const rows = (this.needsServerRows ? this.snapshot.rows : records)
      .filter(record => this.filter.status === 'all' || record.status === this.filter.status)
      .filter(record => this.filter.source === 'all'
        || (this.filter.source === 'linked') === (record.tradingStrategyId !== null))
      .filter(record => this.filter.market === 'all' || record.market === this.filter.market)
      .filter(record => this.filter.symbol === '' || record.symbol === this.filter.symbol)
      .map(record => new SpotTradeRecordSummaryDomain(record).toRowDto())
    const matchingMessage = rows.length === 0 ? NO_MATCHING_TRADES_MESSAGE : null

    return new SpotTradeListDto(
      statisticsDomain.periodLabel,
      new LocalizedTextVo(
        `已平倉 ${closedTradeCount} 筆・持有中 ${openTradeCount} 筆`,
        `${closedTradeCount} closed · ${openTradeCount} open`),
      marketDomains
        .filter(market => market.closedTradeCount > 0)
        .map(market => new SpotTradeMarketSummaryDto(market.market, market.marketLabel, market.summaryFigures())),
      rows,
      records.filter(record => new SpotTradeStatusDomain(record.status).awaitsReview).length,
      [...new Set(records.map(record => record.symbol))].sort(),
      records.length === 0 ? NO_TRADES_MESSAGE : matchingMessage,
    )
  }

  /** 這一份篩選還要後端另外讀哪些交易；手上的已經夠挑時是 null（不必發請求）。 */
  unfetchedRowsQuery(limit: number): SpotTradeListQueryDto | null {
    if (!this.needsServerRows) {
      return null
    }

    const query = new SpotTradeListQueryDto(this.serverStatus, this.serverSymbol, this.serverMarket, limit)
    const fetched = this.snapshot.rowsQuery

    return fetched.status === query.status
      && fetched.symbol === query.symbol
      && fetched.market === query.market
      && fetched.limit === query.limit
      ? null
      : query
  }

  toRefinedSnapshot(rows: readonly SpotTradeRecord[], rowsQuery: SpotTradeListQueryDto): SpotTradeJournalSnapshotDto {
    return new SpotTradeJournalSnapshotDto(
      this.snapshot.records, this.snapshot.totalCount, this.snapshot.statistics, rows, rowsQuery)
  }

  private get needsServerRows(): boolean {
    const complete = this.snapshot.totalCount <= this.snapshot.records.length

    return !complete && (this.serverStatus !== null || this.serverSymbol !== null || this.serverMarket !== null)
  }

  private get serverStatus(): TradeStatus | null {
    return this.filter.status === 'all' ? null : this.filter.status
  }

  private get serverSymbol(): string | null {
    return this.filter.symbol === '' ? null : this.filter.symbol
  }

  private get serverMarket(): SpotTradeMarket | null {
    return this.filter.market === 'all' ? null : this.filter.market
  }
}
