import type { TradeStatus } from '~/domain/models/vo/trade-status-vo'
import type { SpotTradeMarket } from '~/domain/models/vo/spot-trade-market-vo'

export class SpotTradeListQueryDto {
  constructor(
    public readonly status: TradeStatus | null = null,
    public readonly symbol: string | null = null,
    public readonly market: SpotTradeMarket | null = null,
    public readonly limit: number | null = null,
  ) {}
}
