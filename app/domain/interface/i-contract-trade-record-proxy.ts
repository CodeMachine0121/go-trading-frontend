import type { ContractTradeRecord } from '~/domain/models/entities/contract-trade-record'
import type { ContractTradeRecordPage } from '~/domain/models/entities/contract-trade-record-page'
import type { ContractTradeStatistics } from '~/domain/models/entities/contract-trade-statistics'
import type { ContractTradePrefill } from '~/domain/models/entities/contract-trade-prefill'
import type { ContractTradeRecordWriteDto } from '~/domain/models/dto/contract-trade-record-write-dto'
import type { ContractTradeFillWriteDto } from '~/domain/models/dto/contract-trade-fill-write-dto'
import type { TradePlanWriteDto } from '~/domain/models/dto/trade-plan-write-dto'
import type { TradeReviewWriteDto } from '~/domain/models/dto/trade-review-write-dto'
import type { ContractTradeListQueryDto } from '~/domain/models/dto/contract-trade-list-query-dto'
import type { TradeStatisticsPeriod } from '~/domain/models/vo/trade-statistics-period-vo'

export interface IContractTradeRecordProxy {
  /** 新增一筆交易；`additionalFills` 跟著第一筆成交一起送出，後端整批存下或整批拒絕。 */
  recordTrade(writeDto: ContractTradeRecordWriteDto, additionalFills: readonly ContractTradeFillWriteDto[]): Promise<ContractTradeRecord>
  listTrades(queryDto: ContractTradeListQueryDto, signal?: AbortSignal): Promise<ContractTradeRecordPage>
  findTrade(id: number): Promise<ContractTradeRecord>
  deleteTrade(id: number): Promise<void>
  addFill(id: number, fillWriteDto: ContractTradeFillWriteDto): Promise<ContractTradeRecord>
  /** 一次加好幾筆成交；後端整批存下或整批拒絕。 */
  addFills(id: number, fillWriteDtos: readonly ContractTradeFillWriteDto[]): Promise<ContractTradeRecord>
  amendFill(id: number, fillId: number, fillWriteDto: ContractTradeFillWriteDto): Promise<ContractTradeRecord>
  removeFill(id: number, fillId: number): Promise<ContractTradeRecord>
  amendPlan(id: number, planWriteDto: TradePlanWriteDto): Promise<ContractTradeRecord>
  addNote(id: number, content: string): Promise<ContractTradeRecord>
  writeReview(id: number, reviewWriteDto: TradeReviewWriteDto): Promise<ContractTradeRecord>
  assignSetupTags(id: number, setupTagIds: readonly number[]): Promise<ContractTradeRecord>
  findStatistics(period: TradeStatisticsPeriod, signal?: AbortSignal): Promise<ContractTradeStatistics>
  findJournalLink(identifier: string): Promise<ContractTradePrefill>
}
