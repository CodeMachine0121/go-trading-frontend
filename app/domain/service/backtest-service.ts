import Decimal from 'decimal.js'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import type { IBacktestRunProxy } from '~/domain/interface/i-backtest-run-proxy'
import type { BacktestRequestDto } from '~/domain/models/dto/backtest-request-dto'
import type { TradingStrategyBacktestRequestDto } from '~/domain/models/dto/trading-strategy-backtest-request-dto'
import type { BacktestRunDto } from '~/domain/models/dto/backtest-run-dto'
import type { BacktestRunPageDto } from '~/domain/models/dto/backtest-run-page-dto'
import type { BacktestRunDetailDto } from '~/domain/models/dto/backtest-run-detail-dto'
import type { BacktestRunListQueryDto } from '~/domain/models/dto/backtest-run-list-query-dto'
import type { BacktestRunStatusOptionDto } from '~/domain/models/dto/backtest-run-status-option-dto'
import { BacktestRunListQueryDomain } from '~/domain/models/domains/backtest-run-list-query-domain'
import { BacktestRunStatusDomain } from '~/domain/models/domains/backtest-run-status-domain'
import { BACKTEST_RUN_STATUSES } from '~/domain/models/vo/backtest-run-status-vo'
import type { BacktestTimeRangeDto } from '~/domain/models/dto/backtest-time-range-dto'
import type { PositionSizingModeOptionDto } from '~/domain/models/dto/position-sizing-mode-option-dto'
import type { PositionSizingMode } from '~/domain/models/vo/position-sizing-mode-vo'
import { POSITION_SIZING_MODES } from '~/domain/models/vo/position-sizing-mode-vo'
import { BacktestRequestDomain } from '~/domain/models/domains/backtest-request-domain'
import { TradingStrategyBacktestRequestDomain } from '~/domain/models/domains/trading-strategy-backtest-request-domain'
import { BacktestTimeRangeDomain } from '~/domain/models/domains/backtest-time-range-domain'
import { PositionSizingDomain } from '~/domain/models/domains/position-sizing-domain'
import type { BacktestRuleDto } from '~/domain/models/dto/backtest-rule-dto'
import type { SignalReadingDto } from '~/domain/models/dto/signal-reading-dto'
import { BACKTEST_RULES, CONTRACT_BACKTEST_RULES, DCA_BACKTEST_RULES } from '~/domain/models/vo/backtest-rule-vo'
import { SIGNAL_READINGS } from '~/domain/models/vo/signal-reading-vo'
import type { ContractBacktestTermsDto } from '~/domain/models/dto/contract-backtest-terms-dto'
import { ContractBacktestTermsDomain } from '~/domain/models/domains/contract-backtest-terms-domain'
import type { ContractTradingModeOptionDto } from '~/domain/models/dto/contract-trading-mode-option-dto'
import { ContractTradingModeDomain } from '~/domain/models/domains/contract-trading-mode-domain'
import { CONTRACT_TRADING_MODES } from '~/domain/models/vo/contract-trading-mode-vo'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'
import { MarketDataKindDomain } from '~/domain/models/domains/market-data-kind-domain'
import type { FillTimingOptionDto } from '~/domain/models/dto/fill-timing-option-dto'
import { FillTimingDomain } from '~/domain/models/domains/fill-timing-domain'
import { FILL_TIMINGS } from '~/domain/models/vo/fill-timing-vo'
import type { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepDto } from '~/domain/models/dto/parameter-sweep-dto'
import type { ParameterSweepOverviewDto } from '~/domain/models/dto/parameter-sweep-overview-dto'
import type { ParameterSweepFieldOptionDto } from '~/domain/models/dto/parameter-sweep-field-option-dto'
import type { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import { ParameterSweepDomain } from '~/domain/models/domains/parameter-sweep-domain'
import { ParameterSweepFieldOptionsDomain } from '~/domain/models/domains/parameter-sweep-field-options-domain'
import type { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import type { WalkForwardValidationOverviewDto } from '~/domain/models/dto/walk-forward-validation-overview-dto'
import type { ExecutionModeOptionDto } from '~/domain/models/dto/execution-mode-option-dto'
import type { BacktestExecutionOverviewDto } from '~/domain/models/dto/backtest-execution-overview-dto'
import { BacktestExecutionDto } from '~/domain/models/dto/backtest-execution-dto'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'
import { ExecutionModeDomain } from '~/domain/models/domains/execution-mode-domain'
import { BacktestPortfolioDomain } from '~/domain/models/domains/backtest-portfolio-domain'
import { BacktestExecutionDomain } from '~/domain/models/domains/backtest-execution-domain'
import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import { EXECUTION_MODES } from '~/domain/models/vo/execution-mode-vo'
import { WalkForwardValidationDomain } from '~/domain/models/domains/walk-forward-validation-domain'

/**
 * 沒特別填時一開始有多少錢。
 *
 * 一萬——一個整數，賺賠算起來一眼看得出是幾成，而不是要先除一遍。
 * 它與預設的時間區間住在一起，因為兩者是同一件事的兩半：「一次還沒被指定過任何東西的
 * 回測」長什麼樣。
 */
const DEFAULT_INITIAL_CAPITAL = '10000'

/** 一打開定期定額累積時填好的那幾格：每月投入一萬，聽到買入就買五千，可以加碼，不強制買完。 */
const DEFAULT_DCA_ACCUMULATION = new DcaAccumulationDto('10000', 'monthly', '', true, 'fixedAmount', '5000')

/**
 * Domain Service：回測的編排。
 * 公開用例方法之間互不呼叫。
 */
export class BacktestService {
  constructor(
    private readonly backtestProxy: IBacktestProxy,
    private readonly backtestRunProxy: IBacktestRunProxy,
  ) {}

  /** 送出一次回測：驗證輸入（不合法就不送出）→ 送出 → 後端記下的那一筆輪次。成績單之後拿輪次去看。 */
  async submitBacktest(backtestRequestDto: BacktestRequestDto): Promise<BacktestRunDto> {
    const requestDomain = new BacktestRequestDomain(backtestRequestDto)
    const run = await this.backtestProxy.submitBacktest(requestDomain)

    return run.toDomain().toDto()
  }

  /** 送出一整份交易策略的回測：同樣驗證輸入（不合法就不送出）→ 送出 → 那一筆輪次。 */
  async submitTradingStrategyBacktest(
    requestDto: TradingStrategyBacktestRequestDto,
  ): Promise<BacktestRunDto> {
    const requestDomain = new TradingStrategyBacktestRequestDomain(requestDto)
    const run = await this.backtestProxy.submitTradingStrategyBacktest(requestDomain)

    return run.toDomain().toDto()
  }

  /** 在逐倉合約帳戶上重演一支合約策略腳本：現貨那幾格與合約多問的那幾格各自驗過（不合法就不送出）→ 送出。 */
  async submitContractBacktest(
    backtestRequestDto: BacktestRequestDto, termsDto: ContractBacktestTermsDto,
  ): Promise<BacktestRunDto> {
    const requestDomain = new BacktestRequestDomain(backtestRequestDto)
    const termsDomain = new ContractBacktestTermsDomain(termsDto)
    const run = await this.backtestProxy.submitContractBacktest(requestDomain, termsDomain)

    return run.toDomain().toDto()
  }

  /** 在逐倉合約帳戶上重演一份合約交易策略。交易模式是那份交易策略自己的。 */
  async submitContractTradingStrategyBacktest(
    requestDto: TradingStrategyBacktestRequestDto, termsDto: ContractBacktestTermsDto,
  ): Promise<BacktestRunDto> {
    const requestDomain = new TradingStrategyBacktestRequestDomain(requestDto)
    const termsDomain = new ContractBacktestTermsDomain(termsDto)
    const run = await this.backtestProxy.submitContractTradingStrategyBacktest(requestDomain, termsDomain)

    return run.toDomain().toDto()
  }

  /** 列自己的輪次，新到舊。 */
  async listRuns(queryDto: BacktestRunListQueryDto, signal?: AbortSignal): Promise<BacktestRunPageDto> {
    const query = new BacktestRunListQueryDomain(queryDto)
    const page = signal === undefined
      ? await this.backtestRunProxy.listRuns(query, false)
      : await this.backtestRunProxy.listRuns(query, false, signal)

    return page.toDto()
  }

  /** 列表自己定期重讀的那一發：走背景，不算使用者在等。 */
  async refreshRuns(queryDto: BacktestRunListQueryDto, signal?: AbortSignal): Promise<BacktestRunPageDto> {
    const query = new BacktestRunListQueryDomain(queryDto)
    const page = signal === undefined
      ? await this.backtestRunProxy.listRuns(query, true)
      : await this.backtestRunProxy.listRuns(query, true, signal)

    return page.toDto()
  }

  /** 翻下一頁：同一組條件、上限再往上加一頁。 */
  grownQuery(queryDto: BacktestRunListQueryDto): BacktestRunListQueryDto {
    return new BacktestRunListQueryDomain(queryDto).grown()
  }

  canShowMoreRuns(queryDto: BacktestRunListQueryDto, shownCount: number, totalCount: number): boolean {
    return new BacktestRunListQueryDomain(queryDto).canShowMore(shownCount, totalCount)
  }

  async getRun(id: number): Promise<BacktestRunDetailDto> {
    const run = await this.backtestRunProxy.getRun(id)

    return run.toDomain().toDetailDto()
  }

  async cancelRun(id: number): Promise<BacktestRunDto> {
    const run = await this.backtestRunProxy.cancelRun(id)

    return run.toDomain().toDto()
  }

  /** 狀態篩選的選單：五種，各用自己的說法。 */
  listBacktestRunStatusOptions(): BacktestRunStatusOptionDto[] {
    return BACKTEST_RUN_STATUSES.map(status => new BacktestRunStatusDomain(status).toOptionDto())
  }

  /** 合約重演的交易模式選單：三種，連同它們買入與賣出各是什麼意思。 */
  listContractTradingModeOptions(): ContractTradingModeOptionDto[] {
    return CONTRACT_TRADING_MODES.map(mode => new ContractTradingModeDomain(mode).toOptionDto())
  }

  /**
   * 一打開回測就填好的那一段。
   *
   * 現在這一刻由呼叫端給進來——一個讀時鐘的預設值沒有辦法被驗證，
   * 而「打開回測看到的是哪兩個時間」正是這個切片最該被釘死的一條。
   */
  /** 成交時點的兩個選項，第一個是預設的收盤成交。 */
  listFillTimingOptions(): FillTimingOptionDto[] {
    return FILL_TIMINGS.map(fillTiming => new FillTimingDomain(fillTiming).toOptionDto())
  }

  defaultTimeRange(now: Date): BacktestTimeRangeDto {
    return new BacktestTimeRangeDomain(now, now).defaultRangeAt(now)
  }

  /** 沒特別填時一開始有多少錢。畫面不自己指定預設值。 */
  defaultInitialCapital(): Decimal {
    return new Decimal(DEFAULT_INITIAL_CAPITAL)
  }

  /** 沒特別挑時押多少。同上——畫面不自己指定預設值。 */
  defaultPositionSizingMode(): PositionSizingMode {
    return POSITION_SIZING_MODES[0] as PositionSizingMode
  }

  /**
   * 回測照什麼規則走，以及那個叫信號的數字怎麼讀。
   *
   * 畫面問這個而不是自己寫幾段說明，理由與「算式裡可以用什麼」相同：這些字描述的是
   * 系統真正的行為。寫在對話框裡的話，行為改了沒有人會知道要回頭改它們，
   * 於是那份說明會安靜地開始說謊——而說明一旦說謊，讀的人比沒看還糟。
   */
  listBacktestRules(
    marketDataKind: MarketDataKind = 'kCandle', executionMode: ExecutionMode = 'singlePosition',
  ): BacktestRuleDto[] {
    const spotRules = new ExecutionModeDomain(executionMode).accumulates ? DCA_BACKTEST_RULES : BACKTEST_RULES
    const rules = new MarketDataKindDomain(marketDataKind).toWorkbenchDto().replaysOnContractAccount
      ? CONTRACT_BACKTEST_RULES
      : spotRules

    return rules.map(rule => rule.toDto())
  }

  /**
   * 參數掃描的軸能掃哪幾格：回測條件在前，策略腳本參數在後。
   * 合約帳戶上的重演多槓桿與滑點；交易策略的參數寫明是哪一個信號來源的。
   */
  listParameterSweepFieldOptions(
    replaysOnContractAccount: boolean, scriptParameters: readonly ParameterSweepScriptParameterDto[],
  ): ParameterSweepFieldOptionDto[] {
    return new ParameterSweepFieldOptionsDomain(replaysOnContractAccount, scriptParameters).toOptionDtos()
  }

  /** 只留下這一次還掃得到的那幾軸：指著已經不在的參數或信號來源的那一軸拿掉。 */
  keepOfferedParameterSweepAxes(
    replaysOnContractAccount: boolean,
    scriptParameters: readonly ParameterSweepScriptParameterDto[],
    axes: readonly ParameterSweepAxisDto[],
  ): ParameterSweepAxisDto[] {
    return new ParameterSweepFieldOptionsDomain(replaysOnContractAccount, scriptParameters).keepOffered(axes)
  }

  /** 填軸時的即時說明：共幾格、還能不能加一軸、哪幾格條件改由掃描決定。 */
  describeParameterSweep(parameterSweepDto: ParameterSweepDto): ParameterSweepOverviewDto {
    return new ParameterSweepDomain(parameterSweepDto).toOverviewDto()
  }

  /**
   * 填滾動驗證時的即時說明：會切出幾個窗格、試算幾次，或為什麼不給送出。
   * 每次掃描的格數由參數掃描那一塊說；還說不出來就只說窗格數。
   */
  describeWalkForwardValidation(
    walkForwardValidationDto: WalkForwardValidationDto,
    startTime: Date,
    endTime: Date,
    sweepCellCount: number | null,
    now: Date,
  ): WalkForwardValidationOverviewDto {
    return new WalkForwardValidationDomain(
      walkForwardValidationDto, startTime, endTime, sweepCellCount, now).toOverviewDto()
  }

  /** 執行模式的選單，第一個是預設的單一倉位。 */
  listExecutionModeOptions(): ExecutionModeOptionDto[] {
    return EXECUTION_MODES.map(mode => new ExecutionModeDomain(mode).toOptionDto())
  }

  /** 沒特別挑時怎麼操作。畫面不自己指定預設值。 */
  defaultExecution(): BacktestExecutionDto {
    return new BacktestExecutionDto(
      new ExecutionModeDomain(null).value, DEFAULT_DCA_ACCUMULATION, new BacktestPortfolioDto(false, []))
  }

  /** 照這一次的執行設定，表單該問哪幾格。 */
  describeExecution(executionDto: BacktestExecutionDto): BacktestExecutionOverviewDto {
    return new BacktestExecutionDomain(executionDto).toOverviewDto()
  }

  /** 投資組合裡每個標的一樣重。 */
  splitPortfolioEqually(portfolioDto: BacktestPortfolioDto): BacktestPortfolioDto {
    return new BacktestPortfolioDomain(portfolioDto).splitEqually()
  }

  /** 信號種類的算式能回傳什麼——三個值，排成一張對照表。 */
  listSignalReadings(): SignalReadingDto[] {
    return SIGNAL_READINGS.map(reading => reading.toDto())
  }

  /**
   * 每次開倉押多少：選單上可以挑的每一個，連「選了之後旁邊要不要出現一格」一起帶著。
   *
   * 畫面問這個而不是自己記著「只有全押不用填」，因為那是規則——
   * 哪天多一種不必填的模式，畫面會安靜地繼續要求填數字。
   */
  listPositionSizingModeOptions(): PositionSizingModeOptionDto[] {
    return POSITION_SIZING_MODES.map(
      mode => new PositionSizingDomain(mode, new Decimal(0)).toOptionDto())
  }
}
