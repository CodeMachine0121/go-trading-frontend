import { describe, expect, it } from 'vitest'
import { WalkForwardValidationDomain } from '~/domain/models/domains/walk-forward-validation-domain'
import { WalkForwardValidationDto } from '~/domain/models/dto/walk-forward-validation-dto'
import { BacktestFieldError } from '~/domain/errors/backtest-field-error'

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000
const FIRST_DAY = new Date('2025-01-01T00:00:00Z')
/** 遠在期間之後：終點不會被「算到現在」截掉。 */
const LATER_NOW = new Date('2030-01-01T00:00:00Z')

/** 從 2025-01-01 起、兩端都含、共幾個世界標準時間日的一段期間的最後一刻。 */
function lastMomentOfDays(days: number): Date {
  return new Date(FIRST_DAY.getTime() + days * DAY_MILLISECONDS - 1)
}

function walkForwardOf(options: Partial<{
  tuning: string
  validation: string
  start: Date
  end: Date
  cellCount: number | null
  now: Date
}> = {}): WalkForwardValidationDomain {
  return new WalkForwardValidationDomain(
    new WalkForwardValidationDto(true, options.tuning ?? '180', options.validation ?? '30', 'totalReturnRate'),
    options.start ?? FIRST_DAY,
    options.end ?? new Date('2025-12-31T23:59:00Z'),
    options.cellCount === undefined ? 4 : options.cellCount,
    options.now ?? LATER_NOW)
}

function rejectionOf(domain: WalkForwardValidationDomain): BacktestFieldError | null {
  try {
    domain.validate()

    return null
  }
  catch (error: unknown) {
    return error instanceof BacktestFieldError ? error : null
  }
}

describe('WalkForwardValidationDomain 切窗格', () => {
  it.each([
    { name: '2025 整年、180／30', end: new Date('2025-12-31T23:59:00Z'), expected: 6 },
    { name: '剛好 210 天', end: lastMomentOfDays(210), expected: 1 },
    { name: '200 天', end: lastMomentOfDays(200), expected: 0 },
    { name: '900 天', end: lastMomentOfDays(900), expected: 24 },
    { name: '930 天', end: lastMomentOfDays(930), expected: 25 },
  ])('$name：$expected 個窗格', ({ end, expected }) => {
    expect(walkForwardOf({ end }).windowCount()).toBe(expected)
  })

  it('終點在未來就算到現在', () => {
    expect(walkForwardOf({
      end: new Date('2026-01-01T00:00:00Z'),
      now: new Date('2025-07-29T12:00:00Z'),
    }).windowCount()).toBe(1)
  })

  it('一天之內的時刻不影響天數：起點當天的深夜到終點當天的凌晨仍是 210 天', () => {
    expect(walkForwardOf({
      start: new Date('2025-01-01T23:30:00Z'),
      end: new Date('2025-07-29T00:10:00Z'),
    }).windowCount()).toBe(1)
  })

  it('起點讀不出來（輸入框還沒填好）：說不出窗格數，不出提示也不擋', () => {
    const domain = walkForwardOf({ start: new Date(Number.NaN) })

    expect(domain.windowCount()).toBeNull()
    expect(domain.toOverviewDto().hint).toBeNull()
    expect(domain.toOverviewDto().blocksSubmission).toBe(false)
  })

  it('試算次數是窗格數乘每次掃描的格數', () => {
    expect(walkForwardOf({ cellCount: 4 }).trialCount()).toBe(24)
  })

  it.each([
    { name: '6 個窗格', end: new Date('2025-12-31T23:59:00Z'), expected: null },
    { name: '剛好 24 個窗格', end: lastMomentOfDays(900), expected: null },
    { name: '放不下任何窗格', end: lastMomentOfDays(200), expected: 'noWindow' },
    { name: '25 個窗格', end: lastMomentOfDays(930), expected: 'tooManyWindows' },
  ])('$name：阻擋原因 $expected', ({ end, expected }) => {
    expect(walkForwardOf({ end }).blockingReason()).toBe(expected)
  })
})

describe('WalkForwardValidationDomain 提示與阻擋', () => {
  it('填好長度：中英兩種說法都說出窗格數與試算次數，送出不擋', () => {
    const overview = walkForwardOf().toOverviewDto()

    expect(overview.hint?.in('zh-TW')).toBe('6 個窗格、試算 24 次')
    expect(overview.hint?.in('en')).toBe('6 windows, 24 trials')
    expect(overview.blockingMessage).toBeNull()
    expect(overview.blocksSubmission).toBe(false)
  })

  it('每次掃描的格數還說不出來：只說窗格數', () => {
    expect(walkForwardOf({ cellCount: null }).toOverviewDto().hint?.in('zh-TW')).toBe('6 個窗格')
  })

  it('放不下任何窗格：說出原因並擋住送出，不出提示', () => {
    const overview = walkForwardOf({ end: lastMomentOfDays(200) }).toOverviewDto()

    expect(overview.blockingMessage?.in('zh-TW')).toContain('這段期間放不下任何一個窗格')
    expect(overview.blocksSubmission).toBe(true)
    expect(overview.hint).toBeNull()
  })

  it('25 個窗格：說出上限並擋住送出', () => {
    const overview = walkForwardOf({ end: lastMomentOfDays(930) }).toOverviewDto()

    expect(overview.blockingMessage?.in('zh-TW')).toContain('最多 24 個窗格')
    expect(overview.blocksSubmission).toBe(true)
  })

  it('每次掃描的格數說不出來時照樣擋', () => {
    expect(walkForwardOf({ end: lastMomentOfDays(200), cellCount: null }).toOverviewDto().blocksSubmission).toBe(true)
  })
})

describe('WalkForwardValidationDomain 送出前的驗證', () => {
  it.each([
    { tuning: '' },
    { tuning: '0' },
    { tuning: '1.5' },
    { tuning: 'abc' },
  ])('調參段天數「$tuning」：拒絕，標在滾動驗證那一塊，也說不出窗格數', ({ tuning }) => {
    const domain = walkForwardOf({ tuning })
    const rejection = rejectionOf(domain)

    expect(rejection?.field).toBe('walkForwardValidation')
    expect(rejection?.localizedMessage.in('zh-TW')).toBe('調參段天數要是正整數')
    expect(domain.toOverviewDto().hint).toBeNull()
  })

  it.each([
    { validation: '' },
    { validation: '0' },
    { validation: '-3' },
  ])('驗證段天數「$validation」：拒絕', ({ validation }) => {
    const rejection = rejectionOf(walkForwardOf({ validation }))

    expect(rejection?.field).toBe('walkForwardValidation')
    expect(rejection?.localizedMessage.in('zh-TW')).toBe('驗證段天數要是正整數')
  })

  it.each([
    { name: '放不下任何窗格', end: lastMomentOfDays(200), message: '這段期間放不下任何一個窗格' },
    { name: '25 個窗格', end: lastMomentOfDays(930), message: '最多 24 個窗格' },
  ])('$name：送出也拒絕', ({ end, message }) => {
    expect(rejectionOf(walkForwardOf({ end }))?.localizedMessage.in('zh-TW')).toContain(message)
  })

  it('合法的長度：不拒絕', () => {
    expect(rejectionOf(walkForwardOf())).toBeNull()
  })
})
