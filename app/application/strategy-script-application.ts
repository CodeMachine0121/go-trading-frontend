import type { StrategyScriptService } from '~/domain/service/strategy-script-service'
import type { StrategyScriptContentDto } from '~/domain/models/dto/strategy-script-content-dto'
import type { AvailableStrategyScriptsDto } from '~/domain/models/dto/available-strategy-scripts-dto'
import type { StrategyScriptDto } from '~/domain/models/dto/strategy-script-dto'
import type { StrategyScriptWriteDto } from '~/domain/models/dto/strategy-script-write-dto'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'
import type { StrategyScriptUsage } from '~/domain/models/vo/strategy-script-usage-vo'
import type { StrategyScriptUsageOptionDto } from '~/domain/models/dto/strategy-script-usage-option-dto'
import type { SignalSourceChoicesByKindDto } from '~/domain/models/dto/signal-source-choices-by-kind-dto'
import type { SignalSourceChoicesDto } from '~/domain/models/dto/signal-source-choices-dto'

/** Application：策略腳本庫的用例編排，全程只碰 DTO。 */
export class StrategyScriptApplication {
  constructor(private readonly strategyScriptService: StrategyScriptService) {}

  async listAvailableStrategyScripts(
    marketDataKind: MarketDataKind = 'kCandle',
    signal?: AbortSignal,
  ): Promise<AvailableStrategyScriptsDto> {
    return this.strategyScriptService.listAvailableStrategyScripts(marketDataKind, signal)
  }

  async listSignalSourceChoices(
    marketDataKind: MarketDataKind,
    signal?: AbortSignal,
  ): Promise<SignalSourceChoicesDto> {
    return this.strategyScriptService.listSignalSourceChoices(marketDataKind, signal)
  }

  async listAllSignalSourceChoices(signal?: AbortSignal): Promise<SignalSourceChoicesByKindDto> {
    return this.strategyScriptService.listAllSignalSourceChoices(signal)
  }

  async saveStrategyScript(strategyScriptWriteDto: StrategyScriptWriteDto): Promise<StrategyScriptDto> {
    return this.strategyScriptService.saveStrategyScript(strategyScriptWriteDto)
  }

  async switchStrategyScriptUsage(id: number, usage: StrategyScriptUsage): Promise<void> {
    return this.strategyScriptService.switchStrategyScriptUsage(id, usage)
  }

  listUsageOptions(): StrategyScriptUsageOptionDto[] {
    return this.strategyScriptService.listUsageOptions()
  }

  async deleteStrategyScript(id: number): Promise<void> {
    return this.strategyScriptService.deleteStrategyScript(id)
  }

  async publishStrategyScript(id: number): Promise<void> {
    return this.strategyScriptService.publishStrategyScript(id)
  }

  async withdrawStrategyScript(id: number): Promise<void> {
    return this.strategyScriptService.withdrawStrategyScript(id)
  }

  hasUnsavedChanges(
    loadedContent: StrategyScriptContentDto | null,
    currentContent: StrategyScriptContentDto,
  ): boolean {
    return this.strategyScriptService.hasUnsavedChanges(loadedContent, currentContent)
  }
}
