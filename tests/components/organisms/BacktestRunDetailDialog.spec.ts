import Decimal from 'decimal.js'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import BacktestRunDetailDialog from '~/components/organisms/BacktestRunDetailDialog.vue'
import {
  Backtest,
  BacktestBuyAndHoldBenchmark,
  BacktestRiskAdjustedReturn,
  BacktestTradeStatistics,
  ClosedTrade,
  ContractBacktestFigures,
  ContractTradeFigures,
  EquityPoint,
} from '~/domain/models/entities/backtest'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { buildBacktestRun, RUN_END, RUN_START } from '../../fixtures/backtest-run'
import { buildTimeZone } from '../../fixtures/time-zone'
import { BacktestRunParameterSweep } from '~/domain/models/entities/backtest-run-parameter-sweep'
import { MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS, movingAverageByStopLossMatrix } from '../../fixtures/parameter-sweep-matrix'
import {
  MOVING_AVERAGE_WALK_FORWARD_AXIS,
  sixWindowResult,
  sixWindowRunWalkForwardValidation,
} from '../../fixtures/walk-forward-validation-result'

// 繪圖函式庫是最外層的邊界：它需要真正的畫布，而這裡要驗的不是它畫得對不對。
const chartLibrary = vi.hoisted(() => {
  const lineSeries = { setData: vi.fn(), applyOptions: vi.fn() }

  return {
    lineSeries,
    createChart: vi.fn(() => ({
      addSeries: vi.fn(() => lineSeries),
      applyOptions: vi.fn(),
      timeScale: vi.fn(() => ({ fitContent: vi.fn() })),
      remove: vi.fn(),
    })),
  }
})

vi.mock('lightweight-charts', () => ({
  createChart: chartLibrary.createChart,
  LineSeries: 'LineSeries',
}))

function completedBacktest(overrides: Partial<{
  totalReturnRate: number
  winRate: number | null
  positionOpenCount: number
  closedTrades: ClosedTrade[]
  contractFigures: ContractBacktestFigures | null
  split: { inSample: Backtest, validation: Backtest } | null
  riskAdjustedReturn: BacktestRiskAdjustedReturn
  buyAndHoldBenchmark: BacktestBuyAndHoldBenchmark | null
}> = {}): Backtest {
  const closedTrades = overrides.closedTrades ?? [new ClosedTrade(
    'long', RUN_START, new Decimal('100'), RUN_END, new Decimal('110'),
    new Decimal('10000'), new Decimal('1000'), 'signal', new Decimal(0), new Decimal(0))]

  return new Backtest(
    'BTCUSDT', '1h', RUN_START, RUN_END, 3,
    new Decimal('10000'), new Decimal('12500'),
    overrides.totalReturnRate ?? 0.25, 0.1,
    overrides.winRate === undefined ? 0.75 : overrides.winRate,
    overrides.positionOpenCount ?? closedTrades.length,
    0, 0, 0, new Decimal(0),
    closedTrades,
    [new EquityPoint(RUN_START, new Decimal('10000')), new EquityPoint(RUN_END, new Decimal('12500'))],
    overrides.contractFigures ?? null,
    new BacktestTradeStatistics(2.5, new Decimal(75), 9000, 1, 0.25),
    'nextOpen',
    overrides.split ? new Date('2026-08-21T00:00:00Z') : null,
    overrides.split?.inSample ?? null,
    overrides.split?.validation ?? null,
    overrides.riskAdjustedReturn,
    overrides.buyAndHoldBenchmark ?? null)
}

function detailOf(run: Parameters<typeof buildBacktestRun>[0]) {
  return buildBacktestRun(run).toDomain().toDetailDto()
}

function mountDialog(
  props: Partial<InstanceType<typeof BacktestRunDetailDialog>['$props']> = {},
  stubs: Record<string, boolean> = {},
) {
  return mount(BacktestRunDetailDialog, {
    props: {
      open: true,
      detail: null,
      loading: false,
      failureMessage: null,
      timeZone: buildTimeZone(),
      ...props,
    },
    global: { stubs },
  })
}

describe('BacktestRunDetailDialog 完成的那一筆', () => {
  it('成績單、資金曲線與交易明細同時在畫面上', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })

    expect(wrapper.find('[data-testid="summary-total-return-rate"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="equity-curve-chart"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="trade-row"]')).toHaveLength(1)
  })

  it.each([
    { totalReturnRate: 0.25, text: '+25.00%', tone: '--positive' },
    { totalReturnRate: -0.08, text: '-8.00%', tone: '--negative' },
  ])('總報酬率 $text 用它自己的顏色', ({ totalReturnRate, text, tone }) => {
    const wrapper = mountDialog({
      detail: detailOf({ status: 'succeeded', result: completedBacktest({ totalReturnRate }) }),
    })

    const cell = wrapper.get('[data-testid="summary-total-return-rate"]')
    expect(cell.text()).toBe(text)
    expect(cell.classes().some(name => name.endsWith(tone))).toBe(true)
  })

  it('賺的那一筆交易綠、賠的那一筆紅', () => {
    const wrapper = mountDialog({
      detail: detailOf({
        status: 'succeeded',
        result: completedBacktest({
          closedTrades: [
            new ClosedTrade('long', RUN_START, new Decimal('100'), RUN_END, new Decimal('110'),
              new Decimal('10000'), new Decimal('300'), 'signal', new Decimal(0), new Decimal(0)),
            new ClosedTrade('short', RUN_START, new Decimal('100'), RUN_END, new Decimal('110'),
              new Decimal('10000'), new Decimal('-120'), 'signal', new Decimal(0), new Decimal(0)),
          ],
        }),
      }),
    })

    const profits = wrapper.findAll('[data-testid="trade-profit"]')
    expect(profits[0]!.text()).toBe('300.00')
    expect(profits[0]!.classes().some(name => name.endsWith('--positive'))).toBe(true)
    expect(profits[1]!.text()).toBe('-120.00')
    expect(profits[1]!.classes().some(name => name.endsWith('--negative'))).toBe(true)
  })

  it('一筆都沒平倉時勝率說不適用，也明講沒有交易', () => {
    const wrapper = mountDialog({
      detail: detailOf({ status: 'succeeded', result: completedBacktest({ winRate: null, closedTrades: [] }) }),
    })

    expect(wrapper.get('[data-testid="summary-win-rate"]').text()).toBe('不適用')
    expect(wrapper.get('[data-testid="no-trades"]').text()).toContain('這段期間沒有觸發任何交易')
  })

  it('每一棒都說買入時，說得出那一注還開著', () => {
    const wrapper = mountDialog({
      detail: detailOf({
        status: 'succeeded',
        result: completedBacktest({ winRate: null, positionOpenCount: 1, closedTrades: [] }),
      }),
    })

    expect(wrapper.get('[data-testid="summary-position-open-count"]').text()).toBe('1')
    expect(wrapper.get('[data-testid="no-closed-trades-yet"]').text()).toContain('開了倉但還沒平掉')
  })

  it('資金曲線的每一點都交給繪圖函式庫，順序不變', async () => {
    mountDialog({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })
    await flushPromises()

    const drawn = chartLibrary.lineSeries.setData.mock.calls.at(-1)?.[0] as { value: number }[] | undefined
    expect(drawn).toHaveLength(2)
    expect(drawn![0]!.value).toBe(10000)
    expect(drawn![1]!.value).toBe(12500)
  })

  it('有驗證起點時由上而下是驗證段、調參段、整段', () => {
    // 三張圖同時載入繪圖函式庫會繞過替身；這裡要驗的是分段，圖本身由上面那幾條驗。
    const wrapper = mountDialog({
      detail: detailOf({
        status: 'succeeded',
        result: completedBacktest({ split: { inSample: completedBacktest(), validation: completedBacktest() } }),
      }),
    }, { BacktestEquityCurveChart: true })

    const kinds = wrapper.findAll('section[data-testid^="backtest-result-section-"]')
      .map(section => section.attributes('data-testid'))
    expect(kinds).toEqual([
      'backtest-result-section-validation', 'backtest-result-section-inSample', 'backtest-result-section-whole',
    ])
  })

  it('成績單寫出五格與成交時點', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })

    expect(wrapper.get('[data-testid="summary-profit-factor"]').text()).toBe('2.50')
    expect(wrapper.get('[data-testid="summary-fill-timing"]').text()).toBe('下一格開盤成交')
  })

  it('三段的成績單各自寫出自己的風險調整後報酬', () => {
    const wrapper = mountDialog({
      detail: detailOf({
        status: 'succeeded',
        result: completedBacktest({
          riskAdjustedReturn: new BacktestRiskAdjustedReturn(1.5, 2, 3),
          split: {
            inSample: completedBacktest({ riskAdjustedReturn: new BacktestRiskAdjustedReturn(1.9, null, 4) }),
            validation: completedBacktest({ riskAdjustedReturn: new BacktestRiskAdjustedReturn(0.8, 1.2, 0.5) }),
          },
        }),
      }),
    }, { BacktestEquityCurveChart: true })

    const sharpeIn = (kind: string) => wrapper
      .get(`section[data-testid="backtest-result-section-${kind}"] [data-testid="summary-sharpe-ratio"]`).text()
    expect(sharpeIn('validation')).toBe('0.80')
    expect(sharpeIn('whole')).toBe('1.50')
    expect(sharpeIn('inSample')).toBe('1.90')
  })

  it('一筆完成的回測輪次寫出夏普比率與讀法說明', () => {
    const wrapper = mountDialog({
      detail: detailOf({
        status: 'succeeded',
        result: completedBacktest({ riskAdjustedReturn: new BacktestRiskAdjustedReturn(1.1, -0.25, 0) }),
      }),
    })

    expect(wrapper.get('[data-testid="summary-sharpe-ratio"]').text()).toBe('1.10')
    expect(wrapper.get('[data-testid="summary-sortino-ratio"]').text()).toBe('-0.25')
    expect(wrapper.get('[data-testid="summary-calmar-ratio"]').text()).toBe('0.00')
    const note = wrapper.get('[data-testid="summary-risk-adjusted-return-note"]').text()
    for (const taught of ['每日報酬', '台股一年 252 天', '加密貨幣 365 天', '無風險利率 0', '期間很短時年化數字不穩定']) {
      expect(note).toContain(taught)
    }
  })

  it('比這一刀早的回測輪次三格都寫不適用，說明照樣顯示，其他數字照舊', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })

    expect(wrapper.get('[data-testid="summary-sharpe-ratio"]').text()).toBe('不適用')
    expect(wrapper.get('[data-testid="summary-sortino-ratio"]').text()).toBe('不適用')
    expect(wrapper.get('[data-testid="summary-calmar-ratio"]').text()).toBe('不適用')
    expect(wrapper.find('[data-testid="summary-risk-adjusted-return-note"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="summary-total-return-rate"]').text()).toBe('+25.00%')
    expect(wrapper.get('[data-testid="summary-profit-factor"]').text()).toBe('2.50')
  })

  it('合約重演的成績單也寫出卡瑪比率', () => {
    const wrapper = mountDialog({
      detail: detailOf({
        kind: 'contractScript',
        status: 'succeeded',
        leverage: new Decimal(1),
        tradingMode: 'longShort',
        result: completedBacktest({
          riskAdjustedReturn: new BacktestRiskAdjustedReturn(null, null, 2.5),
          contractFigures: new ContractBacktestFigures(
            'longShort', new Decimal(1), 0, new Decimal(0), 1, 1, 0, null, 0, 'smallestTier', null),
        }),
      }),
    })

    expect(wrapper.get('[data-testid="summary-calmar-ratio"]').text()).toBe('2.50')
  })

  it('合約的成績單與明細說出合約帳戶的事', () => {
    const wrapper = mountDialog({
      detail: detailOf({
        kind: 'contractScript',
        status: 'succeeded',
        leverage: new Decimal(5),
        tradingMode: 'shortOnly',
        result: completedBacktest({
          closedTrades: [new ClosedTrade(
            'short', RUN_START, new Decimal(100), RUN_END, new Decimal('119.5'),
            new Decimal(10000), new Decimal(-10000), 'liquidation', new Decimal(0), new Decimal(0),
            new ContractTradeFigures(new Decimal(5), new Decimal(500), new Decimal(5)))],
          contractFigures: new ContractBacktestFigures(
            'shortOnly', new Decimal(5), 1, new Decimal(18), 0, null, 1, 0, 0,
            'tiers', new Date('2026-09-01T00:00:00Z')),
        }),
      }),
    })

    expect(wrapper.get('[data-testid="summary-contract-trading-mode"]').text()).toBe('只做空')
    expect(wrapper.get('[data-testid="summary-liquidation-exit-count"]').text()).toBe('1')
    expect(wrapper.get('[data-testid="summary-total-funding-fee"]').text()).toBe('付出 18.00')
    expect(wrapper.get('[data-testid="summary-long-trades"]').text()).toContain('不適用')
    expect(wrapper.get('[data-testid="summary-maintenance-margin-basis"]').text()).toContain('完整分級')
    expect(wrapper.get('[data-testid="trade-exit-reason"]').text()).toBe('強平')
    expect(wrapper.get('[data-testid="trade-leverage"]').text()).toBe('5 倍')
    expect(wrapper.get('[data-testid="trade-margin"]').text()).toBe('10000.00')
    expect(wrapper.text()).toContain('BTCUSDT · 一小時 · 5x · 只做空')
  })
})

describe('BacktestRunDetailDialog 沒完成的那一筆', () => {
  it('失敗的只說原因，沒有成績單', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'failed', failureReason: '超過時間上限' }) })

    expect(wrapper.get('[data-testid="backtest-run-detail-outcome"]').text()).toBe('失敗：超過時間上限')
    expect(wrapper.find('[data-testid="summary-total-return-rate"]').exists()).toBe(false)
  })

  it('已取消的說已取消', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'cancelled' }) })

    expect(wrapper.get('[data-testid="backtest-run-detail-outcome"]').text()).toBe('已取消')
  })

  it('還在跑的說它現在沒有成績單', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'running', progressPercent: 40 }) })

    expect(wrapper.get('[data-testid="backtest-run-status"]').text()).toBe('進行中 · 40%')
    expect(wrapper.get('[data-testid="backtest-run-detail-no-result"]').text()).toBe('這一筆沒有成績單。')
  })

  it('讀不到時說原因', () => {
    const wrapper = mountDialog({ failureMessage: new LocalizedTextVo('找不到', 'Not found') })

    expect(wrapper.get('[data-testid="backtest-run-detail-failure"]').text()).toBe('找不到')
  })

  it('標題寫著是哪一筆', () => {
    const wrapper = mountDialog({ detail: detailOf({ id: 40, status: 'cancelled' }) })

    expect(wrapper.text()).toContain('回測 #40')
  })
})

describe('BacktestRunDetailDialog 完成的參數掃描', () => {
  const sweptRun = {
    status: 'succeeded',
    parameterSweep: new BacktestRunParameterSweep([MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS], 6),
    parameterSweepMatrix: movingAverageByStopLossMatrix(),
  }

  it('畫熱度圖，不畫成績單，也不說沒有成績單', () => {
    const wrapper = mountDialog({ detail: detailOf(sweptRun) })

    expect(wrapper.find('[data-testid="parameter-sweep-heatmap"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="parameter-sweep-row"]')).toHaveLength(3)
    expect(wrapper.find('[data-testid="backtest-run-detail-no-result"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="backtest-run-detail-outcome"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('參數掃描 · 均線週期 × 止損距離 · 6 格')
  })

  it('一般回測的明細沒有熱度圖', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })

    expect(wrapper.find('[data-testid="parameter-sweep-heatmap"]').exists()).toBe(false)
  })
})

describe('BacktestRunDetailDialog 買進持有對照', () => {
  const benchmarked = (excessReturn: number, extra: Parameters<typeof completedBacktest>[0] = {}) => completedBacktest({
    totalReturnRate: 0.2 + excessReturn,
    buyAndHoldBenchmark: new BacktestBuyAndHoldBenchmark(0.2, 0.2, excessReturn),
    ...extra,
  })
  // 這裡要看的是成績單，不是圖。
  const mountWithoutChart = (props: Parameters<typeof mountDialog>[0]) => mountDialog(props, { BacktestEquityCurveChart: true })
  const toneOf = (wrapper: ReturnType<typeof mountDialog>, testId: string) => wrapper
    .get(`[data-testid="${testId}"]`).classes().filter(name => name.startsWith('backtest-summary-card__value--'))

  it.each([
    ['策略輸給買進持有', -0.05, '-5.00 個百分點', ['backtest-summary-card__value--negative']],
    ['策略贏過買進持有', 0.22, '+22.00 個百分點', ['backtest-summary-card__value--positive']],
    ['平手', 0, '0.00 個百分點', ['backtest-summary-card__value--neutral']],
  ])('%s：超額報酬寫成百分點並照正負上色', (_, excessReturn, expectedText, expectedTone) => {
    const wrapper = mountWithoutChart({ detail: detailOf({ status: 'succeeded', result: benchmarked(excessReturn) }) })

    expect(wrapper.get('[data-testid="summary-excess-return"]').text()).toBe(expectedText)
    expect(toneOf(wrapper, 'summary-excess-return')).toEqual(expectedTone)
  })

  it('買進持有報酬率與最大回撤與總報酬率、最大回撤同一種寫法，不上色', () => {
    const wrapper = mountWithoutChart({ detail: detailOf({ status: 'succeeded', result: benchmarked(-0.05) }) })

    expect(wrapper.get('[data-testid="summary-buy-and-hold-total-return-rate"]').text()).toBe('+20.00%')
    expect(toneOf(wrapper, 'summary-buy-and-hold-total-return-rate')).toEqual([])
    expect(wrapper.get('[data-testid="summary-buy-and-hold-maximum-drawdown"]').text()).toBe('20.00%')
    expect(toneOf(wrapper, 'summary-buy-and-hold-maximum-drawdown')).toEqual([])
  })

  it('三格旁邊寫著對照線怎麼來', () => {
    const wrapper = mountWithoutChart({ detail: detailOf({ status: 'succeeded', result: benchmarked(-0.05) }) })

    expect(wrapper.get('[data-testid="summary-buy-and-hold-note"]').text())
      .toBe('同期第一個成交時刻全押買進、抱到最後；付同樣的進場成本與滑點；合約以一倍做多、不計資金費率')
  })

  it('三段的成績單各自寫出自己的對照', () => {
    const wrapper = mountWithoutChart({
      detail: detailOf({
        status: 'succeeded',
        result: benchmarked(-0.05, {
          split: {
            inSample: completedBacktest({ buyAndHoldBenchmark: new BacktestBuyAndHoldBenchmark(0.1, 0, 0.15) }),
            validation: completedBacktest({ buyAndHoldBenchmark: new BacktestBuyAndHoldBenchmark(-0.25, 0.25, 0.5) }),
          },
        }),
      }),
    })

    const figureIn = (kind: string, testId: string) => wrapper
      .get(`section[data-testid="backtest-result-section-${kind}"] [data-testid="${testId}"]`).text()
    expect(figureIn('whole', 'summary-buy-and-hold-total-return-rate')).toBe('+20.00%')
    expect(figureIn('inSample', 'summary-buy-and-hold-total-return-rate')).toBe('+10.00%')
    expect(figureIn('validation', 'summary-buy-and-hold-total-return-rate')).toBe('-25.00%')
    expect(figureIn('validation', 'summary-buy-and-hold-maximum-drawdown')).toBe('25.00%')
    expect(figureIn('validation', 'summary-excess-return')).toBe('+50.00 個百分點')
  })

  it.each([
    ['現貨策略腳本', 'spotScript', null],
    ['交易策略', 'spotTradingStrategy', null],
    ['合約策略腳本', 'contractScript', new ContractBacktestFigures(
      'longShort', new Decimal(1), 0, new Decimal(0), 1, 1, 0, null, 0, 'smallestTier', null)],
  ])('%s的成績單也寫出三格', (_, kind, contractFigures) => {
    const wrapper = mountWithoutChart({
      detail: detailOf({
        kind,
        status: 'succeeded',
        leverage: contractFigures === null ? null : new Decimal(1),
        tradingMode: contractFigures === null ? null : 'longShort',
        result: benchmarked(-0.05, { contractFigures }),
      }),
    })

    expect(wrapper.get('[data-testid="summary-buy-and-hold-total-return-rate"]').text()).toBe('+20.00%')
    expect(wrapper.get('[data-testid="summary-buy-and-hold-maximum-drawdown"]').text()).toBe('20.00%')
    expect(wrapper.get('[data-testid="summary-excess-return"]').text()).toBe('-5.00 個百分點')
  })

  it('這一刀之前完成的回測：三格與說明都不出現，其他數字照舊', () => {
    const wrapper = mountWithoutChart({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })

    for (const testId of [
      'summary-buy-and-hold-total-return-rate', 'summary-buy-and-hold-maximum-drawdown',
      'summary-excess-return', 'summary-buy-and-hold-note',
    ]) {
      expect(wrapper.find(`[data-testid="${testId}"]`).exists()).toBe(false)
    }
    expect(wrapper.get('[data-testid="summary-total-return-rate"]').text()).toBe('+25.00%')
    expect(wrapper.get('[data-testid="summary-maximum-drawdown"]').text()).toBe('10.00%')
  })

  it('切成英文時標籤、說明與百分點都換成英文', async () => {
    const wrapper = mountWithoutChart({ detail: detailOf({ status: 'succeeded', result: benchmarked(-0.05) }) })

    wrapper.vm.$i18n.locale = 'en'
    await nextTick()

    expect(wrapper.text()).toContain('Buy & hold return')
    expect(wrapper.text()).toContain('Buy & hold max drawdown')
    expect(wrapper.text()).toContain('Excess return')
    expect(wrapper.get('[data-testid="summary-excess-return"]').text()).toBe('-5.00 pp')
    expect(wrapper.get('[data-testid="summary-buy-and-hold-note"]').text()).toContain('held to the end')
  })
})

describe('BacktestRunDetailDialog 完成的滾動驗證', () => {
  function walkForwardRun(walkForwardEfficiency: number | null = 0.5) {
    return {
      status: 'succeeded',
      parameterSweep: new BacktestRunParameterSweep([MOVING_AVERAGE_WALK_FORWARD_AXIS], 2),
      walkForwardValidation: sixWindowRunWalkForwardValidation(walkForwardEfficiency),
      walkForwardValidationResult: sixWindowResult({ walkForwardEfficiency }),
    }
  }

  it('兩張摘要卡在上、六列表格在下；不畫熱度圖、不畫成績單、不重複結束那一句', () => {
    const wrapper = mountDialog({ detail: detailOf(walkForwardRun()) })

    expect(wrapper.get('[data-testid="walk-forward-efficiency"]').text()).toBe('0.50')
    expect(wrapper.find('[data-testid="walk-forward-efficiency-note"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="walk-forward-combined-validation-return-rate"]').text()).toBe('+4.50%')
    const rows = wrapper.findAll('[data-testid="walk-forward-window-row"]')
    expect(rows).toHaveLength(6)
    expect(rows[0]!.text()).toContain('2025-01-01 – 2025-06-29')
    expect(rows[0]!.text()).toContain('均線週期 20')
    expect(wrapper.get('[data-testid="walk-forward-selection-figure-column"]').text()).toBe('調參段選優數字（總報酬率）')
    expect(wrapper.find('[data-testid="parameter-sweep-heatmap"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="backtest-run-detail-outcome"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="backtest-run-detail-no-result"]').exists()).toBe(false)
  })

  it('沒有可選旋鈕值的窗格 3：那一列寫明，其他結果欄 —', () => {
    const wrapper = mountDialog({ detail: detailOf(walkForwardRun()) })

    const third = wrapper.findAll('[data-testid="walk-forward-window-row"]')[2]!
    expect(third.get('[data-testid="walk-forward-chosen-values"]').text()).toBe('沒有可選的旋鈕值')
    expect(third.get('[data-testid="walk-forward-validation-return-rate"]').text()).toBe('—')
  })

  it('效率算不出來：寫「無法計算」並附「調參段平均沒賺」', () => {
    const wrapper = mountDialog({ detail: detailOf(walkForwardRun(null)) })

    expect(wrapper.get('[data-testid="walk-forward-efficiency"]').text()).toBe('無法計算')
    expect(wrapper.get('[data-testid="walk-forward-efficiency-note"]').text()).toBe('調參段平均沒賺')
  })

  it('一般回測的明細沒有滾動驗證的表格', () => {
    const wrapper = mountDialog({ detail: detailOf({ status: 'succeeded', result: completedBacktest() }) })

    expect(wrapper.find('[data-testid="walk-forward-validation-result"]').exists()).toBe(false)
  })
})
