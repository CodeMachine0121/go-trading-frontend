import { describe, expect, it } from 'vitest'
import { DcaPlanDomain } from '~/domain/models/domains/dca-plan-domain'
import type { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { buildDcaAccumulation } from '../../../fixtures/backtest-execution'

function rejectionOf(changes: Partial<DcaAccumulationDto>): BacktestFieldError {
  try {
    new DcaPlanDomain(buildDcaAccumulation(changes)).validate()
  }
  catch (error: unknown) {
    if (error instanceof BacktestFieldError) {
      return error
    }
  }
  throw new Error('這一份設定應該被拒絕')
}

describe('DcaPlanDomain', () => {
  it.each<[string, Partial<DcaAccumulationDto>, string, string]>([
    ['投入金額 0', { depositAmount: '0' }, 'depositAmount', 'greater than zero'],
    ['投入金額 -1', { depositAmount: '-1' }, 'depositAmount', 'greater than zero'],
    ['投入金額留白', { depositAmount: '' }, 'depositAmount', 'greater than zero'],
    ['投入金額讀不成數字', { depositAmount: '一萬' }, 'depositAmount', 'greater than zero'],
    ['投入金額無限大', { depositAmount: 'Infinity' }, 'depositAmount', 'greater than zero'],
    ['每次買入金額 0', { orderSizingValue: '0' }, 'orderSizingValue', 'greater than zero'],
    ['每次買入金額留白', { orderSizingValue: '' }, 'orderSizingValue', 'greater than zero'],
    ['強制買入天數 -1', { forceDeployDaysBeforeEnd: '-1' }, 'forceDeployDaysBeforeEnd', 'whole number, zero or more'],
    ['強制買入天數 1.5', { forceDeployDaysBeforeEnd: '1.5' }, 'forceDeployDaysBeforeEnd', 'whole number, zero or more'],
    ['強制買入天數讀不成數字', { forceDeployDaysBeforeEnd: '兩天' }, 'forceDeployDaysBeforeEnd', 'whole number, zero or more'],
  ])('%s 被拒絕，說明標在那一格', (_, changes, field, reason) => {
    const rejection = rejectionOf(changes)

    expect(rejection.field).toBe(field)
    expect(rejection.localizedMessage.in('en')).toContain(reason)
  })

  it('全部填錯時先說最上面那一格', () => {
    expect(rejectionOf({ depositAmount: '0', orderSizingValue: '0', forceDeployDaysBeforeEnd: '-1' }).field)
      .toBe('depositAmount')
  })

  it.each([
    ['留白', '', 0],
    ['零', '0', 0],
    ['兩天', '2', 2],
  ])('強制買入天數%s讀得懂', (_, typed, days) => {
    const plan = new DcaPlanDomain(buildDcaAccumulation({ forceDeployDaysBeforeEnd: typed }))

    expect(() => plan.validate()).not.toThrow()
    expect(plan.forceDeployDaysBeforeEnd).toBe(days)
  })

  it('剩餘預算的一半不必填金額，那一格填什麼都不擋', () => {
    const plan = new DcaPlanDomain(buildDcaAccumulation({ orderSizingMode: 'halfRemainingBudget', orderSizingValue: '-3' }))

    expect(() => plan.validate()).not.toThrow()
    expect(plan.asksTrancheAmount).toBe(false)
    expect(plan.orderSizingValue).toBeNull()
  })

  it('金額是精確小數', () => {
    const plan = new DcaPlanDomain(buildDcaAccumulation({ depositAmount: '10000.1', orderSizingValue: '0.3' }))

    expect(plan.depositAmount.toString()).toBe('10000.1')
    expect(plan.orderSizingValue?.toString()).toBe('0.3')
    expect(plan.asksTrancheAmount).toBe(true)
  })
})
