import Decimal from 'decimal.js'
import { seriesOf } from '../../fixtures/k-candle-series'
import { openIndicatorDialog, pickSymbolInSearch } from '../../fixtures/symbol-search'
import { buildChartDrawingApplication } from '../../fixtures/chart-drawing-application'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KCandleChartPanel from '~/components/organisms/KCandleChartPanel.vue'
import KCandleChart from '~/components/molecules/KCandleChart.vue'
import { KCandleChartApplication } from '~/application/k-candle-chart-application'
import { KCandleChartService } from '~/domain/service/k-candle-chart-service'
import type { IKCandleProxy } from '~/domain/interface/i-k-candle-proxy'
import type { IIndicatorCalculationProxy } from '~/domain/interface/i-indicator-calculation-proxy'
import { KCandle } from '~/domain/models/entities/k-candle'
import { IndicatorCalculation } from '~/domain/models/entities/indicator-calculation'
import { IndicatorValueVo } from '~/domain/models/vo/indicator-value-vo'
import { IndicatorScriptFailedError } from '~/domain/errors/indicator-script-failed-error'
import { IndicatorCalculationFieldError } from '~/domain/errors/indicator-calculation-field-error'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { BackendServerError } from '~/domain/errors/backend-server-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { StrategyScriptParameterDto } from '~/domain/models/dto/strategy-script-parameter-dto'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'
import { buildStrategyScriptApplication, buildStoredStrategyScript, buildAdoptedStrategyScript }
  from '../../fixtures/strategy-script-application'
import { buildChartIndicatorApplication } from '../../fixtures/chart-indicator-application'
import { buildLiveKCandleApplication } from '../../fixtures/live-k-candle-application'
import { buildTimeZone } from '../../fixtures/time-zone'
import { buildKCandleContractProxy } from '../../fixtures/contract-proxies'

// 只 mock 最外層的 proxy 介面；application、domain service 與 domain model 都是真的。
const CURRENT_TIME = new Date('2026-09-02T12:00:00.000Z')

function buildKCandle(openTime: string, closePrice: string): KCandle {
  return new KCandle(
    'BTCUSDT', new Date(openTime),
    new Decimal('100'), new Decimal('130'), new Decimal('90'), new Decimal(closePrice),
    new Decimal('1'), new Decimal('1'), new Decimal('1'), new Decimal('1'),
  )
}

function buildKCandleProxy(): IKCandleProxy {
  return {
    findKCandlesInRange: vi.fn(),
    // 最早那一根落在手上這批的開頭：拖到看得到它之前，都還離左邊很遠，不會去接上一段。
    findKCandleSeries: vi.fn().mockResolvedValue(seriesOf([
      buildKCandle('2026-07-27T00:00:00.000Z', '100'),
      buildKCandle('2026-09-02T10:00:00.000Z', '110'),
    ])),
    saveKCandle: vi.fn(),
    updateKCandle: vi.fn(),
    deleteKCandle: vi.fn(),
    catchUpSymbol: vi.fn().mockResolvedValue(0),
  }
}

function aCalculation(indicatorName = '均價') {
  return new IndicatorCalculation(
    'BTCUSDT', '5m', 1, 'float', [new IndicatorValueVo(indicatorName, [115])])
}

/**
 * 一次**沒畫滿**的計算：這一段要 119 根，走完的刻度區間只湊得出這麼多。
 *
 * 它在圖表上與畫滿的那一次**必須完全一樣**地被對待——線照畫、什麼都不說。
 */
function aShortCalculation(usedCandleCount: number, indicatorName = '均價') {
  return new IndicatorCalculation(
    'BTCUSDT', '5m', usedCandleCount, 'float',
    [new IndicatorValueVo(indicatorName, [115])], [], null, 119)
}

async function mountPanel(overrides: {
  strategyScripts?: ReturnType<typeof buildStoredStrategyScript>[]
  /** 從市集加入來的那些。它們沒有算式，而圖表照樣套得上。 */
  adopted?: ReturnType<typeof buildAdoptedStrategyScript>[]
  calculateIndicator?: IIndicatorCalculationProxy['calculateIndicator']
} = {}) {
  const strategyScripts = overrides.strategyScripts
    ?? [buildStoredStrategyScript(7, '二十根均線', { usage: 'chart', resultType: 'float' })]
  const calculateIndicator = overrides.calculateIndicator
    ?? vi.fn().mockResolvedValue(aCalculation())

  const wrapper = mount(KCandleChartPanel, {
    props: {
      kCandleChartApplication: new KCandleChartApplication(
        new KCandleChartService(buildKCandleProxy(), buildKCandleContractProxy())),
      tradingSymbolApplication: buildTradingSymbolApplication(),
      liveKCandleApplication: buildLiveKCandleApplication(),
      chartIndicatorApplication: buildChartIndicatorApplication({ calculateIndicator }),
      strategyScriptApplication: buildStrategyScriptApplication({
        listAvailableStrategyScripts: vi.fn().mockResolvedValue({
          mine: strategyScripts, adopted: overrides.adopted ?? [],
        }),
      }),
      timeZone: buildTimeZone(),
      chartDrawingApplication: buildChartDrawingApplication(),
    },
    global: { stubs: { KCandleChart: true } },
  })
  await flushPromises()
  // 指標的清單與旋鈕都在「指標與策略腳本」對話框裡。
  await openIndicatorDialog(wrapper)

  return { wrapper, calculateIndicator }
}

async function applyStrategyScript(wrapper: Awaited<ReturnType<typeof mountPanel>>['wrapper'], id: number) {
  await wrapper.get('[data-testid="chart-indicator-picker"]').setValue(String(id))
  await flushPromises()
}

/**
 * 點開某一筆的設定。線的顏色在那裡面——清單上一列只說「它是誰、畫了什麼顏色」，
 * 要改東西就點那一列。
 */
async function openSettings(
  wrapper: Awaited<ReturnType<typeof mountPanel>>['wrapper'], appliedIndicatorId: number,
) {
  await wrapper.get(`[data-testid="open-indicator-${appliedIndicatorId}"]`).trigger('click')
  await flushPromises()
}

/** 那一筆畫出來的線。找不到那一列時就是它已經不在圖上了。 */
async function linesOf(
  wrapper: Awaited<ReturnType<typeof mountPanel>>['wrapper'], appliedIndicatorId: number,
) {
  if (!wrapper.find(`[data-testid="open-indicator-${appliedIndicatorId}"]`).exists()) {
    return []
  }
  await openSettings(wrapper, appliedIndicatorId)

  return wrapper.findAll('[data-testid="indicator-line"]')
}

/**
 * 等使用者「停手」。指標重算不在顯示區間變動的當下發生——拖動一次會產生幾十個
 * 中間狀態，每一個都算等於把同一份工作做幾十遍。停下來之後才算那一次。
 */
async function settle() {
  await vi.advanceTimersByTimeAsync(400)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(CURRENT_TIME)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('圖表上的指標：挑一支套上去', () => {
  it('挑一支就立刻算，不必再按任何按鈕', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()

    await applyStrategyScript(wrapper, 7)

    expect(calculateIndicator).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(1)
    expect(await linesOf(wrapper, 1)).toHaveLength(1)
  })

  it('算的是圖上這一檔、這個彙總刻度', async () => {
    // 交易標的或刻度給錯，算出來就是另一段行情的指標，而它畫在圖上看起來完全正常。
    // 「算哪一段」則由顯示區間決定，由「什麼時候重算」那一組釘住。
    const { wrapper, calculateIndicator } = await mountPanel()

    await applyStrategyScript(wrapper, 7)

    expect(calculateIndicator).toHaveBeenCalledWith(expect.objectContaining({
      symbol: 'BTCUSDT',
      aggregationInterval: expect.objectContaining({ value: '1m' }),
    }), expect.any(AbortSignal))
  })

  it('畫出來的線交給圖表', async () => {
    const { wrapper } = await mountPanel()

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('可以同時疊兩支', async () => {
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '第一支', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '第二支', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator: vi.fn()
        .mockResolvedValueOnce(aCalculation('甲'))
        .mockResolvedValueOnce(aCalculation('乙')),
    })

    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(2)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(2)
  })

  it('已經套用的那一支仍然挑得到——同一支可以擺好幾次', async () => {
    // 這裡曾經斷言它會從可挑清單消失。**那是刻意的行為變更，不是把過濾弄丟了**：
    // 舊規則的前提是「同一支只畫得出同一條線」，而旋鈕讓那個前提不成立了——
    // 二十期與六十期是兩條不同的線，只是恰好共用同一段算法。
    const { wrapper } = await mountPanel()

    await applyStrategyScript(wrapper, 7)

    const options = wrapper.findAll('[data-testid="chart-indicator-picker"] option')
      .map(option => option.text())
    expect(options.some(option => option.includes('二十根均線'))).toBe(true)
  })

  it.each([
    { kind: 'bool', name: '是非題' },
    { kind: 'signal', name: '信號策略腳本' },
  ])('$kind 類型的策略腳本列得出來但挑不到', async ({ kind, name }) => {
    // 直接讓它消失會讓使用者以為策略腳本不見了；挑了才失敗又太晚。
    const { wrapper } = await mountPanel({
      strategyScripts: [buildStoredStrategyScript(9, name, { usage: 'chart', resultType: kind })],
    })

    const option = wrapper.findAll('[data-testid="chart-indicator-picker"] option')
      .find(node => node.text().includes(name))
    expect(option?.attributes('disabled')).toBeDefined()
    expect(option?.text()).toContain('畫不成線')
  })

  it('只列圖表用的腳本：計算用的就算畫得成線也不列', async () => {
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '圖表均線', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '計算均線', { usage: 'calculation', resultType: 'float' }),
      ],
      adopted: [
        buildAdoptedStrategyScript(20, '別人的圖表通道', { usage: 'chart', resultType: 'float' }),
        buildAdoptedStrategyScript(21, '別人的計算通道', { resultType: 'float' }),
      ],
    })

    const options = wrapper.findAll('[data-testid="chart-indicator-picker"] option').slice(1)
    expect(options.map(option => option.text())).toEqual(['圖表均線', '別人的圖表通道'])
    expect(options.every(option => option.attributes('disabled') === undefined)).toBe(true)
  })

  it('移除一支時只移除它，另一支照樣留在圖上', async () => {
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '要移除的', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '要留著的', { usage: 'chart', resultType: 'float' }),
      ],
    })
    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    await wrapper.get('[data-testid="remove-indicator-1"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="applied-indicator"]').text()).toContain('要留著的')
    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    // 留下來的是「第二筆套用」，序號 2——移除認的是那一筆，不是那一支策略腳本。
    expect(indicators.map(indicator => indicator.appliedIndicatorId)).toEqual([2])
  })

  it('只列吃 K 線的策略腳本，吃合約行情的不在現貨清單上', async () => {
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(115, '高斯濾波（現貨）', { usage: 'chart', marketDataKind: 'kCandle' }),
        buildStoredStrategyScript(116, '高斯濾波（合約）', { usage: 'chart', marketDataKind: 'contractKCandle' }),
      ],
      adopted: [buildAdoptedStrategyScript(200, '別人的合約通道', { usage: 'chart', marketDataKind: 'contractKCandle' })],
    })

    expect(wrapper.findAll('[data-testid="chart-indicator-picker"] option').slice(1).map(option => option.text()))
      .toEqual(['高斯濾波（現貨）'])
  })

  it('一支策略腳本都還沒存過時明說，而不是留一個空選單', async () => {
    const { wrapper } = await mountPanel({ strategyScripts: [] })

    expect(wrapper.get('[data-testid="chart-indicator-empty"]').text())
      .toBe('沒有圖表用的策略腳本。到策略腳本畫面新增一支，或把既有的改成「圖表用」，就能套到圖上。')
    expect(wrapper.find('[data-testid="chart-indicator-picker"]').exists()).toBe(false)
  })

  it('一支都沒套用時，交給圖表的線是空的', async () => {
    const { wrapper } = await mountPanel()

    expect(wrapper.findComponent(KCandleChart).props('indicators')).toEqual([])
  })
})

describe('圖表上的指標：把一支先收起來', () => {
  it('在圖例上按「在圖上收起來」：那一條線從圖上消失，圖例那一行變淡，仍留在已套用清單上', async () => {
    const { wrapper } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    await wrapper.get('[data-testid="legend-toggle-indicator-1"]').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(KCandleChart).props('indicators')).toEqual([])
    expect(wrapper.get('[data-testid="legend-toggle-indicator-1"]').attributes('aria-label')).toBe('在圖上顯示')
    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(1)
  })

  it('在圖例上按「移除」：那一支從已套用清單上拿掉', async () => {
    const { wrapper } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    await wrapper.get('[data-testid="legend-remove-indicator-1"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(0)
  })

  it('收起來的那一支不畫在圖上，但仍然留在清單上', async () => {
    // 收的是那條線，不是那一支指標——要真的拿掉它，清單上另有一顆按鈕。
    const { wrapper } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(KCandleChart).props('indicators')).toEqual([])
    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(1)
  })

  it('收起來的只有它自己，另一支照樣畫著', async () => {
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '要收起來的', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '要留著的', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator: vi.fn()
        .mockResolvedValueOnce(aCalculation('甲'))
        .mockResolvedValueOnce(aCalculation('乙')),
    })
    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()

    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    expect(indicators.map(indicator => indicator.appliedIndicatorId)).toEqual([2])
  })

  it('再按一下就畫回來，而且是同一個顏色的同一條線', async () => {
    // 收起來的那一支仍然佔著它的顏色。不然拿回來時會換一個顏色，
    // 看起來像是另一條線——而使用者只是把眼睛按了兩下。
    const { wrapper } = await mountPanel()
    await applyStrategyScript(wrapper, 7)
    const before = wrapper.findComponent(KCandleChart).props('indicators') ?? []

    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(KCandleChart).props('indicators')).toEqual(before)
  })

  it('收起來時不重算——算出來的值一個字都不會變', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()

    // 套用時算過的那一次，就是全部——按眼睛沒有再算一次。
    expect(calculateIndicator).toHaveBeenCalledTimes(1)
  })

  /** 按那一筆的眼睛。 */
  async function toggleVisibility(wrapper: Awaited<ReturnType<typeof mountPanel>>['wrapper']) {
    await wrapper.get('[data-testid="toggle-indicator-visibility-1"]').trigger('click')
    await flushPromises()
  }

  function drawnIndicatorIds(wrapper: Awaited<ReturnType<typeof mountPanel>>['wrapper']) {
    return (wrapper.findComponent(KCandleChart).props('indicators') ?? [])
      .map(indicator => indicator.appliedIndicatorId)
  }

  it('收起來之後換了交易標的：不為它重算；拿回來時才以新的交易標的算一次', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)
    await toggleVisibility(wrapper)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()
    expect(calculateIndicator).toHaveBeenCalledTimes(1)

    await toggleVisibility(wrapper)

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
    expect(calculateIndicator).toHaveBeenLastCalledWith(
      expect.objectContaining({ symbol: 'ETHUSDT' }), expect.any(AbortSignal))
  })

  it('收起來之後什麼都沒變：拿回來時不重算，線直接回到圖上', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)
    await toggleVisibility(wrapper)
    expect(drawnIndicatorIds(wrapper)).toEqual([])

    await toggleVisibility(wrapper)

    expect(calculateIndicator).toHaveBeenCalledTimes(1)
    expect(drawnIndicatorIds(wrapper)).toEqual([1])
  })

  it('還在算的時候收起來：那一次直接收掉；拿回來時重算', async () => {
    const pending = Promise.withResolvers<IndicatorCalculation>()
    const calculateIndicator = vi.fn().mockReturnValueOnce(pending.promise)
      .mockResolvedValue(aCalculation())
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    const signal = calculateIndicator.mock.calls[0]?.[1] as AbortSignal

    await toggleVisibility(wrapper)

    expect(signal.aborted).toBe(true)

    await toggleVisibility(wrapper)
    pending.resolve(aCalculation())
    await flushPromises()

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
    expect(drawnIndicatorIds(wrapper)).toEqual([1])
  })

  it('收起來時改了它的值：不算；拿回來時才以新的值算', async () => {
    const strategyScript = buildStoredStrategyScript(7, '均線', {
      usage: 'chart', resultType: 'float',
      parameters: [new StrategyScriptParameterDto('期數', 'lookbackCount', 20)],
    })
    const { wrapper, calculateIndicator } = await mountPanel({ strategyScripts: [strategyScript] })
    await applyStrategyScript(wrapper, 7)
    await wrapper.get('[data-testid="confirm-pending-indicator"]').trigger('click')
    await flushPromises()
    expect(calculateIndicator).toHaveBeenCalledTimes(1)
    await toggleVisibility(wrapper)

    await openSettings(wrapper, 1)
    await wrapper.get('[data-testid="applied-parameter-期數"]').setValue('60')
    await flushPromises()
    expect(calculateIndicator).toHaveBeenCalledTimes(1)
    await wrapper.get('[data-testid="close-applied-indicator-button"]').trigger('click')
    await flushPromises()

    await toggleVisibility(wrapper)

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
  })

  it('過時的那一支拿回來時，新的答案回來之前不畫舊的那一條', async () => {
    const pending = Promise.withResolvers<IndicatorCalculation>()
    const calculateIndicator = vi.fn().mockResolvedValueOnce(aCalculation())
      .mockReturnValueOnce(pending.promise)
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    await toggleVisibility(wrapper)
    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    await toggleVisibility(wrapper)

    expect(drawnIndicatorIds(wrapper)).toEqual([])

    pending.resolve(aCalculation())
    await flushPromises()

    expect(drawnIndicatorIds(wrapper)).toEqual([1])
  })
})

describe('圖表上的指標：什麼時候重算', () => {
  it('換交易標的就重算一次', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
    expect(calculateIndicator).toHaveBeenLastCalledWith(
      expect.objectContaining({ symbol: 'ETHUSDT' }), expect.any(AbortSignal))
  })

  it('拖到另一段就重算，即使手上那批 K 線一根都沒換', async () => {
    // 一支「這段區間的最高價」換一段就該有不同答案，即使那幾根 K 線早就在手上。
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', {
      startTime: new Date('2026-09-02T09:00:00.000Z'),
      endTime: new Date('2026-09-02T11:00:00.000Z'),
    })
    await flushPromises()
    await settle()

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
  })

  it('算的是使用者正在看的那一段，不是手上那一整批', async () => {
    // 取資料時前後各多取了半段，拿整批去算等於回答一段他沒在看的行情。
    // 這一段看得到最新那一根（它在 10:00，區間到 11:00），所以算到的是「現在」，
    // 由「算到哪一刻」那一組釘住；這裡只管起點是不是他看的那一段。
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', {
      startTime: new Date('2026-09-02T09:00:00.000Z'),
      endTime: new Date('2026-09-02T11:00:00.000Z'),
    })
    await flushPromises()
    await settle()

    expect(calculateIndicator).toHaveBeenLastCalledWith(expect.objectContaining({
      observationWindow: expect.objectContaining({
        startTime: new Date('2026-09-02T09:00:00.000Z'),
      }),
    }), expect.any(AbortSignal))
  })

  it('拉遠時以新的那一段重算', async () => {
    // 拉遠換掉的是要算哪一段行情；那一段裡有幾格由系統照市場的作息回答。
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', {
      startTime: new Date('2026-09-02T10:00:00.000Z'),
      endTime: new Date('2026-09-02T11:00:00.000Z'),
    })
    await flushPromises()
    await settle()

    expect(calculateIndicator).toHaveBeenLastCalledWith(expect.objectContaining({
      observationWindow: expect.objectContaining({
        startTime: new Date('2026-09-02T10:00:00.000Z'),
      }),
    }), expect.any(AbortSignal))

    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', {
      startTime: new Date('2026-09-02T08:00:00.000Z'),
      endTime: new Date('2026-09-02T11:00:00.000Z'),
    })
    await flushPromises()
    await settle()

    expect(calculateIndicator).toHaveBeenLastCalledWith(expect.objectContaining({
      observationWindow: expect.objectContaining({
        startTime: new Date('2026-09-02T08:00:00.000Z'),
      }),
    }), expect.any(AbortSignal))
  })

  it('一支都沒套用時，拖動畫面不發生任何計算', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()

    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', {
      startTime: new Date('2026-09-02T09:00:00.000Z'),
      endTime: new Date('2026-09-02T11:00:00.000Z'),
    })
    await flushPromises()
    await settle()

    expect(calculateIndicator).not.toHaveBeenCalled()
  })

  it('顯示區間沒真的變就不重算', async () => {
    // 同一段區間算出來的必然一樣。
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)
    const sameRange = {
      startTime: new Date('2026-09-02T09:00:00.000Z'),
      endTime: new Date('2026-09-02T11:00:00.000Z'),
    }
    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', sameRange)
    await flushPromises()
    await settle()
    expect(calculateIndicator).toHaveBeenCalledTimes(2)

    wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', { ...sameRange })
    await flushPromises()
    await settle()

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
  })

  it('使用者還在動的時候一次都不算', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    for (const hour of [10, 11, 12, 13]) {
      wrapper.findComponent(KCandleChart).vm.$emit('rangeChange', {
        startTime: new Date(`2026-09-02T0${hour - 9}:00:00.000Z`),
        endTime: new Date(`2026-09-02T${hour}:00:00.000Z`),
      })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(100)
    }

    expect(calculateIndicator).toHaveBeenCalledTimes(1)

    await settle()

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
  })

  it('一支都沒套用時，換交易標的不發生任何計算', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(calculateIndicator).not.toHaveBeenCalled()
  })
})

describe('圖表上的指標：算不出來的時候', () => {
  it('算式跑不動時就地說明，且圖上沒有它的線', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockRejectedValue(
        new IndicatorScriptFailedError('算式執行失敗：boom')),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.get('[data-testid="indicator-error-1"]').text()).toContain('boom')
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(0)
  })

  it('連不上系統時就地說明', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockRejectedValue(
        new BackendUnreachableError('http://localhost:8080')),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.get('[data-testid="indicator-error-1"]').text()).toContain('連不上')
  })

  it('一支失敗不影響另一支', async () => {
    const calculateIndicator = vi.fn()
      .mockRejectedValueOnce(new IndicatorScriptFailedError('算式執行失敗'))
      .mockResolvedValue(aCalculation())
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '會失敗的', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '算得出來的', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator,
    })

    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="indicator-error-2"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('失敗的那一支留在清單上，換了資料就再試一次', async () => {
    // 失敗多半是暫時的：這一段區間根數不夠，換一段就夠了。
    // 把它踢掉會逼使用者重挑一次，而他什麼都沒做錯。
    const calculateIndicator = vi.fn()
      .mockRejectedValueOnce(new IndicatorScriptFailedError('算式執行失敗：index out of range'))
      .mockResolvedValue(aCalculation())
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(true)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('重算失敗時，上一批算出來的線也要收掉', async () => {
    // 留著它，就是一條看起來完全正常、卻屬於另一段行情的線——
    // 而那正是這整個切片在防的事。
    const calculateIndicator = vi.fn()
      .mockResolvedValueOnce(aCalculation())
      .mockRejectedValue(new IndicatorScriptFailedError('算式執行失敗：index out of range'))
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(true)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(0)
  })
})

describe('圖表上的指標：線的顏色', () => {
  it('換一條線的顏色，圖上立刻換，且不重算', async () => {
    // 重算一次只為了換顏色是荒謬的——算出來的值一個字都不會變。
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)
    const before = wrapper.findComponent(KCandleChart).props('indicators')

    await openSettings(wrapper, 1)
    await wrapper.get('[data-testid="line-color-7:均價"]').setValue('--color-chart-line-5')
    await flushPromises()

    const after = wrapper.findComponent(KCandleChart).props('indicators')
    expect(after?.[0]?.levels[0]?.colorToken).toBe('--color-chart-line-5')
    expect(before?.[0]?.levels[0]?.colorToken).not.toBe('--color-chart-line-5')
    expect(calculateIndicator).toHaveBeenCalledTimes(1)
  })

  it('重新打開畫面再套用同一支，用的是上次挑過的那個顏色', async () => {
    // 顏色是「我習慣哪條線是什麼色」，那個習慣跨越每一次操作。
    // 這條驗的是整條路徑：這台瀏覽器記著的東西，真的變成圖上那條線的顏色。
    const wrapper = mount(KCandleChartPanel, {
      props: {
        kCandleChartApplication: new KCandleChartApplication(
          new KCandleChartService(buildKCandleProxy(), buildKCandleContractProxy())),
        tradingSymbolApplication: buildTradingSymbolApplication(),
        liveKCandleApplication: buildLiveKCandleApplication(),
        chartIndicatorApplication: buildChartIndicatorApplication(
          { calculateIndicator: vi.fn().mockResolvedValue(aCalculation()) },
          // 上一次打開這個畫面時，使用者替這條線挑過粉色。
          { readColorToken: vi.fn().mockReturnValue('--color-chart-line-5') }),
        strategyScriptApplication: buildStrategyScriptApplication({
          listAvailableStrategyScripts: vi.fn().mockResolvedValue({ mine: [buildStoredStrategyScript(7, '二十根均線', { usage: 'chart', resultType: 'float' })], adopted: [] }),
        }),
        timeZone: buildTimeZone(),
        chartDrawingApplication: buildChartDrawingApplication(),
      },
      global: { stubs: { KCandleChart: true } },
    })
    await flushPromises()
    // 指標的清單與旋鈕都在「指標與策略腳本」對話框裡。
    await openIndicatorDialog(wrapper)

    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()

    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    expect(indicators[0]?.levels[0]?.colorToken).toBe('--color-chart-line-5')
  })

  it('連續套用兩支時，它們是不同顏色', async () => {
    const calculateIndicator = vi.fn()
      .mockResolvedValueOnce(aCalculation('甲'))
      .mockResolvedValueOnce(aCalculation('乙'))
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '第一支', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '第二支', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator,
    })

    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    expect(indicators[0]?.levels[0]?.colorToken)
      .not.toBe(indicators[1]?.levels[0]?.colorToken)
  })
})

describe('圖表上的指標：邊界', () => {
  it('同一支挑第二次會多出一筆，各自算一次', async () => {
    // 這裡曾經斷言第二次會被擋掉。**那是刻意的行為變更**：擋掉它，
    // 使用者就永遠擺不出他真正想要的第二筆（同一支配另一個值）。
    const { wrapper, calculateIndicator } = await mountPanel()
    await applyStrategyScript(wrapper, 7)

    await applyStrategyScript(wrapper, 7)

    expect(calculateIndicator).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(2)
  })

  it('圖上一根 K 線都沒有時不發計算', async () => {
    // 沒有東西可以算——為此送出一次註定失敗的請求只會多一個要解釋的錯誤。
    const calculateIndicator = vi.fn()
    const emptyChartProxy: IKCandleProxy = {
      ...buildKCandleProxy(),
      findKCandleSeries: vi.fn().mockResolvedValue(seriesOf([])),
    }
    const wrapper = mount(KCandleChartPanel, {
      props: {
        kCandleChartApplication: new KCandleChartApplication(
          new KCandleChartService(emptyChartProxy, buildKCandleContractProxy())),
        tradingSymbolApplication: buildTradingSymbolApplication(),
        liveKCandleApplication: buildLiveKCandleApplication(),
        chartIndicatorApplication: buildChartIndicatorApplication({ calculateIndicator }),
        strategyScriptApplication: buildStrategyScriptApplication({
          listAvailableStrategyScripts: vi.fn().mockResolvedValue({ mine: [buildStoredStrategyScript(7, '二十根均線', { usage: 'chart', resultType: 'float' })], adopted: [] }),
        }),
        timeZone: buildTimeZone(),
        chartDrawingApplication: buildChartDrawingApplication(),
      },
      global: { stubs: { KCandleChart: true } },
    })
    await flushPromises()
    // 指標的清單與旋鈕都在「指標與策略腳本」對話框裡。
    await openIndicatorDialog(wrapper)

    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()

    expect(calculateIndicator).not.toHaveBeenCalled()
  })

  it('挑到選單上那個「套用一支策略腳本…」時什麼都不做', async () => {
    const { wrapper, calculateIndicator } = await mountPanel()

    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('')
    await flushPromises()

    expect(calculateIndicator).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(0)
  })

  it('算完但一個指標都沒有時明說，而不是當成失敗', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockResolvedValue(
        new IndicatorCalculation('BTCUSDT', '5m', 1, 'float', [])),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.get('[data-testid="indicator-draws-nothing"]').text()).toContain('沒有線')
    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
  })

  it('沒見過的失敗也說得出一句話，而不是留白', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockRejectedValue('這不是一個 Error'),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.get('[data-testid="indicator-error-1"]').text()).toContain('未預期')
  })

  it('一般的錯誤原樣轉達它自己的訊息', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockRejectedValue(new Error('後端說了一句話')),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.get('[data-testid="indicator-error-1"]').text()).toContain('後端說了一句話')
  })

  it('取不到策略腳本清單時圖表照畫，只是沒有東西可挑', async () => {
    // 為此擋掉整張圖，等於讓一個附加功能決定主功能能不能用。
    const wrapper = mount(KCandleChartPanel, {
      props: {
        kCandleChartApplication: new KCandleChartApplication(
          new KCandleChartService(buildKCandleProxy(), buildKCandleContractProxy())),
        tradingSymbolApplication: buildTradingSymbolApplication(),
        liveKCandleApplication: buildLiveKCandleApplication(),
        chartIndicatorApplication: buildChartIndicatorApplication(),
        strategyScriptApplication: buildStrategyScriptApplication({
          listAvailableStrategyScripts: vi.fn().mockRejectedValue(
            new BackendUnreachableError('http://localhost:8080')),
        }),
        timeZone: buildTimeZone(),
        chartDrawingApplication: buildChartDrawingApplication(),
      },
      global: { stubs: { KCandleChart: true } },
    })
    await flushPromises()
    // 指標的清單與旋鈕都在「指標與策略腳本」對話框裡。
    await openIndicatorDialog(wrapper)

    expect(wrapper.findComponent(KCandleChart).exists()).toBe(true)
    expect(wrapper.get('[data-testid="chart-indicator-empty"]').text()).toBe('暫時取不到策略腳本清單，稍後再打開這張圖試一次。')
  })

  it('一支畫出兩條線時兩條都列出來，各有各的顏色', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockResolvedValue(
        new IndicatorCalculation('BTCUSDT', '5m', 2, 'floatList', [
          new IndicatorValueVo('收盤', [1, 2]),
          new IndicatorValueVo('最高', [3, 4]),
        ], [new Date('2026-09-02T10:00:00.000Z'), new Date('2026-09-02T10:05:00.000Z')])),
    })

    await applyStrategyScript(wrapper, 7)

    expect(await linesOf(wrapper, 1)).toHaveLength(2)
    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    expect(indicators[0]?.series[0]?.colorToken)
      .not.toBe(indicators[0]?.series[1]?.colorToken)
  })
})

describe('圖表上的指標：慢回來的那一次不能亂講話', () => {
  /** 讓一次計算卡住，由測試決定它什麼時候回來。 */
  function deferredCalculation() {
    const resolvers: ((calculation: IndicatorCalculation) => void)[] = []
    const calculateIndicator = vi.fn(() => new Promise<IndicatorCalculation>((resolve) => {
      resolvers.push(resolve)
    }))

    return { calculateIndicator, resolvers }
  }

  it('正在算的時候移除它，結果回來也不會把線加回圖上', async () => {
    // 加回去的話，圖上會有一條線，而清單上已經沒有那一列可以再移除它。
    const { calculateIndicator, resolvers } = deferredCalculation()
    const { wrapper } = await mountPanel({ calculateIndicator })

    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()
    await wrapper.get('[data-testid="remove-indicator-1"]').trigger('click')
    await flushPromises()

    resolvers[0]?.(aCalculation())
    await flushPromises()

    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(0)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(0)
  })

  it('慢回來的舊標的不會蓋掉比它新的那一次', async () => {
    // BTC→ETH→BTC：慢的 ETH 回應若被採用，圖上畫的就是**另一檔**的值，而且不報錯。
    const { calculateIndicator, resolvers } = deferredCalculation()
    const { wrapper } = await mountPanel({ calculateIndicator })

    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()
    resolvers[0]?.(aCalculation('BTC 的值'))
    await flushPromises()

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()
    await pickSymbolInSearch(wrapper, 'BTCUSDT')
    await flushPromises()
    await settle()

    // 最新那一次（BTC）先回來，被換掉的那一次（ETH）後回來。
    resolvers[2]?.(aCalculation('最新的 BTC'))
    await flushPromises()
    resolvers[1]?.(aCalculation('過期的 ETH'))
    await flushPromises()

    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    expect(indicators[0]?.levels[0]?.indicatorName).toBe('最新的 BTC')
  })

  it('慢回來的失敗也不會蓋掉比它新的那一次', async () => {
    // 與慢回來的成功是同一類 bug：過期的那一次不該把畫面改成它的樣子，
    // 無論它帶回來的是一條線還是一則失敗說明。
    const resolvers: (() => void)[] = []
    const calculateIndicator = vi.fn()
      .mockImplementationOnce(() => new Promise((_resolve, reject) => {
        resolvers.push(() => reject(new IndicatorScriptFailedError('過期的失敗')))
      }))
      .mockResolvedValue(aCalculation('最新的值'))
    const { wrapper } = await mountPanel({ calculateIndicator })

    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()

    // 還沒回來就又換了一次，較新的那一次先回來。
    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    resolvers[0]?.()
    await flushPromises()

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(await linesOf(wrapper, 1)).toHaveLength(1)
  })

  it('上一輪全部失敗之後重算，它們仍然拿到不同的顏色', async () => {
    // 「已經用掉的顏色」只看得到算完的那幾支。上一輪全滅時那份清單是空的，
    // 一起送出去就會全部拿到第一個顏色。
    const calculateIndicator = vi.fn()
      .mockRejectedValueOnce(new IndicatorScriptFailedError('算式執行失敗：index out of range'))
      .mockRejectedValueOnce(new IndicatorScriptFailedError('算式執行失敗：index out of range'))
      .mockResolvedValueOnce(aCalculation('甲'))
      .mockResolvedValueOnce(aCalculation('乙'))
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '第一支', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '第二支', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator,
    })
    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(0)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    const indicators = wrapper.findComponent(KCandleChart).props('indicators') ?? []
    expect(indicators).toHaveLength(2)
    expect(indicators[0]?.levels[0]?.colorToken)
      .not.toBe(indicators[1]?.levels[0]?.colorToken)
  })
})

describe('圖表上的指標：圖沒了的時候', () => {
  it('取行情失敗時，上一批的線也一起收掉', async () => {
    // 留著它們，就是在一張空圖上畫另一段行情的線——而且還撐著價格軸。
    const findKCandleSeries = vi.fn()
      .mockResolvedValueOnce(seriesOf([buildKCandle('2026-09-02T10:00:00.000Z', '110')]))
      .mockRejectedValue(new BackendServerError('後端出錯了'))
    const wrapper = mount(KCandleChartPanel, {
      props: {
        kCandleChartApplication: new KCandleChartApplication(
          new KCandleChartService({ ...buildKCandleProxy(), findKCandleSeries }, buildKCandleContractProxy())),
        tradingSymbolApplication: buildTradingSymbolApplication(),
        liveKCandleApplication: buildLiveKCandleApplication(),
        chartIndicatorApplication: buildChartIndicatorApplication({
          calculateIndicator: vi.fn().mockResolvedValue(aCalculation()),
        }),
        strategyScriptApplication: buildStrategyScriptApplication({
          listAvailableStrategyScripts: vi.fn().mockResolvedValue({ mine: [buildStoredStrategyScript(7, '二十根均線', { usage: 'chart', resultType: 'float' })], adopted: [] }),
        }),
        timeZone: buildTimeZone(),
        chartDrawingApplication: buildChartDrawingApplication(),
      },
      global: { stubs: { KCandleChart: true } },
    })
    await flushPromises()
    // 指標的清單與旋鈕都在「指標與策略腳本」對話框裡。
    await openIndicatorDialog(wrapper)
    await wrapper.get('[data-testid="chart-indicator-picker"]').setValue('7')
    await flushPromises()
    expect(await linesOf(wrapper, 1)).toHaveLength(1)
    await wrapper.get('[data-testid="close-applied-indicator-button"]').trigger('click')
    await flushPromises()

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    // 圖沒了，上一批算出來的線也不能留——它們畫的是另一段行情。
    expect(wrapper.findComponent(KCandleChart).exists()).toBe(false)
    expect(await linesOf(wrapper, 1)).toHaveLength(0)
    // 清單留著——使用者沒有取消掛任何一支，等圖回來它們會跟著重算。
    expect(wrapper.findAll('[data-testid="applied-indicator"]')).toHaveLength(1)
  })
})

describe('畫不滿的時候，圖表上一個字都不說', () => {
  // 拉遠拉近改變的是「這一段要幾根」，而那個數字不是使用者說的。
  // 所以一段只有部分存下來的行情不是他做錯了什麼——線短一截就是誠實的答案，
  // 而那件事眼睛看得到。多一句話會讓他以為出了事，然後去縮放摸索一個不存在的問題。
  //
  // 這幾個案例斷言的是**沉默**。它們看起來像什麼都沒測，但沉默正是這裡的需求：
  // 少了它們，下一個人會「順手」把警示加回去，而沒有任何東西會變紅。

  it('畫滿了：那一列沒有任何說明', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockResolvedValue(aShortCalculation(119)),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('只畫得到一半：那一列照樣沒有任何說明', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockResolvedValue(aShortCalculation(50)),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('線上只有一個點：照樣沒有任何說明，而它在圖上', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockResolvedValue(aShortCalculation(20)),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('一支畫得滿、一支畫不滿：兩列都沒有說明，兩條線都在圖上', async () => {
    const calculateIndicator = vi.fn()
      .mockResolvedValueOnce(aShortCalculation(119, '畫得滿的'))
      .mockResolvedValueOnce(aShortCalculation(50, '畫不滿的'))
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '畫得滿的', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '畫不滿的', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator,
    })

    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="indicator-error-2"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(2)
  })

  it('畫不滿的那一支後來畫得滿了：前後都沒有說明', async () => {
    const calculateIndicator = vi.fn()
      .mockResolvedValueOnce(aShortCalculation(50))
      .mockResolvedValue(aShortCalculation(119))
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })
})

describe('連一個值都算不出來的時候，那一列要說話', () => {
  /** 系統認出「湊不出最少可算根數」之後，交到這一層的樣子。 */
  const tooThin = new IndicatorCalculationFieldError(
    'span', new LocalizedTextVo(
      '這段區間只湊得出 19 根 K 線，而這支策略腳本至少要 20 根才算得出一個值。',
      'This period only yields 19 K-candles, but this strategy script needs at least 20 to calculate a single value.'))

  it('那一列說出系統給的原因', async () => {
    const { wrapper } = await mountPanel({
      calculateIndicator: vi.fn().mockRejectedValue(tooThin),
    })

    await applyStrategyScript(wrapper, 7)

    expect(wrapper.get('[data-testid="indicator-error-1"]').text()).toContain('19')
    expect(wrapper.get('[data-testid="indicator-error-1"]').text()).toContain('20')
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(0)
  })

  it('一支算不出來不影響畫不滿的那一支', async () => {
    const calculateIndicator = vi.fn()
      .mockRejectedValueOnce(tooThin)
      .mockResolvedValueOnce(aShortCalculation(50, '畫不滿的'))
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '算不出來的', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '畫不滿的', { usage: 'chart', resultType: 'float' }),
      ],
      calculateIndicator,
    })

    await applyStrategyScript(wrapper, 7)
    await applyStrategyScript(wrapper, 8)

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="indicator-error-2"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })

  it('上一輪畫得到一半、這一輪算不出來：舊線收掉，換成說明', async () => {
    // 留著它，圖上就會有一條屬於另一段行情、卻看起來完全正常的線。
    const calculateIndicator = vi.fn()
      .mockResolvedValueOnce(aShortCalculation(50))
      .mockRejectedValue(tooThin)
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(true)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(0)
  })

  it('算不出來的那一支留在清單上，換了資料就再試一次', async () => {
    const calculateIndicator = vi.fn()
      .mockRejectedValueOnce(tooThin)
      .mockResolvedValue(aShortCalculation(119))
    const { wrapper } = await mountPanel({ calculateIndicator })
    await applyStrategyScript(wrapper, 7)
    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(true)

    await pickSymbolInSearch(wrapper, 'ETHUSDT')
    await flushPromises()
    await settle()

    expect(wrapper.find('[data-testid="indicator-error-1"]').exists()).toBe(false)
    expect(wrapper.findComponent(KCandleChart).props('indicators')).toHaveLength(1)
  })
})

describe('K 線圖表：加入來的策略腳本', () => {
  it('挑得到，也套得上——套用不需要算式，而它正好沒有', async () => {
    // 這是這個切片在圖表上唯一看得出來的差別：一支讀不到算式的策略腳本，照樣畫得出線。
    const { wrapper, calculateIndicator } = await mountPanel({
      strategyScripts: [],
      adopted: [buildAdoptedStrategyScript(9, '別人的', { usage: 'chart', resultType: 'float' })],
    })

    const options = wrapper.findAll('[data-testid="chart-indicator-picker"] option')
      .map(option => option.text())
    expect(options).toContain('別人的')

    await applyStrategyScript(wrapper, 9)

    expect(calculateIndicator).toHaveBeenCalledWith(
      expect.objectContaining({ strategyScriptId: 9, script: '' }), expect.any(AbortSignal))
    expect(wrapper.text()).toContain('別人的')
  })
})

describe('K 線圖表只列得出吃 K 線的策略腳本', () => {
  it('吃合約行情的那幾支——自己的與加入的——挑不到，連列都不列', async () => {
    const { wrapper } = await mountPanel({
      strategyScripts: [
        buildStoredStrategyScript(7, '二十根均線', { usage: 'chart', resultType: 'float' }),
        buildStoredStrategyScript(8, '費率反轉', { usage: 'chart', resultType: 'float', marketDataKind: 'contractKCandle' }),
      ],
      adopted: [buildAdoptedStrategyScript(9, '別人的 OI 背離', { usage: 'chart', resultType: 'float', marketDataKind: 'contractKCandle' })],
    })

    const options = wrapper.findAll('[data-testid="chart-indicator-picker"] option').map(option => option.text())
    expect(options.some(option => option.includes('二十根均線'))).toBe(true)
    expect(options.some(option => option.includes('費率反轉'))).toBe(false)
    expect(options.some(option => option.includes('別人的 OI 背離'))).toBe(false)
  })
})
