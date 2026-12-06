/** 同一時間最多跑幾個非同步工作，其餘依到達順序排隊。不碰任何領域資料。 */
export class ConcurrencyLimiter {
  private runningCount = 0
  private readonly waitingStarts: Array<() => void> = []

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) {
      throw signal.reason instanceof Error
        ? signal.reason
        : new DOMException('The operation was aborted.', 'AbortError')
    }

    if (this.runningCount < this.limit) {
      this.runningCount += 1
    }
    else {
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          const waitingIndex = this.waitingStarts.indexOf(start)
          if (waitingIndex !== -1) {
            this.waitingStarts.splice(waitingIndex, 1)
          }
          reject(signal?.reason instanceof Error
            ? signal.reason
            : new DOMException('The operation was aborted.', 'AbortError'))
        }
        const start = () => {
          signal?.removeEventListener('abort', onAbort)
          resolve()
        }

        signal?.addEventListener('abort', onAbort, { once: true })
        this.waitingStarts.push(start)
      })
    }

    try {
      if (signal?.aborted) {
        throw signal.reason instanceof Error
          ? signal.reason
          : new DOMException('The operation was aborted.', 'AbortError')
      }

      return await task()
    }
    finally {
      // 名額直接交棒給排隊的下一個，避免新來的插隊。
      const nextStart = this.waitingStarts.shift()
      if (nextStart === undefined) {
        this.runningCount -= 1
      }
      else {
        nextStart()
      }
    }
  }
}
