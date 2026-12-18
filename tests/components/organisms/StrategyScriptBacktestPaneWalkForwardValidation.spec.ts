import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StrategyScriptBacktestPane from '~/components/organisms/StrategyScriptBacktestPane.vue'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { AggregationIntervalDomain } from '~/domain/models/domains/aggregation-interval-domain'
import { StrategyScriptParameterDto } from '~/domain/models/dto/strategy-script-parameter-dto'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildBacktestProxy, buildBacktestRun, buildBacktestRunProxy } from '../../fixtures/backtest-run'
import { BacktestRunParameterSweep } from '~/domain/models/entities/backtest-run-parameter-sweep'
import { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { sixWindowRunWalkForwardValidation } from '../../fixtures/walk-forward-validation-result'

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

function mountPane(proxy: IBacktestProxy) {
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
    },
  })
}

type Pane = ReturnType<typeof mountPane>

const TOGGLE = '[data-testid="walk-forward-validation-toggle"] input'
const TUNING = '[data-testid="walk-forward-tuning-stretch-days-input"]'
const VALIDATION = '[data-testid="walk-forward-validation-stretch-days-input"]'
const METRIC = '[data-testid="walk-forward-selection-metric-select"]'
const VALIDATION_START = '[data-testid="backtest-validation-start-time-input"]'
const RUN_BUTTON = '[data-testid="run-backtest-button"]'

/** 一軸：止損距離列出 1、2、3、4——每次掃描 4 格。 */
async function addFourCellAxis(wrapper: Pane) {
  await wrapper.get('[data-testid="parameter-sweep-add-axis-button"]').trigger('click')
  await wrapper.get('[data-testid="parameter-sweep-field-select"]').setValue('stopLossPercentage')
  await wrapper.get('[data-testid="parameter-sweep-mode-select"]').setValue('list')
  await wrapper.get('[data-testid="parameter-sweep-values-input"]').setValue('1, 2, 3, 4')
}

async function fillPeriod(wrapper: Pane, start: string, end: string) {
  await wrapper.get('[data-testid="backtest-start-time-input"]').setValue(start)
  await wrapper.get('[data-testid="backtest-end-time-input"]').setValue(end)
}

/** 2025 整年、每次掃描 4 格、滾動驗證打開、調參段 180 天、驗證段 30 天。 */
async function fillLegalWalkForward(wrapper: Pane) {
  await fillPeriod(wrapper, '2025-01-01T00:00', '2025-12-31T23:59')
  await addFourCellAxis(wrapper)
  await wrapper.get(TOGGLE).setValue(true)
  await wrapper.get(TUNING).setValue('180')
  await wrapper.get(VALIDATION).setValue('30')
}

async function submit(wrapper: Pane) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('StrategyScriptBacktestPane 滾動驗證', () => {
  it('沒有掃描軸：看不到滾動驗證', () => {
    const wrapper = mountPane(buildBacktestProxy())

    expect(wrapper.find('[data-testid="walk-forward-validation-fields"]').exists()).toBe(false)
  })

  it('有一軸、開關沒開：看得到開關，三格還沒出現，驗證起點那一格還在', async () => {
    const wrapper = mountPane(buildBacktestProxy())

    await addFourCellAxis(wrapper)

    expect(wrapper.find(TOGGLE).exists()).toBe(true)
    expect(wrapper.find(TUNING).exists()).toBe(false)
    expect(wrapper.find(VALIDATION).exists()).toBe(false)
    expect(wrapper.find(METRIC).exists()).toBe(false)
    expect(wrapper.find(VALIDATION_START).exists()).toBe(true)
  })

  it('打開滾動驗證：多出三格、選優指標預設總報酬率、驗證起點那一格不見、送出鍵寫「送出滾動驗證」', async () => {
    const wrapper = mountPane(buildBacktestProxy())

    await addFourCellAxis(wrapper)
    await wrapper.get(TOGGLE).setValue(true)

    expect(wrapper.find(TUNING).exists()).toBe(true)
    expect(wrapper.find(VALIDATION).exists()).toBe(true)
    const metric = wrapper.get(METRIC)
    expect((metric.element as HTMLSelectElement).value).toBe('totalReturnRate')
    expect(metric.get('option[value="totalReturnRate"]').text()).toBe('總報酬率')
    expect(wrapper.find(VALIDATION_START).exists()).toBe(false)
    expect(wrapper.get(RUN_BUTTON).text()).toBe('送出滾動驗證')
  })

  it('2025 整年、每次掃描 4 格、180／30：顯示「6 個窗格、試算 24 次」，送出鍵可按', async () => {
    const wrapper = mountPane(buildBacktestProxy())

    await fillLegalWalkForward(wrapper)

    expect(wrapper.get('[data-testid="walk-forward-validation-hint"]').text()).toBe('6 個窗格、試算 24 次')
    expect(wrapper.get(RUN_BUTTON).attributes('disabled')).toBeUndefined()
  })

  it.each([
    { name: '200 天', start: '2025-01-01T00:00', end: '2025-07-19T23:59', message: '這段期間放不下任何一個窗格' },
    { name: '25 個窗格（930 天）', start: '2023-01-01T00:00', end: '2025-07-18T23:59', message: '最多 24 個窗格' },
  ])('$name：標出「$message」，送出鍵不可按', async ({ start, end, message }) => {
    const wrapper = mountPane(buildBacktestProxy())

    await fillLegalWalkForward(wrapper)
    await fillPeriod(wrapper, start, end)

    expect(wrapper.get('[data-testid="walk-forward-validation-blocking"]').text()).toContain(message)
    expect(wrapper.get(RUN_BUTTON).attributes('disabled')).toBeDefined()
  })

  it.each([
    { name: '調參段天數留白', tuning: '', validation: '30', message: '調參段天數要是正整數' },
    { name: '驗證段天數是零', tuning: '180', validation: '0', message: '驗證段天數要是正整數' },
  ])('$name：沒有送出，滾動驗證那一塊說「$message」', async ({ tuning, validation, message }) => {
    const proxy = buildBacktestProxy()
    const wrapper = mountPane(proxy)

    await fillLegalWalkForward(wrapper)
    await wrapper.get(TUNING).setValue(tuning)
    await wrapper.get(VALIDATION).setValue(validation)
    await submit(wrapper)

    expect(proxy.submitBacktest).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="walk-forward-validation-error"]').text()).toBe(message)
  })

  it('送出：請求帶著滾動驗證，不帶先前填過的驗證起點；顯示「已送出，輪次 #88」', async () => {
    const proxy = buildBacktestProxy({ submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun({ id: 88 })) })
    const wrapper = mountPane(proxy)

    await wrapper.get(VALIDATION_START).setValue('2025-10-01T00:00')
    await fillLegalWalkForward(wrapper)
    await wrapper.get(METRIC).setValue('maximumDrawdown')
    await submit(wrapper)

    const request = vi.mocked(proxy.submitBacktest).mock.calls[0]![0]
    expect(request.walkForwardValidation?.tuningStretchDays).toBe(180)
    expect(request.walkForwardValidation?.validationStretchDays).toBe(30)
    expect(request.walkForwardValidation?.selectionMetric).toBe('maximumDrawdown')
    expect(request.validationStartTime).toBeNull()
    expect(wrapper.get('[data-testid="backtest-submitted-alert"]').text()).toContain('已送出，輪次 #88')
  })

  it('打開滾動驗證後拿掉最後一軸：滾動驗證跟著關掉，送出的請求沒有它', async () => {
    const proxy = buildBacktestProxy()
    const wrapper = mountPane(proxy)

    await fillLegalWalkForward(wrapper)
    await wrapper.get('[data-testid="parameter-sweep-remove-axis-button"]').trigger('click')
    await submit(wrapper)
    expect(vi.mocked(proxy.submitBacktest).mock.calls[0]![0].walkForwardValidation).toBeNull()

    await addFourCellAxis(wrapper)
    expect((wrapper.get(TOGGLE).element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.find(TUNING).exists()).toBe(false)
  })

  it('交易服務的拒絕原話顯示在表單上', async () => {
    const wrapper = mountPane(buildBacktestProxy({
      submitBacktest: vi.fn().mockRejectedValue(new BackendRequestRejectedError(
        'walk-forward validation invalid: 試算最多 100 次（窗格數 × 每次掃描的格數），這次是 125 次（5 個窗格 × 25 格）',
        { status: 400 })),
    }))

    await fillLegalWalkForward(wrapper)
    await submit(wrapper)

    expect(wrapper.get('[data-testid="backtest-request-rejected-alert"]').text())
      .toContain('試算最多 100 次（窗格數 × 每次掃描的格數），這次是 125 次（5 個窗格 × 25 格）')
  })

  it('藏起來的驗證起點填了期間之外的時刻：不擋下滾動驗證的送出', async () => {
    const proxy = buildBacktestProxy()
    const wrapper = mountPane(proxy)

    await wrapper.get(VALIDATION_START).setValue('2026-06-01T00:00')
    await fillLegalWalkForward(wrapper)
    await submit(wrapper)

    expect(proxy.submitBacktest).toHaveBeenCalledOnce()
  })

  it('送出後「我的回測」最上面多一筆，標明是滾動驗證', async () => {
    const wrapper = mountPane(buildBacktestProxy({
      submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun({
        id: 88,
        parameterSweep: new BacktestRunParameterSweep(
          [new ParameterSweepAxis('stopLossPercentage', '', '', ['1', '2', '3', '4'])], 4),
        walkForwardValidation: sixWindowRunWalkForwardValidation(null, null),
      })),
    }))

    await fillLegalWalkForward(wrapper)
    await submit(wrapper)

    expect(wrapper.text()).toContain('滾動驗證 · 6 個窗格 · BTCUSDT')
  })
})
