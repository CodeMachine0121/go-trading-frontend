import { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { BacktestPortfolioHoldingDto } from '~/domain/models/dto/backtest-portfolio-holding-dto'
import { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'
import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import type { MarketValue } from '~/domain/models/vo/market-vo'

/** 一份填得好好的定期定額累積：每月一萬、固定五千、最後兩個交易日強制買完。每個案例只換掉它關心的那幾格。 */
export function buildDcaAccumulation(changes: Partial<DcaAccumulationDto> = {}): DcaAccumulationDto {
  const values = {
    depositAmount: '10000',
    depositInterval: 'monthly' as const,
    forceDeployDaysBeforeEnd: '2',
    allowsScaleIn: true,
    orderSizingMode: 'fixedAmount' as const,
    orderSizingValue: '5000',
    ...changes,
  }

  return new DcaAccumulationDto(
    values.depositAmount, values.depositInterval, values.forceDeployDaysBeforeEnd,
    values.allowsScaleIn, values.orderSizingMode, values.orderSizingValue)
}

/** 一個打開著的投資組合；每一項是標的、權重，以及它的市場（預設台股）。 */
export function buildPortfolio(
  ...holdings: [symbol: string, weightPercentage: string, market?: MarketValue | null][]
): BacktestPortfolioDto {
  return new BacktestPortfolioDto(true, holdings.map(
    ([symbol, weightPercentage, market = 'taiwanStock']) =>
      new BacktestPortfolioHoldingDto(symbol, market, weightPercentage)))
}

export function buildExecution(
  executionMode: ExecutionMode,
  dcaChanges: Partial<DcaAccumulationDto> = {},
  portfolio: BacktestPortfolioDto = new BacktestPortfolioDto(false, []),
): BacktestExecutionDto {
  return new BacktestExecutionDto(executionMode, buildDcaAccumulation(dcaChanges), portfolio)
}
