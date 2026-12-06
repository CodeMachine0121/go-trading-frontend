import type { IIndicatorCalculationProxy } from '~/domain/interface/i-indicator-calculation-proxy'
import type { IndicatorCalculationRequestDomain } from '~/domain/models/domains/indicator-calculation-request-domain'
import { IndicatorCalculation } from '~/domain/models/entities/indicator-calculation'
import type { IndicatorScalarValue } from '~/domain/models/vo/indicator-value-vo'
import { IndicatorValueVo } from '~/domain/models/vo/indicator-value-vo'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { IndicatorCalculationFieldError } from '~/domain/errors/indicator-calculation-field-error'
import { IndicatorScriptFailedError } from '~/domain/errors/indicator-script-failed-error'
import { StrategyScriptParameterNotDeclaredError } from '~/domain/errors/strategy-script-parameter-not-declared-error'
import { CandleCoverageShortfallDomain } from '~/domain/models/domains/candle-coverage-shortfall-domain'
import { MarketClosedThroughoutDomain } from '~/domain/models/domains/market-closed-throughout-domain'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { BackendApiProxy } from '~/infrastructure/proxy/backend-api-proxy'
import type { MarketDataKind } from '~/domain/models/vo/market-data-kind-vo'

/**
 * 兩種行情各自一條路：同一份請求、同一份回應、同一套拒絕，只差在交易服務要讀哪一種行情。
 * 哪一條由請求說——那是這一次要算什麼的一部分，不是這個 proxy 的設定。
 */
const INDICATOR_CALCULATIONS_ENDPOINTS: Readonly<Record<MarketDataKind, string>> = {
  kCandle: '/indicator-calculations',
  contractKCandle: '/contract-indicator-calculations',
}

/** 後端用這個狀態碼表示「請求沒問題，是算式跑不起來」。只有這裡需要知道這件事。 */
const SCRIPT_FAILED_STATUS = 422

/** 對齊後端指標計算上限（含最長 180 秒訂單流歷史壓縮檔下載）。 */
const INDICATOR_CALCULATION_TIMEOUT_MILLISECONDS = 180_000

/**
 * 後端指名這一格時用的詞彙。它說的是「要看哪一段的起點」——那是它的說法；
 * 這個畫面把同一件事畫成「要看多長」，所以翻譯發生在這裡。
 * 後端沒有理由知道畫面把它畫成了什麼。
 *
 * **這個常數換過一次名字。** 後端曾經指名「根數」，改成收一段區間之後改指起點。
 * 沒跟著改的話那一句不會消失，只會從欄位旁邊掉下來變成一則籠統的錯誤——
 * 壞得很安靜，所以它有一個直接釘住它的測試。
 */
const OBSERVATION_WINDOW_START_FIELD = 'startTime'

/**
 * 後端回傳的原始 wire 形狀，只存在於本檔內。
 * values 的鍵是算式自己決定的指標名稱，值的形狀則跟著這次的指標值種類走——
 * 一個數字、一串數字、一個是非，或一串是非；
 * 算式什麼都沒放進結果時它可能整個是空的（`null`），那仍是一次成功的計算。
 */
type IndicatorWireValue = number | number[] | boolean | boolean[]

type IndicatorCalculationWire = {
  symbol: string
  interval: string
  usedCandleCount: number
  /**
   * 填滿這一段要幾根。舊版的系統不回這一項，那時它是 `undefined`——
   * 收成 `null` 往內傳，讓「系統沒說」與「填滿要 0 根」分得開。
   *
   * 它**不叫** `candleCount`：送出去的那個 `candleCount` 是「要為幾個位置拿到值」，
   * 這個已經含了回看根數，兩者本來就不會相等。同名會招來一個不存在的落差。
   */
  requiredCandleCount?: number
  /** 這次讀了哪幾根，由早到晚；後端一律以世界標準時間的字串給。 */
  openTimes: string[] | null
  resultType: string
  values: Record<string, IndicatorWireValue> | null
  /**
   * 「一個信號」種類下的產出：一個 `buy` / `sell` / `hold`，沒有指標名稱。
   * 其餘四種種類下後端不給這個欄位（`undefined`）。
   */
  signal?: string | null
}

/** Proxy：打指標計算端點，並把「算式的問題」從一般的拒絕裡分出來。 */
export class IndicatorCalculationProxy extends BackendApiProxy implements IIndicatorCalculationProxy {
  /** 算一次——使用者按了試跑、或在圖上加了一支，正在等它的結果。 */
  async calculateIndicator(
    indicatorCalculationRequestDomain: IndicatorCalculationRequestDomain,
    signal?: AbortSignal,
  ): Promise<IndicatorCalculation> {
    return this.sendCalculation(indicatorCalculationRequestDomain, false, signal)
  }

  /**
   * 跟著最新那一根重算：K 線圖表上一根走完了，畫面自己把圖上的指標重算一次。
   *
   * 與 `calculateIndicator` 是同一份請求、同一份翻譯，只差在它是**背景的**——
   * 使用者什麼都沒按，而它每一根走完就發生一次；算進頂端那條進度條，它就會規律地閃。
   */
  async recalculateIndicator(
    indicatorCalculationRequestDomain: IndicatorCalculationRequestDomain,
    signal?: AbortSignal,
  ): Promise<IndicatorCalculation> {
    return this.sendCalculation(indicatorCalculationRequestDomain, true, signal)
  }

  private async sendCalculation(
    indicatorCalculationRequestDomain: IndicatorCalculationRequestDomain,
    background: boolean,
    signal?: AbortSignal,
  ): Promise<IndicatorCalculation> {
    try {
      const wire = await this.requestBackend<IndicatorCalculationWire>(
        INDICATOR_CALCULATIONS_ENDPOINTS[indicatorCalculationRequestDomain.marketDataKind.value],
        {
          method: 'POST',
          background,
          signal,
          timeoutMs: INDICATOR_CALCULATION_TIMEOUT_MILLISECONDS,
          body: {
            symbol: indicatorCalculationRequestDomain.symbol,
            aggregationInterval: indicatorCalculationRequestDomain.aggregationInterval.value,
            startTime: indicatorCalculationRequestDomain.observationWindow.startTime.toISOString(),
            // 省略等同「算到現在」，那正是沒指定時後端的預設，因此不必送一個假的現在。
            ...(indicatorCalculationRequestDomain.observationWindow.endTime === null
              ? {}
              : {
                  endTime: indicatorCalculationRequestDomain.observationWindow
                    .endTime.toISOString(),
                }),
            // 指名一支策略腳本時**只送識別碼**：算式、指標值種類與旋鈕宣告都在那一支身上，
            // 再送一份只會多出一個可能與它不一致的答案。帶算式內容時反過來，
            // 那三樣沒有別的地方可以取。
            ...(indicatorCalculationRequestDomain.strategyScriptId === undefined
              ? {
                  resultType: indicatorCalculationRequestDomain.resultType.value,
                  script: indicatorCalculationRequestDomain.script,
                  parameters: indicatorCalculationRequestDomain.parameters.all.map(
                    parameter => ({
                      name: parameter.name,
                      kind: parameter.kind,
                      defaultValue: parameter.value,
                    })),
                }
              : { strategyScriptId: indicatorCalculationRequestDomain.strategyScriptId }),
            // 宣告與這一次的值分兩份送：系統要先知道這支算式**宣告**了哪些名字，
            // 才有辦法在算式取用一個沒宣告的名字時指名說出是哪一個。
            //
            // 這一次的值永遠送出去，空的也送——「一個都沒宣告」與「忘了送」
            // 在收的那一端長得一模一樣，而後者曾經真的發生過：
            // 少了這幾行，每一次計算都收到零個參數，於是算式裡**第一個**
            // 取用參數的那一行失敗，看起來像宣告的順序有影響。
            parameterValues: indicatorCalculationRequestDomain.parameters.all.map(parameter => ({
              name: parameter.name,
              value: parameter.value,
            })),
          },
        },
      )

      return new IndicatorCalculation(
        wire.symbol,
        wire.interval,
        wire.usedCandleCount,
        wire.resultType,
        // 一個值與一串值在 domain 裡存法相同，差別由這次的種類決定，
        // 所以單獨一個值在這裡就被收成長度一的那一串。
        Object.entries(wire.values ?? {}).map(([name, value]) => new IndicatorValueVo(
          name,
          Array.isArray(value) ? (value as IndicatorScalarValue[]) : [value])),
        (wire.openTimes ?? []).map(openTime => new Date(openTime)),
        wire.signal ?? null,
        // 舊版的系統不回這一項；收成 null 讓「系統沒說」與「填滿要 0 根」分得開。
        wire.requiredCandleCount ?? null,
      )
    }
    catch (error: unknown) {
      // 狀態碼只在這一層被解讀：算式跑不起來與請求本身有問題，使用者要改的東西不同。
      // 名字對不上先問：它與「算式跑不動」都是被拒絕，但使用者要去改的地方完全不同。
      // 判準是回應帶回來的那個欄位，不是訊息的文字——文字是寫給人看的。
      if (error instanceof BackendRequestRejectedError && error.parameterName !== undefined) {
        throw new StrategyScriptParameterNotDeclaredError(
          error.parameterName, error.message, { cause: error })
      }

      // 走完的刻度區間連一個值都湊不出來：與「要的太多」一樣有兩條具體的出路，
      // 但**方向正好相反**，所以它是自己的一句話，不併進下面那一條。
      // 判準是拒絕帶回來的那兩個數字，不是訊息的文字——文字是寫給人看的。
      // 那句話由領域決定：這裡只負責認出是哪一種拒絕，不負責措辭。
      if (error instanceof BackendRequestRejectedError
        && error.candleCoverageShortfall !== undefined) {
        throw new IndicatorCalculationFieldError(
          'span',
          new CandleCoverageShortfallDomain(error.candleCoverageShortfall).message(),
          { cause: error })
      }

      // 那一段裡市場根本沒開過：第三種算不出來，而它的出路與另外兩種**都不同**——
      // 換刻度、縮短或拉長區間都不會讓週六長出成交。認它靠系統交出來的那個值，
      // 不靠訊息的文字；那句話由領域決定，這裡只負責認出是哪一種。
      if (error instanceof BackendRequestRejectedError && error.marketClosedThroughout) {
        throw new IndicatorCalculationFieldError(
          'span', new MarketClosedThroughoutDomain().message(), { cause: error })
      }

      // 要的太多了：這一種拒絕有兩條具體的出路，所以它要落在使用者改得動的那一格旁邊，
      // 而不是變成一則籠統的「請求的問題」——後者說了什麼都對，卻指不出下一步。
      if (error instanceof BackendRequestRejectedError
        && error.field === OBSERVATION_WINDOW_START_FIELD) {
        throw new IndicatorCalculationFieldError(
          'span',
          new LocalizedTextVo(
            `${error.message}。請縮短要看的區間，或換粗一點的彙總刻度。`,
            `${error.message}. Shorten the span to view, or pick a coarser aggregation interval.`),
          { cause: error })
      }

      if (error instanceof BackendRequestRejectedError && error.status === SCRIPT_FAILED_STATUS) {
        throw new IndicatorScriptFailedError(error.message, { cause: error })
      }

      throw error
    }
  }
}
