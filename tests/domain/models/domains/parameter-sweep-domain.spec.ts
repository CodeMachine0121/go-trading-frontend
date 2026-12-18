import { describe, expect, it } from 'vitest'
import { ParameterSweepDomain } from '~/domain/models/domains/parameter-sweep-domain'
import { ParameterSweepDto } from '~/domain/models/dto/parameter-sweep-dto'
import { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'

function rangeAxis(from: string, to: string, step: string, field: ParameterSweepField = 'strategyScriptParameter') {
  return new ParameterSweepAxisDto(
    field, field === 'strategyScriptParameter' ? '均線週期' : '', '', 'range', from, to, step, '')
}

function listAxis(values: string, field: ParameterSweepField = 'stopLossPercentage') {
  return new ParameterSweepAxisDto(field, '', '', 'list', '', '', '', values)
}

function sweepOf(...axes: ParameterSweepAxisDto[]) {
  return new ParameterSweepDomain(new ParameterSweepDto(axes))
}

function rejectionOf(sweep: ParameterSweepDomain): BacktestFieldError {
  try {
    sweep.validate()
  }
  catch (error: unknown) {
    if (error instanceof BacktestFieldError) {
      return error
    }
    throw error
  }
  throw new Error('validate() did not reject')
}

describe('ParameterSweepDomain 共幾格', () => {
  it.each([
    { name: '均線週期 10..30 間距 10 × 止損距離列出 1、2', axes: [rangeAxis('10', '30', '10'), listAxis('1, 2')], expected: 6 },
    { name: '0.1..0.3 間距 0.1 以精確小數展開', axes: [rangeAxis('0.1', '0.3', '0.1')], expected: 3 },
    { name: '終點不在格線上時不多加一格', axes: [rangeAxis('10', '25', '10')], expected: 2 },
    { name: '列出的值可以用全形逗號或空白分開', axes: [listAxis('1，2 3')], expected: 3 },
    { name: '一軸是填錯的就說不出來', axes: [rangeAxis('10', '30', '10'), listAxis('')], expected: null },
    { name: '一軸都沒有就說不出來', axes: [], expected: null },
  ])('$name', ({ axes, expected }) => {
    expect(sweepOf(...axes).cellCount()).toBe(expected)
  })
})

describe('ParameterSweepDomain 明顯填錯的不送出', () => {
  it.each([
    { name: '起點大於終點', axes: [rangeAxis('30', '10', '10')], field: 'parameterSweepFirstAxis', message: '起點不能大於終點' },
    { name: '間距是零', axes: [rangeAxis('10', '30', '0')], field: 'parameterSweepFirstAxis', message: '間距要大於零' },
    { name: '間距是負數', axes: [rangeAxis('10', '30', '-1')], field: 'parameterSweepFirstAxis', message: '間距要大於零' },
    { name: '起點不是數字', axes: [rangeAxis('abc', '30', '10')], field: 'parameterSweepFirstAxis', message: '請填數字' },
    { name: '終點留白', axes: [rangeAxis('10', '', '10')], field: 'parameterSweepFirstAxis', message: '請填數字' },
    { name: '無限大不算數字', axes: [rangeAxis('10', 'Infinity', '10')], field: 'parameterSweepFirstAxis', message: '請填數字' },
    { name: '列出的值裡有一個不是數字', axes: [listAxis('1, x')], field: 'parameterSweepFirstAxis', message: '請填數字' },
    { name: '一個值都沒有', axes: [listAxis('  ')], field: 'parameterSweepFirstAxis', message: '至少要有一個值' },
    { name: '列出的值重複（精確小數相等）', axes: [listAxis('1, 1.0')], field: 'parameterSweepFirstAxis', message: '列出的值不能重複' },
    { name: '第二軸填錯標在第二軸', axes: [listAxis('1'), rangeAxis('30', '10', '10')], field: 'parameterSweepSecondAxis', message: '起點不能大於終點' },
    { name: '兩軸同一個參數', axes: [listAxis('1, 2'), listAxis('3')], field: 'parameterSweepSecondAxis', message: '兩軸不能是同一個參數' },
    { name: '三軸', axes: [listAxis('1'), listAxis('1', 'takeProfitPercentage'), listAxis('1', 'entryCostPercentage')], field: 'parameterSweep', message: '參數掃描最多兩軸' },
  ])('$name', ({ axes, field, message }) => {
    const rejection = rejectionOf(sweepOf(...axes))

    expect(rejection.field).toBe(field)
    expect(rejection.localizedMessage.traditionalChinese).toBe(message)
  })

  it.each([
    { name: '兩軸不同參數', axes: [rangeAxis('10', '30', '10'), listAxis('1, 2')] },
    { name: '同名參數但屬於不同信號來源', axes: [
      new ParameterSweepAxisDto('strategyScriptParameter', '均線週期', '趨勢', 'list', '', '', '', '1'),
      new ParameterSweepAxisDto('strategyScriptParameter', '均線週期', '動能', 'list', '', '', '', '1'),
    ] },
    { name: '起點等於終點', axes: [rangeAxis('10', '10', '5')] },
  ])('$name 照常送出', ({ axes }) => {
    expect(() => sweepOf(...axes).validate()).not.toThrow()
  })
})

describe('ParameterSweepDomain 填軸時的說明', () => {
  it.each([
    { name: '沒有軸', axes: [], canAddAxis: true, sweptFields: [] },
    { name: '一軸', axes: [listAxis('1, 2')], canAddAxis: true, sweptFields: ['stopLossPercentage'] },
    { name: '兩軸滿了；策略腳本參數不是條件欄位', axes: [rangeAxis('10', '30', '10'), listAxis('1, 2')], canAddAxis: false, sweptFields: ['stopLossPercentage'] },
  ])('$name', ({ axes, canAddAxis, sweptFields }) => {
    const overview = sweepOf(...axes).toOverviewDto()

    expect(overview.canAddAxis).toBe(canAddAxis)
    expect(overview.sweptFields).toEqual(sweptFields)
  })
})
