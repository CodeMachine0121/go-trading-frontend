import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { InFlightRequestSharing } from '~/infrastructure/proxy/in-flight-request-sharing'

class CachedEntry<TResult> {
  constructor(
    readonly value: TResult,
    readonly expiresAt: number,
  ) {}
}

/**
 * 短 TTL 快取加上在途共享。
 *
 * 僅快取成功的結果（失敗不快取），並以單調遞增 `generation` 防止失效前的過期在途回應
 * 在完成後寫回快取。失效時會推進世代鍵，讓後續請求立刻重新發送而不共用過期在途請求。
 */
export class ShortTtlCache<TResult> {
  private readonly inFlight = new InFlightRequestSharing<TResult>()
  private cached: CachedEntry<TResult> | null = null
  private generation = 0

  constructor(private readonly ttlMs: number) {}

  getOrLoad(
    loader: (signal: AbortSignal) => Promise<TResult>,
    signal?: AbortSignal,
  ): Promise<TResult> {
    if (signal?.aborted) {
      return Promise.reject(new RequestAbortedError())
    }

    if (this.cached !== null && Date.now() < this.cached.expiresAt) {
      return Promise.resolve(this.cached.value)
    }

    const loadGeneration = this.generation

    return this.inFlight.share(String(loadGeneration), async (sharedSignal) => {
      const value = await loader(sharedSignal)
      if (this.generation === loadGeneration) {
        this.cached = new CachedEntry(value, Date.now() + this.ttlMs)
      }

      return value
    }, signal)
  }

  invalidate(): void {
    this.cached = null
    this.generation += 1
  }
}
