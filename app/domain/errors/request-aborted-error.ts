/**
 * 呼叫端主動中止請求（例如切換標的、重發較新請求或元件卸載）。
 *
 * 刻意不繼承 `LocalizedError`：主動中止是預期內的流程控制，不應顯示成畫面錯誤橫幅。
 */
export class RequestAbortedError extends Error {
  constructor(options?: ErrorOptions) {
    super('Request aborted', options)
    this.name = 'RequestAbortedError'
  }
}
