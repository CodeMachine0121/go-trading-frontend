import type Decimal from 'decimal.js'
import type { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import type { PositionSizingMode } from '~/domain/models/vo/position-sizing-mode-vo'
import { FillTimingDomain } from '~/domain/models/domains/fill-timing-domain'
import type { BacktestExecutionDomain } from '~/domain/models/domains/backtest-execution-domain'
import { BacktestConditionsDomain } from '~/domain/models/domains/backtest-conditions-domain'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { ParameterSweepDomain } from '~/domain/models/domains/parameter-sweep-domain'
import { WalkForwardValidationDomain } from '~/domain/models/domains/walk-forward-validation-domain'

/**
 * Domain Model：一次交易策略回測的請求，建構當下即驗證。
 *
 * 「不合法就不送出」與「說明留在那一格旁邊」是同一條規則的兩半，
 * 所以驗證在這裡而不在畫面上。
 *
 * 它比重演一支腳本少了三樣，而那正是這件事的重點：
 * **算式、彙總刻度與交易模式都不由填表的人決定**。算式是那幾個信號來源各自的，
 * 刻度是它們共同說的，交易模式是那一份交易策略自己記著的——
 * 而它們是不是真的一致，只有後端看得到全部，
 * 所以那一條由後端說、畫面照它說的講。
 */
export class TradingStrategyBacktestRequestDomain {
  readonly tradingStrategyId: number
  /** 重演投資組合時用不到它。 */
  readonly symbol: string
  readonly startTime: Date
  readonly endTime: Date
  readonly initialCapital: Decimal
  readonly positionSizingMode: PositionSizingMode
  readonly positionSizingValue: Decimal
  // 出場距離在這裡，而彙總刻度與交易模式不在：那两樣是那份交易策略自己說的，
  // 而一份交易策略對「它的主人能忍多少」沒有意見。
  readonly stopLossPercentage: Decimal
  readonly takeProfitPercentage: Decimal
  // 兩個費率也在這裡，同一個理由：一份交易策略對「它的主人的券商收多少」
  // 沒有意見，而那是坐下來調的時候會換來換去的旋鈕。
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

  constructor(requestDto: TradingStrategyBacktestRequestDto) {
    if (requestDto.tradingStrategyId === 0) {
      throw new BacktestFieldError('symbol', new LocalizedTextVo(
        '請先存下這一份交易策略，才能拿它重演', 'Save this trading strategy before replaying it'))
    }

    const conditionsDomain = new BacktestConditionsDomain(requestDto)
    this.execution = conditionsDomain.execution

    // 投資組合自己說有哪些標的，那時這一格不在畫面上。
    const normalizedSymbol = requestDto.symbol.trim()
    if (normalizedSymbol === '' && this.execution.portfolio === null) {
      throw new BacktestFieldError('symbol', new LocalizedTextVo('請指定交易標的', 'Symbol is required'))
    }

    // 兩種重演共有的那六組條件，一句問完。交易模式傳 null——**這條路問不到它**：
    // 它是那一份交易策略自己記著的，這張表單看不到。所以「現貨開不了槓桿」
    // 那一條由後端回答，回來的拒絕會標在同一組旁邊。
    conditionsDomain.validate()

    this.tradingStrategyId = requestDto.tradingStrategyId
    this.symbol = normalizedSymbol
    this.startTime = requestDto.startTime
    this.endTime = requestDto.endTime
    this.initialCapital = requestDto.initialCapital
    this.positionSizingMode = requestDto.positionSizingMode
    this.positionSizingValue = requestDto.positionSizingValue
    this.stopLossPercentage = requestDto.stopLossPercentage
    this.takeProfitPercentage = requestDto.takeProfitPercentage
    this.entryCostPercentage = requestDto.entryCostPercentage
    this.exitCostPercentage = requestDto.exitCostPercentage
    this.slippagePercentage = requestDto.slippagePercentage
    this.fillTiming = new FillTimingDomain(requestDto.fillTiming)
    // 這一次的執行設定用不到切分與掃描時，填過的一律不算數，連驗都不驗。
    const { allowsSegmentsAndSweeps } = this.execution
    this.parameterSweep = !allowsSegmentsAndSweeps || requestDto.parameterSweep === null
      ? null
      : new ParameterSweepDomain(requestDto.parameterSweep)
    this.parameterSweep?.validate()
    // 滾動驗證跟著參數掃描走：沒有掃描軸、或開關沒開，它就不算數。
    const walkForwardValidationDto = requestDto.walkForwardValidation
    this.walkForwardValidation = this.parameterSweep === null
      || walkForwardValidationDto === null
      || !walkForwardValidationDto.enabled
      ? null
      : new WalkForwardValidationDomain(
          walkForwardValidationDto, requestDto.startTime, requestDto.endTime, this.parameterSweep.cellCount(), new Date())
    this.walkForwardValidation?.validate()
    // 驗證起點與滾動驗證不並存：窗格自己切調參段與驗證段，交易服務也不收兩者一起。
    this.validationStartTime = allowsSegmentsAndSweeps && this.walkForwardValidation === null
      ? requestDto.validationStartTime
      : null
  }
}
