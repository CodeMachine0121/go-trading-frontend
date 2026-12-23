import type Decimal from 'decimal.js'
import type { BacktestRequestDto } from '~/domain/models/dto/backtest-request-dto'
import type { PositionSizingMode } from '~/domain/models/vo/position-sizing-mode-vo'
import type { IndicatorResultType } from '~/domain/models/vo/indicator-result-type'
import { AggregationIntervalDomain } from '~/domain/models/domains/aggregation-interval-domain'
import { StrategyScriptParametersDomain } from '~/domain/models/domains/strategy-script-parameters-domain'
import { IndicatorResultTypeDomain } from '~/domain/models/domains/indicator-result-type-domain'
import { FillTimingDomain } from '~/domain/models/domains/fill-timing-domain'
import type { BacktestExecutionDomain } from '~/domain/models/domains/backtest-execution-domain'
import { BacktestConditionsDomain } from '~/domain/models/domains/backtest-conditions-domain'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { ParameterSweepDomain } from '~/domain/models/domains/parameter-sweep-domain'
import { WalkForwardValidationDomain } from '~/domain/models/domains/walk-forward-validation-domain'

/**
 * 重演只吃「一個信號」的算式。
 *
 * 這不是限制，是重演的形狀本身：算式**一根 K 線跑一次**，每一次只被問一個問題——
 * 這一棒要買、要賣、還是不動。答案是一個信號。一支回傳數字或是非的算式，
 * 重演讀不出這一棒的意見。
 */
const BACKTEST_RESULT_TYPE: IndicatorResultType = 'signal'

/**
 * Domain Model：一次回測的請求，建構當下即驗證。
 *
 * 「不合法就不送出」與「說明留在那一格旁邊」是同一條規則的兩半，所以驗證在這裡而不在畫面上。
 * 建構成功就代表條件成立；失敗一定帶著是哪一格出了問題。
 *
 * 使用者只寫算式**內容**；送出去的是把內容放進外框之後的整段算式——與指標預覽同一條路，
 * 因為兩個去處讀的本來就是同一份算式。
 */
export class BacktestRequestDomain {
  /** 重演投資組合時用不到它。 */
  readonly symbol: string
  readonly aggregationInterval: AggregationIntervalDomain
  readonly startTime: Date
  readonly endTime: Date
  readonly strategyScriptId: number | undefined
  readonly script: string
  readonly parameters: StrategyScriptParametersDomain
  readonly initialCapital: Decimal
  readonly positionSizingMode: PositionSizingMode
  readonly positionSizingValue: Decimal
  readonly stopLossPercentage: Decimal
  readonly takeProfitPercentage: Decimal
  readonly entryCostPercentage: Decimal
  readonly exitCostPercentage: Decimal
  /** 每一次成交往不利方向偏幾個百分點；零即不計。 */
  readonly slippagePercentage: Decimal
  /** 信號在哪一個價格成交。 */
  readonly fillTiming: FillTimingDomain
  /** 切出調參段與驗證段的那一刻；`null` 即不切分。滾動驗證開著時一律是 `null`——窗格自己切。 */
  readonly validationStartTime: Date | null
  /** 一到兩個掃描軸；`null` 就是只跑這一組條件。 */
  readonly parameterSweep: ParameterSweepDomain | null
  /** 參數掃描底下的滾動驗證；`null` 就是不做。 */
  readonly walkForwardValidation: WalkForwardValidationDomain | null
  /** 這一次怎麼操作；沒說就是單一倉位。 */
  readonly execution: BacktestExecutionDomain

  constructor(backtestRequestDto: BacktestRequestDto) {
    const conditionsDomain = new BacktestConditionsDomain(backtestRequestDto)
    this.execution = conditionsDomain.execution

    // 投資組合自己說有哪些標的，那時這一格不在畫面上。
    const normalizedSymbol = backtestRequestDto.symbol.trim()
    if (normalizedSymbol === '' && this.execution.portfolio === null) {
      throw new BacktestFieldError('symbol', new LocalizedTextVo('請指定交易標的', 'Symbol is required'))
    }

    // 與指標預覽同一條規則：要嘛指名一支策略腳本，要嘛自帶一段算式，兩者只能挑一種。
    // 「有沒有自帶」讀的是去空白後的樣子——只有整份是空白才算沒有——送出去的仍是原文。
    const namesAStrategyScript = backtestRequestDto.strategyScriptId !== undefined
    const carriesAnAlgorithm = backtestRequestDto.script.trim() !== ''

    if (namesAStrategyScript && carriesAnAlgorithm) {
      throw new BacktestFieldError('script', new LocalizedTextVo(
        '指名一支策略腳本與自帶一段算式只能挑一種',
        'Either name a strategy script or bring your own script, not both'))
    }
    if (!namesAStrategyScript && !carriesAnAlgorithm) {
      throw new BacktestFieldError('script', new LocalizedTextVo('請填寫算式內容', 'Enter the script'))
    }

    // 兩種重演共有的那幾組條件，一句問完。
    conditionsDomain.validate()

    // 種類不對就當場說清楚，而不是硬套一個「一個信號」的簽章送出去。
    // 硬套的代價是：使用者什麼都沒改，卻收到一句直譯器的型別抱怨——
    // 那句話不會告訴他該去按哪一個下拉選單。
    const resultType = new IndicatorResultTypeDomain(backtestRequestDto.resultType)
    if (resultType.value !== BACKTEST_RESULT_TYPE) {
      throw new BacktestFieldError(
        'script',
        new LocalizedTextVo(
          `回測只跑「一個信號」的算式：它一根 K 線問一次，每一次讀一個訊號——`
          + `買入、賣出、還是持有。這支目前宣告的是「${resultType.label().traditionalChinese}」，`
          + `請把指標值種類改成「一個信號」。`,
          `A backtest only runs scripts whose result is "A signal": it asks once per K-candle and reads one signal each time — `
          + `buy, sell or hold. This script currently declares "${resultType.label().english}"; `
          + `change the indicator value type to "A signal".`))
    }

    this.symbol = normalizedSymbol
    // 刻度不做合法性拒絕：使用者是從清單挑的，挑不出非法值。與指標預覽同一套處理。
    this.aggregationInterval
      = new AggregationIntervalDomain(backtestRequestDto.aggregationInterval)
    this.startTime = backtestRequestDto.startTime
    this.endTime = backtestRequestDto.endTime
    this.strategyScriptId = backtestRequestDto.strategyScriptId
    this.script = namesAStrategyScript ? '' : backtestRequestDto.script
    this.initialCapital = backtestRequestDto.initialCapital
    this.positionSizingMode = backtestRequestDto.positionSizingMode
    this.positionSizingValue = backtestRequestDto.positionSizingValue
    this.stopLossPercentage = backtestRequestDto.stopLossPercentage
    this.takeProfitPercentage = backtestRequestDto.takeProfitPercentage
    this.entryCostPercentage = backtestRequestDto.entryCostPercentage
    this.exitCostPercentage = backtestRequestDto.exitCostPercentage
    this.slippagePercentage = backtestRequestDto.slippagePercentage
    this.fillTiming = new FillTimingDomain(backtestRequestDto.fillTiming)
    // 這一次的執行設定用不到切分與掃描時，填過的一律不算數，連驗都不驗。
    const { allowsSegmentsAndSweeps } = this.execution
    this.parameterSweep = !allowsSegmentsAndSweeps || backtestRequestDto.parameterSweep === null
      ? null
      : new ParameterSweepDomain(backtestRequestDto.parameterSweep)
    this.parameterSweep?.validate()
    // 滾動驗證跟著參數掃描走：沒有掃描軸、或開關沒開，它就不算數。
    const walkForwardValidationDto = backtestRequestDto.walkForwardValidation
    this.walkForwardValidation = this.parameterSweep === null
      || walkForwardValidationDto === null
      || !walkForwardValidationDto.enabled
      ? null
      : new WalkForwardValidationDomain(
          walkForwardValidationDto, backtestRequestDto.startTime, backtestRequestDto.endTime, this.parameterSweep.cellCount(), new Date())
    this.walkForwardValidation?.validate()
    // 驗證起點與滾動驗證不並存：窗格自己切調參段與驗證段，交易服務也不收兩者一起。
    this.validationStartTime = allowsSegmentsAndSweeps && this.walkForwardValidation === null
      ? backtestRequestDto.validationStartTime
      : null

    // 旋鈕的規則由它們自己的模型把關，這裡只負責把拒絕說成這個表單聽得懂的話。
    // 它落在算式那一格：參數宣告與算式同屬工作區，而回測這一側沒有參數那一列可以標。
    this.parameters = new StrategyScriptParametersDomain(backtestRequestDto.parameters)
    const parametersMessage = this.parameters.validationMessage()
    if (parametersMessage !== null) {
      throw new BacktestFieldError('script', parametersMessage)
    }
  }
}
