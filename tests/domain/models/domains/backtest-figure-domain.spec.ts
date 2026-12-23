import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { BacktestFigureDomain } from '~/domain/models/domains/backtest-figure-domain'

describe('BacktestFigureDomain', () => {
  it.each([
    { value: '120000', expected: '120000.00' },
    { value: '10219.284790870572', expected: '10219.28' },
    { value: '-120.5', expected: '-120.50' },
  ])('金額 $value 寫成 $expected', ({ value, expected }) => {
    expect(new BacktestFigureDomain(new Decimal(value)).amount()).toBe(expected)
  })

  it.each([
    { value: '175.40', price: '175.4', signed: '+175.4' },
    { value: '0.123456789', price: '0.12345679', signed: '+0.12345679' },
    // 很小的價格照實寫出來，不寫成科學記號。
    { value: '0.00000012', price: '0.00000012', signed: '+0.00000012' },
    { value: '-3.5', price: '-3.5', signed: '-3.5' },
    { value: '0', price: '0', signed: '0' },
  ])('價格 $value 寫成 $price，帶號 $signed', ({ value, price, signed }) => {
    const figure = new BacktestFigureDomain(new Decimal(value))

    expect(figure.price()).toBe(price)
    expect(figure.signedPrice()).toBe(signed)
  })

  it.each([
    { rate: 0.0202, signed: '+2.02%', oneDigit: '2.0%', tone: 'positive' },
    { rate: -0.015, signed: '-1.50%', oneDigit: '-1.5%', tone: 'negative' },
    { rate: 0, signed: '0.00%', oneDigit: '0.0%', tone: 'neutral' },
  ])('比例 $rate 寫成 $signed，語氣 $tone', ({ rate, signed, oneDigit, tone }) => {
    const figure = new BacktestFigureDomain(rate)

    expect(figure.signedPercentage()).toBe(signed)
    expect(figure.percentage(1)).toBe(oneDigit)
    expect(figure.tone()).toBe(tone)
  })
})
