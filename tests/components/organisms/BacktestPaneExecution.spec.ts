import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StrategyScriptBacktestPane from '~/components/organisms/StrategyScriptBacktestPane.vue'
import TradingStrategyBacktestPane from '~/components/organisms/TradingStrategyBacktestPane.vue'
import type { IBacktestProxy } from '~/domain/interface/i-backtest-proxy'
import { BacktestApplication } from '~/application/backtest-application'
import { BacktestService } from '~/domain/service/backtest-service'
import { AggregationIntervalDomain } from '~/domain/models/domains/aggregation-interval-domain'
import type { BacktestField } from '~/domain/errors/backtest-field-error'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'
import type { TradingSymbol } from '~/domain/models/entities/trading-symbol'
import { TradingSymbolApplication } from '~/application/trading-symbol-application'
import { TradingSymbolService } from '~/domain/service/trading-symbol-service'
import { buildContractTradingSymbol, buildContractTradingSymbolProxy } from '../../fixtures/contract-proxies'
import { buildTradingSymbol } from '../../fixtures/trading-symbol-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildBacktestRun, buildBacktestRunProxy } from '../../fixtures/backtest-run'
import { BackendServerError } from '~/domain/errors/backend-server-error'
import { BacktestRunPage } from '~/domain/models/entities/backtest-run-page'

// 掛進文件裡，按鍵才會像瀏覽器那樣先檢查每一格、再送出表單。
enableAutoUnmount(afterEach)

function buildProxy(): IBacktestProxy {
  return {
    submitBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
    submitContractTradingStrategyBacktest: vi.fn().mockResolvedValue(buildBacktestRun()),
  }
}

function sharedProps(
  proxy: IBacktestProxy, replaysOnContractAccount: boolean, tradingSymbols?: readonly TradingSymbol[],
) {
  return {
    backtestApplication: new BacktestApplication(new BacktestService(proxy, buildBacktestRunProxy({
      listRuns: vi.fn().mockResolvedValue(new BacktestRunPage([buildBacktestRun({ id: 39 })], 1)),
    }))),
    tradingSymbolApplication: replaysOnContractAccount
      ? new TradingSymbolApplication(new TradingSymbolService(
          { findTradingSymbols: vi.fn().mockResolvedValue([]) },
          buildContractTradingSymbolProxy([buildContractTradingSymbol('BTCUSDT')])))
      : new TradingSymbolApplication(new TradingSymbolService(
          { findTradingSymbols: vi.fn().mockResolvedValue(tradingSymbols ?? [buildTradingSymbol('BTCUSDT')]) },
          buildContractTradingSymbolProxy())),
    timeZone: buildTimeZone(),
    marketDataKind: replaysOnContractAccount ? 'contractKCandle' as const : 'kCandle' as const,
    replaysOnContractAccount,
  }
}

async function mountScriptPane(
  proxy: IBacktestProxy, replaysOnContractAccount = false, tradingSymbols?: readonly TradingSymbol[],
) {
  const wrapper = mount(StrategyScriptBacktestPane, {
    attachTo: document.body,
    props: {
      ...sharedProps(proxy, replaysOnContractAccount, tradingSymbols),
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

async function mountStrategyPane(
  proxy: IBacktestProxy, replaysOnContractAccount = false, tradingSymbols?: readonly TradingSymbol[],
) {
  const wrapper = mount(TradingStrategyBacktestPane, {
    attachTo: document.body,
    props: { ...sharedProps(proxy, replaysOnContractAccount, tradingSymbols), tradingStrategyId: 7, savedGeneration: 0 },
  })
  await flushPromises()

  return wrapper
}

type Pane = Awaited<ReturnType<typeof mountScriptPane>> | Awaited<ReturnType<typeof mountStrategyPane>>

type MountPane = (
  proxy: IBacktestProxy, replaysOnContractAccount?: boolean, tradingSymbols?: readonly TradingSymbol[],
) => Promise<Pane>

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

/** 按下執行回測——瀏覽器自己的檢查因此也算在內。 */
async function submit(wrapper: Pane) {
  await control(wrapper, 'run-backtest-button').trigger('click')
  await flushPromises()
}

/**
 * 打了一段不成數字的字（例如 `5e`）。瀏覽器這時交出來的值是空的，檢查則說這一格不合格——
 * happy-dom 不會這樣做，所以在這一格上照瀏覽器的樣子補上。回傳的函式把它改回打得對的數字。
 */
async function typeMalformedNumber(wrapper: Pane, testId: string) {
  const { element } = control(wrapper, testId)
  Object.defineProperty(element, 'value', { configurable: true, get: () => '', set: () => {} })
  Object.defineProperty(element, 'checkValidity', { configurable: true, value: () => false })
  await control(wrapper, testId).trigger('input')

  return async (corrected: string) => {
    Reflect.deleteProperty(element, 'value')
    Reflect.deleteProperty(element, 'checkValidity')
    await control(wrapper, testId).setValue(corrected)
  }
}

/** 送出成功之後看得到的兩件事：那一句「已送出」，與排在最上面的那一筆。 */
function expectSubmittedRunOnTop(wrapper: Pane) {
  expect(control(wrapper, 'backtest-submitted-alert').text()).toContain('已送出，輪次 #40')
  const rows = wrapper.findAll('[data-testid="backtest-run-row"]')
  expect(rows.map(row => /#\d+/.exec(row.text())?.[0])).toEqual(['#40', '#39'])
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
    expectSubmittedRunOnTop(wrapper)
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

  it.each([
    ['現貨的停損', false, 'singlePosition', 'backtest-stop-loss-percentage-input'],
    ['現貨的停利', false, 'singlePosition', 'backtest-take-profit-percentage-input'],
    ['現貨的進場成本率', false, 'singlePosition', 'backtest-entry-cost-percentage-input'],
    ['現貨的出場成本率', false, 'singlePosition', 'backtest-exit-cost-percentage-input'],
    ['現貨的滑點', false, 'singlePosition', 'backtest-slippage-input'],
    ['定期定額的強制買入天數', false, 'dcaAccumulation', 'dca-force-deploy-days-input'],
    ['合約的槓桿', true, 'singlePosition', 'backtest-leverage-input'],
    ['合約的停損', true, 'singlePosition', 'backtest-stop-loss-percentage-input'],
    ['合約的滑點', true, 'singlePosition', 'backtest-slippage-input'],
  ])('%s打了不成數字的字就送不出去，不會當成沒填；改對了才送', async (_name, onContract, mode, testId) => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy, onContract)
    await control(wrapper, onContract ? 'contract-symbol-select' : 'symbol-select').setValue('BTCUSDT')
    if (!onContract) {
      await chooseMode(wrapper, mode)
    }
    const correct = await typeMalformedNumber(wrapper, testId)
    await submit(wrapper)
    const sent = vi.mocked(proxy[onContract ? contractSubmission : submission])
    expect(sent).not.toHaveBeenCalled()

    await correct('3')
    await submit(wrapper)
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('伺服器出錯後按重試，也擋得下不成數字的字', async () => {
    const proxy = buildProxy()
    vi.mocked(proxy[submission]).mockRejectedValueOnce(new BackendServerError('內部錯誤'))
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await submit(wrapper)
    const retry = wrapper.get('[data-testid="backtest-server-error-alert"] button')

    const correct = await typeMalformedNumber(wrapper, 'backtest-stop-loss-percentage-input')
    await retry.trigger('click')
    await flushPromises()
    expect(proxy[submission]).toHaveBeenCalledTimes(1)

    await correct('3')
    await retry.trigger('click')
    await flushPromises()
    expect(proxy[submission]).toHaveBeenCalledTimes(2)
  })

  it('每一格收小數的都收得下小數', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await control(wrapper, 'backtest-initial-capital-input').setValue('10000.5')
    await control(wrapper, 'backtest-position-sizing-mode-select').setValue('percentage')
    await control(wrapper, 'backtest-position-sizing-value-input').setValue('33.33')
    await control(wrapper, 'backtest-stop-loss-percentage-input').setValue('1.5')
    await control(wrapper, 'backtest-take-profit-percentage-input').setValue('2.5')
    await control(wrapper, 'backtest-exit-cost-percentage-input').setValue('0.3855')
    await control(wrapper, 'backtest-slippage-input').setValue('0.05')
    await control(wrapper, 'parameter-sweep-add-axis-button').trigger('click')
    await control(wrapper, 'parameter-sweep-field-select').setValue('entryCostPercentage')
    await control(wrapper, 'parameter-sweep-from-input').setValue('0.05')
    await control(wrapper, 'parameter-sweep-to-input').setValue('0.15')
    await control(wrapper, 'parameter-sweep-step-input').setValue('0.05')
    await submit(wrapper)

    const sent = vi.mocked(proxy[submission]).mock.calls[0]![0]
    expect([
      sent.initialCapital, sent.stopLossPercentage, sent.takeProfitPercentage,
      sent.exitCostPercentage, sent.slippagePercentage,
    ].map(String)).toEqual(['10000.5', '1.5', '2.5', '0.3855', '0.05'])
    expect(sent.parameterSweep).not.toBeNull()
  })

  it('定期定額的金額與合約的槓桿也收小數', async () => {
    const proxy = buildProxy()
    const spot = await mountPane(proxy)
    await control(spot, 'symbol-select').setValue('BTCUSDT')
    await chooseMode(spot, 'dcaAccumulation')
    await control(spot, 'dca-deposit-amount-input').setValue('300.5')
    await control(spot, 'dca-order-sizing-value-input').setValue('100.25')
    await submit(spot)
    const plan = vi.mocked(proxy[submission]).mock.calls[0]![0].execution.dcaPlan
    expect([plan?.depositAmount, plan?.orderSizingValue].map(String)).toEqual(['300.5', '100.25'])

    const contract = await mountPane(proxy, true)
    await control(contract, 'contract-symbol-select').setValue('BTCUSDT')
    await control(contract, 'backtest-leverage-input').setValue('1.5')
    await submit(contract)
    expect(proxy[contractSubmission]).toHaveBeenCalledTimes(1)
  })
})

const TAIWAN_STOCKS = ['0050', '2330', '2454', '2317', '2308', '2881', '2882', '2303', '2412', '3711', '0056']
const TRADING_SYMBOLS = [
  ...TAIWAN_STOCKS.map(symbol => buildTradingSymbol(symbol, { market: 'taiwanStock' })),
  buildTradingSymbol('BTCUSDT'),
]

async function openPortfolio(wrapper: Pane, enabled = true) {
  await wrapper.get('[data-testid="backtest-portfolio-toggle"] input').setValue(enabled)
  await flushPromises()
}

async function addSymbol(wrapper: Pane, symbol: string, weight = '') {
  await control(wrapper, 'symbol-select').setValue(symbol)
  await control(wrapper, 'portfolio-add-symbol-button').trigger('click')
  if (weight !== '') {
    await wrapper.get(`[aria-label="${symbol} 的權重"]`).setValue(weight)
  }
}

function weightsOf(wrapper: Pane): string[] {
  return wrapper.findAll('[data-testid="portfolio-weight-input"]').map(input => (input.element as HTMLInputElement).value)
}

describe.each(PANES)('%s的投資組合', (_, mountPane, submission, contractSubmission) => {
  async function mountPortfolio(proxy: IBacktestProxy = buildProxy()) {
    const wrapper = await mountPane(proxy, false, TRADING_SYMBOLS)
    await openPortfolio(wrapper)

    return wrapper
  }

  it('一打開是關著的，只問一個標的', async () => {
    const wrapper = await mountPane(buildProxy(), false, TRADING_SYMBOLS)

    expect((wrapper.get('[data-testid="backtest-portfolio-toggle"] input').element as HTMLInputElement).checked).toBe(false)
    expect(control(wrapper, 'backtest-portfolio-fields').exists()).toBe(false)
    expect(control(wrapper, 'symbol-select').exists()).toBe(true)
  })

  it('三個標的與各自的權重，送出成一筆', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPortfolio(proxy)
    await addSymbol(wrapper, '0050', '50')
    await addSymbol(wrapper, '2330', '30')
    await addSymbol(wrapper, '2454', '20')
    expect(control(wrapper, 'portfolio-total-weight').text()).toBe('合計 100%')
    await submit(wrapper)

    expect(proxy[submission]).toHaveBeenCalledTimes(1)
    const { portfolio } = vi.mocked(proxy[submission]).mock.calls[0]![0].execution
    expect(portfolio?.symbols).toEqual(['0050', '2330', '2454'])
    expect(portfolio?.weights.map(String)).toEqual(['0.5', '0.3', '0.2'])
    expectSubmittedRunOnTop(wrapper)
  })

  it('挑要加進來的標的，不會換掉單一標的那一格', async () => {
    const wrapper = await mountPane(buildProxy(), false, TRADING_SYMBOLS)
    await control(wrapper, 'symbol-select').setValue('BTCUSDT')
    await openPortfolio(wrapper)
    await addSymbol(wrapper, '0050')
    await addSymbol(wrapper, '2330')
    await openPortfolio(wrapper, false)

    expect(valueOf(wrapper, 'symbol-select')).toBe('BTCUSDT')
  })

  it('平均分配三個標的：各 33.33%，合計 99.99%，送得出去', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPortfolio(proxy)
    for (const symbol of ['0050', '2330', '2454']) {
      await addSymbol(wrapper, symbol)
    }
    await control(wrapper, 'portfolio-split-equally-button').trigger('click')

    expect(weightsOf(wrapper)).toEqual(['33.33', '33.33', '33.33'])
    expect(control(wrapper, 'portfolio-total-weight').text()).toBe('合計 99.99%')
    await submit(wrapper)
    expect(proxy[submission]).toHaveBeenCalledTimes(1)
  })

  it('單一倉位的投資組合沒有驗證起點與參數掃描，本金與押多少還在，並說金額是整個投資組合的', async () => {
    const wrapper = await mountPortfolio()

    expect(control(wrapper, 'backtest-validation-start-time-input').exists()).toBe(false)
    expect(control(wrapper, 'parameter-sweep-fields').exists()).toBe(false)
    expect(control(wrapper, 'backtest-initial-capital-input').exists()).toBe(true)
    expect(control(wrapper, 'backtest-position-sizing-mode-select').exists()).toBe(true)
    expect(control(wrapper, 'portfolio-amounts-note').text()).toContain('整個投資組合')
  })

  it('加過的不能再加；移除之後又可以', async () => {
    const wrapper = await mountPortfolio()
    await addSymbol(wrapper, '2330', '40')
    expect(control(wrapper, 'portfolio-add-symbol-button').attributes('disabled')).toBeDefined()
    await addSymbol(wrapper, '0050', '60')
    await wrapper.get('[aria-label="移除 2330"]').trigger('click')

    expect(weightsOf(wrapper)).toEqual(['60'])
    await control(wrapper, 'symbol-select').setValue('2330')
    expect(control(wrapper, 'portfolio-add-symbol-button').attributes('disabled')).toBeUndefined()
  })

  it('加滿十個之後不能再加', async () => {
    const wrapper = await mountPortfolio()
    for (const symbol of TAIWAN_STOCKS.slice(0, 10)) {
      await addSymbol(wrapper, symbol)
    }
    await control(wrapper, 'symbol-select').setValue(TAIWAN_STOCKS[10])

    expect(weightsOf(wrapper)).toHaveLength(10)
    expect(control(wrapper, 'portfolio-add-symbol-button').attributes('disabled')).toBeDefined()
  })

  it('關掉再打開、換執行模式，挑過的標的與權重都還在', async () => {
    const wrapper = await mountPortfolio()
    await addSymbol(wrapper, '0050', '70')
    await openPortfolio(wrapper, false)
    await chooseMode(wrapper, 'dcaAccumulation')
    await control(wrapper, 'dca-deposit-amount-input').setValue('3000')
    await openPortfolio(wrapper)

    expect(weightsOf(wrapper)).toEqual(['70'])
    expect(valueOf(wrapper, 'dca-deposit-amount-input')).toBe('3000')
  })

  it.each([
    ['一個標的都沒有', [], 'symbol-select', '請至少加入一個標的'],
    ['跨兩個市場', [['0050', '50'], ['BTCUSDT', '50']], 'symbol-select', '同一個市場'],
    ['2330 沒填權重', [['0050', '100'], ['2330', '']], 'portfolio-weight-input', '2330 的權重必須大於零'],
    ['合計差太多', [['0050', '99.89']], 'portfolio-weight-input', '合計是 99.89%'],
  ])('%s時不送出，說明留在旁邊', async (_name, holdings, testId, reason) => {
    const proxy = buildProxy()
    const wrapper = await mountPortfolio(proxy)
    for (const [symbol, weight] of holdings) {
      await addSymbol(wrapper, symbol!, weight)
    }
    await submit(wrapper)

    expect(proxy[submission]).not.toHaveBeenCalled()
    expect(fieldTextOf(wrapper, testId)).toContain(reason)
  })

  it.each<[BacktestField, string]>([
    ['portfolioWeights', 'portfolio-weight-input'],
    ['portfolioSymbols', 'symbol-select'],
    // 交易策略的信號來源對不起來時指的是交易標的那一格，而它藏起來了。
    ['symbol', 'symbol-select'],
  ])('交易服務拒絕 %s 時，那句話標在 %s 旁邊', async (field, testId) => {
    const proxy = buildProxy()
    vi.mocked(proxy[submission]).mockRejectedValue(new BacktestFieldError(field, new UntranslatedTextVo('交易服務說不行')))
    const wrapper = await mountPortfolio(proxy)
    await addSymbol(wrapper, '0050', '100')
    await submit(wrapper)

    expect(fieldTextOf(wrapper, testId)).toContain('交易服務說不行')
    expect(wrapper.text().split('交易服務說不行')).toHaveLength(2)
  })

  it.each(['singlePosition', 'dcaAccumulation'])('英文畫面上，%s的投資組合表單一個中文字都沒有', async (mode) => {
    const wrapper = await mountPortfolio()
    await addSymbol(wrapper, '0050', '99')
    await chooseMode(wrapper, mode)
    wrapper.vm.$i18n.locale = 'en'
    await flushPromises()

    const formText = control(wrapper, 'backtest-portfolio-fields').element.parentElement?.textContent
    expect(formText).toContain('Split equally')
    expect(formText).not.toMatch(/[\u4e00-\u9fff]/)
  })

  it('合約帳戶上的重演沒有投資組合', async () => {
    const proxy = buildProxy()
    const wrapper = await mountPane(proxy, true)
    expect(control(wrapper, 'backtest-portfolio-toggle').exists()).toBe(false)

    await control(wrapper, 'contract-symbol-select').setValue('BTCUSDT')
    await submit(wrapper)
    expect(vi.mocked(proxy[contractSubmission]).mock.calls[0]![0].execution.portfolio).toBeNull()
  })
})
