import type { PortfolioCorrelationRowDto } from '~/domain/models/dto/portfolio-correlation-row-dto'
import type { PortfolioSymbolResultDto } from '~/domain/models/dto/portfolio-symbol-result-dto'

/** DTO：投資組合的成績單多出的那一塊。有它時，買進、入金與交易明細的每一列都要說是哪一個標的。 */
export class BacktestPortfolioReportDto {
  constructor(
    public readonly totalTradeCount: number,
    public readonly symbolResults: readonly PortfolioSymbolResultDto[],
    /** 列與欄的標的順序相同。 */
    public readonly correlationRows: readonly PortfolioCorrelationRowDto[],
  ) {}
}
