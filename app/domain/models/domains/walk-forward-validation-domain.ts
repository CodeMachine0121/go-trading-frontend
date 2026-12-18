import type { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import type { WalkForwardSelectionMetric } from '~/domain/models/vo/walk-forward-selection-metric-vo'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { WalkForwardValidationOverviewDto } from '~/domain/models/dto/walk-forward-validation-overview-dto'

/** 一次滾動驗證最多切幾個窗格。交易服務寫死的上限，這裡跟著寫死。 */
const MAXIMUM_WINDOW_COUNT = 24

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000

/** 一段長度只收正整數天：沒有小數、沒有正負號。 */
const WHOLE_DAYS = /^\d+$/

/** 為什麼不給送出：放不下任何一個窗格，或窗格多過上限。 */
export type WalkForwardValidationBlockingReason = 'noWindow' | 'tooManyWindows'

/**
 * Domain Model：一次滾動驗證——兩段長度、選優指標，以及這段期間會切出幾個窗格、試算幾次。
 *
 * 窗格數照交易服務的切法算：期間以世界標準時間的日計、兩端都含（終點在未來就算到現在），
 * `⌊(期間天數 − 調參段 − 驗證段) ÷ 驗證段⌋ + 1`，不足一格是零。這只是提示——
 * 試算上限是營運者可調的，所以這裡只說試算幾次、不拿它擋；最後以交易服務的回覆為準。
 *
 * 建構不拒絕：填到一半的時候畫面也要問它「切出幾格」。送出前呼叫 `validate()`。
 */
export class WalkForwardValidationDomain {
  /** 不是正整數天時是 `null`。 */
  readonly tuningStretchDays: number | null
  /** 不是正整數天時是 `null`。 */
  readonly validationStretchDays: number | null
  readonly selectionMetric: WalkForwardSelectionMetric

  constructor(
    walkForwardValidationDto: WalkForwardValidationDto,
    private readonly startTime: Date,
    private readonly endTime: Date,
    /** 每一次掃描跑幾格；掃描軸還沒填好時說不出來（`null`）。 */
    private readonly sweepCellCount: number | null,
    private readonly now: Date,
  ) {
    const wholeDaysOf = (text: string): number | null => {
      const trimmed = text.trim()
      if (!WHOLE_DAYS.test(trimmed)) {
        return null
      }
      const days = Number(trimmed)

      return days > 0 ? days : null
    }

    this.tuningStretchDays = wholeDaysOf(walkForwardValidationDto.tuningStretchDays)
    this.validationStretchDays = wholeDaysOf(walkForwardValidationDto.validationStretchDays)
    this.selectionMetric = walkForwardValidationDto.selectionMetric
  }

  /** 這段期間切出幾個窗格；長度填錯或期間讀不出來時說不出來（`null`）。 */
  windowCount(): number | null {
    if (this.tuningStretchDays === null || this.validationStretchDays === null) {
      return null
    }

    const firstDay = Math.floor(this.startTime.getTime() / DAY_MILLISECONDS)
    const lastDay = Math.floor(Math.min(this.endTime.getTime(), this.now.getTime()) / DAY_MILLISECONDS)
    if (Number.isNaN(firstDay) || Number.isNaN(lastDay)) {
      return null
    }

    const spareDays = lastDay - firstDay + 1 - this.tuningStretchDays - this.validationStretchDays

    return spareDays < 0 ? 0 : Math.floor(spareDays / this.validationStretchDays) + 1
  }

  /** 窗格數 × 每次掃描的格數；任一個說不出來就說不出來（`null`）。 */
  trialCount(): number | null {
    const windowCount = this.windowCount()

    return windowCount === null || this.sweepCellCount === null ? null : windowCount * this.sweepCellCount
  }

  blockingReason(): WalkForwardValidationBlockingReason | null {
    const windowCount = this.windowCount()
    if (windowCount === 0) {
      return 'noWindow'
    }

    return windowCount !== null && windowCount > MAXIMUM_WINDOW_COUNT ? 'tooManyWindows' : null
  }

  /** 長度填錯或切不出合法的窗格就拒絕，說明標在滾動驗證那一塊。 */
  validate(): void {
    if (this.tuningStretchDays === null) {
      throw new BacktestFieldError('walkForwardValidation', new LocalizedTextVo(
        '調參段天數要是正整數', 'Tuning stretch days must be a positive whole number'))
    }
    if (this.validationStretchDays === null) {
      throw new BacktestFieldError('walkForwardValidation', new LocalizedTextVo(
        '驗證段天數要是正整數', 'Validation stretch days must be a positive whole number'))
    }

    const blockingMessage = this.blockingMessage()
    if (blockingMessage !== null) {
      throw new BacktestFieldError('walkForwardValidation', blockingMessage)
    }
  }

  toOverviewDto(): WalkForwardValidationOverviewDto {
    const blockingMessage = this.blockingMessage()
    const windowCount = this.windowCount()
    const trialCount = this.trialCount()

    const hint = blockingMessage !== null || windowCount === null
      ? null
      : trialCount === null
        ? new LocalizedTextVo(`${windowCount} 個窗格`, `${windowCount} windows`)
        : new LocalizedTextVo(`${windowCount} 個窗格、試算 ${trialCount} 次`, `${windowCount} windows, ${trialCount} trials`)

    return new WalkForwardValidationOverviewDto(hint, blockingMessage, blockingMessage !== null)
  }

  /** 擋住送出的那一句；沒擋是 `null`。 */
  private blockingMessage(): LocalizedTextVo | null {
    const reason = this.blockingReason()
    if (reason === 'noWindow') {
      return new LocalizedTextVo(
        `這段期間放不下任何一個窗格（調參段 ${this.tuningStretchDays} 天＋驗證段 ${this.validationStretchDays} 天）`,
        `This period cannot fit a single window (tuning ${this.tuningStretchDays} days + validation ${this.validationStretchDays} days)`)
    }
    if (reason === 'tooManyWindows') {
      return new LocalizedTextVo(
        `最多 ${MAXIMUM_WINDOW_COUNT} 個窗格，這次是 ${this.windowCount()} 個`,
        `At most ${MAXIMUM_WINDOW_COUNT} windows; this one has ${this.windowCount()}`)
    }

    return null
  }
}
