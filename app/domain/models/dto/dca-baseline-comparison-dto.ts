import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { ProfitTone } from '~/domain/models/vo/profit-tone-vo'

/** DTO：月初定期定額對照的四格，已經可以直接畫。 */
export class DcaBaselineComparisonDto {
  constructor(
    public readonly baselineAverageEntryPrice: LocalizedTextVo,
    public readonly strategyAverageEntryPrice: LocalizedTextVo,
    public readonly costReduction: LocalizedTextVo,
    public readonly costReductionTone: ProfitTone,
    public readonly excessUnits: string,
  ) {}
}
