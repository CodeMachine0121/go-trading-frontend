import type { ISessionStorageProxy } from '~/domain/interface/i-session-storage-proxy'
import type { IUserProxy } from '~/domain/interface/i-user-proxy'
import { Session } from '~/domain/models/entities/session'
import { SignedInUser } from '~/domain/models/entities/signed-in-user'
import { AccountActivationInstructionDto } from '~/domain/models/dto/account-activation-instruction-dto'
import { BackendRequestRejectedError } from '~/domain/errors/backend-request-rejected-error'
import { BackendServerError } from '~/domain/errors/backend-server-error'
import { CredentialsRejectedError } from '~/domain/errors/credentials-rejected-error'
import { EmailAlreadyRegisteredError } from '~/domain/errors/email-already-registered-error'
import { AccessTokenUnavailableError } from '~/domain/errors/access-token-unavailable-error'
import { AuthenticationRequiredError } from '~/domain/errors/authentication-required-error'
import { CurrentPasswordRejectedError } from '~/domain/errors/current-password-rejected-error'
import { SignInLockedError } from '~/domain/errors/sign-in-locked-error'
import { BackendApiProxy } from '~/infrastructure/proxy/backend-api-proxy'
import { BackendRequestHooks } from '~/infrastructure/proxy/backend-request-hooks'

const USERS_ENDPOINT = '/users'
const SESSIONS_ENDPOINT = '/sessions'
const SESSION_RENEWAL_ENDPOINT = '/sessions/renewal'
const SESSION_REVOCATION_ENDPOINT = '/sessions/revocation'
const SIGNED_IN_USER_ENDPOINT = '/users/me'
const PASSWORD_CHANGE_ENDPOINT = '/users/me/password'

/** 後端用這三個狀態碼分別表示這三件事。只有這裡需要知道。 */
const CREDENTIALS_REJECTED_STATUS = 401
const EMAIL_ALREADY_REGISTERED_STATUS = 409
const ACCESS_TOKEN_UNAVAILABLE_STATUS = 503
/**
 * 後端用 403 說「目前的密碼那一格填錯了」，刻意不用 401。401 在這個系統裡只有一個
 * 意思——這一段登入不算數了——而共用出口一看到它就會把人帶回登入畫面。
 */
const CURRENT_PASSWORD_REJECTED_STATUS = 403
/**
 * 後端用 429 說「這個帳號試太多次，被鎖住了」。
 *
 * 它刻意不是 401：401 在這個系統裡只有一個意思——這一段登入不算數了——
 * 而使用者對它做的事是再登入一次，那是這一整個星期裡唯一不會有任何幫助的動作。
 */
const SIGN_IN_LOCKED_STATUS = 429

/** 後端回傳的原始 wire 形狀，只存在於本檔內。 */
type SignedInUserWire = {
  id: number
  email: string
  isEnabled: boolean
  isAdmin?: boolean
  /**
   * 還沒被放行時後端會附上的那一段；放行之後**整個欄位不存在**。
   *
   * 所以它是選填的，而不是一個永遠在那裡、有時候是空的物件：後端刻意讓它消失，
   * 這一側照著把「沒有」表示成沒有，而不是表示成一份空的指示。
   */
  activationInstruction?: {
    requestMailbox: string
    subject: string
  }
}

type SessionWire = {
  accessToken: string
  expiresAt: string
  refreshToken: string
  refreshTokenExpiresAt: string
}

/**
 * Proxy：打使用者那幾條路，並把四種「其實是業務答案」的拒絕從一般的拒絕裡分出來。
 *
 * 四者非分開不可，因為使用者對它們該做的事完全不同：帳密不正確要重打一次、
 * 電子郵件被佔用要換一個位址或改去登入、目前的密碼填錯要修那一格（而且**留在原地**）、
 * 後端簽不出憑證則什麼都不必改——那不是他的問題。
 */
export class UserProxy extends BackendApiProxy implements IUserProxy {
  constructor(
    baseUrl: string,
    sessionStorageProxy: ISessionStorageProxy,
    hooks: BackendRequestHooks = new BackendRequestHooks(),
    private readonly onSessionChanged: () => void = () => {},
  ) {
    super(baseUrl, sessionStorageProxy, hooks)
  }

  async registerUser(email: string, password: string): Promise<SignedInUser> {
    try {
      const signedInUserWire = await this.requestBackend<SignedInUserWire>(USERS_ENDPOINT, {
        method: 'POST',
        body: { email, password },
      })
      this.onSessionChanged()

      return this.toSignedInUser(signedInUserWire)
    }
    catch (error: unknown) {
      throw this.registrationFailureOf(error)
    }
  }

  async signIn(email: string, password: string): Promise<Session> {
    try {
      const session = this.toSession(await this.requestBackend<SessionWire>(SESSIONS_ENDPOINT, {
        method: 'POST',
        body: { email, password },
        // 這裡被拒代表帳密對不上，不是一段登入過期了。交給共同出口去解讀，
        // 就會在登入畫面上把「密碼打錯」演成一次被登出。
        refusalMeansSignedOut: false,
      }))
      this.onSessionChanged()

      return session
    }
    catch (error: unknown) {
      throw this.signInFailureOf(error)
    }
  }

  async renewSession(refreshToken: string): Promise<Session> {
    try {
      return this.toSession(await this.requestBackend<SessionWire>(SESSION_RENEWAL_ENDPOINT, {
        method: 'POST',
        body: { refreshToken },
        // 換發被拒代表那一份續用憑證不算數了。這一整條路就是在確認身分還算不算數，
        // 所以答案由它自己說——見下面那一段翻譯。
        refusalMeansSignedOut: false,
      }))
    }
    catch (error: unknown) {
      // 換發被拒絕與「我是誰」被拒絕是同一件事：這一段不算數了，得重新登入。
      // 分成兩種錯誤只會逼每個呼叫端都寫兩次同樣的處理。
      if (error instanceof BackendRequestRejectedError
        && error.status === CREDENTIALS_REJECTED_STATUS) {
        throw new AuthenticationRequiredError(error.message, { cause: error })
      }

      throw this.signInFailureOf(error)
    }
  }

  async revokeSession(refreshToken: string): Promise<void> {
    try {
      await this.requestBackend<null>(SESSION_REVOCATION_ENDPOINT, {
        method: 'POST',
        body: { refreshToken },
      })
    }
    finally {
      this.onSessionChanged()
    }
  }

  async fetchSignedInUser(accessToken: string): Promise<SignedInUser> {
    try {
      const signedInUserWire = await this.requestBackend<SignedInUserWire>(
        SIGNED_IN_USER_ENDPOINT,
        {
          // 身分在這裡是**參數**而不是「目前這一段」：這條路問的正是「記著的這一份還算不算數」，
          // 而它可能是剛從瀏覽器儲存讀回來、還沒被任何人採信的那一份。
          headers: { Authorization: `Bearer ${accessToken}` },
          // 被拒就是「這一份不算數」——那是這條路的答案，不是一段正在用的登入忽然失效。
          refusalMeansSignedOut: false,
        },
      )

      return this.toSignedInUser(signedInUserWire)
    }
    catch (error: unknown) {
      if (error instanceof BackendRequestRejectedError
        && error.status === CREDENTIALS_REJECTED_STATUS) {
        throw new AuthenticationRequiredError(error.message, { cause: error })
      }

      throw error
    }
  }

  /**
   * 換掉密碼。後端成功時回 204，沒有內容——所以這裡也不回任何東西。
   *
   * 成功之後這一台的登入已經在後端被撤掉了，但這裡不動任何共用狀態：
   * 「接下來把人帶去哪」是編排，不是發請求這一層的事。
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    try {
      await this.requestBackend<null>(PASSWORD_CHANGE_ENDPOINT, {
        method: 'POST',
        body: { currentPassword, newPassword },
      })
      this.onSessionChanged()
    }
    catch (error: unknown) {
      if (error instanceof BackendRequestRejectedError
        && error.status === CURRENT_PASSWORD_REJECTED_STATUS) {
        throw new CurrentPasswordRejectedError(error.message, { cause: error })
      }

      throw error
    }
  }

  private registrationFailureOf(error: unknown): unknown {
    if (error instanceof BackendRequestRejectedError
      && error.status === EMAIL_ALREADY_REGISTERED_STATUS) {
      return new EmailAlreadyRegisteredError(error.message, { cause: error })
    }

    return error
  }

  /**
   * 後端簽不出憑證是伺服器端的狀況，所以它到得了這裡時是 BackendServerError 而不是
   * 一般的拒絕——這一段因此要認的是那一種，不是 5xx 以下的那一種。
   */
  private signInFailureOf(error: unknown): unknown {
    if (error instanceof BackendRequestRejectedError
      && error.status === SIGN_IN_LOCKED_STATUS) {
      return new SignInLockedError(
        error.message, this.retryableMomentIn(error.retryableFrom), { cause: error })
    }

    if (error instanceof BackendRequestRejectedError
      && error.status === CREDENTIALS_REJECTED_STATUS) {
      return new CredentialsRejectedError(error.message, { cause: error })
    }

    if (error instanceof BackendServerError
      && error.status === ACCESS_TOKEN_UNAVAILABLE_STATUS) {
      return new AccessTokenUnavailableError(error.message, { cause: error })
    }

    return error
  }

  private toSignedInUser(signedInUserWire: SignedInUserWire): SignedInUser {
    const instructionWire = signedInUserWire.activationInstruction

    return new SignedInUser(
      signedInUserWire.id,
      signedInUserWire.email,
      signedInUserWire.isEnabled,
      instructionWire === undefined
        ? null
        : new AccountActivationInstructionDto(
            instructionWire.requestMailbox, instructionWire.subject),
      signedInUserWire.isAdmin ?? false,
    )
  }

  /**
   * 兩個時刻在這裡就從字串收成日期。晚一步收的話，「這份憑證還有效嗎」這個判斷
   * 就得在領域裡處理字串——那是 wire 格式漏進來的樣子。
   *
   * 讀不出來的時刻**當場就是一次拒絕**，不是一個 `Invalid Date` 往下傳。往下傳的話，
   * 記住它時 `toISOString()` 會拋，而儲存那一側保證不拋、於是把它吞掉——
   * 結果是登入看起來成功了，卻什麼都沒被記住，使用者每次重新整理都要重登，
   * 而畫面上沒有任何一句話解釋為什麼。
   */
  private toSession(sessionWire: SessionWire): Session {
    return new Session(
      sessionWire.accessToken,
      this.momentIn(sessionWire.expiresAt),
      sessionWire.refreshToken,
      this.momentIn(sessionWire.refreshTokenExpiresAt),
    )
  }

  /**
   * 「什麼時候可以再試」，讀不出來就是沒有。
   *
   * 這裡刻意比下面的 momentIn 寬鬆，而兩者相反是有理由的：一份讀不出到期時刻的
   * 憑證**沒辦法拿來用**，所以那邊當場拒絕；這裡讀不出來只是少一句話能說，
   * 而主要的事實——這個帳號被鎖住了——還在。把它一起拋掉的話，呼叫端就會退回去
   * 說「電子郵件或密碼不正確」，而那句話會讓使用者繼續試密碼，正是這道鎖要終結的事。
   */
  private retryableMomentIn(value: string | undefined): Date | null {
    if (value === undefined) {
      return null
    }

    const moment = new Date(value)

    return Number.isNaN(moment.getTime()) ? null : moment
  }

  private momentIn(value: string): Date {
    const moment = new Date(value)
    if (Number.isNaN(moment.getTime())) {
      // translation-exempt：這個拒絕不會原文上畫面——登入與續用一律只說「發生未預期的錯誤」。
      throw new BackendRequestRejectedError(`後端給了一個讀不出來的時刻：「${value}」`)
    }

    return moment
  }
}
