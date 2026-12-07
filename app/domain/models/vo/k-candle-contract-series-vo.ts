import type { AggregationIntervalVo } from '~/domain/models/vo/aggregation-interval-vo'
import type { KCandle } from '~/domain/models/entities/k-candle'
import type { KCandleContractPricesDto } from '~/domain/models/dto/k-candle-contract-prices-dto'

/**
 * VO：一次合約序列取回的成果——那批彙總過的合約 K 線的**成交價**、**系統說它用了哪一種刻度**，
 * 以及最新那一根的三條價格線收盤。不可變、無行為。
 *
 * 刻度一起回來的理由與現貨的 KCandleSeriesVo 相同：同一段時間以兩種刻度取回，
 * 會得到兩批都正確、卻完全不同的 K 線。
 *
 * 每一根只帶成交價那一條（開高低收、成交量與三個成交數字），不帶標記價格、指數價格與溢價指數：
 * 圖與交易價格路徑只畫成交價，行情摘要只要最新那一根的三個收盤。一根一根帶著整根合約 K 線，
 * 是每一根多讀十來個用不到的精確小數——一張圖幾千根，每次取回都白付一次。
 * 哪天真的要疊畫標記價格，再把那一條加回來。
 */
export class KCandleContractSeriesVo {
  constructor(
    public readonly kCandles: KCandle[],
    public readonly interval: AggregationIntervalVo,
    /** 最新那一根的標記價格、指數價格與溢價指數收盤；一根都沒有時是 null。 */
    public readonly latestContractPrices: KCandleContractPricesDto | null,
  ) {}
}
