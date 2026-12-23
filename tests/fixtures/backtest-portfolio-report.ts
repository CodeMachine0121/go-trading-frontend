import Decimal from 'decimal.js'
import type { DcaBaselineComparison } from '~/domain/models/entities/backtest-dca-report'
import { BacktestPortfolioReport, PortfolioSymbolResult } from '~/domain/models/entities/backtest-portfolio-report'

/** 0050、2330、2454 各佔 50%、30%、20%；0050 與 2454 的相關係數量不出來。 */
export function buildPortfolioReport(baselineComparison: DcaBaselineComparison | null = null): BacktestPortfolioReport {
  return new BacktestPortfolioReport(
    9,
    ['0050', '2330', '2454'],
    [[1, 0.84, null], [0.84, 1, -0.724], [null, -0.724, 1]],
    [
      new PortfolioSymbolResult('0050', new Decimal('0.5'), new Decimal('60500'), 0.21, 0.065, 3, baselineComparison),
      new PortfolioSymbolResult('2330', new Decimal('0.3'), new Decimal('28400.5'), -0.0533, 0.091, 4, baselineComparison),
      new PortfolioSymbolResult('2454', new Decimal('0.2'), new Decimal('20000'), 0, 0, 2, baselineComparison),
    ],
  )
}
