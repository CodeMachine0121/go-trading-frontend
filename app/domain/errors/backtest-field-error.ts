import { LocalizedError } from '~/domain/errors/localized-error'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * 這次拒絕是關於畫面上的哪一格。它決定的是**訊息標在哪裡**——
 * 標錯地方，使用者就會去改一個沒有問題的欄位。
 */
export type BacktestField
  = 'symbol' | 'timeRange' | 'initialCapital' | 'positionSizingValue'
    | 'script'
  // 出場價位是**一格**，蓋住止損與止盈兩個輸入框：它們併排填成一組，
  // 而拒絕的句子已經說出是哪一個距離。後端也是這樣回的。
    | 'exitLevels'
  // 交易成本也是**一格**，蓋住進場與出場兩個費率，與出場價位同一個判斷：
  // 它們併排填成一組，而拒絕的句子已經說出是哪一個費率。
    | 'transactionCosts'
    | 'leverage'
    | 'tradingMode'
    | 'slippage'
  // 短線回測多問的兩格。
    | 'fillTiming'
    | 'validationStartTime'
  // 參數掃描：拒絕落在哪一軸旁邊；整個區塊的問題（例如軸太多）落在區塊上。
    | 'parameterSweepFirstAxis'
    | 'parameterSweepSecondAxis'
    | 'parameterSweep'
  // 滾動驗證：長度填錯、切不出合法的窗格，都落在滾動驗證那一塊。
    | 'walkForwardValidation'
  // 執行模式與定期定額累積的那幾格。
    | 'executionMode'
    | 'depositAmount'
    | 'orderSizingValue'
    | 'forceDeployDaysBeforeEnd'
  // 投資組合：有哪些標的，與各佔多少。
    | 'portfolioSymbols'
    | 'portfolioWeights'

/** 哨兵錯誤：使用者自己可以修正的輸入錯誤（欄位層級）。 */
export class BacktestFieldError extends LocalizedError {
  constructor(
    public readonly field: BacktestField,
    localizedMessage: LocalizedTextVo,
    options?: { cause?: unknown },
  ) {
    super(localizedMessage, { cause: options?.cause })
    this.name = 'BacktestFieldError'
  }
}
