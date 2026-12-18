import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import TradingStrategyBacktestPane from '~/components/organisms/TradingStrategyBacktestPane.vue'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { TradingSymbolApplication } from '~/application/trading-symbol-application'
import { TradingSymbolService } from '~/domain/service/trading-symbol-service'
import { buildContractTradingSymbol, buildContractTradingSymbolProxy } from '../../fixtures/contract-proxies'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildBacktestRun, buildBacktestRunProxy } from '../../fixtures/backtest-run'

vi.mock('lightweight-charts', () => ({
  createChart: vi.fn(() => ({
    addSeries: vi.fn(() => ({ setData: vi.fn(), applyOptions: vi.fn() })),
    applyOptions: vi.fn(),
    timeScale: vi.fn(() => ({ fitContent: vi.fn() })),
    remove: vi.fn(),
  })),
  LineSeries: 'LineSeries',
}))

const TREND_MOVING_AVERAGE = 'strategyScriptParameter:趨勢:均線週期'

function buildProxy(): IBacktestProxy {
  return {
    submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
  }
}

function mountPane(proxy: IBacktestProxy, props: Record<string, unknown> = {}) {
  return mount(TradingStrategyBacktestPane, {
    props: {
      backtestApplication: new BacktestApplication(new BacktestService(proxy, buildBacktestRunProxy())),
      tradingSymbolApplication: props.replaysOnContractAccount === true
        // 合約標的清單認得 BTCUSDT。
        ? new TradingSymbolApplication(new TradingSymbolService(
            { findTradingSymbols: vi.fn().mockResolvedValue([]) },
            buildContractTradingSymbolProxy([buildContractTradingSymbol('BTCUSDT')])))
        : buildTradingSymbolApplication(),
      timeZone: buildTimeZone(),
      tradingStrategyId: 7,
      savedGeneration: 0,
      sweepableParameters: [new ParameterSweepScriptParameterDto('均線週期', '趨勢')],
      ...props,
    },
  })
}

async function sweepTrendMovingAverage(wrapper: ReturnType<typeof mountPane>) {
  await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')
  await wrapper.get('[data-testid="parameter-sweep-field-select"]').setValue(TREND_MOVING_AVERAGE)
  await wrapper.get('[data-testid="parameter-sweep-mode-select"]').setValue('list')
  await wrapper.get('[data-testid="parameter-sweep-values-input"]').setValue('10, 20')
}

async function fillSymbolAndRun(wrapper: ReturnType<typeof mountPane>, symbolSelect = 'symbol-select') {
  await flushPromises()
  await wrapper.get(`[data-testid="${symbolSelect}"]`).setValue('BTCUSDT')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('TradingStrategyBacktestPane 參數掃描', () => {
  it('參數選單有一項「趨勢 · 均線週期」', async () => {
    const wrapper = mountPane(buildProxy())

    await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')

    const labels = wrapper.get('[data-testid="parameter-sweep-field-select"]').findAll('option').map(option => option.text())
    expect(labels).toContain('趨勢 · 均線週期')
    expect(labels).not.toContain('槓桿倍數')
  })

  it.each([
    { name: '現貨交易策略', contract: false, symbolSelect: 'symbol-select', submitted: 'submitTradingStrategyBacktest' },
    { name: '合約交易策略', contract: true, symbolSelect: 'contract-symbol-select', submitted: 'submitContractTradingStrategyBacktest' },
  ] as const)('$name 送出的那一軸寫明信號來源', async ({ contract, symbolSelect, submitted }) => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy, { replaysOnContractAccount: contract })

    await sweepTrendMovingAverage(wrapper)
    expect(wrapper.get('[data-testid="run-backtest-button"]').text()).toBe('送出參數掃描')
    await fillSymbolAndRun(wrapper, symbolSelect)

    const [sweptAxis] = vi.mocked(proxy[submitted]).mock.calls[0]![0].parameterSweep!.axes
    expect(sweptAxis!.signalSourceLabel).toBe('趨勢')
    expect(sweptAxis!.strategyScriptParameterName).toBe('均線週期')
  })

  it('沒有軸：送出去的請求沒有參數掃描', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    await fillSymbolAndRun(wrapper)

    expect(vi.mocked(proxy.submitTradingStrategyBacktest).mock.calls[0]![0].parameterSweep).toBeNull()
  })
})

describe('TradingStrategyBacktestPane 掃描軸跟著改存的交易策略走', () => {
  it('信號來源「趨勢」改名成「動能」並存檔：掃它的那一軸拿掉，送出去沒有參數掃描', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)
    await sweepTrendMovingAverage(wrapper)

    await wrapper.setProps({
      sweepableParameters: [new ParameterSweepScriptParameterDto('均線週期', '動能')], savedGeneration: 1,
    })

    expect(wrapper.find('[data-testid="parameter-sweep-axis"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="run-backtest-button"]').text()).toBe('執行回測')
    await fillSymbolAndRun(wrapper)
    expect(vi.mocked(proxy.submitTradingStrategyBacktest).mock.calls[0]![0].parameterSweep).toBeNull()
  })

  it('改存後「趨勢 · 均線週期」還在：那一軸留著', async () => {
    const wrapper = mountPane(buildProxy())
    await sweepTrendMovingAverage(wrapper)

    await wrapper.setProps({
      sweepableParameters: [
        new ParameterSweepScriptParameterDto('均線週期', '趨勢'), new ParameterSweepScriptParameterDto('門檻', '動能'),
      ],
      savedGeneration: 1,
    })

    expect(wrapper.findAll('[data-testid="parameter-sweep-axis"]')).toHaveLength(1)
  })
})

describe('TradingStrategyBacktestPane 被掃的那一格留下的字不算數', () => {
  async function sweepByList(wrapper: ReturnType<typeof mountPane>, field: string, values: string) {
    await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')
    await wrapper.get('[data-testid="parameter-sweep-field-select"]').setValue(field)
    await wrapper.get('[data-testid="parameter-sweep-mode-select"]').setValue('list')
    await wrapper.get('[data-testid="parameter-sweep-values-input"]').setValue(values)
  }

  it('止損距離填了 -5 再拿去掃 1、2、3：照樣送出，基礎要求的止損是零', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy)

    await wrapper.get('[data-testid="backtest-stop-loss-percentage-input"]').setValue('-5')
    await sweepByList(wrapper, 'stopLossPercentage', '1, 2, 3')
    await fillSymbolAndRun(wrapper)

    const request = vi.mocked(proxy.submitTradingStrategyBacktest).mock.calls[0]![0]
    expect(request.stopLossPercentage.isZero()).toBe(true)
    expect(request.parameterSweep!.cellCount()).toBe(3)
  })

  it('合約的槓桿填了 0.5 再拿去掃 1、2、3：照樣送出，基礎要求的槓桿是零（沒說）', async () => {
    const proxy = buildProxy()
    const wrapper = mountPane(proxy, { replaysOnContractAccount: true })

    await wrapper.get('[data-testid="backtest-leverage-input"]').setValue('0.5')
    await sweepByList(wrapper, 'leverage', '1, 2, 3')
    await fillSymbolAndRun(wrapper, 'contract-symbol-select')

    const [request, terms] = vi.mocked(proxy.submitContractTradingStrategyBacktest).mock.calls[0]!
    expect(terms.leverage.isZero()).toBe(true)
    expect(request.parameterSweep!.cellCount()).toBe(3)
  })
})
