import type { ISessionStorageProxy } from '~/domain/interface/i-session-storage-proxy'
import { BackendRequestHooks } from '~/infrastructure/proxy/backend-request-hooks'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BackendRequestTimeoutError } from '~/domain/errors/backend-request-timeout-error'
import { BackendServerError } from '~/domain/errors/backend-server-error'
import { BackendUnreachableError } from '~/domain/errors/backend-unreachable-error'
import { RequestAbortedError } from '~/domain/errors/request-aborted-error'
import { SignedOutError } from '~/domain/errors/signed-out-error'
import { CandleCoverageShortfallVo } from '~/domain/models/vo/candle-coverage-shortfall-vo'

/**
 * 後端回應失敗時的原始形狀。go-trading 一律以 `{"message": "..."}` 說明拒絕的原因。
 * 與 wire 型別同理：描述的是外部契約，只存在於本檔內、不外流進 domain。
 */
type BackendFailure = {
  response?: { status: number }
  data?: {
    message?: string
    parameterName?: string
    field?: string
    availableCandleCount?: number
    minimumCandleCount?: number
    observationWindowHoldsNoTrading?: boolean
    lockedUntil?: string
    timeAllowanceSpent?: boolean
    openTradeId?: number
    reason?: string
    failureReason?: string
    ownerActiveLimit?: number
  }
}

/**
 * 送得出去的一個值。
 *
 * 它是遞迴的，因為送出去的內容從策略機器人開始真的有了深度：一棵條件樹是一個群組
 * 裝著幾個群組裝著幾句比對，而深度多少由使用者拼到哪裡決定。
 *
 * 遞迴不等於「什麼都能裝」——這裡列得出每一種允許的形狀，而 `any` 的意思是不再列。
 * 差別在於：打錯一個欄位名仍然編不過，只是欄位可以再往下長一層。
 *
 * `null` 是一個真的值而不是「沒填」：後端有幾個欄位可以是**沒有這一項**，
 * 而那與送 0 或整個省略都不是同一件事。
 */
export type BackendRequestValue
  = | string
    | number
    | boolean
    | null
    | readonly BackendRequestValue[]
    | { readonly [key: string]: BackendRequestValue }

/** 送出去的那一包。 */
export type BackendRequestBody = { readonly [key: string]: BackendRequestValue }

/** 從這個狀態碼開始，代表問題出在後端自己身上，不是這次請求的內容。 */
const SERVER_ERROR_STATUS_FLOOR = 500

/** 後端用這個狀態碼說「這一次沒有帶著有效的身分」。 */
const SIGNED_OUT_STATUS = 401

/** 預設的單次請求時限（30 秒）；重型端點可依後端上限各自覆寫。 */
export const DEFAULT_REQUEST_TIMEOUT_MILLISECONDS = 30_000

export type BackendRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  query?: Record<string, string>
  /**
   * 送出去的內容。值可以是一個巢狀的清單（例如策略腳本的那一份旋鈕），
   * 但仍然逐項具名——沒有一個「什麼都能裝」的位置。
   *
   * null 是一個真的值而不是「沒填」：後端有幾個欄位可以是**沒有這一項**，
   * 而那與送 0 或整個省略都不是同一件事。
   */
  body?: BackendRequestBody
  /**
   * 這一次請求要多帶的標頭。
   *
   * 身分**不再走這裡**：每一發都帶著它，統一由下面附上。這個選項留給真正只屬於某一次
   * 請求的標頭；目前沒有人用得到。
   */
  headers?: Record<string, string>
  /**
   * 這一發被回「沒有帶著有效的身分」時，代表的是「這一次登入過期了」嗎？
   *
   * 預設是。唯一的例外是**建立身分的那幾條路**：登入被拒代表帳密對不上，
   * 續用被拒代表那份續用憑證不算數了，問「我是誰」被拒代表這台記著的那一份不算數了——
   * 三者都是那一次請求自己的答案，不是一段正在用的登入忽然失效。
   * 把它們也當成過期，會在登入畫面上把「密碼打錯」演成一次被登出。
   */
  refusalMeansSignedOut?: boolean
  /**
   * 這一發是畫面自己定期做的、不是使用者在等的嗎？
   *
   * 預設不是：**每一發都算使用者在等**，所以新開的 proxy 什麼都不用做就會被計入。
   * 例外只有畫面自己定期去做的那幾發（助手作答中的回頭詢問、圖上指標跟著最新那一根重算）
   * ——算進去的話，頂端那條進度條會規律地閃，或永遠在跑。
   *
   * 它不是給後端的，所以不會跟著送出去。
   */
  background?: boolean
  /**
   * 呼叫端主動中止這一次請求的訊號（例如換檔、切換區間或元件卸載）。
   * 中止後翻譯成 `RequestAbortedError`，不與超時或連線中斷混淆。
   */
  signal?: AbortSignal
  /**
   * 單次嘗試的最長等待時間（毫秒）。未指定時採預設 30 秒。
   * 它不是給後端的，不會跟著送出去。
   */
  timeoutMs?: number
}

/**
 * 所有打 go-trading 的 proxy 共用的請求執行與錯誤翻譯。
 *
 * 「後端以業務規則拒絕」與「連不上後端」對使用者的意義完全不同（改輸入 vs 去啟動後端），
 * 這條翻譯規則必須所有 proxy 一致；分散在各自的 try/catch 只會養出三份會漂移的複本。
 */
export abstract class BackendApiProxy {
  /**
   * abstract 類別本身無法被實例化，因此建構子維持公開，交給各 proxy 直接繼承使用。
   *
   * 身分與「被登出時要做什麼」都在這裡收下，而不是每個 proxy 各自處理：後端現在每一條與
   * 這個人有關的路都要身分，而「只要有一條路忘了帶」就是一個洞——洞不會有人發現，
   * 因為那條路平常也很少走。寫在這裡，九個 proxy 一個都不必改，也一個都漏不掉。
   */
  constructor(
    private readonly baseUrl: string,
    private readonly sessionStorageProxy: ISessionStorageProxy,
    /** 被登出、救回這一段登入、開始等一件事——三個時刻要做的應用程式編排，見那一份自己的說明。 */
    private readonly hooks: BackendRequestHooks = new BackendRequestHooks(),
  ) {}

  /**
   * 發一發請求。
   *
   * 報到包在**最外層**：「過期 → 救回 → 重送」對使用者是同一件事，
   * 在裡面報到的話，那一次重送會被算成第二件。
   */
  protected async requestBackend<TWire>(
    path: string,
    options: BackendRequestOptions = {},
  ): Promise<TWire> {
    const { background = false, ...requestOptions } = options
    const endWaiting = background ? () => {} : this.hooks.beginWaiting()

    try {
      return await this.sendRequest<TWire>(path, requestOptions, true)
    }
    finally {
      endWaiting()
    }
  }

  /**
   * 真正發出去的那一次，外加「這一發還准不准為了過期再試一次」。
   *
   * 它是私有的，而且**只被兩個地方呼叫：上面那一個，以及它自己**——那個界線就是它存在的
   * 理由。重試次數不是一個可以調的數字，是遞迴時把那個許可交出去：第二發帶著 `false`，
   * 所以「最多再試一次」寫在結構裡，不在一個總有一天會被調成二的計數器裡。
   */
  private async sendRequest<TWire>(
    path: string,
    options: BackendRequestOptions,
    mayRenew: boolean,
  ): Promise<TWire> {
    const endpoint = `${this.baseUrl}${path}`
    const {
      signal: callerSignal,
      timeoutMs = DEFAULT_REQUEST_TIMEOUT_MILLISECONDS,
      refusalMeansSignedOut = true,
      ...fetchOptions
    } = options

    if (callerSignal?.aborted) {
      throw new RequestAbortedError()
    }

    const attemptController = new AbortController()
    let timedOut = false
    const abortFromCaller = () => {
      attemptController.abort(callerSignal?.reason)
    }
    callerSignal?.addEventListener('abort', abortFromCaller, { once: true })
    const timeoutHandle = setTimeout(() => {
      timedOut = true
      attemptController.abort()
    }, timeoutMs)

    try {
      try {
        return await $fetch<TWire>(endpoint, {
          ...fetchOptions,
          headers: { ...this.identityHeaders(), ...fetchOptions.headers },
          signal: attemptController.signal,
        })
      }
      finally {
        clearTimeout(timeoutHandle)
        callerSignal?.removeEventListener('abort', abortFromCaller)
      }
    }
    catch (error: unknown) {
      if (callerSignal?.aborted) {
        throw new RequestAbortedError({ cause: error })
      }
      if (timedOut) {
        throw new BackendRequestTimeoutError(endpoint, { cause: error })
      }

      // 後端有回應（不論幾百）代表它活著，只是拒絕了這次請求；連回應都沒有才是連不上。
      //
      // 注意：底層的 FetchError **一律**帶著 response 這個屬性（連不上時它的值是 undefined），
      // 因此這裡必須判斷「有沒有回應物件」，不能判斷「有沒有這個屬性」——
      // 後者恆為真，會把「後端沒啟動」誤判成「後端拒絕」。
      if (error instanceof Error) {
        const backendFailure = error as BackendFailure
        if (backendFailure.response !== undefined) {
          const message = backendFailure.data?.message ?? error.message

          // 「請重新登入」要在所有其他翻譯之前認出來，因為它是唯一一種**改請求也沒用**
          // 的拒絕：使用者要做的是重新登入。混在一般拒絕裡，畫面就會請他去修一份
          // 從來沒錯的請求。
          if (backendFailure.response.status === SIGNED_OUT_STATUS
            && refusalMeansSignedOut) {
            // 先試著救回來，再考慮把人趕回登入畫面。**這個順序就是這段程式的意義**：
            // 登入憑證十五分鐘就過期，續用憑證還有三十天——十六分鐘之後按一下計算
            // 就被登出，是把一件系統自己修得好的事，變成使用者的麻煩。
            //
            // 救回來之後重發一次，而不是把失敗回報上去讓畫面自己重試：呼叫端根本不知道
            // 剛才那一發是因為過期才失敗的，而每一個呼叫端各自記得重試一次，
            // 就是同一段規則寫十遍。
            if (mayRenew && await this.hooks.recoverSession()) {
              if (callerSignal?.aborted) {
                throw new RequestAbortedError()
              }

              return await this.sendRequest<TWire>(path, options, false)
            }

            // 救不回來了。記著的那一份已經不算數，留著它下一發還是會被擋，
            // 而把關那一道門會繼續以為這個人登入著。
            this.sessionStorageProxy.clearSession()
            this.hooks.onSignedOut()

            throw new SignedOutError(message, { cause: error })
          }

          // 後端自己壞掉時，使用者改什麼都沒用——不能說成「你的請求有問題」。
          const reason = backendFailure.data?.reason ?? backendFailure.data?.failureReason

          if (backendFailure.response.status >= SERVER_ERROR_STATUS_FLOOR) {
            throw new BackendServerError(message, {
              cause: error,
              status: backendFailure.response.status,
              reason,
            })
          }

          // 那兩個根數**要兩個都在才成立**：半組數字說不出那句話——只知道
          // 「湊得出 19」講不出差多少，只知道「至少要 20」講不出現在有幾根。
          // 所以缺一個就當它沒說，讓這次拒絕走一般的那條路。
          const availableCandleCount = backendFailure.data?.availableCandleCount
          const minimumCandleCount = backendFailure.data?.minimumCandleCount
          const candleCoverageShortfall
            = availableCandleCount === undefined || minimumCandleCount === undefined
              ? undefined
              : new CandleCoverageShortfallVo(availableCandleCount, minimumCandleCount)

          throw new BackendRequestRejectedError(
            message,
            {
              cause: error,
              status: backendFailure.response.status,
              parameterName: backendFailure.data?.parameterName,
              field: backendFailure.data?.field,
              candleCoverageShortfall,
              // 一個布林就說得完：這一種拒絕沒有任何數字調得動。
              marketClosedThroughout:
                backendFailure.data?.observationWindowHoldsNoTrading ?? false,
              retryableFrom: backendFailure.data?.lockedUntil,
              // 一次重演沒在整次允許時間內跑完。與算式跑不動同一個狀態碼，
              // 所以要靠這個標記才分得開——下一步完全不同。
              timeAllowanceSpent: backendFailure.data?.timeAllowanceSpent ?? false,
              openTradeId: backendFailure.data?.openTradeId,
              reason,
              ownerActiveLimit: backendFailure.data?.ownerActiveLimit,
            },
          )
        }
      }

      throw new BackendUnreachableError(endpoint, { cause: error })
    }
  }

  /**
   * 這一發要帶的身分。沒有記著任何一段登入時**什麼都不帶**——那與帶一個空的憑證不同：
   * 後端會清楚地說「請先登入」（看行情也一樣要登入），而不是把一個空字串當成壞掉的憑證。
   */
  private identityHeaders(): Record<string, string> {
    const session = this.sessionStorageProxy.readSession()
    if (session === null) {
      return {}
    }

    return { Authorization: `Bearer ${session.accessToken}` }
  }
}
