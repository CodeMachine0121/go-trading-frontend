import type { LiveKCandleUpdate } from '~/domain/models/entities/live-k-candle-update'

/**
 * 「持續跟著一個交易標的」這個能力的契約。以能力命名，不綁供應商。
 *
 * 回傳的是**怎麼停**。不另外定義一個訂閱物件——停止是唯一需要的操作，
 * 一個函式就是完整的契約，呼叫端也不可能拿著它卻不知道怎麼收尾。
 */
export interface ILiveKCandleProxy {
  /**
   * @param onResume 每一次因為分頁在背景而暫停、之後接回來時叫一次，帶著暫停是從何時開始的。
   *   暫停期間收不到任何更新，要不要補上那一段由呼叫端判斷。
   */
  followKCandles(
    symbol: string,
    onUpdate: (update: LiveKCandleUpdate) => void,
    onResume?: (pausedSince: Date) => void,
  ): () => void
}
