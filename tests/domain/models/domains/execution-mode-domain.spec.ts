import { describe, expect, it } from 'vitest'
import { ExecutionModeDomain } from '~/domain/models/domains/execution-mode-domain'

describe('ExecutionModeDomain', () => {
  it.each([
    ['單一倉位', 'singlePosition', 'singlePosition', false, 'close', 'Single position'],
    ['定期定額累積', 'dcaAccumulation', 'dcaAccumulation', true, 'nextOpen', 'DCA accumulation'],
    ['單一倉位', 'somethingNewer', 'singlePosition', false, 'close', 'Single position'],
    ['單一倉位', undefined, 'singlePosition', false, 'close', 'Single position'],
    ['單一倉位', null, 'singlePosition', false, 'close', 'Single position'],
  ])('%s（交易服務說的是 %s）', (chineseLabel, declared, value, accumulates, defaultFillTiming, englishLabel) => {
    const mode = new ExecutionModeDomain(declared)

    expect(mode.value).toBe(value)
    expect(mode.accumulates).toBe(accumulates)
    expect(mode.defaultFillTiming).toBe(defaultFillTiming)
    expect(mode.label().in('zh-TW')).toBe(chineseLabel)
    expect(mode.toOptionDto().value).toBe(value)
    expect(mode.toOptionDto().label.in('en')).toBe(englishLabel)
  })

  it('定期定額累積的說明說得出從頭到尾不賣', () => {
    expect(new ExecutionModeDomain('dcaAccumulation').description().in('en')).toContain('never sells')
  })
})
