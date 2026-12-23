import type { DcaBaselineComparisonDto } from '~/domain/models/dto/dca-baseline-comparison-dto'
import type { ProfitTone } from '~/domain/models/vo/profit-tone-vo'

/** DTO：投資組合裡一個標的的那一列，已經可以直接畫。 */
export class PortfolioSymbolResultDto {
  constructor(
    public readonly symbol: string,
    public readonly weight: string,
    public readonly finalEquity: string,
    public readonly totalReturnRate: string,
    public readonly returnTone: ProfitTone,
    public readonly maximumDrawdown: string,
    public readonly tradeCount: number,
    /** 定期定額累積才有：這個標的自己的平均成本與成本降低。 */
    public readonly baselineComparison: DcaBaselineComparisonDto | null,
  ) {}
}
