/**
 * 參數掃描能掃的那幾格，沿用交易服務的詞。
 *
 * 滑點只有合約重演有；策略腳本參數另要指名是哪一個參數（交易策略還要指名信號來源）。
 */
export const PARAMETER_SWEEP_FIELDS = [
  'stopLossPercentage',
  'takeProfitPercentage',
  'entryCostPercentage',
  'exitCostPercentage',
  'leverage',
  'slippagePercentage',
  'strategyScriptParameter',
] as const

export type ParameterSweepField = typeof PARAMETER_SWEEP_FIELDS[number]
