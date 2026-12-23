import type { BacktestPortfolioReport } from '~/domain/models/entities/backtest-portfolio-report'
import { BacktestFigureDomain } from '~/domain/models/domains/backtest-figure-domain'
import { BacktestPortfolioReportDto } from '~/domain/models/dto/backtest-portfolio-report-dto'
import { PortfolioCorrelationRowDto } from '~/domain/models/dto/portfolio-correlation-row-dto'
import { PortfolioSymbolResultDto } from '~/domain/models/dto/portfolio-symbol-result-dto'

const CORRELATION_FRACTION_DIGITS = 2

/** 量不出來的相關係數。它不是零——零宣稱兩者毫無關係。 */
const CORRELATION_NOT_MEASURED = '—'

/** Domain Model：投資組合多出的那一塊，變成可以直接畫的樣子。每個數字都是交易服務算好的，這裡只決定寫法。 */
export class BacktestPortfolioReportDomain {
  constructor(private readonly report: BacktestPortfolioReport) {}

  toDto(): BacktestPortfolioReportDto {
    return new BacktestPortfolioReportDto(
      this.report.totalTradeCount,
      this.report.symbolResults.map((symbolResult) => {
        const totalReturn = new BacktestFigureDomain(symbolResult.totalReturnRate)

        return new PortfolioSymbolResultDto(
          symbolResult.symbol,
          new BacktestFigureDomain(symbolResult.weight).percentage(),
          new BacktestFigureDomain(symbolResult.finalEquity).amount(),
          totalReturn.signedPercentage(),
          totalReturn.tone(),
          new BacktestFigureDomain(symbolResult.maximumDrawdown).percentage(),
          symbolResult.tradeCount,
          symbolResult.baselineComparison === null ? null : symbolResult.baselineComparison.toDomain().toDto())
      }),
      this.report.symbols.map((symbol, index) => new PortfolioCorrelationRowDto(
        symbol,
        (this.report.correlationMatrix[index] ?? []).map(correlation => correlation === null
          ? CORRELATION_NOT_MEASURED
          : correlation.toFixed(CORRELATION_FRACTION_DIGITS)))),
    )
  }
}
