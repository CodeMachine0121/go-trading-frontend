import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { BacktestRunWalkForwardValidation } from '~/domain/models/entities/backtest-run-walk-forward-validation'
import { WalkForwardValidationResult, WalkForwardValidationWindow } from '~/domain/models/entities/walk-forward-validation-result'

type Summary = Readonly<Record<string, number | string | null>>

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000
const FIRST_DAY = Date.UTC(2025, 0, 1)
const TUNING_DAYS = 180
const VALIDATION_DAYS = 30

export const MOVING_AVERAGE_WALK_FORWARD_AXIS = new ParameterSweepAxis('strategyScriptParameter', '均線週期', '', ['10', '20'])

/** 第幾個窗格（從 0 起）：調參段 180 天、驗證段 30 天，從 2025-01-01 起每 30 天往後滾一次。 */
function periodOf(index: number) {
  const tuningStart = FIRST_DAY + index * VALIDATION_DAYS * DAY_MILLISECONDS
  const validationStart = tuningStart + TUNING_DAYS * DAY_MILLISECONDS

  return {
    tuningStartTime: new Date(tuningStart),
    tuningEndTime: new Date(validationStart - 1),
    validationStartTime: new Date(validationStart),
    validationEndTime: new Date(validationStart + VALIDATION_DAYS * DAY_MILLISECONDS - 1),
  }
}

export function chosenWindow(
  index: number, chosenValues: string[], tuningSelectionFigure: number, validationSummary: Summary | null,
): WalkForwardValidationWindow {
  const period = periodOf(index)

  return new WalkForwardValidationWindow(
    period.tuningStartTime, period.tuningEndTime, period.validationStartTime, period.validationEndTime,
    chosenValues, tuningSelectionFigure, { totalReturnRate: tuningSelectionFigure }, validationSummary, false, '')
}

export function noSelectableValuesWindow(index: number): WalkForwardValidationWindow {
  const period = periodOf(index)

  return new WalkForwardValidationWindow(
    period.tuningStartTime, period.tuningEndTime, period.validationStartTime, period.validationEndTime,
    [], null, null, null, true, '')
}

export function failedWindow(index: number, reason: string): WalkForwardValidationWindow {
  const period = periodOf(index)

  return new WalkForwardValidationWindow(
    period.tuningStartTime, period.tuningEndTime, period.validationStartTime, period.validationEndTime,
    ['20'], 0.1, { totalReturnRate: 0.1 }, null, false, reason)
}

export function validationSummaryOf(totalReturnRate: number): Summary {
  return { totalReturnRate, maximumDrawdown: 0.02, winRate: 0.5, positionOpenCount: 2 }
}

/**
 * 一次完成的滾動驗證：2025 整年、180／30 切出 6 個窗格。
 * 窗格 1 挑中 20、選優數字 0.18、驗證段 +4%；窗格 2 驗證段 −5%；窗格 3 沒有可選的旋鈕值；其餘各 +1%。
 */
export function sixWindowResult(overrides: Partial<{
  selectionMetric: string
  windows: WalkForwardValidationWindow[]
  combinedValidationReturnRate: number | null
  walkForwardEfficiency: number | null
}> = {}): WalkForwardValidationResult {
  return new WalkForwardValidationResult(
    overrides.selectionMetric ?? 'totalReturnRate',
    [MOVING_AVERAGE_WALK_FORWARD_AXIS],
    overrides.windows ?? [
      chosenWindow(0, ['20'], 0.18, validationSummaryOf(0.04)),
      chosenWindow(1, ['10'], 0.12, validationSummaryOf(-0.05)),
      noSelectableValuesWindow(2),
      chosenWindow(3, ['20'], 0.09, validationSummaryOf(0.01)),
      chosenWindow(4, ['20'], 0.07, validationSummaryOf(0.01)),
      chosenWindow(5, ['10'], 0.11, validationSummaryOf(0.01)),
    ],
    overrides.combinedValidationReturnRate === undefined ? 0.045 : overrides.combinedValidationReturnRate,
    overrides.walkForwardEfficiency === undefined ? 0.5 : overrides.walkForwardEfficiency,
  )
}

/** 列表上的那一份：180／30、總報酬率、6 個窗格；效率與合計由呼叫端決定。 */
export function sixWindowRunWalkForwardValidation(
  walkForwardEfficiency: number | null = 0.5, combinedValidationReturnRate: number | null = 0.045,
): BacktestRunWalkForwardValidation {
  return new BacktestRunWalkForwardValidation(180, 30, 'totalReturnRate', 6, walkForwardEfficiency, combinedValidationReturnRate)
}
