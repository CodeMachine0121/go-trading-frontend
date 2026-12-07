import { KCandleContractSeriesVo } from '~/domain/models/vo/k-candle-contract-series-vo'
import { KCandleContractPricesDto } from '~/domain/models/dto/k-candle-contract-prices-dto'
import type { AggregationIntervalVo } from '~/domain/models/vo/aggregation-interval-vo'
import type { KCandleContract } from '~/domain/models/entities/k-candle-contract'

/**
 * 一段合約序列取回來的樣子，由幾根完整的合約 K 線說起：
 * 每一根只留成交價那一條，三條價格線只留最新那一根的收盤——與 proxy 收乾淨之後的樣子相同。
 * 測試因此仍可用完整的合約 K 線描述行情，不必各自重寫那一段讀法。
 */
export function kCandleContractSeriesOf(
  kCandleContracts: KCandleContract[], interval: AggregationIntervalVo,
): KCandleContractSeriesVo {
  const latest = kCandleContracts.at(-1)

  return new KCandleContractSeriesVo(
    kCandleContracts.map(kCandleContract => kCandleContract.toKCandle()),
    interval,
    latest === undefined
      ? null
      : new KCandleContractPricesDto(
          latest.markPriceLine.close,
          latest.indexPriceLine?.close ?? null,
          latest.premiumIndexLine?.close ?? null,
          latest.openTime,
        ),
  )
}
