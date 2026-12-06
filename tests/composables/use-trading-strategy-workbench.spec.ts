// @vitest-environment nuxt
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { TradingStrategyConditionDto } from '~/domain/models/dto/trading-strategy-condition-dto'
import { TradingStrategyDto } from '~/domain/models/dto/trading-strategy-dto'
import { TradingStrategySignalSourceDto } from '~/domain/models/dto/trading-strategy-signal-source-dto'
import { TradingStrategyWriteDto } from '~/domain/models/dto/trading-strategy-write-dto'
import { StrategyScriptUsageDomain } from '~/domain/models/domains/strategy-script-usage-domain'
import { SignalSourceChoicesDomain } from '~/domain/models/domains/signal-source-choices-domain'
import { SignalSourceChoicesByKindDto } from '~/domain/models/dto/signal-source-choices-by-kind-dto'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import type { AvailableStrategyScriptsDto } from '~/domain/models/dto/available-strategy-scripts-dto'

const CALCULATION = new StrategyScriptUsageDomain('calculation').toDto()
const CHART = new StrategyScriptUsageDomain('chart').toDto()

const tradingStrategyApplication = {
  getTradingStrategy: vi.fn(),
  saveTradingStrategy: vi.fn(),
}

// 清單來自 proxy 那一層；「哪幾支當得了訊號來源」由真的 domain 判斷，與 application 走的是同一條。
const strategyScriptApplication = {
  listAvailableStrategyScripts: vi.fn(),
  listAllSignalSourceChoices: vi.fn(),
}

function tradingStrategyDto(id: number) {
  return new TradingStrategyDto(
    id, '黃金交叉',
    [new TradingStrategySignalSourceDto('A', 9, '1h', [])],
    new TradingStrategyConditionDto('n1', null, [], 'A', 'buy'),
    new TradingStrategyConditionDto('n2', null, [], 'A', 'sell'),
  )
}

function workbenchUnderTest(tradingStrategyId: number | null) {
  return useTradingStrategyWorkbench(
    tradingStrategyApplication as unknown as Parameters<typeof useTradingStrategyWorkbench>[0],
    strategyScriptApplication as unknown as Parameters<typeof useTradingStrategyWorkbench>[1],
    tradingStrategyId,
  )
}

function aWriteDto(id: number | undefined) {
  return new TradingStrategyWriteDto(id, '黃金交叉', [], null, null)
}

beforeEach(() => {
  vi.clearAllMocks()
  strategyScriptApplication.listAllSignalSourceChoices.mockImplementation(async () => {
    const kCandle = new SignalSourceChoicesDomain(
      await strategyScriptApplication.listAvailableStrategyScripts('kCandle') as AvailableStrategyScriptsDto).toDto()
    const contractKCandle = new SignalSourceChoicesDomain(
      await strategyScriptApplication.listAvailableStrategyScripts('contractKCandle') as AvailableStrategyScriptsDto).toDto()

    return new SignalSourceChoicesByKindDto(kCandle, contractKCandle)
  })
  tradingStrategyApplication.getTradingStrategy.mockResolvedValue(tradingStrategyDto(7))
  tradingStrategyApplication.saveTradingStrategy.mockResolvedValue(tradingStrategyDto(7))
  strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
    mine: [{
      id: 9,
      name: '均線',
      usage: CALCULATION,
      content: { resultType: 'signal', parameters: [{ name: '回看根數' }] },
    }],
    adopted: [{ id: 10, name: '別人的動能', usage: CALCULATION, resultType: 'signal', parameters: [{ name: '週期' }] }],
  })
})

describe('useTradingStrategyWorkbench 挑不到策略腳本時說得出是哪一種挑不到', () => {
  it('挑得到就什麼都不必說', async () => {
    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.shortageByKind.value.kCandle).toBeNull()
    expect(workbench.unusableStrategyScriptsByKind.value.kCandle).toEqual({})
  })

  it('一支策略腳本都沒建過——下一步是去建一支', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [], adopted: [],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.shortageByKind.value.kCandle).toBe('noStrategyScripts')
  })

  it('建了幾支、但沒有一支吐訊號——下一步是去改它們，不是再建一支', async () => {
    // 這兩種說同一句話的話，後者只會去建第五支同樣用不了的腳本。
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [{ id: 11, name: '吐一個數字的', usage: CALCULATION, content: { resultType: 'float', parameters: [] } }],
      adopted: [{ id: 13, name: '採用來、吐是非的', usage: CALCULATION, resultType: 'bool', parameters: [] }],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.shortageByKind.value.kCandle).toBe('noSignalStrategyScripts')
  })

  it('挑不得的那幾支連同原因一起記著——一塊指著它們的零件要說得出自己指著誰', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [
        { id: 9, name: '會吐訊號的', usage: CALCULATION, content: { resultType: 'signal', parameters: [] } },
        { id: 11, name: '吐一個數字的', usage: CALCULATION, content: { resultType: 'float', parameters: [] } },
      ],
      adopted: [{ id: 13, name: '採用來、吐是非的', usage: CALCULATION, resultType: 'bool', parameters: [] }],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.unusableStrategyScriptsByKind.value.kCandle[11]?.in('zh-TW')).toContain('吐一個數字的')
    expect(workbench.unusableStrategyScriptsByKind.value.kCandle[11]?.in('en'))
      .toContain('does not output a signal, so it cannot be a signal source')
    expect(workbench.unusableStrategyScriptsByKind.value.kCandle[13]?.in('zh-TW')).toContain('採用來、吐是非的')
    expect(workbench.unusableStrategyScriptsByKind.value.kCandle[9]).toBeUndefined()
  })
})

describe('useTradingStrategyWorkbench 訊號來源只列計算用的腳本', () => {
  it('計算用、吐訊號的挑得到；圖表用、吐訊號的不列，指著它的來源說它是圖表用', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [
        { id: 9, name: '均線訊號', usage: CALCULATION, content: { resultType: 'signal', parameters: [] } },
        { id: 12, name: '突破線', usage: CHART, content: { resultType: 'signal', parameters: [] } },
      ],
      adopted: [{ id: 14, name: '別人的突破', usage: CHART, resultType: 'signal', parameters: [] }],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.strategyScriptOptionsByKind.value.kCandle).toEqual([{ value: 9, label: '均線訊號' }])
    expect(workbench.unusableStrategyScriptsByKind.value.kCandle[12]?.in('zh-TW'))
      .toBe('突破線（這支是圖表用，當不了訊號來源）')
    expect(workbench.unusableStrategyScriptsByKind.value.kCandle[14]?.in('zh-TW'))
      .toBe('別人的突破（這支是圖表用，當不了訊號來源）')
  })

  it('吐訊號的全是圖表用時，說明要先切成計算用', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [
        { id: 12, name: '突破線', usage: CHART, content: { resultType: 'signal', parameters: [] } },
        { id: 11, name: '吐一個數字的', usage: CALCULATION, content: { resultType: 'float', parameters: [] } },
      ],
      adopted: [],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.shortageByKind.value.kCandle).toBe('noCalculationStrategyScripts')
  })

  it('計算用但吐數字的照舊不列', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [{ id: 11, name: '吐一個數字的', usage: CALCULATION, content: { resultType: 'float', parameters: [] } }],
      adopted: [],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.strategyScriptOptionsByKind.value.kCandle).toEqual([])
    expect(workbench.shortageByKind.value.kCandle).toBe('noSignalStrategyScripts')
  })
})

describe('useTradingStrategyWorkbench 讀一份進來', () => {
  it('新拼一份時不去問任何一份，但照樣要挑得到策略腳本', async () => {
    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(tradingStrategyApplication.getTradingStrategy).not.toHaveBeenCalled()
    expect(workbench.editing.value).toBeNull()
    expect(workbench.strategyScriptOptionsByKind.value.kCandle).toHaveLength(2)
  })

  it('改一份時去問它現在長什麼樣', async () => {
    const workbench = workbenchUnderTest(7)
    await workbench.load()

    expect(tradingStrategyApplication.getTradingStrategy).toHaveBeenCalledWith(7)
    expect(workbench.editing.value?.name).toBe('黃金交叉')
  })

  it('自己的與採用來的旋鈕各自從它們自己的形狀讀', async () => {
    // 採用來的**沒有算式**，所以它的旋鈕直接掛在上面，而自己的掛在算式內容裡。
    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.parameterNamesByStrategyScriptId.value[9]).toEqual(['回看根數'])
    expect(workbench.parameterNamesByStrategyScriptId.value[10]).toEqual(['週期'])
  })

  it('只挑得到會吐訊號的那幾支策略腳本', async () => {
    // 機器人一律以訊號種類執行一個信號來源，所以一支吐數字的策略腳本會在第一輪算式失敗——
    // 而算式失敗是會**停擺**的那一類。使用者會得到一台按下播放、隔天發現早就停了的機器人。
    strategyScriptApplication.listAvailableStrategyScripts.mockResolvedValue({
      mine: [
        { id: 9, name: '會吐訊號的', usage: CALCULATION, content: { resultType: 'signal', parameters: [] } },
        { id: 11, name: '吐一個數字的', usage: CALCULATION, content: { resultType: 'float', parameters: [] } },
      ],
      adopted: [{ id: 13, name: '採用來、吐是非的', usage: CALCULATION, resultType: 'bool', parameters: [] }],
    })

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.strategyScriptOptionsByKind.value.kCandle).toEqual([{ value: 9, label: '會吐訊號的' }])
  })

  it('那一份已經被刪掉時說找不到——它的下一步是回清單，不是重試', async () => {
    tradingStrategyApplication.getTradingStrategy.mockRejectedValue(
      new Error('找不到識別碼為 7 的策略機器人'))

    const workbench = workbenchUnderTest(7)
    await workbench.load()

    expect(workbench.missing.value).toBe(true)
  })

  it('新拼一份時讀不到策略腳本清單不算「那一份不見了」', async () => {
    // 兩件事的下一步不一樣：一個回清單，一個再試一次。
    strategyScriptApplication.listAvailableStrategyScripts.mockRejectedValue(new Error('後端連不上'))

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.missing.value).toBe(false)
    expect(workbench.failureMessage.value?.in('zh-TW')).toBe('後端連不上')
  })

  it('連不上後端時明說連不上', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockRejectedValue(new BackendUnreachableError('/strategy-scripts'))

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.failureMessage.value?.in('zh-TW')).toBe('連不上後端 go-trading API，請確認它已啟動，且本站來源在它的 CORS_ALLOWED_ORIGINS 名單內。')
  })
})

describe('useTradingStrategyWorkbench 存起來', () => {
  it('存好了就說一聲——而且分得出剛剛是改一份還是拼了一份新的', async () => {
    // 按下儲存之後畫面上唯一改變的就是這一句，它是使用者判斷
    // 「剛剛那下到底做了什麼」的全部依據。
    const { announcement } = useConsoleAnnouncement()

    await workbenchUnderTest(7).save(aWriteDto(7))
    expect(announcement.value?.in('zh-TW')).toBe('更改成功')

    await workbenchUnderTest(null).save(aWriteDto(undefined))
    expect(announcement.value?.in('zh-TW')).toBe('交易策略拼好了')
  })

  it('存好了就把「改過了」放掉——離開這一頁不該再被攔一次', async () => {
    const workbench = workbenchUnderTest(7)
    workbench.markDirty(true)

    await workbench.save(aWriteDto(7))

    expect(workbench.dirty.value).toBe(false)
  })

  it('每存成功一次就多記一次——那是上一次重演作廢的訊號', async () => {
    // 是次數而不是「存過了沒有」：回測那一張成績單說的是存那一刻的規則，
    // 再存一次它就過時了，而一個布林值只說得出第一次。
    const workbench = workbenchUnderTest(7)
    expect(workbench.savedGeneration.value).toBe(0)

    await workbench.save(aWriteDto(7))
    expect(workbench.savedGeneration.value).toBe(1)

    await workbench.save(aWriteDto(7))
    expect(workbench.savedGeneration.value).toBe(2)
  })

  it('拼好一份新的會說出它的識別碼——這一頁從此改的是它', async () => {
    // 留在「新拼一份」那條網址上而識別碼還是空的話，
    // 再按一次儲存就會建出第二份一模一樣的。
    const workbench = workbenchUnderTest(null)

    await workbench.save(aWriteDto(undefined))

    expect(workbench.createdId.value).toBe(7)
    expect(workbench.editing.value?.id).toBe(7)
  })

  it('改一份既有的不說識別碼——沒有誰要被接手', async () => {
    const workbench = workbenchUnderTest(7)

    await workbench.save(aWriteDto(7))

    expect(workbench.createdId.value).toBeNull()
  })

  it('被拒絕時這一頁留著，一個字都沒說成功', async () => {
    // 要使用者把整棵樹重拼一次，是拿他的時間賠一個伺服器端才知道的規則。
    const { announcement } = useConsoleAnnouncement()
    announcement.value = null
    tradingStrategyApplication.saveTradingStrategy.mockRejectedValue(
      new Error('機器人名稱「早盤突破」已被使用'))

    const workbench = workbenchUnderTest(7)
    workbench.markDirty(true)
    await workbench.save(aWriteDto(7))

    expect(workbench.savedGeneration.value).toBe(0)
    expect(workbench.createdId.value).toBeNull()
    expect(workbench.dirty.value).toBe(true)
    expect(workbench.failureMessage.value?.in('zh-TW')).toBe('機器人名稱「早盤突破」已被使用')
    // 後端那一句是原文，換成英文也不翻。
    expect(workbench.failureMessage.value?.in('en')).toBe('機器人名稱「早盤突破」已被使用')
    expect(announcement.value).toBeNull()
  })
})

describe('useTradingStrategyWorkbench 一次載入兩種行情的策略腳本', () => {
  it('只呼叫一次 listAllSignalSourceChoices 同時取得 K 線與合約行情選項', async () => {
    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(strategyScriptApplication.listAllSignalSourceChoices).toHaveBeenCalledTimes(1)
    expect(strategyScriptApplication.listAllSignalSourceChoices).toHaveBeenCalledWith(expect.any(AbortSignal))
  })

  it('每一種的選項只來自那一種的清單', async () => {
    strategyScriptApplication.listAvailableStrategyScripts.mockImplementation(async (kind: string) => ({
      mine: [{
        id: kind === 'kCandle' ? 9 : 21,
        name: kind === 'kCandle' ? '均線' : '費率反轉',
        usage: CALCULATION,
        content: { resultType: 'signal', parameters: [] },
      }],
      adopted: [],
    }))

    const workbench = workbenchUnderTest(null)
    await workbench.load()

    expect(workbench.strategyScriptOptionsByKind.value.kCandle).toEqual([{ value: 9, label: '均線' }])
    expect(workbench.strategyScriptOptionsByKind.value.contractKCandle).toEqual([{ value: 21, label: '費率反轉' }])
  })

  it('重複載入時中止前一次請求並靜默忽略 RequestAbortedError', async () => {
    const signals: AbortSignal[] = []
    strategyScriptApplication.listAllSignalSourceChoices
      .mockImplementationOnce((signal?: AbortSignal) => new Promise((_resolve, reject) => {
        if (signal !== undefined) {
          signals.push(signal)
          signal.addEventListener('abort', () => reject(new RequestAbortedError()), { once: true })
        }
      }))
      .mockResolvedValueOnce(new SignalSourceChoicesByKindDto(
        new SignalSourceChoicesDomain({ mine: [], adopted: [] } as unknown as AvailableStrategyScriptsDto).toDto(),
        new SignalSourceChoicesDomain({ mine: [], adopted: [] } as unknown as AvailableStrategyScriptsDto).toDto(),
      ))

    const workbench = workbenchUnderTest(null)
    const first = workbench.load()
    const second = workbench.load()
    await Promise.all([first, second])

    expect(signals[0]?.aborted).toBe(true)
    expect(workbench.failureMessage.value).toBeNull()
    expect(workbench.loading.value).toBe(false)
  })

  it('交易服務以用途拒絕（指名一支圖表用的腳本）時，照它那一句說', async () => {
    const message = '這支腳本是圖表用，不能當信號來源'
    tradingStrategyApplication.saveTradingStrategy.mockRejectedValue(
      new BackendRequestRejectedError(message, { status: 400 }))

    const workbench = workbenchUnderTest(7)
    await workbench.save(aWriteDto(7))

    expect(workbench.savedGeneration.value).toBe(0)
    expect(workbench.failureMessage.value?.in('zh-TW')).toBe(message)
  })
})
