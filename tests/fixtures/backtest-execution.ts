import { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'
import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'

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

export function buildExecution(
  executionMode: ExecutionMode, dcaChanges: Partial<DcaAccumulationDto> = {},
): BacktestExecutionDto {
  return new BacktestExecutionDto(executionMode, buildDcaAccumulation(dcaChanges))
}
