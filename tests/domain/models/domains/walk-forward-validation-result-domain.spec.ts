import { describe, expect, it } from 'vitest'
import { WalkForwardValidationResult } from '~/domain/models/entities/walk-forward-validation-result'
import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import {
  MOVING_AVERAGE_WALK_FORWARD_AXIS,
  chosenWindow,
  failedWindow,
  noSelectableValuesWindow,
  sixWindowResult,
  validationSummaryOf,
} from '../../../fixtures/walk-forward-validation-result'

describe('WalkForwardValidationResultDomain 摘要卡', () => {
  it('效率 0.5、合計 +4.5%：效率卡 0.50 沒有說明，合計卡 +4.50% 不是虧損', () => {
    const view = sixWindowResult().toDomain().toViewDto()

    expect(view.efficiency.in('zh-TW')).toBe('0.50')
    expect(view.efficiencyNote).toBeNull()
    expect(view.combinedValidationReturnRate).toBe('+4.50%')
    expect(view.combinedValidationReturnIsLoss).toBe(false)
  })

  it('效率算不出來、有計入的窗格：「無法計算」並附「調參段平均沒賺」', () => {
    const view = sixWindowResult({ walkForwardEfficiency: null }).toDomain().toViewDto()

    expect(view.efficiency.in('zh-TW')).toBe('無法計算')
    expect(view.efficiencyNote?.in('zh-TW')).toBe('調參段平均沒賺')
  })

  it('效率算不出來、沒有任何窗格計入：「無法計算」並附「沒有可計入的窗格」', () => {
    const view = sixWindowResult({
      walkForwardEfficiency: null,
      windows: [noSelectableValuesWindow(0), failedWindow(1, '資料不足')],
    }).toDomain().toViewDto()

    expect(view.efficiency.in('zh-TW')).toBe('無法計算')
    expect(view.efficiencyNote?.in('zh-TW')).toBe('沒有可計入的窗格')
  })

  it.each([
    { combined: -0.03, text: '-3.00%', isLoss: true },
    { combined: null, text: '—', isLoss: false },
  ])('合計 $combined：寫 $text，虧損 $isLoss', ({ combined, text, isLoss }) => {
    const view = sixWindowResult({ combinedValidationReturnRate: combined }).toDomain().toViewDto()

    expect(view.combinedValidationReturnRate).toBe(text)
    expect(view.combinedValidationReturnIsLoss).toBe(isLoss)
  })
})

describe('WalkForwardValidationResultDomain 每窗格一列', () => {
  it('六個窗格六列；第一列寫出兩段起訖、挑中的值、選優數字與驗證段四個數字', () => {
    const rows = sixWindowResult().toDomain().toViewDto().rows

    expect(rows).toHaveLength(6)
    const first = rows[0]!
    expect(first.windowNumber).toBe(1)
    expect(first.tuningPeriod).toBe('2025-01-01 – 2025-06-29')
    expect(first.validationPeriod).toBe('2025-06-30 – 2025-07-29')
    expect(first.chosenValues.in('zh-TW')).toBe('均線週期 20')
    expect(first.isRemark).toBe(false)
    expect(first.tuningSelectionFigure).toBe('+18.00%')
    expect(first.validationReturnRate).toBe('+4.00%')
    expect(first.validationMaximumDrawdown).toBe('2.00%')
    expect(first.validationWinRate).toBe('50.0%')
    expect(first.validationPositionOpenCount).toBe('2')
  })

  it('窗格 2 驗證段 −5%：寫 -5.00% 並標成虧損；窗格 1 不是', () => {
    const rows = sixWindowResult().toDomain().toViewDto().rows

    expect(rows[1]!.validationReturnRate).toBe('-5.00%')
    expect(rows[1]!.validationReturnIsLoss).toBe(true)
    expect(rows[0]!.validationReturnIsLoss).toBe(false)
  })

  it('窗格 3 沒有可選的旋鈕值：那一列寫明，結果欄都是 —，兩段起訖照寫', () => {
    const third = sixWindowResult().toDomain().toViewDto().rows[2]!

    expect(third.chosenValues.in('zh-TW')).toBe('沒有可選的旋鈕值')
    expect(third.isRemark).toBe(true)
    expect([
      third.tuningSelectionFigure, third.validationReturnRate, third.validationMaximumDrawdown,
      third.validationWinRate, third.validationPositionOpenCount,
    ]).toEqual(['—', '—', '—', '—', '—'])
    expect(third.validationReturnIsLoss).toBe(false)
    expect(third.tuningPeriod).toBe('2025-03-02 – 2025-08-28')
  })

  it('失敗的窗格：那一列寫失敗原話，結果欄都是 —', () => {
    const row = sixWindowResult({ windows: [failedWindow(0, '資料不足')] }).toDomain().toViewDto().rows[0]!

    expect(row.chosenValues.in('en')).toBe('資料不足')
    expect(row.isRemark).toBe(true)
    expect(row.tuningSelectionFigure).toBe('—')
    expect(row.validationReturnRate).toBe('—')
  })

  it('挑到了卻沒有驗證段成績單：驗證段四個數字都是 —，不算虧損', () => {
    const row = sixWindowResult({ windows: [chosenWindow(0, ['20'], 0.18, null)] }).toDomain().toViewDto().rows[0]!

    expect(row.validationReturnRate).toBe('—')
    expect(row.validationWinRate).toBe('—')
    expect(row.validationReturnIsLoss).toBe(false)
  })

  it('兩軸：挑中的值依軸串起來，中文用頓號、英文用逗號', () => {
    const view = new WalkForwardValidationResult(
      'totalReturnRate',
      [MOVING_AVERAGE_WALK_FORWARD_AXIS, new ParameterSweepAxis('stopLossPercentage', '', '', ['1', '2'])],
      [chosenWindow(0, ['20', '1'], 0.18, validationSummaryOf(0.04))],
      0.04, 0.5).toDomain().toViewDto()

    expect(view.rows[0]!.chosenValues.in('zh-TW')).toBe('均線週期 20、止損距離 1')
    expect(view.rows[0]!.chosenValues.in('en')).toBe('均線週期 20, Stop-loss distance 1')
  })
})

describe('WalkForwardValidationResultDomain 選優指標', () => {
  it.each([
    { metric: 'totalReturnRate', figure: 0.18, text: '+18.00%', label: '總報酬率' },
    { metric: 'maximumDrawdown', figure: 0.12, text: '12.00%', label: '最大回撤' },
    { metric: 'winRate', figure: 0.6, text: '60.0%', label: '勝率' },
    // 較新的交易服務多一種指標：名字照寫原名。
    { metric: 'sharpeRatio', figure: 1.5, text: '1.50', label: 'sharpeRatio' },
  ])('$metric：選優數字寫 $text，欄名說「$label」', ({ metric, figure, text, label }) => {
    const view = sixWindowResult({
      selectionMetric: metric, windows: [chosenWindow(0, ['20'], figure, validationSummaryOf(0.04))],
    }).toDomain().toViewDto()

    expect(view.rows[0]!.tuningSelectionFigure).toBe(text)
    expect(view.selectionMetricLabel.in('zh-TW')).toBe(label)
  })
})
