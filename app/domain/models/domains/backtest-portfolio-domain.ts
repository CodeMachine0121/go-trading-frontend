import Decimal from 'decimal.js'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { DecimalInputDomain } from '~/domain/models/domains/decimal-input-domain'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { BacktestPortfolioHoldingDto } from '~/domain/models/dto/backtest-portfolio-holding-dto'
import { BacktestPortfolioOverviewDto } from '~/domain/models/dto/backtest-portfolio-overview-dto'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

const MAXIMUM_SYMBOL_COUNT = 10
const FULL_WEIGHT_PERCENTAGE = 100

/** 平均分配除不盡時會差一點，所以合計容許差這麼多個百分點，剛好差這麼多也算。 */
const WEIGHT_TOLERANCE_PERCENTAGE = 0.1

/** 平均分配寫到小數點後兩位；十個標的以內，進位的誤差都落在容許範圍內。 */
const EQUAL_WEIGHT_FRACTION_DIGITS = 2

/**
 * Domain Model：一次重演的投資組合——有哪些標的、各佔多少。
 *
 * 建構不拒絕：填到一半的時候畫面也要問它合計多少。送出前呼叫 `validate()`。
 */
export class BacktestPortfolioDomain {
  readonly symbols: readonly string[]
  /** 與 `symbols` 同一個順序，寫成比例：50% 是 0.5。留白或讀不成數字時是零。 */
  readonly weights: readonly Decimal[]

  constructor(private readonly portfolioDto: BacktestPortfolioDto) {
    this.symbols = portfolioDto.holdings.map(holding => holding.symbol)
    this.weights = portfolioDto.holdings.map(
      holding => (new DecimalInputDomain(holding.weightPercentage).value ?? new Decimal(0)).dividedBy(FULL_WEIGHT_PERCENTAGE))
  }

  /** 講不通就丟一個指著某一格的哨兵錯誤：先說標的，再說權重。 */
  validate(): void {
    if (this.symbols.length === 0) {
      throw new BacktestFieldError('portfolioSymbols', new LocalizedTextVo(
        '請至少加入一個標的。', 'Add at least one symbol.'))
    }
    if (this.symbols.length > MAXIMUM_SYMBOL_COUNT) {
      throw new BacktestFieldError('portfolioSymbols', new LocalizedTextVo(
        `最多 ${MAXIMUM_SYMBOL_COUNT} 個標的。`, `Use at most ${MAXIMUM_SYMBOL_COUNT} symbols.`))
    }
    const repeatedSymbol = this.symbols.find((symbol, index) => this.symbols.indexOf(symbol) !== index)
    if (repeatedSymbol !== undefined) {
      throw new BacktestFieldError('portfolioSymbols', new LocalizedTextVo(
        `${repeatedSymbol} 重複了。`, `${repeatedSymbol} is repeated.`))
    }
    const markets = new Set(this.portfolioDto.holdings.map(holding => holding.market).filter(market => market !== null))
    if (markets.size > 1) {
      throw new BacktestFieldError('portfolioSymbols', new LocalizedTextVo(
        '所有標的必須屬於同一個市場。', 'All symbols must be from one market.'))
    }

    const unweightedSymbol = this.symbols.find((_, index) => !this.weights[index]?.greaterThan(0))
    if (unweightedSymbol !== undefined) {
      throw new BacktestFieldError('portfolioWeights', new LocalizedTextVo(
        `${unweightedSymbol} 的權重必須大於零。`, `The weight of ${unweightedSymbol} must be greater than zero.`))
    }
    if (!this.weightsAreBalanced) {
      throw new BacktestFieldError('portfolioWeights', new LocalizedTextVo(
        `權重合計是 ${this.totalWeightText}，必須是 ${FULL_WEIGHT_PERCENTAGE}%（可以差 ${WEIGHT_TOLERANCE_PERCENTAGE}%）。`,
        `The weights add up to ${this.totalWeightText}. They must add up to ${FULL_WEIGHT_PERCENTAGE}%, give or take ${WEIGHT_TOLERANCE_PERCENTAGE}%.`))
    }
  }

  /** 每個標的一樣重。 */
  splitEqually(): BacktestPortfolioDto {
    const { enabled, holdings } = this.portfolioDto
    const equalWeight = new Decimal(FULL_WEIGHT_PERCENTAGE)
      .dividedBy(Math.max(holdings.length, 1))
      .toDecimalPlaces(EQUAL_WEIGHT_FRACTION_DIGITS)
      .toString()

    return new BacktestPortfolioDto(enabled, holdings.map(
      holding => new BacktestPortfolioHoldingDto(holding.symbol, holding.market, equalWeight)))
  }

  toOverviewDto(): BacktestPortfolioOverviewDto {
    return new BacktestPortfolioOverviewDto(
      this.totalWeightText,
      this.weightsAreBalanced,
      this.symbols.length < MAXIMUM_SYMBOL_COUNT,
    )
  }

  private get totalWeightPercentage(): Decimal {
    return Decimal.sum(0, ...this.weights).times(FULL_WEIGHT_PERCENTAGE)
  }

  private get totalWeightText(): string {
    return `${this.totalWeightPercentage.toFixed()}%`
  }

  private get weightsAreBalanced(): boolean {
    return this.totalWeightPercentage.minus(FULL_WEIGHT_PERCENTAGE).abs().lessThanOrEqualTo(WEIGHT_TOLERANCE_PERCENTAGE)
  }
}
