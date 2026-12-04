import type { IStrategyBotProxy } from '~/domain/interface/i-strategy-bot-proxy'
import type { StrategyBotWriteDomain } from '~/domain/models/domains/strategy-bot-write-domain'
import { StrategyBotRunRecord } from '~/domain/models/entities/strategy-bot-run-record'
import { StrategyBot } from '~/domain/models/entities/strategy-bot'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { StrategyBotNameConflictError } from '~/domain/errors/strategy-bot-name-conflict-error'
import { StrategyBotNotFoundError } from '~/domain/errors/strategy-bot-not-found-error'
import { StrategyBotRunningError } from '~/domain/errors/strategy-bot-running-error'
import { TradingStrategyNotFoundError } from '~/domain/errors/trading-strategy-not-found-error'
import { TelegramNotConfiguredError } from '~/domain/errors/telegram-not-configured-error'
import { AutoOrderRefusedError } from '~/domain/errors/auto-order-refused-error'
import { StrategyBotEntryOrderOutstandingError } from '~/domain/errors/strategy-bot-entry-order-outstanding-error'
import { AUTO_ORDER_REFUSAL_REASONS } from '~/domain/models/vo/auto-order-refusal-reason-vo'
import type { BackendRequestValue } from '~/infrastructure/proxy/backend-api-proxy'
import { BackendApiProxy } from '~/infrastructure/proxy/backend-api-proxy'
import type { StrategyBotRunStateVo } from '~/domain/models/vo/strategy-bot-run-state-vo'
import type { StrategyBotHaltReasonVo } from '~/domain/models/vo/strategy-bot-halt-reason-vo'
import Decimal from 'decimal.js'
import { AutoOrderPositionVo } from '~/domain/models/vo/auto-order-position-vo'
import { ContractAutoOrderResult } from '~/domain/models/entities/contract-auto-order-result'
import { PositionPlanDto } from '~/domain/models/dto/position-plan-dto'
import type { PositionSizingMode } from '~/domain/models/vo/position-sizing-mode-vo'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'
import { MarketDataKindDomain } from '~/domain/models/domains/market-data-kind-domain'
import { STRATEGY_BOT_LIMITS } from '~/domain/models/vo/strategy-bot-limits-vo'
import { StrategyBotWatchedSymbol } from '~/domain/models/entities/strategy-bot-watched-symbol'
import type { StrategyBotRunRecordQueryDto } from '~/domain/models/dto/strategy-bot-run-record-query-dto'
import { StrategyBotWatchedSymbolNotRemovableError } from '~/domain/errors/strategy-bot-watched-symbol-not-removable-error'
import { STRATEGY_BOT_WATCHED_SYMBOL_REMOVAL_REFUSAL_REASONS } from '~/domain/models/vo/strategy-bot-watched-symbol-removal-refusal-reason-vo'
import { StrategyBotTradingDirectionLockedError } from '~/domain/errors/strategy-bot-trading-direction-locked-error'
import { StrategyBotNotificationsDto } from '~/domain/models/dto/strategy-bot-notifications-dto'
import {
  STRATEGY_BOT_DEFAULT_TRADING_DIRECTIONS,
  StrategyBotTradingDirectionsDomain,
} from '~/domain/models/domains/strategy-bot-trading-directions-domain'

const STRATEGY_BOTS_ENDPOINT = '/strategy-bots'

/** 對齊後端策略機器人單輪 120 秒上限（加 10 秒餘裕）。 */
const RUN_ROUND_NOW_TIMEOUT_MILLISECONDS = 130_000

/** 後端用這兩個狀態碼分別表示「看不到那一台」與「有一條規則擋著」。只有這裡需要知道。 */
const NOT_FOUND_STATUS = 404
const CONFLICT_STATUS = 409

const ENTRY_ORDER_OUTSTANDING_REASON = 'autoOrderEntryOutstanding'

/** 自動下單開著時改交易方向：下一步是去詳細頁關掉自動下單，不是改表單。 */
const TRADING_DIRECTION_AUTO_ORDER_ON_REASON = 'tradingDirectionAutoOrderOn'

/**
 * 後端說「還沒完成 Telegram 設定」時，訊息裡一定有的那幾個字。
 *
 * 靠訊息內容認它，是因為後端把它與其他幾種「這份請求不合規則」歸在同一個狀態碼下——
 * 而這一種與那些完全不同：**它要離開這個畫面才解得掉**。認得出它，
 * 畫面才給得出一條到帳號設定的路。
 */
// translation-exempt：比對的是後端回覆原文裡的字，不是畫面要說的話。
const DELIVERY_NOT_CONFIGURED_HINT = 'Telegram 設定'

/** 後端說「這台正在執行中」時，訊息裡一定有的那幾個字。 */
// translation-exempt：比對的是後端回覆原文裡的字，不是畫面要說的話。
const BOT_RUNNING_HINT = '執行中'

/** 後端回來的一輪。時間是字串，在這裡就收成一個瞬間，不讓 wire 格式進 domain。 */
type StrategyBotRunRecordWire = {
  runNumber: number
  symbol: string
  ranAt: string
  result: string
  /**
   * 那一輪建議的三個數字。
   *
   * 三個都可以沒有，而沒有是常態：後端對沒有建議的那幾輪**整個欄位不回**，
   * 所以「沒有」與「零」分得出來——止損價真的可以是零。
   */
  suggestedStake?: string | null
  suggestedStopLossPrice?: string | null
  suggestedTakeProfitPrice?: string | null
  /** 合約那一輪有建議時才有：方向（`long`／`short`）、槓桿倍數與名目。現貨整個不回。 */
  suggestedDirection?: string | null
  suggestedLeverage?: string | null
  suggestedNotional?: string | null
  /** 那一輪排入了自動下單才有。 */
  autoOrder?: ContractAutoOrderResultWire | null
}

/** 後端回來的一輪下單結果。數字沒做到那一步就整個不回。 */
type ContractAutoOrderResultWire = {
  status: string
  action?: string
  closedQuantity?: string | null
  closeAveragePrice?: string | null
  openedQuantity?: string | null
  openAveragePrice?: string | null
  stopLossPrice?: string | null
  takeProfitPrice?: string | null
  protectionMissing?: boolean
  reason?: string
  referencePrice?: string | null
  entrySlippageTolerancePercentage?: string | null
  requestedQuantity?: string | null
  entryLimitPrice?: string | null
  entryStatus?: string
  entryExecutedQuantity?: string | null
  entrySlippagePercentage?: string | null
}

/** 後端回來的機器人持倉：合約機器人才有，方向空手時是空字串。 */
type AutoOrderPositionWire = {
  direction?: string
  quantity?: string
}

/**
 * 後端回來的那一組部位規劃。整組可以沒有——那台機器人就是不建議部位。
 *
 * 首字大寫的那一組是舊版後端的拼法：它曾經把這一組以欄位原名交出來，
 * 而這一側一直照小寫讀，於是讀到的永遠是空的。兩種都認，後端換成一致的拼法前後都讀得到。
 */
type PositionPlanWire = {
  capital?: string | null
  sizingMode?: string | null
  sizingValue?: string | null
  stopLossPercentage?: string | null
  takeProfitPercentage?: string | null
  /** 只有合約機器人有。 */
  leverage?: string | null
  Capital?: string | null
  SizingMode?: string | null
  SizingValue?: string | null
  StopLossPercentage?: string | null
  TakeProfitPercentage?: string | null
}

type StrategyBotWatchedSymbolWire = {
  symbol: string
  lastSentSignal?: string
  conflicting?: boolean
  haltReason?: string
  /** 只有合約機器人有。 */
  autoOrderPosition?: AutoOrderPositionWire | null
  allocationPercentage?: string | number | null
}

type StrategyBotWire = {
  id: number
  name: string
  watchedSymbols?: StrategyBotWatchedSymbolWire[] | null
  triggerIntervalMinutes: number
  tradingStrategyId: number
  tradingStrategyName?: string
  runState: string
  haltReason?: string
  positionPlan?: PositionPlanWire | null
  /** 舊版後端不回，那一台就是現貨機器人。 */
  marketDataKind?: string
  autoOrderEnabled?: boolean
  /** 舊版後端不回，讀作交易服務對既有機器人的預設。 */
  autoOrderEntrySlippageTolerancePercentage?: string | null
  /** 只有合約機器人有；舊版後端不回，讀作兩個都選（多空反手）。 */
  tradingDirections?: string[] | null
  /** 舊版後端不回；每一格缺了就是那一格的預設（買入開、賣出開、持有關）。 */
  notifications?: { buy?: boolean, sell?: boolean, hold?: boolean } | null
}

/**
 * Proxy：打策略機器人的七條路由，並把四種各自要做不同事的拒絕分出來。
 *
 * 四種分開，是因為它們要使用者做的事完全不同：改名字、換一支策略腳本、
 * 先按停止、**離開這個畫面去設定 Telegram**。合成一句「請求被拒絕」，
 * 就沒有人知道該往哪走。
 */
export class StrategyBotProxy extends BackendApiProxy implements IStrategyBotProxy {
  async listStrategyBots(marketDataKind: MarketDataKind): Promise<StrategyBot[]> {
    // 只請後端交出這一種：篩選是它的規則，這一側不再篩一次。
    const botsWire = await this.requestBackend<StrategyBotWire[]>(
      STRATEGY_BOTS_ENDPOINT, { query: { marketDataKind } })

    return (botsWire ?? []).map(botWire => this.toStrategyBot(botWire))
  }

  async getStrategyBot(id: number): Promise<StrategyBot> {
    return this.requestStrategyBot(`${STRATEGY_BOTS_ENDPOINT}/${id}`, 'GET')
  }

  async createStrategyBot(strategyBotWriteDomain: StrategyBotWriteDomain): Promise<StrategyBot> {
    return this.requestStrategyBot(
      STRATEGY_BOTS_ENDPOINT, 'POST', this.toBody(strategyBotWriteDomain))
  }

  async updateStrategyBot(strategyBotWriteDomain: StrategyBotWriteDomain): Promise<StrategyBot> {
    return this.requestStrategyBot(
      `${STRATEGY_BOTS_ENDPOINT}/${strategyBotWriteDomain.id}`,
      'PUT',
      this.toBody(strategyBotWriteDomain))
  }

  async deleteStrategyBot(id: number): Promise<void> {
    try {
      await this.requestBackend<null>(
        `${STRATEGY_BOTS_ENDPOINT}/${id}`, { method: 'DELETE' })
    }
    catch (error: unknown) {
      throw this.strategyBotFailureOf(error)
    }
  }

  /**
   * 開著與關著打的是同一個子資源，只差在方法——它們說的是同一件事的兩個方向
   * （「這台開著」成立或不成立），所以它們的失敗翻譯也一定相同。
   */
  async startStrategyBot(id: number): Promise<StrategyBot> {
    return this.requestStrategyBot(`${STRATEGY_BOTS_ENDPOINT}/${id}/power`, 'POST')
  }

  async stopStrategyBot(id: number): Promise<StrategyBot> {
    return this.requestStrategyBot(`${STRATEGY_BOTS_ENDPOINT}/${id}/power`, 'DELETE')
  }

  /**
   * 不等排程，現在就跑一輪。
   *
   * 它與排程那一輪走的是同一條路，所以它送不送訊息、記不記進歷史，都與它自己跑
   * 一模一樣——這顆鍵要用來確認的正是那件事。
   */
  async runRoundNow(id: number): Promise<StrategyBot> {
    return this.requestStrategyBot(
      `${STRATEGY_BOTS_ENDPOINT}/${id}/runs`,
      'POST',
      undefined,
      RUN_ROUND_NOW_TIMEOUT_MILLISECONDS,
    )
  }

  async listRunRecords(query: StrategyBotRunRecordQueryDto): Promise<StrategyBotRunRecord[]> {
    try {
      const runRecordsWire = await this.requestBackend<StrategyBotRunRecordWire[]>(
        `${STRATEGY_BOTS_ENDPOINT}/${query.strategyBotId}/runs`,
        query.symbol === null ? {} : { query: { symbol: query.symbol } })

      return (runRecordsWire ?? []).map(runRecordWire => new StrategyBotRunRecord(
        runRecordWire.runNumber,
        runRecordWire.symbol,
        new Date(runRecordWire.ranAt),
        runRecordWire.result,
        this.toSuggestedFigure(runRecordWire.suggestedStake),
        this.toSuggestedFigure(runRecordWire.suggestedStopLossPrice),
        this.toSuggestedFigure(runRecordWire.suggestedTakeProfitPrice),
        runRecordWire.suggestedDirection ?? null,
        this.toSuggestedFigure(runRecordWire.suggestedLeverage),
        this.toSuggestedFigure(runRecordWire.suggestedNotional),
        // 沒有下單的那一輪後端整個不回；有下單時數字沒做到那一步也不回。
        runRecordWire.autoOrder === undefined || runRecordWire.autoOrder === null
          ? null
          : new ContractAutoOrderResult(
              runRecordWire.autoOrder.status,
              runRecordWire.autoOrder.action ?? '',
              this.toSuggestedFigure(runRecordWire.autoOrder.closedQuantity),
              this.toSuggestedFigure(runRecordWire.autoOrder.closeAveragePrice),
              this.toSuggestedFigure(runRecordWire.autoOrder.openedQuantity),
              this.toSuggestedFigure(runRecordWire.autoOrder.openAveragePrice),
              this.toSuggestedFigure(runRecordWire.autoOrder.stopLossPrice),
              this.toSuggestedFigure(runRecordWire.autoOrder.takeProfitPrice),
              runRecordWire.autoOrder.protectionMissing ?? false,
              runRecordWire.autoOrder.reason ?? '',
              this.toSuggestedFigure(runRecordWire.autoOrder.referencePrice),
              this.toSuggestedFigure(runRecordWire.autoOrder.entrySlippageTolerancePercentage),
              this.toSuggestedFigure(runRecordWire.autoOrder.requestedQuantity),
              this.toSuggestedFigure(runRecordWire.autoOrder.entryLimitPrice),
              runRecordWire.autoOrder.entryStatus ?? '',
              this.toSuggestedFigure(runRecordWire.autoOrder.entryExecutedQuantity),
              this.toSuggestedFigure(runRecordWire.autoOrder.entrySlippagePercentage),
            ),
      ))
    }
    catch (error: unknown) {
      throw this.strategyBotFailureOf(error)
    }
  }

  async enableAutoOrder(id: number): Promise<StrategyBot> {
    return this.requestStrategyBot(`${STRATEGY_BOTS_ENDPOINT}/${id}/auto-order`, 'POST')
  }

  async disableAutoOrder(id: number): Promise<StrategyBot> {
    return this.requestStrategyBot(`${STRATEGY_BOTS_ENDPOINT}/${id}/auto-order`, 'DELETE')
  }

  /**
   * 每一條會交回一台機器人的路徑都走這裡：送出、正規化、翻譯失敗。
   *
   * 七條路由裡有五條長這樣，所以這一段有一個名字；把它抄五次，第五次就是那個
   * 忘記翻譯失敗的地方。
   */
  private async requestStrategyBot(
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    body?: Record<string, BackendRequestValue>,
    timeoutMs?: number,
  ): Promise<StrategyBot> {
    try {
      const botWire = await this.requestBackend<StrategyBotWire>(path, { method, body, timeoutMs })

      return this.toStrategyBot(botWire)
    }
    catch (error: unknown) {
      throw this.strategyBotFailureOf(error)
    }
  }

  /**
   * 把後端的拒絕翻成一種說得出下一步的失敗。
   *
   * 409 之下有兩種：撞名要改名字，執行中要先按停止。它們共用一個狀態碼，
   * 所以只能靠訊息分辨——而分辨得出來是值得的，因為兩種要做的事不一樣。
   */
  private strategyBotFailureOf(error: unknown): unknown {
    if (!(error instanceof BackendRequestRejectedError)) {
      return error
    }

    if (error.status === NOT_FOUND_STATUS) {
      // 指名一份看不到的交易策略，後端也回這一個狀態碼。兩者靠訊息分開，
      // 因為要做的事不同：一個去挑別的規則，一個是這一台根本不在了。
      // translation-exempt：比對的是後端回覆原文裡的字，不是畫面要說的話。
      return error.message.includes('策略機器人')
        ? new StrategyBotNotFoundError(error.message, { cause: error })
        : new TradingStrategyNotFoundError(error.message, { cause: error })
    }

    const autoOrderRefusalReason = AUTO_ORDER_REFUSAL_REASONS
      .find(reason => reason === error.reason)
    if (error.status === CONFLICT_STATUS && autoOrderRefusalReason !== undefined) {
      return new AutoOrderRefusedError(error.message, autoOrderRefusalReason, { cause: error })
    }

    const watchedSymbolRemovalRefusalReason = STRATEGY_BOT_WATCHED_SYMBOL_REMOVAL_REFUSAL_REASONS
      .find(reason => reason === error.reason)
    if (error.status === CONFLICT_STATUS && watchedSymbolRemovalRefusalReason !== undefined) {
      return new StrategyBotWatchedSymbolNotRemovableError(watchedSymbolRemovalRefusalReason, { cause: error })
    }

    if (error.status === CONFLICT_STATUS && error.reason === TRADING_DIRECTION_AUTO_ORDER_ON_REASON) {
      return new StrategyBotTradingDirectionLockedError({ cause: error })
    }

    if (error.status === CONFLICT_STATUS && error.reason === ENTRY_ORDER_OUTSTANDING_REASON) {
      return new StrategyBotEntryOrderOutstandingError({ cause: error })
    }

    if (error.status === CONFLICT_STATUS) {
      return error.message.includes(BOT_RUNNING_HINT)
        ? new StrategyBotRunningError(error.message, { cause: error })
        : new StrategyBotNameConflictError(error.message, { cause: error })
    }

    if (error.message.includes(DELIVERY_NOT_CONFIGURED_HINT)) {
      return new TelegramNotConfiguredError(error.message, { cause: error })
    }

    return error
  }

  private toBody(
    strategyBotWriteDomain: StrategyBotWriteDomain,
  ): Record<string, BackendRequestValue> {
    const writeDto = strategyBotWriteDomain.sendable

    // 這裡不再自己去空白：正規化是 StrategyBotWriteDomain.sendable 整份一起做的。
    // 在這裡補一格，就是讓「哪幾格正規化過」有兩個答案。
    const body: Record<string, BackendRequestValue> = {
      name: writeDto.name,
      symbols: writeDto.symbols,
      tradingStrategyId: writeDto.tradingStrategyId,
      triggerIntervalMinutes: writeDto.triggerIntervalMinutes,
      marketDataKind: writeDto.marketDataKind,
      ...(writeDto.autoOrderEntrySlippageTolerancePercentage === null
        ? {}
        : { autoOrderEntrySlippageTolerancePercentage: writeDto.autoOrderEntrySlippageTolerancePercentage.toString() }),
      // 現貨機器人沒有交易方向，整個鍵都不放：交易服務對現貨送來的方向一律拒絕。
      ...(writeDto.tradingDirections === null ? {} : { tradingDirections: [...writeDto.tradingDirections] }),
      notifications: {
        buy: writeDto.notifications.buy,
        sell: writeDto.notifications.sell,
        hold: writeDto.notifications.hold,
      },
    }

    // 沒有部位規劃就**整個鍵都不放**，而不是放一組零。
    // 後端讀零與讀「沒有」是同一件事，但送一組零過去，
    // 讀這段程式的人會以為這一側替他填了什麼。
    if (writeDto.positionPlan !== null) {
      body.positionPlan = {
        // 金額一律以字串送，理由與回來時相同：它是精確小數。
        capital: writeDto.positionPlan.capital.toString(),
        sizingMode: writeDto.positionPlan.sizingMode,
        sizingValue: writeDto.positionPlan.sizingValue.toString(),
        stopLossPercentage: writeDto.positionPlan.stopLossPercentage.toString(),
        takeProfitPercentage: writeDto.positionPlan.takeProfitPercentage.toString(),
        // 現貨機器人沒有這一格，整個鍵都不放：送一個 1 過去，讀的人會以為現貨也談得到槓桿。
        ...(writeDto.positionPlan.leverage === null
          ? {}
          : { leverage: writeDto.positionPlan.leverage.toString() }),
        ...(writeDto.positionPlan.capitalAllocations.length === 0
          ? {}
          : {
              capitalAllocations: writeDto.positionPlan.capitalAllocations.map(capitalAllocation => ({
                symbol: capitalAllocation.symbol,
                allocationPercentage: capitalAllocation.allocationPercentage.toString(),
              })),
            }),
      }
    }

    return body
  }

  /**
   * 後端那一組部位規劃讀成領域看得懂的形狀，或 `null`。
   *
   * **資金非正就是 `null`**——那是後端自己的規則（資金是這一組的開關），
   * 這一側照它講而不是再定一條。一個還沒認得這個欄位的後端不回它，
   * 而那也讀作 `null`。
   */
  private toPositionPlan(
    marketDataKind: MarketDataKindDomain,
    positionPlanWire?: PositionPlanWire | null,
  ): PositionPlanDto | null {
    const capital = new Decimal(positionPlanWire?.capital ?? positionPlanWire?.Capital ?? 0)
    // 大於零，不是 `isPositive()`：decimal.js 的零是正的，
    // 而零正是後端表示「沒有部位規劃」的方式。
    if (!capital.greaterThan(0)) {
      return null
    }

    return new PositionPlanDto(
      capital,
      (positionPlanWire?.sizingMode || positionPlanWire?.SizingMode || 'allIn') as PositionSizingMode,
      new Decimal(positionPlanWire?.sizingValue ?? positionPlanWire?.SizingValue ?? 0),
      new Decimal(positionPlanWire?.stopLossPercentage ?? positionPlanWire?.StopLossPercentage ?? 0),
      new Decimal(positionPlanWire?.takeProfitPercentage ?? positionPlanWire?.TakeProfitPercentage ?? 0),
      // 合約機器人沒回槓桿就是一倍（後端的讀法）；現貨機器人一律沒有這一格。
      marketDataKind.toStrategyBotPageDto().takesLeverage
        ? new Decimal(positionPlanWire?.leverage ?? 1)
        : null,
    )
  }

  /** 那一輪建議過的一個數字，或 `null`。零與沒有是兩回事。 */
  private toSuggestedFigure(figure?: string | null): Decimal | null {
    return figure === undefined || figure === null ? null : new Decimal(figure)
  }

  private toHaltReason(haltReason?: string): StrategyBotHaltReasonVo | null {
    return (haltReason ?? '') === '' ? null : haltReason as StrategyBotHaltReasonVo
  }

  private toStrategyBot(botWire: StrategyBotWire): StrategyBot {
    const marketDataKind = new MarketDataKindDomain(botWire.marketDataKind ?? '')

    return new StrategyBot(
      botWire.id,
      botWire.name,
      (botWire.watchedSymbols ?? []).map(watchedSymbolWire => new StrategyBotWatchedSymbol(
        watchedSymbolWire.symbol,
        watchedSymbolWire.lastSentSignal ?? '',
        watchedSymbolWire.conflicting ?? false,
        this.toHaltReason(watchedSymbolWire.haltReason),
        watchedSymbolWire.autoOrderPosition === undefined || watchedSymbolWire.autoOrderPosition === null
          ? null
          : new AutoOrderPositionVo(
              watchedSymbolWire.autoOrderPosition.direction ?? '',
              new Decimal(watchedSymbolWire.autoOrderPosition.quantity ?? '0')),
        new Decimal(watchedSymbolWire.allocationPercentage ?? STRATEGY_BOT_LIMITS.allocationPercentageMaximum),
      )),
      botWire.triggerIntervalMinutes,
      botWire.tradingStrategyId,
      botWire.tradingStrategyName ?? '',
      botWire.runState as StrategyBotRunStateVo,
      this.toHaltReason(botWire.haltReason),
      this.toPositionPlan(marketDataKind, botWire.positionPlan),
      marketDataKind.value,
      botWire.autoOrderEnabled ?? false,
      this.toSuggestedFigure(botWire.autoOrderEntrySlippageTolerancePercentage)
      ?? new Decimal(STRATEGY_BOT_LIMITS.entrySlippageToleranceDefaultPercentage),
      this.toTradingDirections(marketDataKind, botWire.tradingDirections),
      this.toNotifications(botWire.notifications),
    )
  }

  /**
   * 合約機器人的交易方向。沒回或回了空的（舊版後端）讀作兩個都選，那是交易服務對沒說的讀法；
   * 現貨機器人一律沒有——就算後端多給了，也不把它讀成有。
   */
  private toTradingDirections(
    marketDataKind: MarketDataKindDomain,
    tradingDirectionsWire?: string[] | null,
  ) {
    if (!marketDataKind.toStrategyBotPageDto().takesTradingDirections) {
      return []
    }

    const directions = new StrategyBotTradingDirectionsDomain(tradingDirectionsWire ?? []).directions

    return directions.length === 0 ? STRATEGY_BOT_DEFAULT_TRADING_DIRECTIONS : directions
  }

  /** 三個通知開關；缺了哪一格就是那一格的預設。 */
  private toNotifications(
    notificationsWire?: { buy?: boolean, sell?: boolean, hold?: boolean } | null,
  ): StrategyBotNotificationsDto {
    const defaults = new StrategyBotNotificationsDto()

    return new StrategyBotNotificationsDto(
      notificationsWire?.buy ?? defaults.buy,
      notificationsWire?.sell ?? defaults.sell,
      notificationsWire?.hold ?? defaults.hold,
    )
  }
}
