import type Decimal from 'decimal.js'
import type { Backtest } from '~/domain/models/entities/backtest'
import type { BacktestRunParameterSweep } from '~/domain/models/entities/backtest-run-parameter-sweep'
import type { ParameterSweepMatrix } from '~/domain/models/entities/parameter-sweep-matrix'
import type { BacktestRunWalkForwardValidation } from '~/domain/models/entities/backtest-run-walk-forward-validation'
import type { WalkForwardValidationResult } from '~/domain/models/entities/walk-forward-validation-result'
import { BacktestRunDomain } from '~/domain/models/domains/backtest-run-domain'

/**
 * Entity：後端記下的一筆回測輪次，原樣。完成的那一筆在查看明細時才帶著成績單。
 *
 * 參數掃描的那一筆另帶它掃了什麼（列表上就有）；完成時點開帶的是矩陣，不是一張成績單。
 * 滾動驗證的那一筆另帶它怎麼切（也帶著參數掃描）；完成時點開帶的是每窗格的結果。
 */
export class BacktestRun {
  constructor(
    public readonly id: number,
    public readonly kind: string,
    public readonly status: string,
    public readonly progressPercent: number,
    public readonly symbol: string,
    public readonly interval: string,
    public readonly startTime: Date,
    public readonly endTime: Date,
    public readonly leverage: Decimal | null,
    public readonly tradingMode: string | null,
    public readonly strategyScriptId: number | null,
    public readonly tradingStrategyId: number | null,
    public readonly subjectName: string,
    public readonly submittedAt: Date,
    public readonly finishedAt: Date | null,
    public readonly totalReturnRate: number | null,
    public readonly maximumDrawdown: number | null,
    public readonly tradeCount: number | null,
    public readonly failureReason: string,
    public readonly result: Backtest | null = null,
    /** 一般回測是 `null`。 */
    public readonly parameterSweep: BacktestRunParameterSweep | null = null,
    /** 完成的參數掃描點開時才有。 */
    public readonly parameterSweepMatrix: ParameterSweepMatrix | null = null,
    /** 不是滾動驗證是 `null`。 */
    public readonly walkForwardValidation: BacktestRunWalkForwardValidation | null = null,
    /** 完成的滾動驗證點開時才有。 */
    public readonly walkForwardValidationResult: WalkForwardValidationResult | null = null,
    /** 交易服務說的執行模式，原樣；這個選項出現以前存下的說是單一倉位。 */
    public readonly executionMode: string = 'singlePosition',
  ) {}

  toDomain(): BacktestRunDomain {
    return new BacktestRunDomain(this)
  }
}
