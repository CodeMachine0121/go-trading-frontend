import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import StrategyScriptBacktestPane from '~/components/organisms/StrategyScriptBacktestPane.vue'
import TradingStrategyBacktestPane from '~/components/organisms/TradingStrategyBacktestPane.vue'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { AggregationIntervalDomain } from '~/domain/models/domains/aggregation-interval-domain'
import type { BacktestField } from '~/domain/errors/backtest-field-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'
import { TradingSymbolApplication } from '~/application/trading-symbol-application'
import { TradingSymbolService } from '~/domain/service/trading-symbol-service'
import { buildContractTradingSymbol, buildContractTradingSymbolProxy } from '../../fixtures/contract-proxies'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildBacktestRun, buildBacktestRunProxy } from '../../fixtures/backtest-run'

function buildProxy(): IBacktestProxy {
  return {
    submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
  }
}

function sharedProps(proxy: IBacktestProxy, replaysOnContractAccount: boolean) {
  return {
    backtestApplication: new BacktestApplication(new BacktestService(proxy, buildBacktestRunProxy())),
    tradingSymbolApplication: replaysOnContractAccount
      ? new TradingSymbolApplication(new TradingSymbolService(
          { findTradingSymbols: vi.fn().mockResolvedValue([]) },
          buildContractTradingSymbolProxy([buildContractTradingSymbol('BTCUSDT')])))
      : buildTradingSymbolApplication(),
    timeZone: buildTimeZone(),
    marketDataKind: replaysOnContractAccount ? 'contractKCandle' as const : 'kCandle' as const,
    replaysOnContractAccount,
  }
}

async function mountScriptPane(proxy: IBacktestProxy, replaysOnContractAccount = false) {
  const wrapper = mount(StrategyScriptBacktestPane, {
    props: {
      ...sharedProps(proxy, replaysOnContractAccount),
      aggregationIntervalOptions: [new AggregationIntervalDomain('1h').toOptionDto()],
      script: 'return indicator.Buy',
      resultType: 'signal',
      parameters: [],
      workspaceGeneration: 0,
      symbol: 'BTCUSDT',
      aggregationInterval: '1h',
    },
  })
  await flushPromises()

  return wrapper
}

async function mountStrategyPane(proxy: IBacktestProxy, replaysOnContractAccount = false) {
  const wrapper = mount(TradingStrategyBacktestPane, {
    props: { ...sharedProps(proxy, replaysOnContractAccount), tradingStrategyId: 7, savedGeneration: 0 },
  })
  await flushPromises()

  return wrapper
}

type Pane = Awaited<ReturnType<typeof mountScriptPane>> | Awaited<ReturnType<typeof mountStrategyPane>>

type MountPane = (proxy: IBacktestProxy, replaysOnContractAccount?: boolean) => Promise<Pane>

const PANES = [
  ['重演一支腳本', mountScriptPane as MountPane, 'submitBacktest', 'submitContractBacktest'],
  ['重演一份交易策略', mountStrategyPane as MountPane, 'submitTradingStrategyBacktest', 'submitContractTradingStrategyBacktest'],
] as const

/** 只有單一倉位才問的那幾格。 */
const SINGLE_POSITION_CONTROLS = [
  'backtest-initial-capital-input',
  'backtest-position-sizing-mode-select',
  'backtest-stop-loss-percentage-input',
  'backtest-take-profit-percentage-input',
  'backtest-exit-cost-percentage-input',
  'backtest-validation-start-time-input',
  'backtest-trading-mode-note',
  'parameter-sweep-fields',
]

function control(wrapper: Pane, testId: string) {
  return wrapper.find(`[data-testid="${testId}"]`)
}

function valueOf(wrapper: Pane, testId: string): string {
  return (control(wrapper, testId).element as HTMLInputElement).value
}

/** 這一格的整塊文字：名字、控制項與留在旁邊的說明。 */
function fieldTextOf(wrapper: Pane, testId: string): string {
  return control(wrapper, testId).element.closest('.form-field')?.textContent ?? ''
}

async function chooseMode(wrapper: Pane, mode: string) {
  await control(wrapper, 'backtest-execution-mode-select').setValue(mode)
}

async function submit(wrapper: Pane) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe.each(PANES)('%s的執行模式', (_, mountPane, submission, contractSubmission) => {
  it('一打開是單一倉位，原本的每一格都在，沒有定期定額的設定', async () => {
    const wrapper = await mountPane(buildProxy())

    expect(valueOf(wrapper, 'backtest-execution-mode-select')).toBe('singlePosition')
    expect(SINGLE_POSITION_CONTROLS.filter(testId => !control(wrapper, testId).exists())).toEqual([])
    expect(control(wrapper, 'dca-accumulation-fields').exists()).toBe(false)
    expect(valueOf(wrapper, 'backtest-fill-timing-select')).toBe('close')
  })

  it('選定期定額累積時換成它自己的設定，預設都填好', async () => {
    const wrapper = await mountPane(buildProxy())
    await chooseMode(wrapper, 'dcaAccumulation')

    expect(valueOf(wrapper, 'dca-deposit-amount-input')).toBe('10000')
    expect(valueOf(wrapper, 'dca-deposit-interval-select')).toBe('monthly')
    expect(valueOf(wrapper, 'dca-order-sizing-mode-select')).toBe('fixedAmount')
    expect(valueOf(wrapper, 'dca-order-sizing-value-input')).toBe('5000')
    expect(valueOf(wrapper, 'dca-force-deploy-days-input')).toBe('')
    expect((wrapper.get('[data-testid="dca-scale-in-toggle"] input').element as HTMLInputElement).checked).toBe(true)
    expect(fieldTextOf(wrapper, 'backtest-execution-mode-select')).toContain('從頭到尾不賣')
    expect(control(wrapper, 'dca-accumulation-note').text()).toContain('第一個交易日')
    expect(valueOf(wrapper, 'backtest-fill-timing-select')).toBe('nextOpen')

    expect(SINGLE_POSITION_CONTROLS.filter(testId => control(wrapper, testId).exists())).toEqual([])
    expect(control(wrapper, 'backtest-entry-cost-percentage-input').exists()).toBe(true)
    expect(control(wrapper, 'backtest-slippage-input').exists()).toBe(true)
  })

  it('切過去再切回來，填過的字都還在', async () => {
    const wrapper = await mountPane(buildProxy())
    await control(wrapper, 'backtest-initial-capital-input').setValue('50000')
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, 'dca-deposit-amount-input').setValue('3000')
    await chooseMode(wrapper, 'singlePosition')

    expect(valueOf(wrapper, 'backtest-initial-capital-input')).toBe('50000')

    await chooseMode(wrapper, 'dcaAccumulation')
    expect(valueOf(wrapper, 'dca-deposit-amount-input')).toBe('3000')
  })

  it('照使用者填的每一格送出', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, 'dca-deposit-amount-input').setValue('8000')
    await control(wrapper, 'dca-deposit-interval-select').setValue('weekly')
    await control(wrapper, 'dca-order-sizing-value-input').setValue('2000')
    await control(wrapper, 'dca-force-deploy-days-input').setValue('2')
    await wrapper.get('[data-testid="dca-scale-in-toggle"] input').setValue(false)
    await submit(wrapper)

    const plan = vi.mocked(proxy[submission]).mock.calls[0]![0].execution.dcaPlan
    expect(plan?.depositAmount.toString()).toBe('8000')
    expect(plan?.depositInterval).toBe('weekly')
    expect(plan?.orderSizingValue?.toString()).toBe('2000')
    expect(plan?.forceDeployDaysBeforeEnd).toBe(2)
    expect(plan?.allowsScaleIn).toBe(false)
    expect(control(wrapper, 'backtest-submitted-alert').exists()).toBe(true)
  })

  it('剩餘預算的一半不問金額，也送得出去', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, 'dca-order-sizing-mode-select').setValue('halfRemainingBudget')

    expect(control(wrapper, 'dca-order-sizing-value-input').exists()).toBe(false)
    await submit(wrapper)
    expect(vi.mocked(proxy[submission]).mock.calls[0]![0].execution.dcaPlan?.orderSizingValue).toBeNull()
  })

  it('藏起來的掃描與滾動驗證不擋送出、不停用進場成本率，切回來還在', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await control(wrapper, 'backtest-stop-loss-percentage-input').setValue('-5')
    await control(wrapper, 'parameter-sweep-add-axis-button').trigger('click')
    await control(wrapper, 'parameter-sweep-field-select').setValue('entryCostPercentage')
    await wrapper.get('[data-testid="walk-forward-validation-toggle"] input').setValue(true)
    // 調參段比整段期間還長：一個窗格都放不下，單一倉位時送不出去。
    await control(wrapper, 'walk-forward-tuning-stretch-days-input').setValue('900')
    await control(wrapper, 'walk-forward-validation-stretch-days-input').setValue('900')
    expect(control(wrapper, 'run-backtest-button').attributes('disabled')).toBeDefined()

    await chooseMode(wrapper, 'dcaAccumulation')
    expect(control(wrapper, 'run-backtest-button').attributes('disabled')).toBeUndefined()
    expect(control(wrapper, 'run-backtest-button').text()).toBe('執行回測')
    expect(control(wrapper, 'backtest-entry-cost-percentage-input').attributes('disabled')).toBeUndefined()

    await control(wrapper, 'backtest-entry-cost-percentage-input').setValue('0.0855')
    await submit(wrapper)
    const requestDomain = vi.mocked(proxy[submission]).mock.calls[0]![0]
    expect(requestDomain.parameterSweep).toBeNull()
    expect(requestDomain.entryCostPercentage.toString()).toBe('0.0855')

    await chooseMode(wrapper, 'singlePosition')
    expect(valueOf(wrapper, 'walk-forward-tuning-stretch-days-input')).toBe('900')
  })

  it.each([
    ['投入金額', 'dca-deposit-amount-input', '0', '大於零'],
    ['每次買入金額', 'dca-order-sizing-value-input', '', '大於零'],
    ['強制買入天數', 'dca-force-deploy-days-input', '1.5', '零或更大的整數'],
  ])('%s填錯時不送出，說明留在那一格旁邊', async (_name, testId, value, reason) => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, testId).setValue(value)
    await submit(wrapper)

    expect(proxy[submission]).not.toHaveBeenCalled()
    expect(fieldTextOf(wrapper, testId)).toContain(reason)
  })

  it.each<[BacktestField, string, string]>([
    ['executionMode', 'fixedAmount', 'backtest-execution-mode-select'],
    ['depositAmount', 'fixedAmount', 'dca-deposit-amount-input'],
    ['forceDeployDaysBeforeEnd', 'fixedAmount', 'dca-force-deploy-days-input'],
    ['orderSizingValue', 'fixedAmount', 'dca-order-sizing-value-input'],
    // 不問金額時金額那一格不在，這句話改標在買法選單下面。
    ['orderSizingValue', 'halfRemainingBudget', 'dca-order-sizing-mode-select'],
  ])('交易服務拒絕 %s（每次買 %s）時，那句話標在 %s 旁邊', async (field, orderSizingMode, testId) => {
    const proxy = buildProxy()
    vi.mocked(proxy[submission]).mockRejectedValue(new BacktestFieldError(field, new UntranslatedTextVo('交易服務說不行')))
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, 'dca-order-sizing-mode-select').setValue(orderSizingMode)
    await submit(wrapper)

    expect(fieldTextOf(wrapper, testId)).toContain('交易服務說不行')
    expect(wrapper.text().split('交易服務說不行')).toHaveLength(2)
  })

  it('規則說明跟著執行模式換', async () => {
    const wrapper = await mountPane(buildProxy())
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, 'backtest-rule-guide-button').trigger('click')

    expect(document.body.textContent + wrapper.text()).toContain('投入的錢不算獲利')
    wrapper.unmount()
  })

  it('合約帳戶上的重演沒有執行模式，送出的也不帶', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy, true)

    expect(control(wrapper, 'backtest-execution-mode-select').exists()).toBe(false)
    expect(control(wrapper, 'dca-accumulation-fields').exists()).toBe(false)
    expect(control(wrapper, 'backtest-contract-account-note').exists()).toBe(true)

    await control(wrapper, 'contract-symbol-select').setValue('BTCUSDT')
    await submit(wrapper)
    expect(vi.mocked(proxy[contractSubmission]).mock.calls[0]![0].execution.dcaPlan).toBeNull()
  })

  it('瀏覽器自己的檢查不擋：填小數的費率由我們說對不對', async () => {
    expect((await mountPane(buildProxy())).get('form').attributes('novalidate')).toBeDefined()
  })
})
