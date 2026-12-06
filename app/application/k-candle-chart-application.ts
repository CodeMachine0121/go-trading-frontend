import type { KCandleChartService } from '~/domain/service/k-candle-chart-service'
import type { KCandleChartViewportDto } from '~/domain/models/dto/k-candle-chart-viewport-dto'
import type { KCandleChartRangePresetDto } from '~/domain/models/dto/k-candle-chart-range-preset-dto'
import type { KCandleChartViewDto } from '~/domain/models/dto/k-candle-chart-view-dto'
import type { KCandleChartDto } from '~/domain/models/dto/k-candle-chart-dto'
import type { ChartReadoutDto } from '~/domain/models/dto/chart-readout-dto'
import type { AggregationIntervalChoiceDto } from '~/domain/models/dto/aggregation-interval-choice-dto'

/**
 * Application：K 線圖表的用例編排，全程只碰 DTO。
 * 純 TypeScript——不認識 Vue、不碰 ref/reactive。
 */
export class KCandleChartApplication {
  constructor(private readonly kCandleChartService: KCandleChartService) {}

  /**
   * 回來的一律帶著使用者正在看的那一段；其中的 `reloadedChart` 為 `null`
   * 代表手上那批就夠了，不必換資料；接上一段時它是併好之後的那一批。
   */
  async loadKCandleChart(
    kCandleChartViewportDto: KCandleChartViewportDto,
    signal?: AbortSignal,
  ): Promise<KCandleChartViewDto> {
    return this.kCandleChartService.loadKCandleChart(kCandleChartViewportDto, signal)
  }

  /** 合約那一條線的圖；回來的形狀與 `loadKCandleChart` 相同。 */
  async loadKCandleContractChart(
    kCandleChartViewportDto: KCandleChartViewportDto,
    signal?: AbortSignal,
  ): Promise<KCandleChartViewDto> {
    return this.kCandleChartService.loadKCandleContractChart(kCandleChartViewportDto, signal)
  }

  /** 要後端立刻去補齊這一檔，回報補到幾根。 */
  async catchUpSymbol(symbol: string): Promise<number> {
    return this.kCandleChartService.catchUpSymbol(symbol)
  }

  listRangePresets(): KCandleChartRangePresetDto[] {
    return this.kCandleChartService.listRangePresets()
  }

  defaultRangePreset(): KCandleChartRangePresetDto {
    return this.kCandleChartService.defaultRangePreset()
  }

  listAggregationIntervalChoices(): AggregationIntervalChoiceDto[] {
    return this.kCandleChartService.listAggregationIntervalChoices()
  }

  defaultAggregationIntervalChoice(): AggregationIntervalChoiceDto {
    return this.kCandleChartService.defaultAggregationIntervalChoice()
  }

  describeReadout(chart: KCandleChartDto, hoveredIndex: number | null, now: Date): ChartReadoutDto | null {
    return this.kCandleChartService.describeReadout(chart, hoveredIndex, now)
  }
}
