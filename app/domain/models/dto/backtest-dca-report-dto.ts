import type { DcaBaselineComparisonDto } from '~/domain/models/dto/dca-baseline-comparison-dto'
import type { DcaDepositDto } from '~/domain/models/dto/dca-deposit-dto'
import type { DcaMonthlyStatDto } from '~/domain/models/dto/dca-monthly-stat-dto'
import type { DcaOrderDto } from '~/domain/models/dto/dca-order-dto'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { ProfitTone } from '~/domain/models/vo/profit-tone-vo'

/** DTO：定期定額累積的成績單多出的那一塊，已經可以直接畫。 */
export class BacktestDcaReportDto {
  constructor(
    public readonly totalDepositedCapital: string,
    public readonly finalEquity: string,
    public readonly timeWeightedReturnRate: string,
    public readonly timeWeightedReturnTone: ProfitTone,
    public readonly moneyWeightedReturnRate: LocalizedTextVo,
    public readonly moneyWeightedReturnTone: ProfitTone,
    public readonly monthlyWinRate: LocalizedTextVo,
    /** 投資組合合起來的那一份沒有對照，那時整組不出現。 */
    public readonly baselineComparison: DcaBaselineComparisonDto | null,
    public readonly monthlyStats: readonly DcaMonthlyStatDto[],
    public readonly orders: readonly DcaOrderDto[],
    public readonly deposits: readonly DcaDepositDto[],
  ) {}
}
