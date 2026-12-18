import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { BacktestSlippageDomain } from '~/domain/models/domains/backtest-slippage-domain'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'

function refusalOf(slippagePercentage: string): BacktestFieldError {
  try {
    new BacktestSlippageDomain(new Decimal(slippagePercentage)).validate()
  }
  catch (error: unknown) {
    if (error instanceof BacktestFieldError) {
      return error
    }
  }

  throw new Error('這一格應該要被擋下才對')
}

describe('BacktestSlippageDomain', () => {
  it.each([
    { slippage: '0', isSet: false },
    { slippage: '0.05', isSet: true },
    { slippage: '100', isSet: true },
  ])('滑點 $slippage 送得出去', ({ slippage, isSet }) => {
    const slippageDomain = new BacktestSlippageDomain(new Decimal(slippage))

    expect(() => slippageDomain.validate()).not.toThrow()
    expect(slippageDomain.isSet).toBe(isSet)
  })

  it.each([
    { slippage: '-1', message: '滑點不得為負——負的滑點等於每一筆都成交得比市價好' },
    { slippage: '101', message: '滑點不得超過 100%——那會讓賣出的成交價變成負數' },
    { slippage: 'NaN', message: '滑點請填一個數字' },
  ])('滑點 $slippage 就地擋下，落在滑點那一格', ({ slippage, message }) => {
    const refusal = refusalOf(slippage)

    expect(refusal.field).toBe('slippage')
    expect(refusal.localizedMessage.in('zh-TW')).toBe(message)
  })
})
