import Decimal from 'decimal.js'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BacktestResultSections from '~/components/organisms/BacktestResultSections.vue'
import { Backtest, EquityPoint } from '~/domain/models/entities/backtest'
import type { BacktestDcaReport } from '~/domain/models/entities/backtest-dca-report'
import { buildBaselineComparison, buildDcaDeposit, buildDcaOrder, buildDcaReport } from '../../fixtures/backtest-dca-report'
import { RUN_END, RUN_START } from '../../fixtures/backtest-run'
import { buildTimeZone } from '../../fixtures/time-zone'

// 繪圖函式庫是最外層的邊界：它需要真正的畫布，而這裡要驗的不是它畫得對不對。
vi.mock('lightweight-charts', () => ({
  createChart: vi.fn(() => ({
    addSeries: vi.fn(() => ({ setData: vi.fn(), applyOptions: vi.fn() })),
    applyOptions: vi.fn(),
    timeScale: vi.fn(() => ({ fitContent: vi.fn() })),
    remove: vi.fn(),
  })),
  LineSeries: 'LineSeries',
}))

function mountSections(dcaReport: BacktestDcaReport | null) {
  const backtest = new Backtest(
    '0050', '1d', RUN_START, RUN_END, 20, new Decimal(0), new Decimal('132000'), 0.1425, 0.05, null, 3,
    0, 0, 0, new Decimal('21.5'), [], [new EquityPoint(RUN_START, new Decimal('10000'))],
    null, undefined, 'nextOpen', null, null, null, undefined, null, dcaReport)

  return mount(BacktestResultSections, {
    props: { result: backtest.toDomain().toDto(), timeZone: buildTimeZone() },
  })
}

type Wrapper = ReturnType<typeof mountSections>

function textOf(wrapper: Wrapper, testId: string): string {
  return wrapper.get(`[data-testid="${testId}"]`).text()
}

function cellsOf(wrapper: Wrapper, testId: string): string[] {
  return wrapper.get(`[data-testid="${testId}"]`).findAll('td').map(cell => cell.text())
}

describe('BacktestResultSections 定期定額累積', () => {
  it('現金流績效與月初定期定額對照都在', () => {
    const wrapper = mountSections(buildDcaReport())

    expect(textOf(wrapper, 'dca-total-deposited')).toBe('120000.00')
    expect(textOf(wrapper, 'dca-final-equity')).toBe('132000.00')
    expect(textOf(wrapper, 'dca-time-weighted-return')).toBe('+14.25%')
    expect(textOf(wrapper, 'dca-money-weighted-return')).toBe('+16.80%')
    expect(textOf(wrapper, 'dca-monthly-win-rate')).toBe('75.0%')
    expect(textOf(wrapper, 'dca-baseline-average-cost')).toBe('175.4')
    expect(textOf(wrapper, 'dca-strategy-average-cost')).toBe('171.85')
    expect(textOf(wrapper, 'dca-cost-reduction')).toBe('+2.02%')
    expect(textOf(wrapper, 'dca-excess-units')).toBe('+14.2')
  })

  it('要賣出過才說得通的那幾格不出現，曲線說它包含入金，開倉次數改稱買進次數', () => {
    const wrapper = mountSections(buildDcaReport())

    for (const testId of [
      'summary-initial-capital', 'summary-total-return-rate', 'summary-win-rate', 'summary-trade-count',
      'summary-profit-factor', 'summary-trade-statistics-note', 'no-trades', 'no-closed-trades-yet',
    ]) {
      expect(wrapper.find(`[data-testid="${testId}"]`).exists(), testId).toBe(false)
    }
    expect(textOf(wrapper, 'equity-curve-includes-deposits')).toContain('包含入金')
    expect(wrapper.text()).toContain('買進次數')
    expect(wrapper.text()).not.toContain('開倉次數')
    // 仍然說得通的照樣在。
    expect(textOf(wrapper, 'summary-maximum-drawdown')).toBe('5.00%')
    expect(textOf(wrapper, 'summary-position-open-count')).toBe('3')
  })

  it('每月結算、買進與入金各一列', () => {
    const wrapper = mountSections(buildDcaReport())

    expect(cellsOf(wrapper, 'dca-monthly-stat-row'))
      .toEqual(['2026-01', '10000.00', '10000.00', '182.5', '10420.00', '+4.20%'])
    expect(cellsOf(wrapper, 'dca-order-row').slice(1))
      .toEqual(['買入信號', '5000.00', '181.25', '27.5', '7.13', '181.81', '8000.00', '4000.00'])
    expect(cellsOf(wrapper, 'dca-deposit-row').slice(1))
      .toEqual(['10000.00', '13000.00', '10000.00', '20000.00'])
  })

  it('沒有完整月份、一次都沒買成時各自明講', () => {
    const wrapper = mountSections(buildDcaReport({
      monthlyWinRate: null,
      monthlyStats: [],
      orders: [],
      baselineComparison: buildBaselineComparison({ strategyAverageEntryPrice: null, costReductionRate: null }),
    }))

    expect(textOf(wrapper, 'dca-monthly-win-rate')).toBe('不適用')
    expect(textOf(wrapper, 'no-complete-month')).toContain('沒有完整的交易月份')
    expect(textOf(wrapper, 'dca-strategy-average-cost')).toBe('不適用')
    expect(textOf(wrapper, 'dca-cost-reduction')).toBe('不適用')
    expect(textOf(wrapper, 'no-purchases')).toContain('一次都沒有買進')
  })

  it('沒有對照時整組不出現', () => {
    expect(mountSections(buildDcaReport({ baselineComparison: null }))
      .find('[data-testid="dca-baseline-comparison"]').exists()).toBe(false)
  })

  it.each([
    { name: '買進', row: 'dca-order-row', count: 'shown-purchase-count', button: 'show-more-purchases-button' },
    { name: '入金', row: 'dca-deposit-row', count: 'shown-deposit-count', button: 'show-more-deposits-button' },
  ])('$name一次顯示兩百列', async ({ row, count, button }) => {
    const wrapper = mountSections(buildDcaReport({
      orders: Array.from({ length: 250 }, () => buildDcaOrder()),
      deposits: Array.from({ length: 250 }, () => buildDcaDeposit()),
    }))

    expect(wrapper.findAll(`[data-testid="${row}"]`)).toHaveLength(200)
    expect(textOf(wrapper, count)).toBe('顯示 200 筆，共 250 筆')

    await wrapper.get(`[data-testid="${button}"]`).trigger('click')

    expect(wrapper.findAll(`[data-testid="${row}"]`)).toHaveLength(250)
    expect(wrapper.find(`[data-testid="${button}"]`).exists()).toBe(false)
  })
})

describe('BacktestResultSections 單一倉位', () => {
  it('沒有任何累積的字樣，原本的每一格都在', () => {
    const wrapper = mountSections(null)

    expect(wrapper.find('[data-testid="dca-total-deposited"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="equity-curve-includes-deposits"]').exists()).toBe(false)
    expect(textOf(wrapper, 'summary-initial-capital')).toBe('0.00')
    expect(textOf(wrapper, 'summary-total-return-rate')).toBe('+14.25%')
    expect(wrapper.find('[data-testid="summary-profit-factor"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('開倉次數')
    expect(wrapper.find('[data-testid="no-closed-trades-yet"]').exists()).toBe(true)
  })
})
