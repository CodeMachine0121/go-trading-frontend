import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import TradingStrategyBacktestPane from '~/components/organisms/TradingStrategyBacktestPane.vue'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildBacktestProxy, buildBacktestRunProxy } from '../../fixtures/backtest-run'

vi.mock('lightweight-charts', () => ({
  createChart: vi.fn(() => ({
    addSeries: vi.fn(() => ({ setData: vi.fn(), applyOptions: vi.fn() })),
    applyOptions: vi.fn(),
    timeScale: vi.fn(() => ({ fitContent: vi.fn() })),
    remove: vi.fn(),
  })),
  LineSeries: 'LineSeries',
}))

function mountPane(proxy: IBacktestProxy) {
  return mount(TradingStrategyBacktestPane, {
    props: {
      backtestApplication: new BacktestApplication(new BacktestService(proxy, buildBacktestRunProxy())),
      tradingSymbolApplication: buildTradingSymbolApplication(),
      timeZone: buildTimeZone(),
      tradingStrategyId: 7,
      savedGeneration: 0,
      sweepableParameters: [new ParameterSweepScriptParameterDto('均線週期', '趨勢')],
    },
  })
}

type Pane = ReturnType<typeof mountPane>

/** 2025 整年、「趨勢 · 均線週期」列出 10、20、滾動驗證 180／30。 */
async function fillLegalWalkForward(wrapper: Pane, end = '2025-12-31T23:59') {
  await wrapper.get('[data-testid="backtest-start-time-input"]').setValue('2025-01-01T00:00')
  await wrapper.get('[data-testid="backtest-end-time-input"]').setValue(end)
  await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')
  await wrapper.get('[data-testid="parameter-sweep-field-select"]').setValue('strategyScriptParameter:趨勢:均線週期')
  await wrapper.get('[data-testid="parameter-sweep-mode-select"]').setValue('list')
  await wrapper.get('[data-testid="parameter-sweep-values-input"]').setValue('10, 20')
  await wrapper.get('[data-testid="walk-forward-validation-toggle"] input').setValue(true)
  await wrapper.get('[data-testid="walk-forward-tuning-stretch-days-input"]').setValue('180')
  await wrapper.get('[data-testid="walk-forward-validation-stretch-days-input"]').setValue('30')
}

describe('TradingStrategyBacktestPane 滾動驗證', () => {
  it('打開後：「6 個窗格、試算 12 次」、驗證起點那一格不見；送出的請求帶著滾動驗證、不帶驗證起點', async () => {
    const proxy = buildBacktestProxy()
    const wrapper = mountPane(proxy)

    await wrapper.get('[data-testid="backtest-validation-start-time-input"]').setValue('2025-10-01T00:00')
    await fillLegalWalkForward(wrapper)

    expect(wrapper.get('[data-testid="walk-forward-validation-hint"]').text()).toBe('6 個窗格、試算 12 次')
    expect(wrapper.find('[data-testid="backtest-validation-start-time-input"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="run-backtest-button"]').text()).toBe('送出滾動驗證')

    await flushPromises()
    await wrapper.get('[data-testid="symbol-select"]').setValue('BTCUSDT')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const request = vi.mocked(proxy.submitTradingStrategyBacktest).mock.calls[0]![0]
    expect(request.walkForwardValidation?.tuningStretchDays).toBe(180)
    expect(request.walkForwardValidation?.validationStretchDays).toBe(30)
    expect(request.validationStartTime).toBeNull()
  })

  it('200 天：標出放不下任何窗格，送出鍵不可按', async () => {
    const wrapper = mountPane(buildBacktestProxy())

    await fillLegalWalkForward(wrapper, '2025-07-19T23:59')

    expect(wrapper.get('[data-testid="walk-forward-validation-blocking"]').text()).toContain('這段期間放不下任何一個窗格')
    expect(wrapper.get('[data-testid="run-backtest-button"]').attributes('disabled')).toBeDefined()
  })

  it('驗證段天數留白：沒有送出，滾動驗證那一塊說「驗證段天數要是正整數」', async () => {
    const proxy = buildBacktestProxy()
    const wrapper = mountPane(proxy)

    await fillLegalWalkForward(wrapper)
    await wrapper.get('[data-testid="walk-forward-validation-stretch-days-input"]').setValue('')
    await flushPromises()
    await wrapper.get('[data-testid="symbol-select"]').setValue('BTCUSDT')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(proxy.submitTradingStrategyBacktest).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="walk-forward-validation-error"]').text()).toBe('驗證段天數要是正整數')
  })

  it('藏起來的驗證起點填了期間之外的時刻：不擋下滾動驗證的送出', async () => {
    const proxy = buildBacktestProxy()
    const wrapper = mountPane(proxy)

    await wrapper.get('[data-testid="backtest-validation-start-time-input"]').setValue('2026-06-01T00:00')
    await fillLegalWalkForward(wrapper)
    await flushPromises()
    await wrapper.get('[data-testid="symbol-select"]').setValue('BTCUSDT')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(proxy.submitTradingStrategyBacktest).toHaveBeenCalledOnce()
  })
})
