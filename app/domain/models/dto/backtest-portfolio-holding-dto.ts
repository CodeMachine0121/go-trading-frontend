import type { MarketValue } from '~/domain/models/vo/market-vo'

/** DTO：投資組合裡的一個標的，以及使用者替它填的權重。 */
export class BacktestPortfolioHoldingDto {
  constructor(
    public readonly symbol: string,
    /** 標的清單說它屬於哪個市場；說不出來是 `null`，由交易服務判斷。 */
    public readonly market: MarketValue | null,
    /** 百分比，原字串：「要大於零」要在送出那一刻才說，不是在打字的那一刻。 */
    public readonly weightPercentage: string,
  ) {}
}
