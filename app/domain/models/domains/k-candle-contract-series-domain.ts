import type { KCandleChartLoadPlanVo } from '~/domain/models/vo/k-candle-chart-load-plan-vo'
import type { KCandleContractSeriesVo } from '~/domain/models/vo/k-candle-contract-series-vo'
import { KCandleSeriesVo } from '~/domain/models/vo/k-candle-series-vo'
import { KCandleSeriesDomain } from '~/domain/models/domains/k-candle-series-domain'
import { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import { KCandleContractPricesDto } from '~/domain/models/dto/k-candle-contract-prices-dto'

/**
 * Domain Model：一段取回的彙總合約 K 線，以及它變成圖表要畫的東西的過程。
 *
 * 合約圖畫的是**成交價**，而成交價那一條就是一根普通的 K 線——
 * 所以這裡把每一根換成它的成交價，其餘（交易標的、涵蓋範圍、刻度、漲跌）
 * 一律交給現貨那一套（KCandleSeriesDomain）。圖表那一側因此分不出兩者，也不必分。
 */
export class KCandleContractSeriesDomain {
  constructor(
    private readonly kCandleContractSeriesVo: KCandleContractSeriesVo,
    private readonly kCandleChartLoadPlanVo: KCandleChartLoadPlanVo,
  ) {}

  toDto(): KCandleChartDto {
    const chart = new KCandleSeriesDomain(
      new KCandleSeriesVo(this.kCandleContractSeriesVo.kCandles, this.kCandleContractSeriesVo.interval),
      this.kCandleChartLoadPlanVo,
    ).toDto()
    const closes = this.kCandleContractSeriesVo.latestContractCloses

    return new KCandleChartDto(
      chart.symbol,
      chart.interval,
      chart.coveredStartTime,
      chart.coveredEndTime,
      chart.kCandles,
      chart.aggregationIntervalChoice,
      // 行情摘要要說的三條價格線，取自最新那一根：畫面因此不必為它另外再問一次。
      closes === null
        ? null
        : new KCandleContractPricesDto(closes.markPrice, closes.indexPrice, closes.premiumIndex, closes.openTime),
    )
  }
}
