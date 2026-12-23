import type { DcaBaselineComparison } from '~/domain/models/entities/backtest-dca-report'
import { BacktestFigureDomain } from '~/domain/models/domains/backtest-figure-domain'
import { DcaBaselineComparisonDto } from '~/domain/models/dto/dca-baseline-comparison-dto'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

const NOT_APPLICABLE = new LocalizedTextVo('不適用', 'N/A')

/** Domain Model：與「每期第一個交易日全額買進」相比，這一次挑的時機值多少。成本降低是好消息，所以上賺的顏色。 */
export class DcaBaselineComparisonDomain {
  constructor(private readonly comparison: DcaBaselineComparison) {}

  toDto(): DcaBaselineComparisonDto {
    const { baselineAverageEntryPrice, strategyAverageEntryPrice, costReductionRate, excessUnits } = this.comparison
    const costReduction = costReductionRate === null ? null : new BacktestFigureDomain(costReductionRate)

    return new DcaBaselineComparisonDto(
      baselineAverageEntryPrice === null
        ? NOT_APPLICABLE
        : new UntranslatedTextVo(new BacktestFigureDomain(baselineAverageEntryPrice).price()),
      strategyAverageEntryPrice === null
        ? NOT_APPLICABLE
        : new UntranslatedTextVo(new BacktestFigureDomain(strategyAverageEntryPrice).price()),
      costReduction === null ? NOT_APPLICABLE : new UntranslatedTextVo(costReduction.signedPercentage()),
      costReduction === null ? 'neutral' : costReduction.tone(),
      new BacktestFigureDomain(excessUnits).signedPrice(),
    )
  }
}
