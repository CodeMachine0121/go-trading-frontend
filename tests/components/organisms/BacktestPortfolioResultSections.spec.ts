import Decimal from 'decimal.js'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BacktestResultSections from '~/components/organisms/BacktestResultSections.vue'
import { Backtest, ClosedTrade, EquityPoint } from '~/domain/models/entities/backtest'
import type { BacktestDcaReport } from '~/domain/models/entities/backtest-dca-report'
import type { BacktestPortfolioReport } from '~/domain/models/entities/backtest-portfolio-report'
import { buildBaselineComparison, buildDcaDeposit, buildDcaOrder, buildDcaReport } from '../../fixtures/backtest-dca-report'
import { buildPortfolioReport } from '../../fixtures/backtest-portfolio-report'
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

function mountSections(portfolioReport: BacktestPortfolioReport | null, dcaReport: BacktestDcaReport | null = null) {
  const closedTrade = new ClosedTrade(
    'long', RUN_START, new Decimal('1000'), RUN_END, new Decimal('1100'), new Decimal('5000'), new Decimal('500'),
    'signal', new Decimal(0), new Decimal(0), null, portfolioReport === null ? undefined : '2330')
  const backtest = new Backtest(
    '0050,2330,2454', '1d', RUN_START, RUN_END, 20, new Decimal('100000'), new Decimal('124500'), 0.245, 0.05, 0.6, 9,
    0, 0, 0, new Decimal(0), dcaReport === null ? [closedTrade] : [], [new EquityPoint(RUN_START, new Decimal('100000'))],
    null, undefined, 'nextOpen', null, null, null, undefined, null, dcaReport, portfolioReport)

  return mount(BacktestResultSections, {
    props: { result: backtest.toDomain().toDto(), timeZone: buildTimeZone() },
  })
}

type Wrapper = ReturnType<typeof mountSections>

function rowTexts(wrapper: Wrapper, testId: string): string[][] {
  return wrapper.findAll(`[data-testid="${testId}"]`).map(row => row.findAll('th, td').map(cell => cell.text()))
}

describe('BacktestResultSections 投資組合', () => {
  it('合起來的成績單、總交易次數、每個標的一列', () => {
    const wrapper = mountSections(buildPortfolioReport())

    expect(wrapper.get('[data-testid="summary-final-equity"]').text()).toBe('124500.00')
    expect(wrapper.get('[data-testid="portfolio-total-trade-count"]').text()).toBe('總交易次數：9')
    expect(rowTexts(wrapper, 'portfolio-symbol-result-row')).toEqual([
      ['0050', '50.00%', '60500.00', '+21.00%', '6.50%', '3'],
      ['2330', '30.00%', '28400.50', '-5.33%', '9.10%', '4'],
      ['2454', '20.00%', '20000.00', '0.00%', '0.00%', '2'],
    ])
  })

  it('有一個標的沒有成本對照時，那三格寫「—」，整列仍與表頭對齊', () => {
    const wrapper = mountSections(buildPortfolioReport(null), buildDcaReport({ baselineComparison: null }))
    const row = rowTexts(wrapper, 'portfolio-symbol-result-row')[0]

    expect(row).toHaveLength(9)
    expect(row?.slice(6)).toEqual(['—', '—', '—'])
  })

  it('相關係數矩陣兩邊都標著標的', () => {
    const wrapper = mountSections(buildPortfolioReport())

    expect(wrapper.get('[data-testid="portfolio-correlation-matrix"]').findAll('thead th').slice(1).map(cell => cell.text()))
      .toEqual(['0050', '2330', '2454'])
    expect(rowTexts(wrapper, 'portfolio-correlation-row')).toEqual([
      ['0050', '1.00', '0.84', '—'],
      ['2330', '0.84', '1.00', '-0.72'],
      ['2454', '—', '-0.72', '1.00'],
    ])
  })

  it('每一筆交易說它是哪一個標的的', () => {
    expect(rowTexts(mountSections(buildPortfolioReport()), 'trade-row')[0]?.[0]).toBe('2330')
  })

  it('定期定額累積：合起來的沒有對照，每個標的有自己的三格；買進與入金各說是誰的', () => {
    const wrapper = mountSections(buildPortfolioReport(buildBaselineComparison()), buildDcaReport({
      baselineComparison: null, orders: [buildDcaOrder('signal', '2330')], deposits: [buildDcaDeposit('2454')],
    }))

    expect(wrapper.find('[data-testid="dca-baseline-comparison"]').exists()).toBe(false)
    expect(rowTexts(wrapper, 'portfolio-symbol-result-row')[0]?.slice(6)).toEqual(['175.4', '171.85', '+2.02%'])
    expect(rowTexts(wrapper, 'dca-order-row')[0]?.[0]).toBe('2330')
    expect(rowTexts(wrapper, 'dca-deposit-row')[0]?.[0]).toBe('2454')
  })

  it('一個標的的成績單沒有投資組合的東西，明細也沒有標的那一欄', () => {
    const wrapper = mountSections(null)

    expect(wrapper.find('[data-testid="portfolio-total-trade-count"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="portfolio-correlation-matrix"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('交易標的')
  })
})
