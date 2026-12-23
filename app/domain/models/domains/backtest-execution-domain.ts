import type { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { BacktestExecutionOverviewDto } from '~/domain/models/dto/backtest-execution-overview-dto'
import { DcaPlanDomain } from '~/domain/models/domains/dca-plan-domain'
import { ExecutionModeDomain } from '~/domain/models/domains/execution-mode-domain'

/**
 * Domain Model：這一次怎麼操作，以及**哪幾組條件因此用得到**。
 *
 * 用不到的條件不顯示、不驗證、不送出，而這三件事問的都是這裡。
 * `null`（合約帳戶上的重演沒有這個選擇）就是單一倉位。
 */
export class BacktestExecutionDomain {
  readonly mode: ExecutionModeDomain
  /** 定期定額累積的設定；單一倉位時是 `null`，填過什麼都不算數。 */
  readonly dcaPlan: DcaPlanDomain | null

  constructor(executionDto: BacktestExecutionDto | null) {
    this.mode = new ExecutionModeDomain(executionDto?.executionMode)
    this.dcaPlan = executionDto !== null && this.mode.accumulates
      ? new DcaPlanDomain(executionDto.dcaAccumulation)
      : null
  }

  /** 切驗證段、掃參數、滾動驗證只有單一倉位做得到。 */
  get allowsSegmentsAndSweeps(): boolean {
    return !this.mode.accumulates
  }

  toOverviewDto(): BacktestExecutionOverviewDto {
    return new BacktestExecutionOverviewDto(
      this.mode.description(),
      this.mode.accumulates,
      this.allowsSegmentsAndSweeps,
      this.mode.defaultFillTiming,
      this.dcaPlan?.asksTrancheAmount ?? false,
    )
  }
}
