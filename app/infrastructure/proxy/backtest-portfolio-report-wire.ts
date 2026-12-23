/** 投資組合那一塊的 wire 形狀與讀法；它的鍵直接攤在成績單上，一個標的的成績單一個都沒有。 */

import Decimal from 'decimal.js'
import { BacktestPortfolioReport, PortfolioSymbolResult } from '~/domain/models/entities/backtest-portfolio-report'
import type { DcaBaselineComparisonWire } from '~/infrastructure/proxy/backtest-dca-report-wire'
import { toDcaBaselineComparison } from '~/infrastructure/proxy/backtest-dca-report-wire'

type PortfolioSymbolResultWire = {
  symbol: string
  weight: string
  summary: {
    finalEquity: string
    totalReturnRate: number
    maximumDrawdown: number
    positionOpenCount: number
  }
  /** 定期定額累積才有這個鍵。 */
  dcaBaselineComparison?: DcaBaselineComparisonWire | null
}

export type BacktestPortfolioReportWire = {
  /** 權重不讀：每個標的自己的那一列都帶著它。 */
  portfolio: { symbols: string[] }
  totalTradeCount: number
  correlationMatrix: (number | null)[][] | null
  symbolResults: PortfolioSymbolResultWire[] | null
}

/** 這一塊的鍵一起有、一起沒有。 */
function carriesPortfolioReport(wire: Partial<BacktestPortfolioReportWire>): wire is BacktestPortfolioReportWire {
  return wire.portfolio !== undefined
}

export function toBacktestPortfolioReport(wire: Partial<BacktestPortfolioReportWire>): BacktestPortfolioReport | null {
  if (!carriesPortfolioReport(wire)) {
    return null
  }

  return new BacktestPortfolioReport(
    wire.totalTradeCount,
    wire.portfolio.symbols,
    wire.correlationMatrix ?? [],
    (wire.symbolResults ?? []).map(symbolResult => new PortfolioSymbolResult(
      symbolResult.symbol,
      new Decimal(symbolResult.weight),
      new Decimal(symbolResult.summary.finalEquity),
      symbolResult.summary.totalReturnRate,
      symbolResult.summary.maximumDrawdown,
      symbolResult.summary.positionOpenCount,
      toDcaBaselineComparison(symbolResult.dcaBaselineComparison))),
  )
}
