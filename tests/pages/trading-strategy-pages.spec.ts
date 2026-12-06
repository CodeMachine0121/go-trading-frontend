import { SignalSourceChoicesDto } from '~/domain/models/dto/signal-source-choices-dto'
import { SignalSourceChoicesByKindDto } from '~/domain/models/dto/signal-source-choices-by-kind-dto'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import TradingStrategyListPage from '~/pages/trading-strategies/index.vue'
import TradingStrategyPage from '~/pages/trading-strategies/[id].vue'
import { AvailableStrategyScriptsDto } from '~/domain/models/dto/available-strategy-scripts-dto'
import { onADesktop } from '../fixtures/layout-density'
import { buildTimeZone } from '../fixtures/time-zone'
import { createDisplayLanguageI18n } from '~/locales/create-display-language-i18n'

// 頁面只做接線。這裡看三件事：標題說的是「交易策略」、網址上那一段讀成改哪一份
// （`new` 是新拼一份），以及回測那一側拿到的識別碼——還沒存過的那一份是沒有的。
const pageState = vi.hoisted(() => ({
  declaredMeta: [] as { layout?: string, consoleTitleKey?: string }[],
  routeId: 'new',
  getTradingStrategy: vi.fn(),
  // 這一頁向路由登記的離開守衛。記下來，才問得到「要離開時它說了什麼」。
  leaveGuards: [] as (() => boolean)[],
}))

mockNuxtImport('definePageMeta', () => (meta: { layout?: string, consoleTitleKey?: string }) => {
  pageState.declaredMeta.push(meta)
})
mockNuxtImport('useRoute', () => () => ({ params: { id: pageState.routeId } }))
mockNuxtImport('useNuxtApp', () => () => ({
  $tradingStrategyApplication: {
    getTradingStrategy: pageState.getTradingStrategy,
    listMarketDataKindOptions: () => [],
    listContractTradingModeOptions: () => [],
  },
  $strategyScriptApplication: {
    listAvailableStrategyScripts: vi.fn().mockResolvedValue(new AvailableStrategyScriptsDto([], [])),
    listAllSignalSourceChoices: vi.fn().mockResolvedValue(new SignalSourceChoicesByKindDto(
      new SignalSourceChoicesDto([], {}, 'noStrategyScripts'),
      new SignalSourceChoicesDto([], {}, 'noStrategyScripts'),
    )),
  },
  $backtestApplication: {},
  $tradingSymbolApplication: {},
}))
mockNuxtImport('useSelectedTimeZone', () => () => ({ selectedTimeZone: buildTimeZone('UTC') }))
mockNuxtImport('useLayoutDensity', () => () => ({ layoutDensity: ref(onADesktop()) }))
mockNuxtImport('onBeforeRouteLeave', () => (guard: () => boolean) => {
  pageState.leaveGuards.push(guard)
})
mockNuxtImport('useConsoleAnnouncement', () => () => ({ announcement: ref(null), announce: () => {} }))

const STUBS = {
  TradingStrategyListPanel: { template: '<p data-testid="list" />' },
  TradingStrategyWorkbench: {
    emits: ['dirty-change'],
    template: '<p data-testid="workbench"><button data-testid="workbench-edit" @click="$emit(\'dirty-change\', true)" /></p>',
  },
  TradingStrategyBacktestPane: {
    props: ['tradingStrategyId', 'active'],
    template: '<p data-testid="backtest-id" :data-active="String(active)">{{ tradingStrategyId === null ? "none" : tradingStrategyId }}</p>',
  },
}

describe('交易策略的兩個畫面', () => {
  // 頁面宣告的是語言目錄的鍵，版型才照目前的語言把它說成字。
  const { global: translation } = createDisplayLanguageI18n()

  it.each([
    { traditionalChineseTitle: '交易策略', englishTitle: 'Trading strategies' },
  ])('清單那一頁的標題是「$traditionalChineseTitle」，英文是「$englishTitle」', ({ traditionalChineseTitle, englishTitle }) => {
    pageState.declaredMeta.length = 0
    mount(TradingStrategyListPage, { global: { stubs: STUBS } })

    const [meta] = pageState.declaredMeta
    expect(pageState.declaredMeta).toHaveLength(1)
    expect(meta?.layout).toBe('console')
    expect(translation.t(meta?.consoleTitleKey ?? '', {}, { locale: 'zh-TW' })).toBe(traditionalChineseTitle)
    expect(translation.t(meta?.consoleTitleKey ?? '', {}, { locale: 'en' })).toBe(englishTitle)
  })

  it.each([
    { name: '「new」是新拼一份：不去讀任何一份，回測那一側還沒有東西可以指名', routeId: 'new', expectedId: 'none', reads: false },
    { name: '一個號碼就是改那一份', routeId: '7', expectedId: '7', reads: true },
  ])('$name；標題是「交易策略」，英文是「Trading strategy」', async ({ routeId, expectedId, reads }) => {
    pageState.declaredMeta.length = 0
    pageState.routeId = routeId
    pageState.getTradingStrategy.mockReset().mockResolvedValue(null)

    const wrapper = mount(TradingStrategyPage, { global: { stubs: STUBS } })
    await flushPromises()

    const [meta] = pageState.declaredMeta
    expect(pageState.declaredMeta).toHaveLength(1)
    expect(meta?.layout).toBe('console')
    expect(translation.t(meta?.consoleTitleKey ?? '', {}, { locale: 'zh-TW' })).toBe('交易策略')
    expect(translation.t(meta?.consoleTitleKey ?? '', {}, { locale: 'en' })).toBe('Trading strategy')
    expect(wrapper.find('[data-testid="backtest-id"]').exists()).toBe(false)
    await wrapper.get('[data-testid="tab-backtest"]').trigger('click')
    expect(wrapper.get('[data-testid="backtest-id"]').text()).toBe(expectedId)
    expect(pageState.getTradingStrategy).toHaveBeenCalledTimes(reads ? 1 : 0)
  })

  it('打開時停在拼規則不掛載回測；首次點開回測才掛載，切回後以隱藏保留狀態', async () => {
    pageState.routeId = 'new'
    const wrapper = mount(TradingStrategyPage, { global: { stubs: STUBS } })
    await flushPromises()

    expect(wrapper.get('[data-testid="workbench"]').attributes('style') ?? '').not.toContain('display: none')
    expect(wrapper.find('[data-testid="backtest-id"]').exists()).toBe(false)

    await wrapper.get('[data-testid="tab-backtest"]').trigger('click')
    expect(wrapper.get('[data-testid="backtest-id"]').attributes('style') ?? '').not.toContain('display: none')
    expect(wrapper.get('[data-testid="backtest-id"]').attributes('data-active')).toBe('true')

    await wrapper.get('[data-testid="tab-workbench"]').trigger('click')
    expect(wrapper.get('[data-testid="backtest-id"]').attributes('style')).toContain('display: none')
    expect(wrapper.get('[data-testid="backtest-id"]').attributes('data-active')).toBe('false')
  })
})

// 巢狀條件是花時間拼出來的，靜靜丟掉太貴；但什麼都沒改時每次都攔人，第三次之後就沒人讀那句話了。
describe('交易策略那一頁有沒存的改動時離開先問過', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    { name: '沒改過就直接放行，一句都不問', edited: false, answer: true, asks: false, letsThrough: true },
    { name: '改過、使用者說要離開就放行', edited: true, answer: true, asks: true, letsThrough: true },
    { name: '改過、使用者說不要就留在這一頁', edited: true, answer: false, asks: true, letsThrough: false },
  ])('$name', async ({ edited, answer, asks, letsThrough }) => {
    // 「先問過」問的是瀏覽器自己的確認框：它是這裡的最外層邊界。
    const confirm = vi.fn().mockReturnValue(answer)
    vi.stubGlobal('confirm', confirm)
    pageState.routeId = 'new'
    pageState.leaveGuards.length = 0
    const wrapper = mount(TradingStrategyPage, { global: { stubs: STUBS } })
    await flushPromises()
    if (edited) {
      await wrapper.get('[data-testid="workbench-edit"]').trigger('click')
    }

    const leaveGuard = pageState.leaveGuards.at(-1)

    expect(leaveGuard?.()).toBe(letsThrough)
    expect(confirm).toHaveBeenCalledTimes(asks ? 1 : 0)
    if (asks) {
      expect(confirm).toHaveBeenCalledWith('這一頁改過的東西還沒存，確定要離開嗎？')
    }
  })
})
