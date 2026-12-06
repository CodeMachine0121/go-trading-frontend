import type { IStrategyScriptProxy } from '~/domain/interface/i-strategy-script-proxy'
import { StrategyScriptDraftDomain } from '~/domain/models/domains/strategy-script-draft-domain'
import { StrategyScriptWriteDomain } from '~/domain/models/domains/strategy-script-write-domain'
import { AvailableStrategyScriptsDto } from '~/domain/models/dto/available-strategy-scripts-dto'
import type { StrategyScriptContentDto } from '~/domain/models/dto/strategy-script-content-dto'
import type { StrategyScriptDto } from '~/domain/models/dto/strategy-script-dto'
import type { StrategyScriptWriteDto } from '~/domain/models/dto/strategy-script-write-dto'
import { MarketDataKindDomain } from '~/domain/models/domains/market-data-kind-domain'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'
import type { StrategyScriptUsage } from '~/domain/models/vo/strategy-script-usage-vo'
import { STRATEGY_SCRIPT_USAGES } from '~/domain/models/vo/strategy-script-usage-vo'
import { StrategyScriptUsageDomain } from '~/domain/models/domains/strategy-script-usage-domain'
import type { StrategyScriptUsageOptionDto } from '~/domain/models/dto/strategy-script-usage-option-dto'
import { SignalSourceChoicesDomain } from '~/domain/models/domains/signal-source-choices-domain'
import { SignalSourceChoicesByKindDto } from '~/domain/models/dto/signal-source-choices-by-kind-dto'
import type { SignalSourceChoicesDto } from '~/domain/models/dto/signal-source-choices-dto'
/**
 * Domain Service：策略腳本的編排。
 * 公開用例方法之間互不呼叫。
 */
export class StrategyScriptService {
  constructor(private readonly strategyScriptProxy: IStrategyScriptProxy) {}

  /**
   * 日常挑策略腳本時看得到的那一份：自己的，加上從市集加入的。兩段都空是答案，不是錯誤。
   *
   * 回的是兩段而不是一段混起來的清單，因為加入來的那些**沒有算式**——
   * 混成一段就需要一個「有時候有算式」的型別，而那正是這個功能要消滅的東西。
   *
   * **只回一種行情的**：挑策略腳本的每一個地方都只跑得動其中一種，列出另一種只會換來
   * 一個挑了就失敗的選項。沒說是哪一種時是 K 線——K 線圖表與交易策略都在現貨上跑，
   * 所以它們不必改一行就只看到跑得動的那些。
   */
  async listAvailableStrategyScripts(
    marketDataKind: MarketDataKind = 'kCandle',
    signal?: AbortSignal,
  ): Promise<AvailableStrategyScriptsDto> {
    const wantedKind = new MarketDataKindDomain(marketDataKind)

    return this.readAvailable(kind => wantedKind.isSameAs(kind), signal)
  }

  /**
   * 同一份清單，**每一種行情都在**。
   *
   * 只有一個地方需要它：市集要說出「這一支是我的」，而那個問題與行情種類無關——
   * 一支自己發佈的合約策略腳本，在市集上就該是「我的」，不該因為清單預設只列 K 線而變回「加入」。
   */
  async listAllAvailableStrategyScripts(signal?: AbortSignal): Promise<AvailableStrategyScriptsDto> {
    return this.readAvailable(() => true, signal)
  }

  /**
   * 一種行情的策略腳本裡，哪幾支當得了交易策略的訊號來源、哪幾支當不了（連同原因），
   * 以及一支都挑不到時是哪一種挑不到。
   */
  async listSignalSourceChoices(
    marketDataKind: MarketDataKind,
    signal?: AbortSignal,
  ): Promise<SignalSourceChoicesDto> {
    const wantedKind = new MarketDataKindDomain(marketDataKind)

    return new SignalSourceChoicesDomain(await this.readAvailable(kind => wantedKind.isSameAs(kind), signal)).toDto()
  }

  /**
   * 一次取回全部策略腳本並在記憶體中分成現貨與合約兩份訊號來源選項，
   * 避免工作台平行發出兩次相同的 `GET /strategy-scripts`。
   */
  async listAllSignalSourceChoices(signal?: AbortSignal): Promise<SignalSourceChoicesByKindDto> {
    const all = await this.readAvailable(() => true, signal)
    const choicesFor = (marketDataKind: MarketDataKind) => {
      const wantedKind = new MarketDataKindDomain(marketDataKind)

      return new SignalSourceChoicesDomain(new AvailableStrategyScriptsDto(
        all.mine.filter(script => wantedKind.isSameAs(new MarketDataKindDomain(script.content.marketDataKind))),
        all.adopted.filter(published => wantedKind.isSameAs(new MarketDataKindDomain(published.marketDataKind))),
      )).toDto()
    }

    return new SignalSourceChoicesByKindDto(choicesFor('kCandle'), choicesFor('contractKCandle'))
  }

  /** 兩種清單只差在留下哪幾種行情；讀法與轉成 DTO 的方式完全相同。 */
  private async readAvailable(
    keeps: (marketDataKind: MarketDataKindDomain) => boolean,
    signal?: AbortSignal,
  ): Promise<AvailableStrategyScriptsDto> {
    const available = await this.strategyScriptProxy.listAvailableStrategyScripts(signal)

    return new AvailableStrategyScriptsDto(
      available.mine
        .map(strategyScript => strategyScript.toDomain().toDto())
        .filter(strategyScript => keeps(new MarketDataKindDomain(strategyScript.content.marketDataKind))),
      available.adopted
        .map(published => published.toDomain().toDto())
        .filter(published => keeps(new MarketDataKindDomain(published.marketDataKind))),
    )
  }

  /**
   * 存一支策略腳本。**帶識別碼就是改寫那一支，不帶就是新增一支**——
   * 呼叫端因此不必先判斷自己算哪一種，也不會有兩條各自演化的存檔路徑。
   * 內容不合規則時在這裡就被擋下，一個字都不會送出去。
   */
  async saveStrategyScript(strategyScriptWriteDto: StrategyScriptWriteDto): Promise<StrategyScriptDto> {
    const strategyScriptWriteDomain = new StrategyScriptWriteDomain(strategyScriptWriteDto)

    const saved = strategyScriptWriteDomain.id === undefined
      ? await this.strategyScriptProxy.createStrategyScript(strategyScriptWriteDomain)
      : await this.strategyScriptProxy.updateStrategyScript(strategyScriptWriteDomain)

    return saved.toDomain().toDto()
  }

  /** 切換一支的用途（自己的或市集副本）。被引用時由交易服務擋下並點名。 */
  async switchStrategyScriptUsage(id: number, usage: StrategyScriptUsage): Promise<void> {
    return this.strategyScriptProxy.switchStrategyScriptUsage(id, usage)
  }

  /** 新增對話框上的用途選項；第一個是預設（計算用）。 */
  listUsageOptions(): StrategyScriptUsageOptionDto[] {
    return STRATEGY_SCRIPT_USAGES.map(usage => new StrategyScriptUsageDomain(usage).toOptionDto())
  }

  async deleteStrategyScript(id: number): Promise<void> {
    return this.strategyScriptProxy.deleteStrategyScript(id)
  }

  /** 把自己的那一支放上市集。已經在上面的再放一次不算失敗。 */
  async publishStrategyScript(id: number): Promise<void> {
    return this.strategyScriptProxy.publishStrategyScript(id)
  }

  /**
   * 把自己的那一支從市集收回。所有加入過它的人也隨之失去它——
   * 這件事的份量在畫面上以一次確認呈現，而不是靠這裡多說什麼。
   */
  async withdrawStrategyScript(id: number): Promise<void> {
    return this.strategyScriptProxy.withdrawStrategyScript(id)
  }

  /**
   * 畫面上這一份東西，跟載入當下那一份比，改過了沒有。
   * 畫面問這一個問題，而不是自己比四個欄位——漏比一個就會靜靜蓋掉使用者寫的東西。
   */
  hasUnsavedChanges(
    loadedContent: StrategyScriptContentDto | null,
    currentContent: StrategyScriptContentDto,
  ): boolean {
    return new StrategyScriptDraftDomain(loadedContent, currentContent).hasUnsavedChanges()
  }
}
