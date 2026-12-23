import { describe, expect, it } from 'vitest'
import { backtestEnglishMessages } from '~/locales/english/backtest'
import { backtestTraditionalChineseMessages } from '~/locales/traditional-chinese/backtest'

type Messages = { readonly [key: string]: string | Messages }

/** 一份語言目錄攤成「哪一句 → 怎麼說」。 */
function sentencesOf(messages: Messages, path = ''): [key: string, sentence: string][] {
  return Object.entries(messages).flatMap(([key, message]) =>
    typeof message === 'string'
      ? [[`${path}${key}`, message] as [string, string]]
      : sentencesOf(message, `${path}${key}.`))
}

const CHINESE = /[\u4e00-\u9fff]/

describe('執行模式、投資組合與定期定額累積的每一句話', () => {
  it.each([
    ['投資組合表單', backtestTraditionalChineseMessages.portfolio, backtestEnglishMessages.portfolio],
    ['定期定額表單', backtestTraditionalChineseMessages.dcaAccumulation, backtestEnglishMessages.dcaAccumulation],
    ['投資組合成績單', backtestTraditionalChineseMessages.portfolioReport, backtestEnglishMessages.portfolioReport],
    ['定期定額成績單', backtestTraditionalChineseMessages.dcaReport, backtestEnglishMessages.dcaReport],
  ])('%s兩種語言都有，各說各的話', (_, chineseMessages, englishMessages) => {
    const chinese = sentencesOf(chineseMessages)
    const english = sentencesOf(englishMessages)

    expect(english.map(([key]) => key)).toEqual(chinese.map(([key]) => key))
    expect(chinese.filter(([, sentence]) => !CHINESE.test(sentence))).toEqual([])
    expect(english.filter(([, sentence]) => sentence.trim() === '' || CHINESE.test(sentence))).toEqual([])
  })

  it.each([
    ['執行模式', backtestTraditionalChineseMessages.conditionFields.executionMode, '執行模式',
      backtestEnglishMessages.conditionFields.executionMode, 'Execution mode'],
    ['買進成本的說明', backtestTraditionalChineseMessages.conditionFields.purchaseCostsHint, '留白就不計。從每一筆買進的金額裡扣',
      backtestEnglishMessages.conditionFields.purchaseCostsHint, 'Blank means none. Taken out of each purchase'],
    ['買進次數', backtestTraditionalChineseMessages.summaryCard.purchaseCount, '買進次數',
      backtestEnglishMessages.summaryCard.purchaseCount, 'Purchases'],
    ['交易標的', backtestTraditionalChineseMessages.common.symbol, '交易標的',
      backtestEnglishMessages.common.symbol, 'Symbol'],
  ])('%s', (_, chinese, expectedChinese, english, expectedEnglish) => {
    expect(chinese).toBe(expectedChinese)
    expect(english).toBe(expectedEnglish)
  })
})
