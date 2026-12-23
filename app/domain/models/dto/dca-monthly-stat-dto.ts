import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { ProfitTone } from '~/domain/models/vo/profit-tone-vo'

/** DTO：每月結算的一列，已經可以直接畫。 */
export class DcaMonthlyStatDto {
  constructor(
    public readonly month: string,
    public readonly depositedAmount: string,
    public readonly deployedAmount: string,
    public readonly averageEntryPrice: LocalizedTextVo,
    public readonly monthEndEquity: string,
    public readonly returnRate: string,
    public readonly returnTone: ProfitTone,
  ) {}
}
