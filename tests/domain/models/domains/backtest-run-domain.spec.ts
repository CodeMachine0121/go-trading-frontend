import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { buildBacktestRun } from '../../../fixtures/backtest-run'
import { BacktestRunParameterSweep } from '~/domain/models/entities/backtest-run-parameter-sweep'
import { MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS, movingAverageByStopLossMatrix } from '../../../fixtures/parameter-sweep-matrix'
import {
  MOVING_AVERAGE_WALK_FORWARD_AXIS,
  sixWindowResult,
  sixWindowRunWalkForwardValidation,
} from '../../../fixtures/walk-forward-validation-result'

describe('BacktestRunDomain 狀態', () => {
  it.each([
    { status: 'queued', label: '排隊中', tone: 'neutral', isActive: true, canCancel: true, showsProgress: false },
    { status: 'running', label: '進行中', tone: 'info', isActive: true, canCancel: true, showsProgress: true },
    { status: 'succeeded', label: '完成', tone: 'success', isActive: false, canCancel: false, showsProgress: false },
    { status: 'failed', label: '失敗', tone: 'danger', isActive: false, canCancel: false, showsProgress: false },
    { status: 'cancelled', label: '已取消', tone: 'neutral', isActive: false, canCancel: false, showsProgress: false },
    // 認不得的狀態讀成失敗：把一筆不明的輪次說成還在跑，會讓人等一件不會發生的事。
    { status: 'weird', label: '失敗', tone: 'danger', isActive: false, canCancel: false, showsProgress: false },
  ])('$status → $label／$tone', ({ status, label, tone, isActive, canCancel, showsProgress }) => {
    const dto = buildBacktestRun({ status }).toDomain().toDto()

    expect(dto.statusLabel.in('zh-TW')).toBe(label)
    expect(dto.statusTone).toBe(tone)
    expect(dto.isActive).toBe(isActive)
    expect(dto.canCancel).toBe(canCancel)
    expect(dto.showsProgress).toBe(showsProgress)
  })

  it.each([
    { declared: 140, expected: 100 },
    { declared: -5, expected: 0 },
    { declared: 40.6, expected: 41 },
  ])('進度 $declared 收成 $expected', ({ declared, expected }) => {
    expect(buildBacktestRun({ progressPercent: declared }).toDomain().toDto().progressPercent).toBe(expected)
  })
})

describe('BacktestRunDomain 要跑什麼', () => {
  it('合約的寫出槓桿與交易模式', () => {
    const dto = buildBacktestRun({
      kind: 'contractScript', leverage: new Decimal(2), tradingMode: 'longOnly',
    }).toDomain().toDto()

    expect(dto.description.in('zh-TW')).toBe('BTCUSDT · 一小時 · 2x · 只做多')
    expect(dto.description.in('en')).toBe('BTCUSDT · 1 hour · 2x · Long only')
  })

  it('現貨的只有標的與刻度', () => {
    expect(buildBacktestRun().toDomain().toDto().description.in('zh-TW')).toBe('BTCUSDT · 一小時')
  })

  it.each([
    ['dcaAccumulation', '0050', '定期定額累積 · 0050 · 一天', 'DCA accumulation · 0050 · 1 day'],
    ['dcaAccumulation', '0050,2330', '定期定額累積 · 投資組合 · 0050、2330 · 一天', 'DCA accumulation · Portfolio · 0050, 2330 · 1 day'],
    ['singlePosition', '0050,2330,2454', '投資組合 · 0050、2330、2454 · 一天', 'Portfolio · 0050, 2330, 2454 · 1 day'],
    ['singlePosition', '0050', '0050 · 一天', '0050 · 1 day'],
    // 這個選項出現以前存下的那一筆：讀起來就是單一倉位。
    [undefined, '0050', '0050 · 一天', '0050 · 1 day'],
  ])('執行模式 %s、標的 %s → %s', (executionMode, symbol, chinese, english) => {
    const { description } = buildBacktestRun({ executionMode, symbol, interval: '1d' }).toDomain().toDto()

    expect(description.in('zh-TW')).toBe(chinese)
    expect(description.in('en')).toBe(english)
  })

  it('投資組合失敗時，原因說得出是哪一個標的', () => {
    const dto = buildBacktestRun({
      status: 'failed', symbol: '0050,2330,2454', failureReason: '2454 在這段期間沒有 K 線',
    }).toDomain().toDto()

    expect(dto.outcome?.in('zh-TW')).toContain('2454')
  })
})

describe('BacktestRunDomain 結束之後那一句', () => {
  it('完成：報酬率、最大回撤、筆數', () => {
    const dto = buildBacktestRun({
      status: 'succeeded', totalReturnRate: 0.255, maximumDrawdown: 0.101, tradeCount: 4,
    }).toDomain().toDto()

    expect(dto.outcome?.in('zh-TW')).toBe('+25.5% · 最大回撤 10.1% · 4 筆')
    expect(dto.outcome?.in('en')).toBe('+25.5% · max drawdown 10.1% · 4 trades')
  })

  it('賠錢的報酬率帶負號', () => {
    const dto = buildBacktestRun({
      status: 'succeeded', totalReturnRate: -0.08, maximumDrawdown: 0.2, tradeCount: 1,
    }).toDomain().toDto()

    expect(dto.outcome?.in('zh-TW')).toBe('-8.0% · 最大回撤 20.0% · 1 筆')
  })

  it('失敗：原因照後端的話', () => {
    const dto = buildBacktestRun({ status: 'failed', failureReason: '超過時間上限' }).toDomain().toDto()

    expect(dto.outcome?.in('zh-TW')).toBe('失敗：超過時間上限')
    expect(dto.outcome?.in('en')).toBe('Failed: 超過時間上限')
  })

  it.each([
    { failureReason: '' },
    { failureReason: '   ' },
  ])('失敗卻沒說原因（$failureReason）就只說失敗', ({ failureReason }) => {
    const dto = buildBacktestRun({ status: 'failed', failureReason }).toDomain().toDto()

    expect(dto.outcome?.in('zh-TW')).toBe('失敗')
    expect(dto.outcome?.in('en')).toBe('Failed')
  })

  it('已取消就說已取消', () => {
    expect(buildBacktestRun({ status: 'cancelled' }).toDomain().toDto().outcome?.in('zh-TW')).toBe('已取消')
  })

  it.each([
    { status: 'queued' },
    { status: 'running' },
    // 完成卻沒有摘要數字的（不該發生）也不硬湊一句。
    { status: 'succeeded' },
  ])('$status 沒有那一句', ({ status }) => {
    expect(buildBacktestRun({ status }).toDomain().toDto().outcome).toBeNull()
  })
})

describe('BacktestRunDomain 明細', () => {
  it('沒有成績單時 result 是 null', () => {
    expect(buildBacktestRun({ status: 'failed' }).toDomain().toDetailDto().result).toBeNull()
  })
})

describe('BacktestRunDomain 參數掃描', () => {
  const sweep = new BacktestRunParameterSweep([MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS], 6)

  it('列表上那一筆寫「參數掃描 · 均線週期 × 止損距離 · 6 格」，接著標的與刻度', () => {
    const description = buildBacktestRun({ parameterSweep: sweep }).toDomain().toDto().description

    expect(description.traditionalChinese).toBe('參數掃描 · 均線週期 × 止損距離 · 6 格 · BTCUSDT · 一小時')
    expect(description.english.startsWith('Parameter sweep · 均線週期 × Stop-loss distance · 6 cells')).toBe(true)
  })

  it('完成的參數掃描沒有報酬率、最大回撤、交易筆數那一句，即使收到了數字', () => {
    const run = buildBacktestRun({
      status: 'succeeded', parameterSweep: sweep, totalReturnRate: 0.1, maximumDrawdown: 0.05, tradeCount: 4,
    }).toDomain().toDto()

    expect(run.outcome).toBeNull()
  })

  it('一般回測的那一句照舊', () => {
    expect(buildBacktestRun().toDomain().toDto().description.traditionalChinese).toBe('BTCUSDT · 一小時')
  })

  it('點開完成的參數掃描：帶著矩陣，沒有單一成績單', () => {
    const detail = buildBacktestRun({
      status: 'succeeded', parameterSweep: sweep, parameterSweepMatrix: movingAverageByStopLossMatrix(),
    }).toDomain().toDetailDto()

    expect(detail.result).toBeNull()
    expect(detail.parameterSweep?.segments.map(segment => segment.segment)).toEqual(['whole'])
  })

  it('一般回測的明細沒有矩陣', () => {
    expect(buildBacktestRun({ status: 'succeeded' }).toDomain().toDetailDto().parameterSweep).toBeNull()
  })
})

describe('BacktestRunDomain 滾動驗證', () => {
  // 滾動驗證的輪次同時也帶著參數掃描：先認滾動驗證。
  const walkForwardRun = {
    parameterSweep: new BacktestRunParameterSweep([MOVING_AVERAGE_WALK_FORWARD_AXIS], 2),
    walkForwardValidation: sixWindowRunWalkForwardValidation(),
  }

  it('列表上那一筆寫「滾動驗證 · 6 個窗格」，接著標的與刻度，不寫參數掃描', () => {
    const description = buildBacktestRun(walkForwardRun).toDomain().toDto().description

    expect(description.in('zh-TW')).toMatch(/^滾動驗證 · 6 個窗格 · BTCUSDT · /)
    expect(description.in('zh-TW')).not.toContain('參數掃描')
    expect(description.in('en')).toMatch(/^Walk-forward validation · 6 windows · BTCUSDT · /)
  })

  it('完成：那一句是「滾動驗證效率 0.50」', () => {
    const outcome = buildBacktestRun({ ...walkForwardRun, status: 'succeeded' }).toDomain().toDto().outcome

    expect(outcome?.in('zh-TW')).toBe('滾動驗證效率 0.50')
    expect(outcome?.in('en')).toBe('Walk-forward efficiency 0.50')
  })

  it('完成但效率算不出來：那一句是「滾動驗證效率 無法計算」', () => {
    const outcome = buildBacktestRun({
      ...walkForwardRun, status: 'succeeded', walkForwardValidation: sixWindowRunWalkForwardValidation(null),
    }).toDomain().toDto().outcome

    expect(outcome?.in('zh-TW')).toBe('滾動驗證效率 無法計算')
    expect(outcome?.in('en')).toBe('Walk-forward efficiency cannot be computed')
  })

  it('還在排隊：說它是滾動驗證，結束那一句還沒有', () => {
    const dto = buildBacktestRun(walkForwardRun).toDomain().toDto()

    expect(dto.description.in('zh-TW')).toMatch(/^滾動驗證 · 6 個窗格/)
    expect(dto.outcome).toBeNull()
  })

  it('點開完成的滾動驗證：帶著每窗格的結果，沒有矩陣也沒有單一成績單', () => {
    const detail = buildBacktestRun({
      ...walkForwardRun, status: 'succeeded', walkForwardValidationResult: sixWindowResult(),
    }).toDomain().toDetailDto()

    expect(detail.walkForwardValidation?.rows).toHaveLength(6)
    expect(detail.parameterSweep).toBeNull()
    expect(detail.result).toBeNull()
  })

  it('一般回測的明細沒有滾動驗證', () => {
    expect(buildBacktestRun({ status: 'succeeded' }).toDomain().toDetailDto().walkForwardValidation).toBeNull()
  })
})
