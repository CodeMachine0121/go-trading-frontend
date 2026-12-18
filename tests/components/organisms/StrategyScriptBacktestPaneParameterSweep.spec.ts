import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StrategyScriptBacktestPane from '~/components/organisms/StrategyScriptBacktestPane.vue'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { AggregationIntervalDomain } from '~/domain/models/domains/aggregation-interval-domain'
import { StrategyScriptParameterDto } from '~/domain/models/dto/strategy-script-parameter-dto'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BacktestRunParameterSweep } from '~/domain/models/entities/backtest-run-parameter-sweep'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildBacktestRun, buildBacktestRunProxy } from '../../fixtures/backtest-run'
import { MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS } from '../../fixtures/parameter-sweep-matrix'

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

const MOVING_AVERAGE_OPTION = 'strategyScriptParameter::均線週期'

function buildProxy(overrides: Partial<IBacktestProxy> = {}): IBacktestProxy {
  return {
    submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    ...overrides,
  }
}

function mountPane(proxy: IBacktestProxy, props: Record<string, unknown> = {}) {
  return mount(StrategyScriptBacktestPane, {
    props: {
      backtestApplication: new BacktestApplication(new BacktestService(proxy, buildBacktestRunProxy())),
      tradingSymbolApplication: buildTradingSymbolApplication(),
      timeZone: buildTimeZone(),
      aggregationIntervalOptions: [new AggregationIntervalDomain('1h').toOptionDto()],
      script: 'return indicator.Buy',
      resultType: 'signal',
      parameters: [new StrategyScriptParameterDto('均線週期', 'lookbackCount', 20)],
      workspaceGeneration: 0,
      symbol: 'BTCUSDT',
      aggregationInterval: '1h',
      ...props,
    },
  })
}

type Pane = ReturnType<typeof mountPane>

async function addAxis(wrapper: Pane) {
  await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')
}

function axis(wrapper: Pane, index: number) {
  return wrapper.findAll('[data-testid="parameter-sweep-axis"]')[index]!
}

async function fillRange(wrapper: Pane, index: number, optionKey: string, from: string, to: string, step: string) {
  await axis(wrapper, index).get('[data-testid="parameter-sweep-field-select"]').setValue(optionKey)
  await axis(wrapper, index).get('[data-testid="parameter-sweep-from-input"]').setValue(from)
  await axis(wrapper, index).get('[data-testid="parameter-sweep-to-input"]').setValue(to)
  await axis(wrapper, index).get('[data-testid="parameter-sweep-step-input"]').setValue(step)
}

async function fillList(wrapper: Pane, index: number, optionKey: string, values: string) {
  await axis(wrapper, index).get('[data-testid="parameter-sweep-field-select"]').setValue(optionKey)
  await axis(wrapper, index).get('[data-testid="parameter-sweep-mode-select"]').setValue('list')
  await axis(wrapper, index).get('[data-testid="parameter-sweep-values-input"]').setValue(values)
}

/** 「均線週期」10..30 間距 10，再加止損距離列出 1、2。 */
async function fillTwoAxes(wrapper: Pane) {
  await addAxis(wrapper)
  await fillRange(wrapper, 0, MOVING_AVERAGE_OPTION, '10', '30', '10')
  await addAxis(wrapper)
  await fillList(wrapper, 1, 'stopLossPercentage', '1, 2')
}

async function submit(wrapper: Pane) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('StrategyScriptBacktestPane 參數掃描', () => {
  it('填好兩軸：共 6 格，送出鍵寫「送出參數掃描」', async () => {
    const wrapper = mountPane(buildProxy())

    await fillTwoAxes(wrapper)

    expect(wrapper.get('[data-testid="parameter-sweep-cell-count"]').text()).toBe('共 6 格')
    expect(wrapper.get('[data-testid="run-backtest-button"]').text()).toBe('送出參數掃描')
  })

  it('沒有軸：送出鍵與今天相同，送出去的請求沒有參數掃描', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    expect(wrapper.get('[data-testid="run-backtest-button"]').text()).toBe('執行回測')
    await submit(wrapper)

    expect(vi.mocked(proxy.submitBacktest).mock.calls[0]![0].parameterSweep).toBeNull()
  })

  it('送出兩軸：請求帶著兩軸，回測紀錄最上面多一筆參數掃描', async () => {
    const proxy = buildProxy({
      submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun({
        id: 77, parameterSweep: new BacktestRunParameterSweep([MOVING_AVERAGE_AXIS, STOP_LOSS_AXIS], 6),
      })),
    })
    const wrapper = mountPane(proxy)

    await fillTwoAxes(wrapper)
    await submit(wrapper)

    const sweep = vi.mocked(proxy.submitBacktest).mock.calls[0]![0].parameterSweep!
    expect(sweep.axes.map(sweptAxis => sweptAxis.field)).toEqual(['strategyScriptParameter', 'stopLossPercentage'])
    expect(sweep.cellCount()).toBe(6)
    expect(wrapper.text()).toContain('參數掃描 · 均線週期 × 止損距離 · 6 格')
  })

  it.each([
    { name: '起點大於終點', range: ['30', '10', '10'], message: '起點不能大於終點' },
    { name: '間距是零', range: ['10', '30', '0'], message: '間距要大於零' },
  ])('$name：沒有送出，那一軸標示原因', async ({ range, message }) => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    await addAxis(wrapper)
    await fillRange(wrapper, 0, MOVING_AVERAGE_OPTION, range[0]!, range[1]!, range[2]!)
    await submit(wrapper)

    expect(proxy.submitBacktest).not.toHaveBeenCalled()
    expect(axis(wrapper, 0).get('[data-testid="parameter-sweep-axis-error"]').text()).toBe(message)
  })

  it('兩軸同一個參數：沒有送出，標示「兩軸不能是同一個參數」', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    await addAxis(wrapper)
    await fillList(wrapper, 0, 'stopLossPercentage', '1, 2')
    await addAxis(wrapper)
    await fillList(wrapper, 1, 'stopLossPercentage', '3')
    await submit(wrapper)

    expect(proxy.submitBacktest).not.toHaveBeenCalled()
    expect(axis(wrapper, 1).get('[data-testid="parameter-sweep-axis-error"]').text()).toBe('兩軸不能是同一個參數')
  })

  it('交易服務的拒絕原話顯示', async () => {
    const wrapper = mountPane(buildProxy({
      submitBacktest: vi.fn().mockRejectedValue(new BackendRequestRejectedError(
        'parameter sweep invalid: 一次參數掃描最多 100 格，這次是 110 格', { status: 400 })),
    }))

    await fillTwoAxes(wrapper)
    await submit(wrapper)

    expect(wrapper.get('[data-testid="backtest-request-rejected-alert"]').text()).toContain('一次參數掃描最多 100 格，這次是 110 格')
  })

  it('已加兩軸：「加一軸」不能按', async () => {
    const wrapper = mountPane(buildProxy())

    await addAxis(wrapper)
    expect(wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').attributes('disabled')).toBeUndefined()
    await addAxis(wrapper)

    expect(wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').attributes('disabled')).toBe('')
  })

  it('現貨的參數選單沒有槓桿與滑價', async () => {
    const wrapper = mountPane(buildProxy())

    await addAxis(wrapper)

    const labels = axis(wrapper, 0).get('[data-testid="parameter-sweep-field-select"]').findAll('option').map(option => option.text())
    expect(labels).toEqual(['止損距離', '止盈距離', '進場成本率', '出場成本率', '均線週期'])
  })

  it('選了止損距離當掃描軸：止損那一格由參數掃描決定，止盈那一格照舊', async () => {
    const wrapper = mountPane(buildProxy())

    await addAxis(wrapper)

    expect(wrapper.get('[data-testid="backtest-stop-loss-percentage-input"]').attributes('disabled')).toBe('')
    expect(wrapper.get('[data-testid="backtest-stop-loss-percentage-swept"]').text()).toBe('由參數掃描決定')
    expect(wrapper.get('[data-testid="backtest-take-profit-percentage-input"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="backtest-take-profit-percentage-swept"]').exists()).toBe(false)
  })
})

describe('StrategyScriptBacktestPane 被掃的那一格', () => {
  it.each([
    { field: 'stopLossPercentage', input: 'backtest-stop-loss-percentage-input', swept: 'backtest-stop-loss-percentage-swept' },
    { field: 'takeProfitPercentage', input: 'backtest-take-profit-percentage-input', swept: 'backtest-take-profit-percentage-swept' },
    { field: 'entryCostPercentage', input: 'backtest-entry-cost-percentage-input', swept: 'backtest-entry-cost-percentage-swept' },
    { field: 'exitCostPercentage', input: 'backtest-exit-cost-percentage-input', swept: 'backtest-exit-cost-percentage-swept' },
  ])('$field 由參數掃描決定', async ({ field, input, swept }) => {
    const wrapper = mountPane(buildProxy())

    await addAxis(wrapper)
    await axis(wrapper, 0).get('[data-testid="parameter-sweep-field-select"]').setValue(field)

    expect(wrapper.get(`[data-testid="${input}"]`).attributes('disabled')).toBe('')
    expect(wrapper.get(`[data-testid="${swept}"]`).text()).toBe('由參數掃描決定')
    expect(wrapper.findAll('[data-testid$="-swept"]')).toHaveLength(1)
  })

  it.each([
    { field: 'leverage', input: 'backtest-leverage-input', untouched: 'backtest-slippage-input' },
    { field: 'slippagePercentage', input: 'backtest-slippage-input', untouched: 'backtest-leverage-input' },
  ])('合約的 $field 由參數掃描決定，另一格照舊', async ({ field, input, untouched }) => {
    const wrapper = mountPane(buildProxy(), { replaysOnContractAccount: true })

    await addAxis(wrapper)
    await axis(wrapper, 0).get('[data-testid="parameter-sweep-field-select"]').setValue(field)

    expect(wrapper.get(`[data-testid="${input}"]`).attributes('disabled')).toBe('')
    expect(wrapper.get(`[data-testid="${untouched}"]`).attributes('disabled')).toBeUndefined()
    expect(wrapper.text().match(/由參數掃描決定/g)).toHaveLength(1)
  })
})

describe('StrategyScriptBacktestPane 合約的參數掃描', () => {
  it('合約的選單多槓桿與滑點；選了槓桿，槓桿那一格由參數掃描決定', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy, { replaysOnContractAccount: true, symbol: 'BTCUSDT' })

    await addAxis(wrapper)
    await fillList(wrapper, 0, 'leverage', '2 3 5 10')

    const labels = axis(wrapper, 0).get('[data-testid="parameter-sweep-field-select"]').findAll('option').map(option => option.text())
    expect(labels).toContain('槓桿倍數')
    expect(labels).toContain('滑點')
    expect(wrapper.get('[data-testid="backtest-leverage-input"]').attributes('disabled')).toBe('')
    expect(wrapper.text()).toContain('由參數掃描決定')

    await submit(wrapper)

    expect(vi.mocked(proxy.submitContractBacktest).mock.calls[0]![0].parameterSweep!.cellCount()).toBe(4)
  })
})

describe('StrategyScriptBacktestPane 被掃的那一格留下的字不算數', () => {
  it('止損距離填了 -5 再拿去掃 1、2、3：照樣送出，基礎要求的止損是零', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    await wrapper.get('[data-testid="backtest-stop-loss-percentage-input"]').setValue('-5')
    await addAxis(wrapper)
    await fillList(wrapper, 0, 'stopLossPercentage', '1, 2, 3')
    await submit(wrapper)

    const request = vi.mocked(proxy.submitBacktest).mock.calls[0]![0]
    expect(request.stopLossPercentage.isZero()).toBe(true)
    expect(request.parameterSweep!.cellCount()).toBe(3)
  })

  it('合約的槓桿填了 0.5 再拿去掃 1、2、3：照樣送出，基礎要求的槓桿是零（沒說）', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy, { replaysOnContractAccount: true })

    await wrapper.get('[data-testid="backtest-leverage-input"]').setValue('0.5')
    await addAxis(wrapper)
    await fillList(wrapper, 0, 'leverage', '1, 2, 3')
    await submit(wrapper)

    const [request, terms] = vi.mocked(proxy.submitContractBacktest).mock.calls[0]!
    expect(terms.leverage.isZero()).toBe(true)
    expect(request.parameterSweep!.cellCount()).toBe(3)
  })

  it('同一個 -5 沒有被掃時照樣擋下', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    await wrapper.get('[data-testid="backtest-stop-loss-percentage-input"]').setValue('-5')
    await addAxis(wrapper)
    await fillList(wrapper, 0, 'takeProfitPercentage', '1, 2')
    await submit(wrapper)

    expect(proxy.submitBacktest).not.toHaveBeenCalled()
  })
})

describe('StrategyScriptBacktestPane 掃描軸跟著能掃的參數走', () => {
  /** 掃「均線週期」10..30，再掃止損距離 1、2。 */
  async function sweepMovingAverageAndStopLoss(wrapper: Pane) {
    await fillTwoAxes(wrapper)
    expect(wrapper.findAll('[data-testid="parameter-sweep-axis"]')).toHaveLength(2)
  }

  it('換成一支沒有「均線週期」的策略腳本：那一軸拿掉，止損那一軸留著', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)
    await sweepMovingAverageAndStopLoss(wrapper)

    await wrapper.setProps({ parameters: [new StrategyScriptParameterDto('門檻', 'number', 1)], workspaceGeneration: 1 })

    expect(wrapper.findAll('[data-testid="parameter-sweep-axis"]')).toHaveLength(1)
    await submit(wrapper)
    const sweep = vi.mocked(proxy.submitBacktest).mock.calls[0]![0].parameterSweep!
    expect(sweep.axes.map(sweptAxis => sweptAxis.field)).toEqual(['stopLossPercentage'])
  })

  it('刪掉「均線週期」這個參數：那一軸拿掉；只剩它一軸時送出鍵回到「執行回測」', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)
    await addAxis(wrapper)
    await fillRange(wrapper, 0, MOVING_AVERAGE_OPTION, '10', '30', '10')

    await wrapper.setProps({ parameters: [] })

    expect(wrapper.find('[data-testid="parameter-sweep-axis"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="run-backtest-button"]').text()).toBe('執行回測')
    await submit(wrapper)
    expect(vi.mocked(proxy.submitBacktest).mock.calls[0]![0].parameterSweep).toBeNull()
  })

  it('換成另一支也宣告「均線週期」的策略腳本：那一軸留著', async () => {
    const wrapper = mountPane(buildProxy())
    await sweepMovingAverageAndStopLoss(wrapper)

    await wrapper.setProps({
      parameters: [new StrategyScriptParameterDto('均線週期', 'lookbackCount', 50)], workspaceGeneration: 1,
    })

    expect(wrapper.findAll('[data-testid="parameter-sweep-axis"]')).toHaveLength(2)
  })
})
