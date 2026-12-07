import type { SpotTradeRecord } from '~/domain/models/entities/spot-trade-record'
import type { SpotTradeStatistics } from '~/domain/models/entities/spot-trade-statistics'
import type { SpotTradeListQueryDto } from '~/domain/models/dto/spot-trade-list-query-dto'

/**
 * 現貨交易日誌這一頁讀回來的那一份：頁首用的最近交易與統計，加上列表目前畫的那幾列。
 *
 * 換篩選時頁首不必跟著重讀，所以畫面那一層把它整份收著、換篩選時交回來；
 * 它只在 composable 裡流動，不會被交給任何元件——元件看到的一律是算好的列表 DTO。
 */
export class SpotTradeJournalSnapshotDto {
  constructor(
    /** 最近的交易（不帶篩選，最多一頁）：持有中筆數、待檢討、標的選項都從這裡算。 */
    public readonly records: readonly SpotTradeRecord[],
    /** 後端那邊一共有幾筆；比 `records` 多，代表最近那一頁裝不下全部。 */
    public readonly totalCount: number,
    public readonly statistics: SpotTradeStatistics,
    /** 列表目前從哪幾筆裡挑。 */
    public readonly rows: readonly SpotTradeRecord[],
    /** 讀出 `rows` 的那一份條件。 */
    public readonly rowsQuery: SpotTradeListQueryDto,
  ) {}
}
