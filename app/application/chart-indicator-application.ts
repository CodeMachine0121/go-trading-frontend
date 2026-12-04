import type { ChartIndicatorService } from '~/domain/service/chart-indicator-service'
import type { ChartIndicatorDto } from '~/domain/models/dto/chart-indicator-dto'
import type { ChartIndicatorRequestDto } from '~/domain/models/dto/chart-indicator-request-dto'
import type { ChartLineColorOptionDto } from '~/domain/models/dto/chart-line-color-option-dto'
import type { AppliedIndicatorDto } from '~/domain/models/dto/applied-indicator-dto'
import type { ChartApplicableStrategyScriptDto } from '~/domain/models/dto/chart-applicable-strategy-script-dto'
import type { StrategyScriptParameterDto } from '~/domain/models/dto/strategy-script-parameter-dto'
import type { StrategyScriptParameterFieldDto } from '~/domain/models/dto/strategy-script-parameter-field-dto'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'

/** Application：圖表指標的用例編排，全程只碰 DTO。 */
export class ChartIndicatorApplication {
  constructor(private readonly chartIndicatorService: ChartIndicatorService) {}

  prepareAppliedIndicator(strategyScript: ChartApplicableStrategyScriptDto, appliedIndicatorId: number): AppliedIndicatorDto {
    return this.chartIndicatorService.prepareAppliedIndicator(strategyScript, appliedIndicatorId)
  }

  restoreAppliedIndicators(
    marketDataKind: MarketDataKind,
    strategyScripts: readonly ChartApplicableStrategyScriptDto[], lastAppliedIndicatorId: number,
  ): AppliedIndicatorDto[] {
    return this.chartIndicatorService.restoreAppliedIndicators(
      marketDataKind, strategyScripts, lastAppliedIndicatorId)
  }

  rememberAppliedIndicators(
    marketDataKind: MarketDataKind, appliedIndicatorDtos: readonly AppliedIndicatorDto[],
  ): void {
    this.chartIndicatorService.rememberAppliedIndicators(marketDataKind, appliedIndicatorDtos)
  }

  rememberAppliedIndicatorParameters(appliedIndicatorDto: AppliedIndicatorDto): void {
    this.chartIndicatorService.rememberAppliedIndicatorParameters(appliedIndicatorDto)
  }

  describeAppliedIndicatorParameters(
    parameters: readonly StrategyScriptParameterDto[],
  ): StrategyScriptParameterFieldDto[] {
    return this.chartIndicatorService.describeAppliedIndicatorParameters(parameters)
  }

  validateAppliedIndicatorParameters(
    parameters: readonly StrategyScriptParameterDto[],
  ): LocalizedTextVo | null {
    return this.chartIndicatorService.validateAppliedIndicatorParameters(parameters)
  }

  async calculateChartIndicator(
    chartIndicatorRequestDto: ChartIndicatorRequestDto,
    signal?: AbortSignal,
  ): Promise<ChartIndicatorDto> {
    return this.chartIndicatorService.calculateChartIndicator(chartIndicatorRequestDto, signal)
  }

  /** 跟著最新那一根重算——一根 K 線走完時的那一次，不是使用者操作觸發的。 */
  async recalculateChartIndicator(
    chartIndicatorRequestDto: ChartIndicatorRequestDto,
    signal?: AbortSignal,
  ): Promise<ChartIndicatorDto> {
    return this.chartIndicatorService.recalculateChartIndicator(chartIndicatorRequestDto, signal)
  }

  changeChartLineColor(
    chartIndicatorDtos: readonly ChartIndicatorDto[], lineKey: string, colorToken: string,
  ): ChartIndicatorDto[] {
    return this.chartIndicatorService.changeChartLineColor(
      chartIndicatorDtos, lineKey, colorToken)
  }

  arrangeChartLineColors(
    chartIndicatorDtosInListOrder: readonly ChartIndicatorDto[],
  ): ChartIndicatorDto[] {
    return this.chartIndicatorService.arrangeChartLineColors(chartIndicatorDtosInListOrder)
  }

  listChartLineColorOptions(): ChartLineColorOptionDto[] {
    return this.chartIndicatorService.listChartLineColorOptions()
  }
}
