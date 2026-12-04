import { LocalizedError } from '~/domain/errors/localized-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * 哨兵錯誤：後端請求逾時未回應。
 *
 * 與 `BackendUnreachableError` 分開，讓使用者區分「後端計算或回應逾時（可重試）」
 * 與「連不上後端或 CORS 設定問題」。
 */
export class BackendRequestTimeoutError extends LocalizedError {
  constructor(public readonly endpoint: string, options?: ErrorOptions) {
    super(new LocalizedTextVo(
      '後端請求逾時，系統沒有在時限內回應，請稍後再試。',
      'The backend request timed out before responding. Please try again shortly.',
    ), options)
    this.name = 'BackendRequestTimeoutError'
  }
}
