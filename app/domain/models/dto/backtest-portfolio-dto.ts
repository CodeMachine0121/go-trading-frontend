import type { BacktestPortfolioHoldingDto } from '~/domain/models/dto/backtest-portfolio-holding-dto'

/** DTO：這一次要不要重演一整個投資組合。開關在裡面，關掉再打開，挑過的標的還在。 */
export class BacktestPortfolioDto {
  constructor(
    public readonly enabled: boolean,
    public readonly holdings: readonly BacktestPortfolioHoldingDto[],
  ) {}
}
