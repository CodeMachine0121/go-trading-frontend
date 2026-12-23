import { describe, expect, it } from 'vitest'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { BacktestPortfolioDomain } from '~/domain/models/domains/backtest-portfolio-domain'
import type { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { buildPortfolio } from '../../../fixtures/backtest-execution'

function refusalOf(portfolio: BacktestPortfolioDto): BacktestFieldError {
  try {
    new BacktestPortfolioDomain(portfolio).validate()
  }
  catch (error: unknown) {
    if (error instanceof BacktestFieldError) {
      return error
    }
    throw error
  }
  throw new Error('這一份應該被拒絕')
}

/** n 個不同的標的，每一個一樣的權重。 */
function portfolioOf(symbolCount: number, weightPercentage: string): BacktestPortfolioDto {
  return buildPortfolio(...Array.from(
    { length: symbolCount }, (_, index): [string, string] => [`${2300 + index}`, weightPercentage]))
}

describe('BacktestPortfolioDomain', () => {
  it('權重寫成比例，順序與標的相同', () => {
    const portfolio = new BacktestPortfolioDomain(buildPortfolio(['0050', '50'], ['2330', '30'], ['2454', '20']))

    expect(() => portfolio.validate()).not.toThrow()
    expect(portfolio.symbols).toEqual(['0050', '2330', '2454'])
    expect(portfolio.weights.map(String)).toEqual(['0.5', '0.3', '0.2'])
  })

  it.each([['49.9'], ['50.1']])('合計差 0.1%%（%s + 50）還收得下', (weight) => {
    const portfolio = new BacktestPortfolioDomain(buildPortfolio(['0050', weight], ['2330', '50']))

    expect(() => portfolio.validate()).not.toThrow()
    expect(portfolio.toOverviewDto().weightsAreBalanced).toBe(true)
  })

  it.each([
    ['49.89', '99.89%'],
    ['50.11', '100.11%'],
  ])('合計差超過 0.1%%（%s + 50）就拒絕，說出是 %s', (weight, total) => {
    const portfolio = buildPortfolio(['0050', weight], ['2330', '50'])
    const refusal = refusalOf(portfolio)

    expect(refusal.field).toBe('portfolioWeights')
    expect(refusal.localizedMessage.in('zh-TW')).toContain(`合計是 ${total}`)
    expect(refusal.localizedMessage.in('en')).toContain(`add up to ${total}`)
    expect(new BacktestPortfolioDomain(portfolio).toOverviewDto().weightsAreBalanced).toBe(false)
  })

  it.each(['0', '', '-10', 'abc'])('2330 的權重是「%s」時指名它必須大於零', (weight) => {
    const refusal = refusalOf(buildPortfolio(['0050', '100'], ['2330', weight]))

    expect(refusal.field).toBe('portfolioWeights')
    expect(refusal.localizedMessage.in('zh-TW')).toBe('2330 的權重必須大於零。')
    expect(refusal.localizedMessage.in('en')).toBe('The weight of 2330 must be greater than zero.')
  })

  it.each([
    ['一個都沒有', buildPortfolio(), 'at least one symbol'],
    ['十一個', portfolioOf(11, '9.09'), 'at most 10 symbols'],
    ['重複', buildPortfolio(['0050', '50'], ['2330', '25'], ['0050', '25']), '0050 is repeated'],
    ['跨市場', buildPortfolio(['0050', '50'], ['BTCUSDT', '50', 'crypto']), 'one market'],
  ])('標的%s時拒絕，標在標的那一格', (_, portfolio, reason) => {
    const refusal = refusalOf(portfolio)

    expect(refusal.field).toBe('portfolioSymbols')
    expect(refusal.localizedMessage.in('en')).toContain(reason)
  })

  it('不知道市場的那一個留給交易服務判斷', () => {
    expect(() => new BacktestPortfolioDomain(buildPortfolio(['0050', '50'], ['9999', '50', null])).validate()).not.toThrow()
  })

  it.each([[9, true], [10, false]])('挑了 %i 個時，還能不能再加：%s', (symbolCount, canAddSymbol) => {
    expect(new BacktestPortfolioDomain(portfolioOf(symbolCount, '10')).toOverviewDto().canAddSymbol).toBe(canAddSymbol)
  })

  it.each([
    [1, '100'], [2, '50'], [3, '33.33'], [4, '25'], [5, '20'],
    [6, '16.67'], [7, '14.29'], [8, '12.5'], [9, '11.11'], [10, '10'],
  ])('%i 個標的平均分配，每一個 %s，而且送得出去', (symbolCount, weight) => {
    const split = new BacktestPortfolioDomain(portfolioOf(symbolCount, '1')).splitEqually()

    expect(split).toEqual(portfolioOf(symbolCount, weight))
    expect(() => new BacktestPortfolioDomain(split).validate()).not.toThrow()
  })

  it('一個都沒有時平均分配什麼都不做', () => {
    expect(new BacktestPortfolioDomain(buildPortfolio()).splitEqually()).toEqual(buildPortfolio())
  })
})
