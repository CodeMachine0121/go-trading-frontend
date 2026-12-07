import type { ContractTradeRecordSummary } from '~/domain/models/entities/contract-trade-record-summary'
import type { ContractTradeStatistics } from '~/domain/models/entities/contract-trade-statistics'
import type { ContractTradeListQueryDto } from '~/domain/models/dto/contract-trade-list-query-dto'

/**
 * 交易日誌這一頁讀回來的那一份：頁首用的最近交易與統計，加上列表目前畫的那幾列。
 *
 * 換篩選時頁首不必跟著重讀，所以畫面那一層把它整份收著、換篩選時交回來；
 * 它只在 composable 裡流動，不會被交給任何元件——元件看到的一律是算好的列表 DTO。
 */
export class ContractTradeJournalSnapshotDto {
  constructor(
    /** 最近的交易（不帶篩選，最多一頁）：持倉中筆數、待檢討、標的選項都從這裡算。 */
    public readonly summaries: readonly ContractTradeRecordSummary[],
    /** 後端那邊一共有幾筆；比 `summaries` 多，代表最近那一頁裝不下全部。 */
    public readonly totalCount: number,
    public readonly statistics: ContractTradeStatistics,
    /** 列表目前從哪幾筆裡挑。 */
    public readonly rows: readonly ContractTradeRecordSummary[],
    /** 讀出 `rows` 的那一份條件。 */
    public readonly rowsQuery: ContractTradeListQueryDto,
  ) {}
}
