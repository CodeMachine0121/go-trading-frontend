import type { ProfitTone } from '~/domain/models/vo/profit-tone-vo'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * DTO：成績單上的買進持有對照三格，已經寫成畫面上的字。
 *
 * 前兩格與總報酬率、最大回撤同一種寫法，**不上色**——它們說的是行情，不是這支策略賺賠；
 * 只有超額報酬帶色調，因為它才是「贏過什麼都不做沒有」。
 */
export class BacktestBuyAndHoldBenchmarkDto {
  constructor(
    /** 例如 `'+20.00%'`。 */
    public readonly buyAndHoldTotalReturnRate: string,
    /** 例如 `'20.00%'`。 */
    public readonly buyAndHoldMaximumDrawdown: string,
    /** 例如「-5.00 個百分點」。 */
    public readonly excessReturn: LocalizedTextVo,
    public readonly excessReturnTone: ProfitTone,
  ) {}
}
