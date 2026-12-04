import { RequestAbortedError } from '~/domain/errors/request-aborted-error'

class SharedRequestEntry<TResult> {
  waiterCount = 0

  constructor(
    readonly controller: AbortController,
    readonly promise: Promise<TResult>,
  ) {}
}

/**
 * 同一個要求還在路上時，後到的人等同一份回來，不再送第二次。
 *
 * 只記在路上的：回來（成功或失敗）就忘記，所以不是快取，失敗也不會被記住。
 * 支援多位等待者各自攜帶 `AbortSignal`：單一等待者中止只會拒絕他自己，
 * 直到最後一位等待者也中止時，才中止底層共用請求並清掉索引。
 */
export class InFlightRequestSharing<TResult> {
  private readonly requestsInFlight = new Map<string, SharedRequestEntry<TResult>>()

  share(
    requestKey: string,
    request: (signal: AbortSignal) => Promise<TResult>,
    callerSignal?: AbortSignal,
  ): Promise<TResult> {
    if (callerSignal?.aborted) {
      return Promise.reject(new RequestAbortedError())
    }

    let entry = this.requestsInFlight.get(requestKey)
    if (entry === undefined) {
      const controller = new AbortController()
      const sharedPromise = request(controller.signal).finally(() => {
        if (this.requestsInFlight.get(requestKey)?.controller === controller) {
          this.requestsInFlight.delete(requestKey)
        }
      })
      const createdEntry = new SharedRequestEntry<TResult>(controller, sharedPromise)
      this.requestsInFlight.set(requestKey, createdEntry)
      entry = createdEntry
    }

    entry.waiterCount += 1
    const activeEntry = entry

    if (callerSignal === undefined) {
      return activeEntry.promise.finally(() => {
        activeEntry.waiterCount = Math.max(0, activeEntry.waiterCount - 1)
      })
    }

    return new Promise<TResult>((resolve, reject) => {
      let settled = false

      const onAbort = () => {
        if (settled) {
          return
        }
        settled = true
        activeEntry.waiterCount -= 1
        if (activeEntry.waiterCount <= 0) {
          if (this.requestsInFlight.get(requestKey) === activeEntry) {
            this.requestsInFlight.delete(requestKey)
          }
          activeEntry.controller.abort()
        }
        reject(new RequestAbortedError())
      }

      callerSignal.addEventListener('abort', onAbort, { once: true })

      activeEntry.promise.then(
        (result) => {
          if (settled) {
            return
          }
          settled = true
          callerSignal.removeEventListener('abort', onAbort)
          activeEntry.waiterCount = Math.max(0, activeEntry.waiterCount - 1)
          resolve(result)
        },
        (error: unknown) => {
          if (settled) {
            return
          }
          settled = true
          callerSignal.removeEventListener('abort', onAbort)
          activeEntry.waiterCount = Math.max(0, activeEntry.waiterCount - 1)
          reject(error)
        },
      )
    })
  }
}
