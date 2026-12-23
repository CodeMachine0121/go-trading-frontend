import type { BacktestRun } from '~/domain/models/entities/backtest-run'
import type { BacktestRunKind } from '~/domain/models/vo/backtest-run-kind-vo'
import { BACKTEST_RUN_KINDS, FALLBACK_BACKTEST_RUN_KIND } from '~/domain/models/vo/backtest-run-kind-vo'
import type { BacktestRunStatus } from '~/domain/models/vo/backtest-run-status-vo'
import type { BacktestRunStatusTone } from '~/domain/models/vo/backtest-run-status-tone-vo'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'
import { ExecutionModeDomain } from '~/domain/models/domains/execution-mode-domain'
import { AggregationIntervalDomain } from '~/domain/models/domains/aggregation-interval-domain'
import { ContractTradingModeDomain } from '~/domain/models/domains/contract-trading-mode-domain'
import { BacktestRunStatusDomain } from '~/domain/models/domains/backtest-run-status-domain'
import { BacktestRunDto } from '~/domain/models/dto/backtest-run-dto'
import { BacktestRunDetailDto } from '~/domain/models/dto/backtest-run-detail-dto'
import { WalkForwardEfficiencyDomain } from '~/domain/models/domains/walk-forward-efficiency-domain'

const PART_SEPARATOR = new LocalizedTextVo(' · ', ' · ')
const RATE_FRACTION_DIGITS = 1
const PORTFOLIO_SYMBOL_SEPARATOR = new LocalizedTextVo('、', ', ')
const AXIS_SEPARATOR = new LocalizedTextVo(' × ', ' × ')

/**
 * Domain Model：一筆回測輪次在畫面上該長什麼樣——狀態詞與語氣、還跟不跟、能不能取消、
 * 要跑什麼、結束後那一句。認不得的狀態讀成失敗，進度收在 0 到 100 之間。
 */
export class BacktestRunDomain {
  private readonly statusDomain: BacktestRunStatusDomain
  readonly kind: BacktestRunKind
  readonly progressPercent: number

  constructor(private readonly run: BacktestRun) {
    this.statusDomain = new BacktestRunStatusDomain(run.status)
    this.kind = BACKTEST_RUN_KINDS.find(kind => kind === run.kind) ?? FALLBACK_BACKTEST_RUN_KIND
    this.progressPercent = Math.min(Math.max(Math.round(run.progressPercent), 0), 100)
  }

  get status(): BacktestRunStatus {
    return this.statusDomain.value
  }

  get isActive(): boolean {
    return this.statusDomain.isActive
  }

  get canCancel(): boolean {
    return this.isActive
  }

  /** 進行中的才在狀態旁寫出走到幾成；排隊中的還沒開始，結束的已經有結局。 */
  get showsProgress(): boolean {
    return this.status === 'running'
  }

  get statusLabel(): LocalizedTextVo {
    return this.statusDomain.label()
  }

  get statusTone(): BacktestRunStatusTone {
    return this.statusDomain.tone
  }

  /**
   * 標的、刻度，合約的另寫槓桿與交易模式：`BTCUSDT · 1 小時 · 2x · 只做多`。
   *
   * 參數掃描先說它是參數掃描、掃了哪幾軸、共幾格——一眼分得出它不是一次普通回測：
   * `參數掃描 · 均線週期 × 止損距離 · 6 格 · BTCUSDT · 1 小時`。
   *
   * 滾動驗證也帶著參數掃描，但先認它：`滾動驗證 · 6 個窗格 · BTCUSDT · 1 小時`。
   *
   * 定期定額累積先說它是；好幾個標的先說它是投資組合：
   * `定期定額累積 · 投資組合 · 0050、2330 · 一天`。單一倉位、一個標的不另外標。
   */
  get description(): LocalizedTextVo {
    const parameterSweep = this.run.parameterSweep
    const walkForwardValidation = this.run.walkForwardValidation
    const leadingParts = walkForwardValidation !== null
      ? [
          new LocalizedTextVo('滾動驗證', 'Walk-forward validation'),
          new LocalizedTextVo(
            `${walkForwardValidation.windowCount} 個窗格`, `${walkForwardValidation.windowCount} windows`),
        ]
      : parameterSweep === null
        ? []
        : [
            new LocalizedTextVo('參數掃描', 'Parameter sweep'),
            AXIS_SEPARATOR.join(parameterSweep.axes.map(axis => axis.toFieldDomain().label())),
            new LocalizedTextVo(`${parameterSweep.cellCount} 格`, `${parameterSweep.cellCount} cells`),
          ]

    const executionMode = new ExecutionModeDomain(this.run.executionMode)
    // 投資組合的標的以逗號連在一起；一個標的的名字裡從來沒有逗號。
    const symbols = this.run.symbol.split(',').map(symbol => new UntranslatedTextVo(symbol.trim()))

    return PART_SEPARATOR.join([
      ...leadingParts,
      executionMode.accumulates ? executionMode.label() : null,
      symbols.length > 1 ? new LocalizedTextVo('投資組合', 'Portfolio') : null,
      PORTFOLIO_SYMBOL_SEPARATOR.join(symbols),
      new AggregationIntervalDomain(this.run.interval).label(),
      this.run.leverage === null ? null : new UntranslatedTextVo(`${this.run.leverage.toString()}x`),
      this.run.tradingMode === null ? null : new ContractTradingModeDomain(this.run.tradingMode).label(),
    ])
  }

  /** 結束之後的一句話；還沒結束是 `null`。失敗卻沒說原因的，只說失敗。 */
  get outcome(): LocalizedTextVo | null {
    if (this.status === 'failed') {
      const reason = this.run.failureReason.trim()

      return reason === ''
        ? this.statusLabel
        : new LocalizedTextVo(`失敗：${reason}`, `Failed: ${reason}`)
    }
    if (this.status === 'cancelled') {
      return this.statusLabel
    }
    // 滾動驗證完成時，這一句是它的效率——交易服務算好的，算不出來就照實說。
    const walkForwardValidation = this.run.walkForwardValidation
    if (this.status === 'succeeded' && walkForwardValidation !== null) {
      const efficiency = new WalkForwardEfficiencyDomain(walkForwardValidation.walkForwardEfficiency)

      return new LocalizedTextVo(
        `滾動驗證效率 ${efficiency.text().traditionalChinese}`,
        efficiency.isComputed
          ? `Walk-forward efficiency ${efficiency.text().english}`
          : 'Walk-forward efficiency cannot be computed')
    }
    // 參數掃描沒有單一一張成績單，這一句屬於一次普通回測。
    if (this.status !== 'succeeded'
      || this.run.parameterSweep !== null
      || this.run.totalReturnRate === null
      || this.run.maximumDrawdown === null
      || this.run.tradeCount === null) {
      return null
    }

    const returnRatePercent = `${(Math.abs(this.run.totalReturnRate) * 100).toFixed(RATE_FRACTION_DIGITS)}%`
    const returnRate = this.run.totalReturnRate < 0 ? `-${returnRatePercent}` : `+${returnRatePercent}`
    const drawdown = `${(this.run.maximumDrawdown * 100).toFixed(RATE_FRACTION_DIGITS)}%`

    return new LocalizedTextVo(
      `${returnRate} · 最大回撤 ${drawdown} · ${this.run.tradeCount} 筆`,
      `${returnRate} · max drawdown ${drawdown} · ${this.run.tradeCount} trades`)
  }

  toDto(): BacktestRunDto {
    return new BacktestRunDto(
      this.run.id,
      this.kind,
      this.status,
      this.statusLabel,
      this.statusTone,
      this.progressPercent,
      this.showsProgress,
      this.isActive,
      this.canCancel,
      this.description,
      this.run.subjectName,
      this.run.strategyScriptId,
      this.run.tradingStrategyId,
      this.run.startTime,
      this.run.endTime,
      this.run.submittedAt,
      this.run.finishedAt,
      this.outcome,
    )
  }

  toDetailDto(): BacktestRunDetailDto {
    return new BacktestRunDetailDto(
      this.toDto(),
      this.run.result === null ? null : this.run.result.toDomain().toDto(),
      this.run.parameterSweepMatrix === null ? null : this.run.parameterSweepMatrix.toDomain().toDto(),
      this.run.walkForwardValidationResult === null
        ? null
        : this.run.walkForwardValidationResult.toDomain().toViewDto())
  }
}
